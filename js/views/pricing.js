// Prices (test and live are separate), discounts for longer periods, and the rules every business follows.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { CONFIG } from '../config.js';
import { esc, toast, onHold, holdLabel, icon, fmtMoney, quote, emailMonthly } from '../ui.js';
import { fx, show, hasRate } from '../fx.js';

const RULES = [
  ['grace_days', 'Grace days', '', 0, 90],
  ['default_trial_days', 'Trial days', '', 1, 365],
  ['offline_seat_hours', 'Max offline hours', '', 1, 720],
];

export async function renderPricing(root) {
  const mode = state.mode;
  const [pr, pp, st] = await Promise.all([
    supabase.from('platform_pricing').select('*').eq('mode', mode).maybeSingle(),
    supabase.from('platform_pricing_periods').select('*').eq('mode', mode).order('months'),
    supabase.from('platform_settings').select('*'),
  ]);
  for (const r of [pr, pp, st]) if (r.error) throw new Error(r.error.message);
  const price = pr.data || { mode, price_per_device_month: null, currency: CONFIG.DEFAULT_CURRENCY };
  let periods = pp.data || [];
  const settings = Object.fromEntries((st.data || []).map((s) => [s.key, s.value]));
  const ro = !state.canWrite();
  const dis = ro ? 'disabled' : '';

  root.innerHTML = `
    ${ro ? `<div class="notice warn status-line">${icon('eye', 18)}<span>Read only</span></div>` : ''}
    <div class="grid two">
      <section class="card">
        <h2>Price per device <span class="badge ${mode === 'test' ? 'warn' : 'ok'}">${mode.toUpperCase()}</span></h2>
        <div class="row gap">
          <label class="grow">Per device, per month (${esc(fx.base)})<input type="number" min="0" step="0.01" id="ppd" value="${price.price_per_device_month ?? ''}" placeholder="Not set" ${dis} /></label>
          <label style="width:110px">Currency<input type="text" id="cur" maxlength="3" value="${esc(fx.base)}" disabled title="Prices are always saved in the base currency" /></label>
        </div>
        <p class="muted" id="conv" style="margin:0 0 12px"></p>
        <button class="btn" id="save-price" ${dis}>${holdLabel('save', 'Hold to save')}</button>
      </section>
      <section class="card">
        <h2>Email add-on <span class="badge ${mode === 'test' ? 'warn' : 'ok'}">${mode.toUpperCase()}</span></h2>
        <label>Per business, per month (${esc(fx.base)})<input type="number" min="0" step="0.01" id="email-price" value="${price.email_addon_price_month ?? ''}" placeholder="Free" ${dis} /></label>
        <p class="muted" id="email-conv" style="margin:0 0 12px"></p>
        <p class="hint" style="margin:0 0 12px">Added to every business that has email switched on. A business can have its own email price on its Subscription tab. Leave empty to include email free.</p>
        <button class="btn" id="save-email-price" ${dis}>${holdLabel('save', 'Hold to save')}</button>
      </section>
      <section class="card">
        <h2>Rules</h2>
        ${RULES.map(([k, label, hint, min, max]) => `<label>${esc(label)}<input type="number" data-rule="${k}" min="${min}" max="${max}" value="${esc(settings[k] ?? '')}" ${dis} /></label>`).join('')}
        <label class="check"><input type="checkbox" id="ro-after" ${settings.read_only_after_grace === false ? '' : 'checked'} ${dis} /> Pause sales after grace</label>
        <button class="btn" id="save-rules" ${dis}>${holdLabel('save', 'Hold to save')}</button>
      </section>
    </div>
    <section class="card">
      <h2>Longer period discounts <span class="badge ${mode === 'test' ? 'warn' : 'ok'}">${mode.toUpperCase()}</span></h2>
      <table class="stack"><thead><tr><th>Months</th><th>Discount %</th><th>On</th><th>1 device</th><th></th></tr></thead><tbody id="period-rows"></tbody></table>
      <div class="row gap" style="margin:12px 0"><div class="grow"><input type="number" id="new-months" min="1" max="60" placeholder="Months" ${dis} /></div><button class="btn" id="add-period" ${dis}>${icon('plus', 16)}Add</button></div>
      <button class="btn" id="save-periods" ${dis}>${holdLabel('save', 'Hold to save')}</button>
    </section>
    <section class="card">
      <h2>Calculator</h2>
      <div class="row gap"><label class="grow">Devices<input type="number" id="c-dev" min="1" value="2" /></label><label class="grow">Months<select id="c-mon"></select></label>
        <label class="grow">Client discount %<input type="number" id="c-disc" min="0" max="100" value="0" /></label></div>
      <label class="check"><input type="checkbox" id="c-email" checked /> Email add-on</label>
      <div id="c-out" class="calc"></div>
    </section>`;

  const $ = (s) => root.querySelector(s);
  const cur = () => fx.base;                    // prices are always saved in the base currency
  // The same amount in the other currencies people see: their own, TZS for Tanzania, USD for Paystack
  const others = () => [...new Set([fx.mine, 'TZS', 'USD'])].filter((c) => c !== fx.base && hasRate(c));
  const alt = (n) => others().map((c) => show(n, fx.base, c)).join(' &middot; ');
  const ppd = () => ($('#ppd').value === '' ? null : Number($('#ppd').value));
  const emailList = () => ($('#email-price').value === '' ? null : Number($('#email-price').value));

  function paintPeriods() {
    $('#period-rows').innerHTML = periods.map((p, i) => {
      const q = quote({ pricePerDevice: ppd(), devices: 1, months: p.months, periodDiscount: p.discount_percent });
      return `<tr><td data-l="Months">${p.months}</td><td data-l="Discount %"><input type="number" min="0" max="100" step="0.5" data-i="${i}" data-f="discount_percent" value="${p.discount_percent}" ${dis} style="width:90px;margin:0" /></td>
        <td data-l="On"><input type="checkbox" data-i="${i}" data-f="active" ${p.active ? 'checked' : ''} ${dis} /></td>
        <td data-l="1 device">${q ? `${fmtMoney(q.total, cur())}<small class="muted"><br>${alt(q.total)}</small>` : '-'}</td><td data-l="">${ro ? '' : `<button class="btn small" data-del="${i}" aria-label="Remove">${icon('trash-2', 16)}</button>`}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="empty">No periods.</td></tr>';
    $('#c-mon').innerHTML = periods.filter((p) => p.active).map((p) => `<option value="${p.months}">${p.months} month${p.months === 1 ? '' : 's'}</option>`).join('');
    calc();
  }
  function calc() {
    const months = Number($('#c-mon').value || 1);
    const p = periods.find((x) => x.months === months);
    const q = quote({ pricePerDevice: ppd(), devices: Number($('#c-dev').value), months, periodDiscount: p?.discount_percent || 0, clientDiscount: Number($('#c-disc').value),
      addonMonthly: $('#c-email').checked ? emailMonthly({ list: emailList() }) : 0 });
    $('#c-out').innerHTML = q ? `${fmtMoney(q.base, cur())} &minus; ${q.periodDiscount}% = <b>${fmtMoney(q.total, cur())}</b><div class="muted" style="margin-top:6px">${alt(q.total)}</div>`
      : '<span class="muted">Set the price first.</span>';
  }
  const paintConv = () => {
    const v = ppd(); $('#conv').innerHTML = v == null || !others().length ? '' : `Per device, per month: ${alt(v)}`;
    const e = emailList(); $('#email-conv').innerHTML = e == null || !others().length ? '' : `Email, per month: ${alt(e)}`;
  };
  paintPeriods(); paintConv();
  $('#ppd').addEventListener('input', paintConv);
  $('#email-price').addEventListener('input', paintConv);
  ['#ppd', '#c-dev', '#c-mon', '#c-disc', '#email-price'].forEach((s) => { $(s).addEventListener('input', paintPeriods); });
  $('#c-email').addEventListener('change', calc);
  $('#period-rows').addEventListener('input', (e) => {
    const t = e.target; if (t.dataset.i == null) return;
    const p = periods[Number(t.dataset.i)];
    p[t.dataset.f] = t.type === 'checkbox' ? t.checked : Number(t.value || 0);
    calc();
  });
  $('#period-rows').addEventListener('click', (e) => { const i = e.target.dataset?.del; if (i != null) { periods.splice(Number(i), 1); paintPeriods(); } });

  $('#add-period').onclick = () => {
    const m = Number($('#new-months').value);
    if (!(m >= 1 && m <= 60)) { toast('Enter a number of months from 1 to 60.', 'bad'); return; }
    if (periods.some((p) => p.months === m)) { toast('That period already exists.', 'bad'); return; }
    periods.push({ mode, months: m, discount_percent: 0, active: true });
    periods.sort((a, b) => a.months - b.months);
    $('#new-months').value = '';
    paintPeriods();
  };

  onHold($('#save-price'), async () => {
    const v = ppd();
    if (v != null && !(v >= 0)) throw new Error('The price must be 0 or more.');
    const { error } = await supabase.from('platform_pricing').upsert({ mode, price_per_device_month: v, currency: cur(), updated_at: new Date().toISOString() }, { onConflict: 'mode' });
    if (error) throw new Error(error.message);
    toast('Saved.');
  });

  onHold($('#save-email-price'), async () => {
    const v = emailList();
    if (v != null && !(v >= 0)) throw new Error('The price must be 0 or more.');
    const { error } = await supabase.from('platform_pricing').upsert({ mode, email_addon_price_month: v, currency: cur(), updated_at: new Date().toISOString() }, { onConflict: 'mode' });
    if (error) throw new Error(/email_addon_price_month/.test(error.message) ? 'Run 20261230_email_addon_and_payment_methods.sql in Supabase first.' : error.message);
    toast('Saved.');
  });

  onHold($('#save-rules'), async () => {
    const rows = [];
    for (const [k, label, , min, max] of RULES) {
      const v = Number(root.querySelector(`[data-rule="${k}"]`).value);
      if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${label}: enter a whole number from ${min} to ${max}.`);
      rows.push({ key: k, value: v, updated_at: new Date().toISOString() });
    }
    rows.push({ key: 'read_only_after_grace', value: $('#ro-after').checked, updated_at: new Date().toISOString() });
    const { error } = await supabase.from('platform_settings').upsert(rows, { onConflict: 'key' });
    if (error) throw new Error(error.message);
    toast('Saved.');
  });

  onHold($('#save-periods'), async () => {
    for (const p of periods) if (!(p.discount_percent >= 0 && p.discount_percent <= 100)) throw new Error('A discount is between 0 and 100.');
    const keep = periods.map((p) => p.months);
    const { data: existing, error: e1 } = await supabase.from('platform_pricing_periods').select('months').eq('mode', mode);
    if (e1) throw new Error(e1.message);
    for (const row of existing || []) {
      if (!keep.includes(row.months)) {
        const { error } = await supabase.from('platform_pricing_periods').delete().eq('mode', mode).eq('months', row.months);
        if (error) throw new Error(error.message);
      }
    }
    if (periods.length) {
      const { error } = await supabase.from('platform_pricing_periods').upsert(periods.map((p) => ({ mode, months: p.months, discount_percent: p.discount_percent, active: p.active })), { onConflict: 'mode,months' });
      if (error) throw new Error(error.message);
    }
    toast('Saved.');
  });
}
