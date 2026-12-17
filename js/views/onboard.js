// Onboard a new client in four steps: pick the business, set the plan, take the first payment, go live.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { CONFIG } from '../config.js';
import { esc, toast, withBusy, fmtMoney, fmtDate, toInputDate, fromInputDate, quote, SOURCES } from '../ui.js';
import { renderChecklist, loadSteps } from './checklist.js';

const STEPS = ['Business', 'Plan', 'Payment', 'Go live'];
const wiz = { org: null, step: 0, plan: null };
const START = {
  trial: ['Free trial', 'They try it free. They pay later by Paystack from their Back Office.'],
  cash: ['Paid directly to us', 'Cash, bank or M-PESA to you. You record the receipt.'],
  complimentary: ['Complimentary', 'Free until a date you choose, no payment.'],
};

const stepBar = (n) => `<div class="steps">${STEPS.map((s, i) => `<span class="${i === n ? 'on' : i < n ? 'done' : ''}">${i + 1}. ${s}</span>`).join('')}</div>`;
const copyRow = (label, url) => `<label>${esc(label)}<div class="copy-row"><code>${esc(url)}</code><button type="button" class="btn small" data-copy="${esc(url)}">Copy</button></div></label>`;

export async function renderOnboard(root, orgFromHash = '') {
  if (!orgFromHash) { wiz.org = null; wiz.step = 0; wiz.plan = null; }
  else if (wiz.org !== orgFromHash) { wiz.org = orgFromHash; wiz.step = 1; wiz.plan = null; }
  if (!wiz.org) return pickBusiness(root);

  const [det, pr, pp, st] = await Promise.all([
    supabase.rpc('dev_business_detail', { p_org: wiz.org }),
    supabase.from('platform_pricing').select('*').eq('mode', state.mode).maybeSingle(),
    supabase.from('platform_pricing_periods').select('*').eq('mode', state.mode).eq('active', true).order('months'),
    supabase.from('platform_settings').select('*'),
  ]);
  if (det.error) throw new Error(det.error.message);
  const d = det.data;
  const ctx = { d, price: pr.data, periods: pp.data || [], settings: Object.fromEntries((st.data || []).map((s) => [s.key, s.value])) };
  if (d.subscription && wiz.step < 3 && !wiz.plan) wiz.step = 3;      // already has a plan: go straight to the checklist
  if (wiz.step === 1) return planStep(root, ctx);
  if (wiz.step === 2) return paymentStep(root, ctx);
  return goLive(root, ctx);
}

async function pickBusiness(root) {
  const { data, error } = await supabase.rpc('dev_list_businesses');
  if (error) throw new Error(error.message);
  const waiting = (data || []).filter((b) => !b.subscription);
  root.innerHTML = `${stepBar(0)}
    <div class="grid two">
      <section class="card"><h2>1. The client registers</h2>
        <p class="muted">The client creates their business account in the Back Office. Send them this link:</p>
        ${copyRow('Back Office sign-up', CONFIG.BACK_OFFICE_URL)}
        <p class="hint">When they have registered they appear on the right, waiting for a plan.</p></section>
      <section class="card"><h2>2. Choose the business</h2>
        ${waiting.length ? `<div class="pick">${waiting.map((b) => `<button type="button" data-org="${esc(b.organization_id)}"><b>${esc(b.name || 'Unnamed')}</b><small>${esc(b.owner_name || b.owner_email || '')} &middot; ${b.shops} shop${b.shops === 1 ? '' : 's'}</small></button>`).join('')}</div>`
          : '<div class="empty">No registered business is waiting for a plan.<br><small>Businesses that already have a plan are under Businesses.</small></div>'}
      </section></div>`;
  bindCopy(root);
  root.querySelectorAll('[data-org]').forEach((b) => { b.onclick = () => { window.location.hash = `#/onboard/${encodeURIComponent(b.dataset.org)}`; }; });
}

