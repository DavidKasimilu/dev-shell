// One business: who they are, their subscription (edit), devices (sign one out), payments.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { renderChecklist, loadSteps } from './checklist.js';
import { esc, toast, withBusy, confirmDialog, stateBadge, fmtDate, fmtDateTime, fmtMoney, toInputDate, fromInputDate, quote, SOURCES } from '../ui.js';

export async function renderBusiness(root, org) {
  const mode = state.mode;
  const [det, pr, pp, st] = await Promise.all([
    supabase.rpc('dev_business_detail', { p_org: org }),
    supabase.from('platform_pricing').select('*'),
    supabase.from('platform_pricing_periods').select('*').order('months'),
    supabase.from('platform_settings').select('*'),
  ]);
  if (det.error) throw new Error(det.error.message);
  const d = det.data;
  const prices = Object.fromEntries((pr.data || []).map((p) => [p.mode, p]));
  const periods = pp.data || [];
  const settings = Object.fromEntries((st.data || []).map((s) => [s.key, s.value]));
  const sub = d.subscription;
  const ro = !state.canWrite();
  const dis = ro ? 'disabled' : '';
  const name = d.shops[0]?.name || 'Business';
  const val = (k, def = '') => esc(sub?.[k] ?? def);

  root.innerHTML = `
    <p><a href="#/businesses">&larr; All businesses</a></p>
    <div class="row between"><div><h1>${esc(name)}</h1><small class="muted">${d.shops.length} shop${d.shops.length === 1 ? '' : 's'}: ${esc(d.shops.map((s) => s.name).join(', '))} &middot; ${d.staff} people</small></div>
      <div>${stateBadge(d.state?.state || 'none')}</div></div>
    ${ro ? '<div class="notice warn">Your developer role is read-only.</div>' : ''}
    ${d.state?.state === 'grace' ? `<div class="notice warn">Ended ${fmtDate(d.state.ends_at)}. Full use until ${fmtDate(d.state.grace_ends_at)}, then new sales are paused.</div>` : ''}
    <div class="grid two">
      <form class="card" id="sub-form">
        <h2>Subscription</h2>
        ${sub ? '' : '<p class="muted">This business has no subscription yet, so nothing is limited. Saving creates one.</p>'}
        <div class="row gap">
          <label class="grow">Mode<select name="mode" ${dis}><option value="live">Live</option><option value="test">Test</option></select></label>
          <label class="grow">Status<select name="status" ${dis}><option value="trial">Free trial</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option></select></label>
        </div>
        <div class="row gap">
          <label class="grow">Paid via<select name="source" ${dis}>${Object.entries(SOURCES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
          <label class="grow">POS devices<input type="number" name="devices_allowed" min="1" max="500" value="${val('devices_allowed', 1)}" ${dis} /></label>
        </div>
        <div class="row gap">
          <label class="grow">Billing period<select name="period_months" ${dis}></select></label>
          <label class="grow">Client discount %<input type="number" name="discount_percent" min="0" max="100" step="0.5" value="${val('discount_percent', 0)}" ${dis} /></label>
        </div>
        <div class="row gap">
          <label class="grow">Price per device per month<input type="number" name="price_per_device_month" min="0" step="0.01" value="${val('price_per_device_month')}" placeholder="Use the list price" ${dis} /></label>
          <label class="grow">Grace days for this business<input type="number" name="grace_days_override" min="0" max="90" value="${val('grace_days_override')}" placeholder="Default (${esc(settings.grace_days ?? 4)})" ${dis} /></label>
        </div>
        <div class="row gap">
          <label class="grow">Trial ends<input type="date" name="trial_ends_at" value="${toInputDate(sub?.trial_ends_at)}" ${dis} /></label>
          <label class="grow">Paid until<input type="date" name="current_period_end" value="${toInputDate(sub?.current_period_end)}" ${dis} /></label>
        </div>
        <label>Notes (only you see this)<textarea name="notes" rows="2" ${dis}>${esc(sub?.notes || '')}</textarea></label>
        <div class="calc" id="quote"></div>
        <div class="row gap"><button class="btn primary" type="submit" ${dis}>Save subscription</button>
          <button class="btn" type="button" id="start-trial" ${dis}>Start a ${esc(settings.default_trial_days ?? 14)}-day trial</button></div>
      </form>
      <div>
        <section class="card">
          <h2>Devices <small class="muted">${d.seats.filter((s) => !s.revoked_at).length} signed in${sub ? ` of ${sub.devices_allowed}` : ''}</small></h2>
          <table><thead><tr><th>Device</th><th>Last active</th><th></th></tr></thead><tbody>
          ${d.seats.map((s) => `<tr><td>${esc(s.device_name || 'POS')}<br><small class="muted">${s.revoked_at ? `Signed out ${fmtDateTime(s.revoked_at)}` : 'Signed in'}</small></td><td>${fmtDateTime(s.last_seen_at)}</td>
            <td>${!s.revoked_at && !ro ? `<button class="btn small danger" data-kick="${esc(s.id)}">Sign out</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No devices have signed in yet.</td></tr>'}</tbody></table>
        </section>
        <section class="card"><h2>People</h2><table><tbody>
          ${d.people.map((p) => `<tr><td>${esc(p.name || '-')}<br><small class="muted">${esc(p.email || '')}</small></td><td>${esc(p.role || '')}</td></tr>`).join('') || '<tr><td class="empty">No people.</td></tr>'}</tbody></table></section>
      </div>
    </div>
    <div class="grid two">
      <section class="card" id="cl"></section>
      <section class="card"><h2>Record a payment <small class="muted">(cash, bank or M-PESA to you)</small></h2>
        ${sub ? `<div class="row gap">
          <label class="grow">Amount<input type="number" id="pay-amt" min="0" step="0.01" ${dis} /></label>
          <label class="grow">Months<input type="number" id="pay-mon" min="1" max="60" value="${esc(sub.period_months || 1)}" ${dis} /></label></div>
          <label>Receipt or reference number<input type="text" id="pay-ref" ${dis} /></label>
          <label>Note<input type="text" id="pay-note" placeholder="Optional" ${dis} /></label>
          <button class="btn primary" id="pay-save" ${dis}>Record payment</button>
          <p class="hint">The paid-until date moves forward by the months paid. A payment made early adds to the current end date.</p>` : '<p class="muted">Set up the subscription first.</p>'}
      </section>
    </div>
    <div class="grid two">
      <section class="card"><h2>Give free time</h2>
        ${sub ? `<p class="muted">Adds free days to the ${sub.status === 'trial' ? 'trial' : 'paid-until date'}.</p>
          <div class="row gap"><label class="grow">Days<input type="number" id="free-days" min="1" max="3650" value="30" ${dis} /></label>
          <label class="grow" style="flex-basis:60%">Reason<input type="text" id="free-why" placeholder="For example: launch offer" ${dis} /></label></div>
          <button class="btn primary" id="free-save" ${dis}>Add free days</button>` : '<p class="muted">Set up the subscription first.</p>'}
      </section>
      <section class="card"><h2>Discounts for the next payments</h2>
        <table><tbody>${(d.discounts || []).map((x) => `<tr><td>${x.kind === 'percent' ? `${esc(x.value)}%` : fmtMoney(x.value)} off<br><small class="muted">${esc(x.reason || '')}${x.renewals_left != null ? ` &middot; next ${esc(x.renewals_left)} payments` : ''}${x.ends_at ? ` &middot; until ${fmtDate(x.ends_at)}` : ''}</small></td>
          <td>${ro ? '' : `<button class="btn small danger" data-rmdisc="${esc(x.id)}">Remove</button>`}</td></tr>`).join('') || '<tr><td class="empty">No discounts.</td></tr>'}</tbody></table>
        <div class="row gap" style="margin-top:10px">
          <label class="grow">Type<select id="dc-kind" ${dis}><option value="percent">Percent</option><option value="fixed">Fixed amount</option></select></label>
          <label class="grow">Value<input type="number" id="dc-val" min="0" step="0.01" ${dis} /></label>
          <label class="grow">Next payments<input type="number" id="dc-n" min="1" placeholder="All" ${dis} /></label></div>
        <label>Reason<input type="text" id="dc-why" placeholder="Optional" ${dis} /></label>
        <button class="btn primary" id="dc-add" ${dis}>Add discount</button>
        <p class="hint">Taken off when payments are made through Paystack (coming with the Paystack step). The "Client discount %" on the subscription is a standing discount.</p>
      </section>
    </div>
    <section class="card"><h2>Payments</h2><table><thead><tr><th>Date</th><th>Via</th><th>Reference</th><th>Period</th><th>Amount</th><th>Status</th></tr></thead><tbody>
      ${d.payments.map((p) => `<tr><td>${fmtDate(p.paid_at || p.created_at)}</td><td>${esc(SOURCES[p.source] || p.source)}</td><td>${esc(p.reference || '-')}</td>
        <td>${p.period_from ? `${fmtDate(p.period_from)} - ${fmtDate(p.period_to)}` : '-'}</td><td>${fmtMoney(p.amount, p.currency)}</td><td>${esc(p.status)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No payments recorded.</td></tr>'}</tbody></table></section>
    ${d.grants.length ? `<section class="card"><h2>Free time given</h2><table><tbody>${d.grants.map((g) => `<tr><td>${fmtDate(g.created_at)}</td><td>${g.days} days</td><td>${esc(g.reason || '')}</td></tr>`).join('')}</tbody></table></section>` : ''}`;

  const form = root.querySelector('#sub-form');
  form.mode.value = sub?.mode || mode;
  form.status.value = sub?.status || 'trial';
  form.source.value = sub?.source || 'paystack';
  const monthsFor = () => {
    const m = form.mode.value;
    const list = periods.filter((p) => p.mode === m && (p.active || p.months === sub?.period_months));
    return list.length ? list : [{ months: 1, discount_percent: 0 }];
  };
  const paintMonths = () => {
    const keep = Number(form.period_months.value || sub?.period_months || 1);
    form.period_months.innerHTML = monthsFor().map((p) => `<option value="${p.months}">${p.months} month${p.months === 1 ? '' : 's'}${p.discount_percent ? ` (${p.discount_percent}% off)` : ''}</option>`).join('');
    form.period_months.value = String(monthsFor().some((p) => p.months === keep) ? keep : monthsFor()[0].months);
  };
  const paintQuote = () => {
    const m = form.mode.value;
    const months = Number(form.period_months.value || 1);
    const own = form.price_per_device_month.value;
    const list = prices[m]?.price_per_device_month;
    const q = quote({ pricePerDevice: own !== '' ? Number(own) : list, devices: Number(form.devices_allowed.value), months,
      periodDiscount: periods.find((p) => p.mode === m && p.months === months)?.discount_percent || 0, clientDiscount: Number(form.discount_percent.value) });
    const cur = prices[m]?.currency || 'KES';
    root.querySelector('#quote').innerHTML = q
      ? `Price for ${months} month${months === 1 ? '' : 's'}: ${fmtMoney(q.base, cur)} &minus; ${q.periodDiscount}% period discount${q.clientDiscount ? ` &minus; ${q.clientDiscount}% client discount` : ''} = <b>${fmtMoney(q.total, cur)}</b>`
      : `<span class="muted">${list == null && own === '' ? `Set the ${esc(m)} price in Pricing &amp; rules to see the price.` : 'Enter devices and a period to see the price.'}</span>`;
  };
  paintMonths(); paintQuote();
  form.addEventListener('input', paintQuote);
  form.mode.addEventListener('change', () => { paintMonths(); paintQuote(); });

  root.querySelector('#start-trial').onclick = () => {
    form.status.value = 'trial';
    const days = Number(settings.default_trial_days ?? 14);
    form.trial_ends_at.value = toInputDate(new Date(Date.now() + days * 86400e3));
    toast(`Trial ends ${fmtDate(form.trial_ends_at.value)}. Press Save subscription.`);
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    await withBusy(form.querySelector('button[type=submit]'), 'Saving...', async () => {
      const num = (k) => (form[k].value === '' ? null : Number(form[k].value));
      const status = form.status.value;
      if (status === 'active' && !form.current_period_end.value) throw new Error('Set the "Paid until" date for an active subscription.');
      const payload = {
        mode: form.mode.value, status, source: form.source.value, devices_allowed: num('devices_allowed'), period_months: num('period_months'),
        price_per_device_month: num('price_per_device_month'), discount_percent: num('discount_percent') ?? 0, grace_days_override: num('grace_days_override'),
        trial_ends_at: status === 'trial' ? fromInputDate(form.trial_ends_at.value) : (sub?.trial_ends_at || null),
        current_period_start: sub?.current_period_start || (status === 'active' ? new Date().toISOString() : null),
        current_period_end: fromInputDate(form.current_period_end.value), notes: form.notes.value.trim(),
      };
      if (!(payload.devices_allowed >= 1)) throw new Error('Devices must be at least 1.');
      if (sub && payload.devices_allowed < sub.devices_allowed) {
        const inUse = d.seats.filter((s) => !s.revoked_at).length;
        if (inUse > payload.devices_allowed && !(await confirmDialog(`${inUse} devices are signed in. The ${inUse - payload.devices_allowed} used longest ago will be signed out.`, { title: 'Reduce devices?', okLabel: 'Reduce', danger: true }))) return;
      }
      const { error } = await supabase.rpc('dev_save_subscription', { p_org: org, p: payload });
      if (error) throw new Error(error.message);
      toast('Subscription saved.');
      renderBusiness(root, org);
    });
  };

  root.querySelectorAll('[data-kick]').forEach((b) => {
    b.onclick = async () => {
      if (!(await confirmDialog('This device signs out completely. The admin email and password are needed to set it up again.', { title: 'Sign this device out?', okLabel: 'Sign out', danger: true }))) return;
      await withBusy(b, 'Signing out...', async () => {
        const { error } = await supabase.rpc('dev_kick_seat', { p_seat: b.dataset.kick });
        if (error) throw new Error(error.message);
        toast('Device signed out.');
        renderBusiness(root, org);
      });
    };
  });

  const again = () => renderBusiness(root, org);
  loadSteps(org).then((steps) => {
    const host = root.querySelector('#cl');
    if (host) renderChecklist(host, d, steps, org, () => renderChecklist(host, d, steps, org));
  });
  const call = (btn, label, fn) => withBusy(btn, label, async () => { await fn(); again(); });
  const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };
  root.querySelector('#pay-save')?.addEventListener('click', (e) => call(e.target, 'Recording...', async () => {
    const r = await rpc('dev_record_payment', { p_org: org, p: { amount: root.querySelector('#pay-amt').value, period_months: root.querySelector('#pay-mon').value,
      reference: root.querySelector('#pay-ref').value, note: root.querySelector('#pay-note').value, currency: prices[sub.mode]?.currency || 'KES' } });
    toast(`Payment recorded. Paid until ${fmtDate(r.period_to)}.`);
  }));
  root.querySelector('#free-save')?.addEventListener('click', (e) => call(e.target, 'Adding...', async () => {
    const r = await rpc('dev_grant_free_days', { p_org: org, p_days: Number(root.querySelector('#free-days').value), p_reason: root.querySelector('#free-why').value });
    toast(`Free time added. Now until ${fmtDate(r.until)}.`);
  }));
  root.querySelector('#dc-add')?.addEventListener('click', (e) => call(e.target, 'Adding...', async () => {
    await rpc('dev_add_discount', { p_org: org, p: { kind: root.querySelector('#dc-kind').value, value: root.querySelector('#dc-val').value,
      renewals_left: root.querySelector('#dc-n').value, reason: root.querySelector('#dc-why').value } });
    toast('Discount added.');
  }));
  root.querySelectorAll('[data-rmdisc]').forEach((b) => { b.onclick = () => call(b, 'Removing...', async () => { await rpc('dev_remove_discount', { p_id: b.dataset.rmdisc }); toast('Discount removed.'); }); });
}
