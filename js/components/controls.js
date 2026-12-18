// Our own drop-down, calendar and date-range controls, so phones never show the browser's own pickers.
// autoEnhance() upgrades every <select> and <input type="date"> that appears on the page.
import { icon } from '../icons.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const nice = (s) => (s ? parse(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

// ---- one popup at a time, placed under its button (or above when there is no room) ----
let openPop = null;
function closePop() { if (openPop) { openPop.pop.hidden = true; openPop.btn.setAttribute('aria-expanded', 'false'); openPop.off?.(); openPop = null; } }
function placePop(btn, pop, minW = 200) {
  const r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.min(Math.max(r.width, minW), vw - 16);
  const left = Math.max(8, Math.min(r.left, vw - w - 8));
  const below = vh - r.bottom - 8, above = r.top - 8, up = below < 240 && above > below;
  Object.assign(pop.style, { position: 'fixed', left: `${left}px`, width: `${w}px`, maxHeight: `${Math.max(140, Math.min(380, up ? above : below))}px`,
    top: up ? 'auto' : `${r.bottom + 4}px`, bottom: up ? `${vh - r.top + 4}px` : 'auto' });
}
function showPop(btn, pop, minW, onClose) {
  if (openPop?.pop === pop) return closePop();
  closePop();
  pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); placePop(btn, pop, minW);
  const move = (e) => { if (!pop.contains(e.target)) placePop(btn, pop, minW); };
  window.addEventListener('scroll', move, true); window.addEventListener('resize', move);
  openPop = { pop, btn, off: () => { window.removeEventListener('scroll', move, true); window.removeEventListener('resize', move); onClose?.(); } };
}
document.addEventListener('mousedown', (e) => { if (openPop && !openPop.pop.contains(e.target) && !openPop.btn.contains(e.target)) closePop(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });

// ---- drop-down ----
const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
export function enhanceSelect(sel) {
  if (sel.dataset.enh) return;
  sel.dataset.enh = '1'; sel.classList.add('fs-native'); sel.tabIndex = -1;
  const wrap = document.createElement('div');
  wrap.className = 'fs';
  wrap.innerHTML = `<button type="button" class="field" aria-haspopup="listbox" aria-expanded="false"><span class="field-text"></span>${icon('chevron-down', 18)}</button><div class="pop list" role="listbox" hidden></div>`;
  sel.after(wrap);
  const btn = wrap.querySelector('.field'), text = wrap.querySelector('.field-text'), pop = wrap.querySelector('.pop');
  const sync = () => {
    const o = sel.options[sel.selectedIndex];
    text.textContent = o ? o.textContent : '';
    text.classList.toggle('ph', !o || o.value === '' && !!o.textContent);
    btn.disabled = sel.disabled;
    pop.innerHTML = [...sel.options].map((x, i) => `<button type="button" role="option" class="item" data-i="${i}" aria-selected="${i === sel.selectedIndex}" ${x.disabled ? 'disabled' : ''}>${esc(x.textContent)}</button>`).join('');
  };
  Object.defineProperty(sel, 'value', { get() { return valueDesc.get.call(sel); }, set(v) { valueDesc.set.call(sel, v); sync(); }, configurable: true });
  new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, characterData: true });
  sync();
  btn.onclick = () => showPop(btn, pop, 180, () => {});
  pop.onclick = (e) => {
    const it = e.target.closest('.item'); if (!it) return;
    valueDesc.set.call(sel, sel.options[Number(it.dataset.i)].value);
    sync(); closePop(); btn.focus();
    sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  pop.addEventListener('mouseenter', () => pop.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }), { once: true });
}

// ---- calendar grid ----
function calendar(host, { selected = () => [], onPick, min, max }) {
  let view = parse(selected()[0]) || new Date();
  view = new Date(view.getFullYear(), view.getMonth(), 1);
  const paint = () => {
    const first = (view.getDay() + 6) % 7;                       // week starts on Monday
    const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    const sel = selected().filter(Boolean);
    const [a, b] = [sel[0], sel[1] || sel[0]];
    const today = ymd(new Date());
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<span></span>';
    for (let d = 1; d <= days; d++) {
      const key = ymd(new Date(view.getFullYear(), view.getMonth(), d));
      const inR = a && key >= a && key <= (b || a);
      const dis = (min && key < min) || (max && key > max);
      cells += `<button type="button" class="day${inR ? ' in' : ''}${key === a || key === b ? ' end' : ''}${key === today ? ' today' : ''}" data-d="${key}" ${dis ? 'disabled' : ''}>${d}</button>`;
    }
    host.innerHTML = `<div class="cal-head"><button type="button" class="ic-btn" data-nav="-1" aria-label="Previous month">${icon('chevron-left', 18)}</button>
      <b>${MONTHS[view.getMonth()]} ${view.getFullYear()}</b><button type="button" class="ic-btn" data-nav="1" aria-label="Next month">${icon('chevron-right', 18)}</button></div>
      <div class="cal-dow"><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span></div><div class="cal-grid">${cells}</div>`;
  };
  host.onclick = (e) => {
    const n = e.target.closest('[data-nav]'); if (n) { view = new Date(view.getFullYear(), view.getMonth() + Number(n.dataset.nav), 1); paint(); return; }
    const d = e.target.closest('[data-d]'); if (d) onPick(d.dataset.d);
  };
  paint();
  return { paint, goto(s) { const x = parse(s); if (x) { view = new Date(x.getFullYear(), x.getMonth(), 1); paint(); } } };
}

