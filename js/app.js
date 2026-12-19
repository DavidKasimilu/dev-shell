import { supabase } from './supabase.js';
import { state } from './state.js';
import { $, $$, esc, toast, icon, skeleton } from './ui.js';
import { VERSION } from './config.js';
import { autoEnhance } from './components/controls.js';
import { renderLogin, renderForcePin } from './views/auth.js';
import { renderOverview } from './views/overview.js';
import { renderBusinesses } from './views/businesses.js';
import { renderBusiness } from './views/business.js';
import { renderPricing } from './views/pricing.js';
import { renderAudit } from './views/audit.js';
import { renderSettings } from './views/settings.js';
import { renderOnboard } from './views/onboard.js';
import { renderAnalytics } from './views/analytics.js';
import { renderTerminal } from './views/terminal.js';

const root = document.getElementById('app');

const NAV = [
  ['#/overview', 'Overview', renderOverview, 'layout-dashboard'],
  ['#/analytics', 'Analytics', renderAnalytics, 'chart-column'],
  ['#/businesses', 'Businesses', renderBusinesses, 'store'],
  ['#/onboard', 'Onboard a client', renderOnboard, 'user-plus'],
  ['#/pricing', 'Pricing & rules', renderPricing, 'tag'],
  ['#/audit', 'Audit log', renderAudit, 'scroll-text'],
  ['#/terminal', 'Terminal', renderTerminal, 'terminal'],
  ['#/settings', 'Settings', renderSettings, 'settings'],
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

function initials() { const n = (state.admin.display_name || state.admin.email || '?').trim(); return n.slice(0, 2).toUpperCase(); }

function renderShell() {
  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" aria-label="Quick navigation">
        <div class="rail-top"><button class="burger" id="rail-burger" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="sb-drawer">${icon('menu', 28)}</button></div>
        <nav class="rail-nav">${NAV.map(([href, label, , ic]) => `<a class="rail-link" href="${href}" data-nav="${href}" aria-label="${esc(label)}">${icon(ic, 25)}<span class="tip">${esc(label)}</span></a>`).join('')}</nav>
      </aside>
      <aside class="nav-drawer" id="sb-drawer" aria-label="Main menu">
        <nav class="sb-nav">${NAV.map(([href, label, , ic]) => `<a class="sb-link" href="${href}" data-nav="${href}">${icon(ic, 25)}<span>${esc(label)}</span></a>`).join('')}</nav>
        <div class="drawer-foot"><img src="assets/logo.png" alt="" /><span class="ver">Devs ver${esc(VERSION)}</span></div>
      </aside>
      <div class="sb-backdrop hidden" id="sb-backdrop"></div>
      <div class="main-content">
        <header class="top-bar">
          <div class="top-left">
            <button class="burger menu-btn" id="btn-menu" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="sb-drawer">${icon('menu', 28)}</button>
            <div class="crumb"><span class="crumb-section" id="crumb-section"></span><span class="crumb-sep" aria-hidden="true">/</span><h2 id="crumb-title">Overview</h2></div>
          </div>
          <div class="top-right">
            <span class="test-chip" id="test-chip" hidden>${icon('flask-conical', 14)}Test</span>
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
  paintMode();
  paintThemeColor();
  window.addEventListener('hashchange', route);
  route();
}

function closeAccount() { $('#acct-menu')?.remove(); }
function toggleAccount() {
  if ($('#acct-menu')) return closeAccount();
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const m = document.createElement('div');
  m.className = 'menu'; m.id = 'acct-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="who"><b>${esc(state.admin.display_name || state.admin.email)}</b><small>${esc(state.admin.email)}</small></div>
    <div class="cap">Mode</div>
    <div class="seg" id="seg-mode"><button type="button" data-mode="test" class="${state.mode === 'test' ? 'on' : ''}" aria-label="Test mode">${icon('flask-conical', 18)}Test</button><button type="button" data-mode="live" class="${state.mode === 'live' ? 'on' : ''}" aria-label="Live mode">${icon('radio', 18)}Live</button></div>
    <div class="cap">Theme</div>
    <div class="seg" id="seg-theme"><button type="button" data-theme="light" class="${dark ? '' : 'on'}" aria-label="Light theme">${icon('sun', 18)}</button><button type="button" data-theme="dark" class="${dark ? 'on' : ''}" aria-label="Dark theme">${icon('moon', 18)}</button></div>
    <button type="button" id="m-out">${icon('log-out', 18)}<span>Sign out</span></button>`;
  document.body.appendChild(m);
  m.addEventListener('click', (e) => e.stopPropagation());
  m.querySelectorAll('#seg-mode button').forEach((b) => { b.onclick = () => { state.setMode(b.dataset.mode); paintMode(); closeAccount(); route(); }; });
  m.querySelectorAll('#seg-theme button').forEach((b) => {
    b.onclick = () => {
      document.documentElement.setAttribute('data-theme', b.dataset.theme);
      try { localStorage.setItem('dd-theme', b.dataset.theme); } catch (e) { /* ignore */ }
      paintThemeColor();
      closeAccount();
    };
  });
  m.querySelector('#m-out').onclick = async () => { await supabase.auth.signOut(); window.location.hash = ''; window.location.reload(); };
}

// colours the phone's browser bar to match the top bar
function paintThemeColor() {
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', document.documentElement.getAttribute('data-theme') === 'dark' ? '#16181d' : '#ffffff');
}

function paintMode() {
  const test = state.mode === 'test';
  const chip = $('#test-chip'); if (chip) chip.hidden = !test;
  const banner = $('#mode-banner');
  if (banner) {
    banner.className = `mode-banner ${state.mode}`;
    banner.textContent = test ? 'Test mode: test prices and test businesses. No real money.' : '';
  }
}

async function route() {
  const hash = window.location.hash || '#/overview';
  const view = $('#view');
  if (!view) return;
  const isBiz = hash.startsWith('#/business/');
  const entry = isBiz ? NAV.find((n) => n[0] === '#/businesses') : (NAV.find(([href]) => hash.startsWith(href)) || NAV[0]);
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === entry[0]));
  $('#crumb-section').textContent = isBiz ? 'Businesses' : '';
  $('#crumb-title').textContent = isBiz ? 'Business' : entry[1];
  view.scrollTop = 0;
  view.classList.remove('enter');
  view.innerHTML = skeleton();
  try {
    if (isBiz) { const [org, tab] = hash.slice('#/business/'.length).split('/'); await renderBusiness(view, decodeURIComponent(org), tab || ''); }
    else await entry[2](view, decodeURIComponent(hash.split('/')[2] || ''));
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="notice bad">${esc(e?.message || 'This page could not be loaded.')}</div>`;
  }
  // a light fade and 8px rise once the content is in (skipped for reduced-motion users by the CSS)
  void view.offsetWidth;
  view.classList.add('enter');
}

autoEnhance();
window.addEventListener('dd:signed-in', boot);
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') renderLogin(root); });
boot().catch((e) => { console.error(e); root.innerHTML = `<div class="splash">${esc(e?.message || 'Could not start.')}</div>`; });
