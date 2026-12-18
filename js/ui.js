// Small helpers shared by every screen.
import { icon } from './icons.js';
export { icon };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
export const fmtMoney = (n, cur = 'KES') => (n == null || n === '' ? '-' : `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`);
export const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const fromInputDate = (v, endOfDay = true) => (v ? new Date(`${v}T${endOfDay ? '23:59:59' : '00:00:00'}+03:00`).toISOString() : null);

const STATES = {
  none: ['Not set up', 'muted'], trial: ['Trial', 'info'], active: ['Active', 'ok'], grace: ['Grace period', 'warn'],
  read_only: ['Expired', 'bad'], suspended: ['Suspended', 'bad'], cancelled: ['Cancelled', 'muted'],
};
export const stateBadge = (state) => { const [t, c] = STATES[state] || [state || '-', 'muted']; return `<span class="badge ${c}">${esc(t)}</span>`; };
export const SOURCES = { paystack: 'Paystack', cash: 'Cash / direct', complimentary: 'Complimentary' };

export function toast(message, kind = 'ok') {
  let host = $('#toasts');
  if (!host) { host = document.createElement('div'); host.id = 'toasts'; document.body.appendChild(host); }
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = message;
  host.appendChild(t);
  setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3000);
}

export function confirmDialog(message, { title = 'Are you sure?', okLabel = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'backdrop';
    wrap.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(message)}</p>
      <div class="dialog-actions"><button class="btn" data-x="no">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-x="yes">${esc(okLabel)}</button></div></div>`;
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.addEventListener('click', (e) => { const x = e.target.dataset?.x; if (x) done(x === 'yes'); else if (e.target === wrap) done(false); });
    document.body.appendChild(wrap);
    wrap.querySelector('[data-x="yes"]').focus();
  });
}

// runs an async action on a button: disabled + "Saving..." while it works, errors shown as a toast
export async function withBusy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = label;
  try { return await fn(); }
  catch (e) { toast(e?.message || 'Something went wrong.', 'bad'); return undefined; }
  finally { btn.disabled = false; btn.textContent = old; }
}

// price for a number of devices and months: list price, minus the period discount, minus the client's own discount
export function quote({ pricePerDevice, devices, months, periodDiscount = 0, clientDiscount = 0 }) {
  if (pricePerDevice == null || pricePerDevice === '' || !(devices > 0) || !(months > 0)) return null;
  const base = Number(pricePerDevice) * devices * months;
  const afterPeriod = base * (1 - Number(periodDiscount || 0) / 100);
  const total = afterPeriod * (1 - Number(clientDiscount || 0) / 100);
  return { base, afterPeriod, total, periodDiscount: Number(periodDiscount || 0), clientDiscount: Number(clientDiscount || 0) };
}

// Hold-to-confirm button: the button fills while it is held and the action runs when it is full.
// Releasing early cancels. Used for saving and deleting, so nothing important happens on a stray tap.
export function holdLabel(ic, text) { return `${icon(ic, 18)}<span>${esc(text)}</span>`; }
export function onHold(btn, fn, { ms = 900 } = {}) {
  if (!btn) return;
  let timer = null, busy = false;
  btn.classList.add('hold');
  btn.style.setProperty('--hold-ms', `${ms}ms`);
  const start = () => {
    if (busy || btn.disabled || timer) return;
    btn.classList.add('holding');
    timer = setTimeout(async () => {
      timer = null; busy = true;
      btn.classList.remove('holding'); btn.classList.add('busy'); btn.disabled = true;
      try { await fn(); } catch (e) { toast(e?.message || 'Something went wrong.', 'bad'); }
      finally { busy = false; btn.disabled = false; btn.classList.remove('busy'); }
    }, ms);
  };
  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; btn.classList.remove('holding'); } };
  btn.addEventListener('pointerdown', (e) => { if (e.button > 0) return; start(); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, cancel));
  btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } });
  btn.addEventListener('keyup', cancel);
  btn.addEventListener('blur', cancel);
  btn.addEventListener('click', (e) => e.preventDefault());
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
export const copyText = async (text) => { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch (e) { toast('Could not copy.', 'bad'); } };