function planStep(root, { d, price, periods, settings }) {
  const ro = !state.canWrite();
  const name = d.shops[0]?.name || 'Business';
  const cur = price?.currency || CONFIG.DEFAULT_CURRENCY;
  const trialDays = Number(settings.default_trial_days ?? 14);
  const p0 = wiz.plan || { type: 'trial', devices: 1, months: periods[0]?.months || 1, discount: 0, own: '', trialDays, until: toInputDate(new Date(Date.now() + 90 * 86400e3)) };
  root.innerHTML = `${stepBar(1)}
    <p><a href="#/onboard">&larr; Choose another business</a></p>
    ${ro ? '<div class="notice warn">Your developer role is read-only.</div>' : ''}
    <section class="card"><h2>${esc(name)}: how do they start?</h2>
      <div class="pick" id="types">${Object.entries(START).map(([k, [t, h]]) => `<button type="button" data-type="${k}"><b>${esc(t)}</b><small>${esc(h)}</small></button>`).join('')}</div>
      <div class="row gap">
        <label class="grow">POS devices<input type="number" id="w-dev" min="1" max="500" value="${p0.devices}" /></label>
        <label class="grow">Billing period<select id="w-mon">${(periods.length ? periods : [{ months: 1, discount_percent: 0 }]).map((p) => `<option value="${p.months}">${p.months} month${p.months === 1 ? '' : 's'}${p.discount_percent ? ` (${p.discount_percent}% off)` : ''}</option>`).join('')}</select></label>
        <label class="grow">Client discount %<input type="number" id="w-disc" min="0" max="100" step="0.5" value="${p0.discount}" /></label>
        <label class="grow">Own price per device<input type="number" id="w-own" min="0" step="0.01" value="${esc(p0.own)}" placeholder="List price" /></label>
      </div>
      <div class="row gap">
        <label class="grow" id="l-trial">Trial days<input type="number" id="w-trial" min="1" max="365" value="${p0.trialDays}" /></label>
        <label class="grow" id="l-until">Free until<input type="date" id="w-until" value="${esc(p0.until)}" /></label>
      </div>
      <div class="calc" id="w-quote"></div>
      <p class="hint">${state.mode === 'test' ? 'TEST mode: this creates a test subscription.' : 'LIVE mode: this creates a real subscription.'}</p>
      <button class="btn primary" id="w-save" ${ro ? 'disabled' : ''}>Save plan and continue</button>
    </section>`;
  let type = p0.type;
  const $ = (s) => root.querySelector(s);
  $('#w-mon').value = String(p0.months);
  const paint = () => {
    root.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('on', b.dataset.type === type));
    $('#l-trial').style.display = type === 'trial' ? '' : 'none';
    $('#l-until').style.display = type === 'complimentary' ? '' : 'none';
    const months = Number($('#w-mon').value);
    const own = $('#w-own').value;
    const q = quote({ pricePerDevice: own !== '' ? Number(own) : price?.price_per_device_month, devices: Number($('#w-dev').value), months,
      periodDiscount: periods.find((p) => p.months === months)?.discount_percent || 0, clientDiscount: Number($('#w-disc').value) });
    wiz.quoteTotal = q ? Number(q.total.toFixed(2)) : null;
    $('#w-quote').innerHTML = type === 'complimentary' ? 'No payment. Free until the date above.'
      : q ? `Price for ${months} month${months === 1 ? '' : 's'}: <b>${fmtMoney(q.total, cur)}</b>` : `<span class="muted">Set the ${esc(state.mode)} price in Pricing &amp; rules to see the price.</span>`;
  };
  root.querySelectorAll('[data-type]').forEach((b) => { b.onclick = () => { type = b.dataset.type; paint(); }; });
  root.querySelector('section').addEventListener('input', paint);
  paint();
  $('#w-save').onclick = (e) => withBusy(e.target, 'Saving...', async () => {
    const devices = Number($('#w-dev').value), months = Number($('#w-mon').value);
    if (!(devices >= 1)) throw new Error('Devices must be at least 1.');
    const own = $('#w-own').value;
    const base = { mode: state.mode, devices_allowed: devices, period_months: months, discount_percent: Number($('#w-disc').value || 0), price_per_device_month: own === '' ? null : Number(own) };
    let payload;
    if (type === 'trial') {
      const days = Number($('#w-trial').value);
      if (!(days >= 1)) throw new Error('Enter the number of trial days.');
      payload = { ...base, status: 'trial', source: 'paystack', trial_ends_at: new Date(Date.now() + days * 86400e3).toISOString() };
    } else if (type === 'cash') {
      payload = { ...base, status: 'trial', source: 'cash', trial_ends_at: new Date(Date.now() + 86400e3).toISOString() };   // becomes active when the payment is recorded
    } else {
      if (!$('#w-until').value) throw new Error('Choose the date they are free until.');
      payload = { ...base, status: 'active', source: 'complimentary', current_period_start: new Date().toISOString(), current_period_end: fromInputDate($('#w-until').value) };
    }
    const { error } = await supabase.rpc('dev_save_subscription', { p_org: wiz.org, p: payload });
    if (error) throw new Error(error.message);
    wiz.plan = { type, devices, months, discount: base.discount_percent, own, trialDays: Number($('#w-trial').value), until: $('#w-until').value };
    wiz.step = type === 'cash' ? 2 : 3;
    toast('Plan saved.');
    renderOnboard(root, wiz.org);
  });
}

