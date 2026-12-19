// Command palette (Ctrl/Cmd+K or /), keyboard shortcuts and the "?" help overlay.
// Type part of a business name to jump to it, or a verb ("grant", "pay") to open that action for a business.
import { esc, icon, stateBadge, fmtMoney } from './ui.js';
import { getBusinesses, startDetailIndex, detailIndex } from './data.js';

let cfg = { nav: [], actions: [] };
let pal = null;       // the open palette, if any
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
export const modKey = isMac ? '⌘' : 'Ctrl';

const enc = encodeURIComponent;
const GO = { o: '#/overview', a: '#/analytics', b: '#/businesses', n: '#/onboard', p: '#/pricing', l: '#/audit', t: '#/terminal', s: '#/settings' };
const SHORTCUTS = [
  [`${modKey} K  or  /`, 'Search and commands'],
  ['G then O', 'Overview'], ['G then B', 'Businesses'], ['G then A', 'Analytics'], ['G then P', 'Pricing & rules'],
  ['G then L', 'Audit log'], ['G then T', 'Terminal'], ['G then S', 'Settings'],
  ['N', 'Onboard a client'], ['?', 'This list'], ['Esc', 'Close a menu or dialog'],
];

export function initPalette(config) {
  cfg = config;
  let gAt = 0;
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return pal ? closePalette() : openPalette(); }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || pal || document.querySelector('.backdrop')) return;
    const k = e.key.toLowerCase();
    if (e.key === '/') { e.preventDefault(); openPalette(); }
    else if (e.key === '?') { e.preventDefault(); showShortcuts(); }
    else if (gAt && Date.now() - gAt < 1200 && GO[k]) { e.preventDefault(); gAt = 0; window.location.hash = GO[k]; }
    else if (k === 'g') gAt = Date.now();
    else if (k === 'n') { e.preventDefault(); window.location.hash = GO.n; }
  });
}

export function showShortcuts() {
  const wrap = document.createElement('div');
  wrap.className = 'backdrop';
  wrap.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"><h3>Keyboard shortcuts</h3>
    <div>${SHORTCUTS.map(([k, t]) => `<div class="kv"><span>${esc(t)}</span><span>${k.split(/(\s+then\s+|\s+or\s+)/).map((x) => (/^\s+(then|or)\s+$/.test(x) ? ` ${x.trim()} ` : `<kbd>${esc(x.trim())}</kbd>`)).join('')}</span></div>`).join('')}</div>
    <div class="dialog-actions"><button class="btn primary" type="button">Close</button></div></div>`;
  const done = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(); } };
  wrap.onclick = (e) => { if (e.target === wrap || e.target.closest('.btn')) done(); };
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(wrap);
  wrap.querySelector('.btn').focus();
}

// ---- items ----
function baseItems() {
  const pages = cfg.nav.map(([href, label, , ic, group]) => ({ group: 'Pages', label, sub: group, icon: ic, kw: `${label} ${group} page go`, run: () => { window.location.hash = href; } }));
  const acts = cfg.actions.map((a) => ({ group: 'Actions', label: a.label, sub: a.sub || '', icon: a.icon, kw: `${a.label} ${a.kw || ''}`, run: a.run }));
  return [...acts, ...pages];
}
function bizItems(list) {
  const out = [];
  list.forEach((b) => {
    const id = enc(b.organization_id), name = b.name || 'Unnamed', who = b.owner_email || b.owner_name || '';
    const kw = `${name} ${who} ${b.state?.state || ''}`;
    out.push({ group: 'Businesses', label: name, sub: who, icon: 'store', kw, badge: b.state?.state || 'none', run: () => { window.location.hash = `#/business/${id}`; } });
    out.push({ group: 'Business actions', label: `Record payment: ${name}`, sub: 'Payments', icon: 'banknote', kw: `${kw} record payment pay money receipt`, run: () => { window.location.hash = `#/business/${id}/payments`; } });
    out.push({ group: 'Business actions', label: `Add free days: ${name}`, sub: 'Subscription', icon: 'gift', kw: `${kw} grant free days add trial extend`, run: () => { window.location.hash = `#/business/${id}/subscription`; } });
  });
  return out;
}
// receipts and device names, found by looking inside each business once the person starts typing
function indexItems() {
  return detailIndex().items.map((x) => (x.kind === 'receipt'
    ? { group: 'Receipts', label: x.text, sub: `${x.name || ''}${x.amount != null ? ` · ${fmtMoney(x.amount, x.currency)}` : ''}${x.status ? ` · ${x.status}` : ''}`, icon: 'receipt', kw: `${x.name} receipt payment reference`, run: () => { window.location.hash = `#/business/${enc(x.org)}/payments`; } }
    : { group: 'Devices', label: x.text, sub: `${x.name || ''}${x.out ? ' · signed out' : ''}`, icon: 'smartphone', kw: `${x.name} device pos phone`, run: () => { window.location.hash = `#/business/${enc(x.org)}/devices`; } }));
}
const ORDER = { Actions: 0, Pages: 1, Businesses: 2, 'Business actions': 3, Receipts: 4, Devices: 5 };
const filter = (items, q) => {
  const toks = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!toks.length) return items.filter((i) => i.group === 'Actions' || i.group === 'Pages');
  return items.map((i) => {
    const hay = `${i.label} ${i.kw}`.toLowerCase();
    if (!toks.every((t) => hay.includes(t))) return null;
    const l = i.label.toLowerCase();
    return { i, s: (ORDER[i.group] ?? 9) * 10 + (l.startsWith(toks[0]) ? 0 : l.includes(toks[0]) ? 1 : 2) };
  }).filter(Boolean).sort((a, b) => a.s - b.s).map((x) => x.i);
};

