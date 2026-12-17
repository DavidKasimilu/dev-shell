// Prices (test and live are separate), discounts for longer periods, and the rules every business follows.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { CONFIG } from '../config.js';
import { esc, toast, withBusy, fmtMoney, quote } from '../ui.js';

const RULES = [
  ['grace_days', 'Grace period (days)', 'Days after a subscription ends when the business can still sell, with a warning. Then selling is paused.', 0, 90],
  ['default_trial_days', 'Free trial length (days)', 'Used when you start a trial for a business.', 1, 365],
  ['offline_seat_hours', 'Longest a POS may stay offline (hours)', 'After this the phone must reconnect before it sells again. Its saved sales still sync.', 1, 720],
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
    <h1>Pricing &amp; rules</h1>
    ${ro ? '<div class="notice warn">Your developer role is read-only.</div>' : ''}
    <div class="grid two">
      <section class="card">
        <h2>Price per device <span class="badge ${mode === 'test' ? 'warn' : 'ok'}">${mode.toUpperCase()}</span></h2>
        <p class="muted">What one POS device costs for one month. Prices for ${mode} mode only.</p>
        <div class="row gap">
          <label class="grow">Price per device per month<input type="number" min="0" step="0.01" id="ppd" value="${price.price_per_device_month ?? ''}" placeholder="Not set" ${dis} /></label>
          <label style="width:110px">Currency<input type="text" id="cur" maxlength="3" value="${esc(price.currency || CONFIG.DEFAULT_CURRENCY)}" ${dis} /></label>
        </div>
        <button class="btn primary" id="save-price" ${dis}>Save price</button>
      </section>
      <section class="card">
        <h2>Rules for every business</h2>
        ${RULES.map(([k, label, hint, min, max]) => `<label>${esc(label)}<input type="number" data-rule="${k}" min="${min}" max="${max}" value="${esc(settings[k] ?? '')}" ${dis} /><small class="muted">${esc(hint)}</small></label>`).join('')}
        <label class="check"><input type="checkbox" id="ro-after" ${settings.read_only_after_grace === false ? '' : 'checked'} ${dis} /> After the grace period, pause new sales (view only)</label>
        <button class="btn primary" id="save-rules" ${dis}>Save rules</button>
      </section>
    </div>
    <section class="card">
      <h2>Discount for longer periods <span class="badge ${mode === 'test' ? 'warn' : 'ok'}">${mode.toUpperCase()}</span></h2>
      <p class="muted">The discount taken off when a business pays for several months at once.</p>
      <table><thead><tr><th>Months</th><th>Discount %</th><th>Offered</th><th>Example: 1 device</th><th></th></tr></thead><tbody id="period-rows"></tbody></table>
      <div class="row gap" style="margin-top:12px"><input type="number" id="new-months" min="1" max="60" placeholder="Months" style="width:110px" ${dis} /><button class="btn" id="add-period" ${dis}>Add a period</button></div>
      <button class="btn primary" id="save-periods" ${dis} style="margin-top:12px">Save discounts</button>
    </section>
    <section class="card">
      <h2>Price calculator</h2>
      <div class="row gap"><label>Devices<input type="number" id="c-dev" min="1" value="2" /></label><label>Months<select id="c-mon"></select></label>
        <label>Client discount %<input type="number" id="c-disc" min="0" max="100" value="0" /></label></div>
      <div id="c-out" class="calc"></div>
    </section>`;

  const $ = (s) => root.querySelector(s);
  const cur = () => $('#cur').value.trim().toUpperCase() || CONFIG.DEFAULT_CURRENCY;
  const ppd = () => ($('#ppd').value === '' ? null : Number($('#ppd').value));

  function paintPeriods() {
    $('#period-rows').innerHTML = periods.map((p, i) => {
      const q = quote({ pricePerDevice: ppd(), devices: 1, months: p.months, periodDiscount: p.discount_percent });
      return `<tr><td>${p.months}</td><td><input type="number" min="0" max="100" step="0.5" data-i="${i}" data-f="discount_percent" value="${p.discount_percent}" ${dis} style="width:90px" /></td>
        <td><input type="checkbox" data-i="${i}" data-f="active" ${p.active ? 'checked' : ''} ${dis} /></td>
        <td>${q ? fmtMoney(q.total, cur()) : '-'}</td><td>${ro ? '' : `<button class="btn small" data-del="${i}">Remove</button>`}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="empty">No periods.</td></tr>';
    $('#c-mon').innerHTML = periods.filter((p) => p.active).map((p) => `<option value="${p.months}">${p.months} month${p.months === 1 ? '' : 's'}</option>`).join('');
    calc();
  }
  function calc() {
    const months = Number($('#c-mon').value || 1);
    const p = periods.find((x) => x.months === months);
    const q = quote({ pricePerDevice: ppd(), devices: Number($('#c-dev').value), months, periodDiscount: p?.discount_percent || 0, clientDiscount: Number($('#c-disc').value) });
    $('#c-out').innerHTML = q ? `List price ${fmtMoney(q.base, cur())}<br>After the ${q.periodDiscount}% period discount ${fmtMoney(q.afterPeriod, cur())}<br><b>Total ${fmtMoney(q.total, cur())}</b>`
      : '<span class="muted">Set the price per device to see a total.</span>';
  }
  paintPeriods();
  ['#ppd', '#cur', '#c-dev', '#c-mon', '#c-disc'].forEach((s) => { $(s).addEventListener('input', paintPeriods); });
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

  $('#save-price').onclick = (e) => withBusy(e.target, 'Saving...', async () => {
    const v = ppd();
    if (v != null && !(v >= 0)) throw new Error('The price must be 0 or more.');
    if (!/^[A-Z]{3}$/.test(cur())) throw new Error('The currency is 3 letters, like KES.');
    const { error } = await supabase.from('platform_pricing').upsert({ mode, price_per_device_month: v, currency: cur(), updated_at: new Date().toISOString() }, { onConflict: 'mode' });
    if (error) throw new Error(error.message);
    toast('Price saved.');
  });

  $('#save-rules').onclick = (e) => withBusy(e.target, 'Saving...', async () => {
    const rows = [];
    for (const [k, label, , min, max] of RULES) {
      const v = Number(root.querySelector(`[data-rule="${k}"]`).value);
      if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${label}: enter a whole number from ${min} to ${max}.`);
      rows.push({ key: k, value: v, updated_at: new Date().toISOString() });
    }
    rows.push({ key: 'read_only_after_grace', value: $('#ro-after').checked, updated_at: new Date().toISOString() });
    const { error } = await supabase.from('platform_settings').upsert(rows, { onConflict: 'key' });
    if (error) throw new Error(error.message);
    toast('Rules saved.');
  });

  $('#save-periods').onclick = (e) => withBusy(e.target, 'Saving...', async () => {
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
    toast('Discounts saved.');
  });
}
