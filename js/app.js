import { supabase } from './supabase.js';
import { state } from './state.js';
import { $, $$, esc, toast } from './ui.js';
import { renderLogin, renderForcePin } from './views/auth.js';
import { renderOverview } from './views/overview.js';
import { renderBusinesses } from './views/businesses.js';
import { renderBusiness } from './views/business.js';
import { renderPricing } from './views/pricing.js';
import { renderAudit } from './views/audit.js';
import { renderSettings } from './views/settings.js';

const root = document.getElementById('app');

const NAV = [
  ['#/overview', 'Overview', renderOverview],
  ['#/businesses', 'Businesses', renderBusinesses],
  ['#/pricing', 'Pricing & rules', renderPricing],
  ['#/audit', 'Audit log', renderAudit],
  ['#/settings', 'Settings', renderSettings],
];

async function loadAdmin() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { session: null };
  const { data, error } = await supabase.from('platform_admins').select('*').eq('user_id', session.user.id).maybeSingle();
  if (error || !data || data.disabled) return { session, admin: null };
  return { session, admin: data };
}

async function boot() {
  root.innerHTML = '<div class="splash">Loading...</div>';
  const { session, admin } = await loadAdmin();
  if (!session) return renderLogin(root);
  if (!admin) {
    await supabase.auth.signOut();
    return renderLogin(root, 'This account is not a developer account.');
  }
  state.admin = admin;
  if (!admin.pin_changed) return renderForcePin(root, admin, boot);
  renderShell();
}

function renderShell() {
  root.innerHTML = `
    <div class="shell">
      <aside class="side">
        <div class="brand"><span class="logo">Q</span><div><b>QuickSell</b><small>Developer</small></div></div>
        <nav>${NAV.map(([href, label]) => `<a href="${href}" data-nav="${href}">${esc(label)}</a>`).join('')}</nav>
        <div class="side-foot"><small>${esc(state.admin.email)}<br>${esc(state.admin.role)}</small>
          <button class="btn small" id="btn-out">Sign out</button></div>
      </aside>
      <section class="main">
        <header class="top">
          <button class="btn small menu-btn" id="btn-menu" aria-label="Menu">Menu</button>
          <div class="grow"></div>
          <div class="mode" role="group" aria-label="Mode">
            <button data-mode="test">Test</button><button data-mode="live">Live</button>
          </div>
        </header>
        <div class="mode-banner" id="mode-banner"></div>
        <div id="view" class="view"></div>
      </section>
    </div>`;
  $('#btn-out').onclick = async () => { await supabase.auth.signOut(); window.location.hash = ''; window.location.reload(); };
  $('#btn-menu').onclick = () => $('.shell').classList.toggle('menu-open');
  $$('.mode button').forEach((b) => { b.onclick = () => { state.setMode(b.dataset.mode); paintMode(); route(); }; });
  paintMode();
  window.addEventListener('hashchange', route);
  route();
}

function paintMode() {
  $$('.mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === state.mode));
  const banner = $('#mode-banner');
  if (banner) {
    banner.className = `mode-banner ${state.mode}`;
    banner.textContent = state.mode === 'test' ? 'TEST MODE: test prices and test businesses. Nothing here charges real money.' : '';
  }
}

async function route() {
  const hash = window.location.hash || '#/overview';
  $('.shell')?.classList.remove('menu-open');
  const view = $('#view');
  if (!view) return;
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', hash.startsWith(a.dataset.nav) || (hash.startsWith('#/business/') && a.dataset.nav === '#/businesses')));
  view.innerHTML = '<div class="loading">Loading...</div>';
  try {
    if (hash.startsWith('#/business/')) return await renderBusiness(view, decodeURIComponent(hash.slice('#/business/'.length)));
    const entry = NAV.find(([href]) => hash.startsWith(href)) || NAV[0];
    await entry[2](view);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="notice bad">${esc(e?.message || 'This page could not be loaded.')}</div>`;
  }
}

window.addEventListener('dd:signed-in', boot);
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') renderLogin(root); });
boot().catch((e) => { console.error(e); root.innerHTML = `<div class="splash">${esc(e?.message || 'Could not start.')}</div>`; });