function paymentStep(root, { d, price }) {
  const sub = d.subscription;
  const cur = price?.currency || CONFIG.DEFAULT_CURRENCY;
  root.innerHTML = `${stepBar(2)}
    <section class="card"><h2>Record the first payment</h2>
      <div class="notice warn">Until you record the payment this business only has a 1-day trial.</div>
      <div class="row gap">
        <label class="grow">Amount received (${esc(cur)})<input type="number" id="p-amt" min="0" step="0.01" value="${wiz.quoteTotal ?? ''}" /></label>
        <label class="grow">Months paid for<input type="number" id="p-mon" min="1" max="60" value="${sub?.period_months || 1}" /></label>
      </div>
      <label>Receipt or reference number<input type="text" id="p-ref" placeholder="Your receipt number or the M-PESA code" /></label>
      <label>Note<input type="text" id="p-note" placeholder="Optional" /></label>
      <div class="row gap"><button class="btn primary" id="p-save">Record payment</button><button class="btn" id="p-skip">Skip for now</button></div>
    </section>`;
  root.querySelector('#p-skip').onclick = () => { wiz.step = 3; renderOnboard(root, wiz.org); };
  root.querySelector('#p-save').onclick = (e) => withBusy(e.target, 'Recording...', async () => {
    const { data, error } = await supabase.rpc('dev_record_payment', { p_org: wiz.org, p: {
      amount: root.querySelector('#p-amt').value, period_months: root.querySelector('#p-mon').value,
      reference: root.querySelector('#p-ref').value, note: root.querySelector('#p-note').value, currency: cur } });
    if (error) throw new Error(error.message);
    toast(`Payment recorded. Paid until ${fmtDate(data.period_to)}.`);
    wiz.step = 3; renderOnboard(root, wiz.org);
  });
}

async function goLive(root, { d }) {
  const steps = await loadSteps(wiz.org);
  const name = d.shops[0]?.name || 'Business';
  root.innerHTML = `${stepBar(3)}
    <div class="row between"><h2>${esc(name)}</h2><a class="btn" href="#/business/${encodeURIComponent(wiz.org)}">Open business</a></div>
    <div class="grid two">
      <section class="card" id="cl"></section>
      <section class="card"><h2>What the client does</h2>
        <ol>
          <li>Signs in to the Back Office, adds their shop details, staff and products.</li>
          <li>Opens the POS on each phone and signs in with the <b>admin email and password</b>.</li>
          <li>Installs it on the home screen so it works offline.</li>
        </ol>
        ${copyRow('Back Office', CONFIG.BACK_OFFICE_URL)}
        ${copyRow('POS app', CONFIG.POS_URL)}
        <p class="hint">Each device takes one seat. A device over the limit signs the one used longest ago out. It needs the admin email and password to sign in again.</p>
      </section></div>
    <p><a href="#/onboard">Onboard another client</a></p>`;
  bindCopy(root);
  renderChecklist(root.querySelector('#cl'), d, steps, wiz.org, () => renderChecklist(root.querySelector('#cl'), d, steps, wiz.org));
}

function bindCopy(root) {
  root.querySelectorAll('[data-copy]').forEach((b) => {
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copied.'); } catch (e) { toast('Select the text and copy it.', 'bad'); }
    };
  });
}
