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
import { renderOnboard } from './views/onboard.js';

const root = document.getElementById('app');

const NAV = [
  ['#/overview', 'Overview', renderOverview, 'layout-dashboard'],
  ['#/businesses', 'Businesses', renderBusinesses, 'store'],
  ['#/onboard', 'Onboard a client', renderOnboard, 'user-plus'],
  ['#/pricing', 'Pricing & rules', renderPricing, 'tag'],
  ['#/audit', 'Audit log', renderAudit, 'scroll-text'],
  ['#/settings', 'Settings', renderSettings, 'settings'],
];
const icons = () => window.lucide?.createIcons({ root: document.body });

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

function initials() { const n = (state.admin.display_name || state.admin.email || '?').trim(); return n.slice(0, 2).toUpperCase(); }

function renderShell() {
  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" aria-label="Quick navigation">
        <div class="rail-top"><button class="burger" id="rail-burger" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="sb-drawer"><i data-lucide="menu"></i></button></div>
        <nav class="rail-nav">${NAV.map(([href, label, , ic]) => `<a class="rail-link" href="${href}" data-nav="${href}" aria-label="${esc(label)}"><i data-lucide="${ic}"></i><span class="tip">${esc(label)}</span></a>`).join('')}</nav>
      </aside>
      <aside class="nav-drawer" id="sb-drawer" aria-label="Main menu">
        <nav class="sb-nav">${NAV.map(([href, label, , ic]) => `<a class="sb-link" href="${href}" data-nav="${href}"><i data-lucide="${ic}"></i><span>${esc(label)}</span></a>`).join('')}</nav>
        <div class="drawer-foot"><img src="assets/logo.png" alt="" /><small>Developer Dashboard</small></div>
      </aside>
      <div class="sb-backdrop hidden" id="sb-backdrop"></div>
      <div class="main-content">
        <header class="top-bar">
          <div class="top-left">
            <button class="burger menu-btn" id="btn-menu" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="sb-drawer"><i data-lucide="menu"></i></button>
            <div class="crumb"><span class="crumb-section" id="crumb-section"></span><span class="crumb-sep" aria-hidden="true">/</span><h2 id="crumb-title">Overview</h2></div>
          </div>
          <div class="top-right">
            <div class="mode" role="group" aria-label="Mode"><button data-mode="test">Test</button><button data-mode="live">Live</button></div>
            <span class="top-sep" aria-hidden="true"></span>
            <button class="avatar-btn" id="btn-account" type="button" aria-label="Account" aria-haspopup="true"><span class="avatar">${esc(initials())}</span></button>
          </div>
        </header>
        <div class="mode-banner" id="mode-banner"></div>
        <main id="view" class="view"></main>
      </div>
    </div>`;
  const drawer = $('#sb-drawer'), back = $('#sb-backdrop');
  const setDrawer = (open) => {
    drawer.classList.toggle('open', open); back.classList.toggle('hidden', !open);
    $$('#rail-burger, #btn-menu').forEach((b) => b.setAttribute('aria-expanded', String(open)));
  };
  $('#rail-burger').onclick = () => setDrawer(!drawer.classList.contains('open'));
  $('#btn-menu').onclick = () => setDrawer(!drawer.classList.contains('open'));
  back.onclick = () => setDrawer(false);
  drawer.addEventListener('click', (e) => { if (e.target.closest('a')) setDrawer(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setDrawer(false); closeAccount(); } });

  $('#btn-account').onclick = (e) => { e.stopPropagation(); toggleAccount(); };
  document.addEventListener('click', (e) => { if (!e.target.closest('#acct-menu')) closeAccount(); });
  $$('.mode button').forEach((b) => { b.onclick = () => { state.setMode(b.dataset.mode); paintMode(); route(); }; });
  paintMode();
  window.addEventListener('hashchange', route);
  route();
}

function closeAccount() { $('#acct-menu')?.remove(); }
function toggleAccount() {
  if ($('#acct-menu')) return closeAccount();
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const m = document.createElement('div');
  m.className = 'menu'; m.id = 'acct-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="who"><b>${esc(state.admin.display_name || state.admin.email)}</b><small>${esc(state.admin.email)} &middot; ${esc(state.admin.role)}</small></div>
    <button type="button" id="m-theme"><i data-lucide="${dark ? 'sun' : 'moon'}"></i><span>${dark ? 'Light theme' : 'Dark theme'}</span></button>
    <a href="#/settings"><i data-lucide="key-round"></i><span>Change PIN</span></a>
    <button type="button" id="m-out"><i data-lucide="log-out"></i><span>Sign out</span></button>`;
  document.body.appendChild(m);
  icons();
  m.querySelector('#m-theme').onclick = () => {
    const next = dark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('dd-theme', next); } catch (e) { /* ignore */ }
    closeAccount();
  };
  m.querySelector('#m-out').onclick = async () => { await supabase.auth.signOut(); window.location.hash = ''; window.location.reload(); };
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
  const view = $('#view');
  if (!view) return;
  const isBiz = hash.startsWith('#/business/');
  const entry = isBiz ? NAV[1] : (NAV.find(([href]) => hash.startsWith(href)) || NAV[0]);
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === entry[0]));
  $('#crumb-section').textContent = isBiz ? 'Businesses' : '';
  $('#crumb-title').textContent = isBiz ? 'Business' : entry[1];
  view.scrollTop = 0;
  view.innerHTML = '<div class="loading">Loading...</div>';
  try {
    if (isBiz) await renderBusiness(view, decodeURIComponent(hash.slice('#/business/'.length)));
    else await entry[2](view, decodeURIComponent(hash.split('/')[2] || ''));
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="notice bad">${esc(e?.message || 'This page could not be loaded.')}</div>`;
  }
  icons();
}

window.addEventListener('dd:signed-in', boot);
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') renderLogin(root); });
boot().catch((e) => { console.error(e); root.innerHTML = `<div class="splash">${esc(e?.message || 'Could not start.')}</div>`; });