// ---- single date (replaces <input type="date">) ----
const dateDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
export function enhanceDate(inp) {
  if (inp.dataset.enh) return;
  inp.dataset.enh = '1'; inp.classList.add('fs-native'); inp.tabIndex = -1;
  const wrap = document.createElement('div');
  wrap.className = 'fs';
  wrap.innerHTML = `<button type="button" class="field" aria-haspopup="dialog" aria-expanded="false">${icon('calendar', 18)}<span class="field-text"></span></button>
    <div class="pop cal" hidden><div class="cal-body"></div><div class="cal-foot"><button type="button" class="link" data-x="today">Today</button><button type="button" class="link" data-x="clear">Clear</button></div></div>`;
  inp.after(wrap);
  const btn = wrap.querySelector('.field'), text = wrap.querySelector('.field-text'), pop = wrap.querySelector('.pop');
  const sync = () => { const v = dateDesc.get.call(inp); text.textContent = v ? nice(v) : (inp.placeholder || 'Pick a date'); text.classList.toggle('ph', !v); btn.disabled = inp.disabled; };
  Object.defineProperty(inp, 'value', { get() { return dateDesc.get.call(inp); }, set(v) { dateDesc.set.call(inp, v); sync(); cal.paint(); }, configurable: true });
  const set = (v) => { dateDesc.set.call(inp, v); sync(); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
  const cal = calendar(pop.querySelector('.cal-body'), { selected: () => [dateDesc.get.call(inp)], onPick: (d) => { set(d); closePop(); } });
  pop.querySelector('.cal-foot').onclick = (e) => { const x = e.target.dataset.x; if (x === 'today') { set(ymd(new Date())); closePop(); } if (x === 'clear') { set(''); closePop(); } };
  new MutationObserver(sync).observe(inp, { attributes: true, attributeFilter: ['disabled'] });
  btn.onclick = () => { cal.goto(dateDesc.get.call(inp) || ymd(new Date())); showPop(btn, pop, 290); };
  sync();
}

// ---- date range filter: presets + calendar ----
export function mountDateRange(host, { value = null, onChange, label = 'Any date' } = {}) {
  let cur = value;            // { from, to } or null
  let pick = null;            // first click of a new range
  host.classList.add('fs');
  host.innerHTML = `<button type="button" class="field" aria-haspopup="dialog" aria-expanded="false">${icon('calendar', 18)}<span class="field-text"></span></button>
    <div class="pop range" hidden><div class="presets"></div><div class="cal-body"></div></div>`;
  const btn = host.querySelector('.field'), text = host.querySelector('.field-text'), pop = host.querySelector('.pop');
  const today = new Date();
  const ago = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return ymd(d); };
  const PRESETS = [['Any date', () => null], ['Today', () => ({ from: ymd(today), to: ymd(today) })], ['Last 7 days', () => ({ from: ago(6), to: ymd(today) })],
    ['Last 30 days', () => ({ from: ago(29), to: ymd(today) })], ['This month', () => ({ from: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), to: ymd(today) })]];
  const sync = () => { text.textContent = !cur ? label : cur.from === cur.to ? nice(cur.from) : `${nice(cur.from)} - ${nice(cur.to)}`; text.classList.toggle('ph', !cur); };
  const apply = (v) => { cur = v; pick = null; sync(); cal.paint(); paintPresets(); onChange?.(cur); };
  const paintPresets = () => {
    pop.querySelector('.presets').innerHTML = PRESETS.map(([t, f], i) => {
      const v = f(); const on = (!v && !cur) || (v && cur && v.from === cur.from && v.to === cur.to);
      return `<button type="button" class="item${on ? ' on' : ''}" data-p="${i}">${esc(t)}</button>`;
    }).join('');
  };
  const cal = calendar(pop.querySelector('.cal-body'), {
    selected: () => (pick ? [pick] : cur ? [cur.from, cur.to] : []),
    onPick: (d) => {
      if (!pick) { pick = d; cal.paint(); return; }
      const [from, to] = pick <= d ? [pick, d] : [d, pick];
      apply({ from, to }); closePop();
    },
  });
  pop.querySelector('.presets').onclick = (e) => { const p = e.target.closest('[data-p]'); if (!p) return; apply(PRESETS[Number(p.dataset.p)][1]()); closePop(); };
  btn.onclick = () => { paintPresets(); if (cur) cal.goto(cur.from); showPop(btn, pop, 330); };
  sync();
  return { get: () => cur, set: (v) => { cur = v; sync(); } };
}

// ---- upgrade everything on the page ----
export function autoEnhance() {
  const run = () => {
    document.querySelectorAll('select:not([data-enh])').forEach(enhanceSelect);
    document.querySelectorAll('input[type=date]:not([data-enh])').forEach(enhanceDate);
  };
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; run(); }); }).observe(document.body, { childList: true, subtree: true });
  run();
}