export function closePalette() { if (pal) { pal.el.remove(); document.removeEventListener('keydown', pal.onKey, true); pal = null; } }

export function openPalette(prefill = '') {
  if (pal) return;
  const el = document.createElement('div');
  el.className = 'palette-bd';
  el.innerHTML = `<div class="palette" role="dialog" aria-modal="true" aria-label="Search and commands">
    <div class="pal-in">${icon('search', 20)}<input type="text" id="pal-q" placeholder="Search businesses, receipts, devices, pages" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="pal-list" /></div>
    <div class="pal-list" id="pal-list" role="listbox"></div>
    <div class="pal-note" id="pal-note" hidden></div>
    <div class="pal-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>Esc</kbd> close</span></div></div>`;
  document.body.appendChild(el);
  const input = el.querySelector('#pal-q'), listEl = el.querySelector('#pal-list');
  let items = baseItems(), shown = [], active = 0, loaded = false, bizList = [];
  const render = () => {
    const note = el.querySelector('#pal-note'), ix = detailIndex();
    note.hidden = !(ix.started && ix.done < ix.total);
    note.textContent = `Searching receipts and devices... ${ix.done} of ${ix.total} businesses`;
    shown = filter([...items, ...(input.value.trim().length >= 3 ? indexItems() : [])], input.value).slice(0, 40);
    if (active >= shown.length) active = Math.max(0, shown.length - 1);
    let last = '';
    listEl.innerHTML = shown.length ? shown.map((it, i) => {
      const cap = it.group !== last ? `<div class="pal-cap">${esc(it.group)}</div>` : ''; last = it.group;
      return `${cap}<button type="button" class="pal-item" role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === active}">${icon(it.icon || 'search', 18)}
        <span class="pi-main">${esc(it.label)}${it.sub ? ` <small>${esc(it.sub)}</small>` : ''}</span>${it.badge ? stateBadge(it.badge) : ''}</button>`;
    }).join('') : `<div class="empty-state" style="padding:var(--sp-6)"><span class="es-ic">${icon('search', 22)}</span><b>${loaded ? 'Nothing matches' : 'Searching...'}</b><p>${loaded ? 'Try part of a business name, an email or a page.' : 'Loading businesses.'}</p></div>`;
    input.setAttribute('aria-activedescendant', shown.length ? `pal-${active}` : '');
    listEl.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  };
  const run = (i) => { const it = shown[i]; if (!it) return; closePalette(); it.run(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closePalette(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(shown.length - 1, active + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(active); }
  };
  document.addEventListener('keydown', onKey, true);
  pal = { el, onKey };
  input.value = prefill;
  input.oninput = () => {
    active = 0;
    if (input.value.trim().length >= 3 && loaded && !detailIndex().started) startDetailIndex(bizList, () => { if (pal) render(); });
    render();
  };
  listEl.onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) run(Number(b.dataset.i)); };
  listEl.onmousemove = (e) => { const b = e.target.closest('[data-i]'); if (b && Number(b.dataset.i) !== active) { active = Number(b.dataset.i); listEl.querySelectorAll('.pal-item').forEach((x) => x.setAttribute('aria-selected', String(x === b))); } };
  el.onmousedown = (e) => { if (e.target === el) closePalette(); };
  render(); input.focus();
  getBusinesses().then((list) => { if (!pal) return; items = [...baseItems(), ...bizItems(list)]; bizList = list; loaded = true; if (input.value.trim().length >= 3 && !detailIndex().started) startDetailIndex(bizList, () => { if (pal) render(); }); render(); }).catch(() => { loaded = true; render(); });
}
