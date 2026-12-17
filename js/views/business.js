// One business: who they are, their subscription (edit), devices (sign one out), payments.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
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
}
