// One business: subscription, devices, payments, payment link, free time, discounts, go-live progress.
import { supabase } from '../supabase.js';
import { fx, orgCurrency, show, mine as inMine, fmt } from '../fx.js';
import { state } from '../state.js';
import { renderChecklist, loadSteps } from './checklist.js';
import { mountDateRange } from '../components/controls.js';
import { getAudit, auditForOrg, humanAction } from '../data.js';
import { emailMonthly, esc, toast, onHold, holdLabel, icon, copyText, confirmDialog, stateBadge, badge, emptyState, daysUntil, dayPhrase, relTime, fmtDate, fmtDateTime, fmtMoney, toInputDate, fromInputDate, quote, SOURCES } from '../ui.js';

const PAY_STATUS = { paid: ['Paid', 'ok', 'circle-check'], pending: ['Pending', 'warn', 'clock'], failed: ['Failed', 'bad', 'circle-alert'], refunded: ['Refunded', 'muted', 'rotate-ccw'] };
const TABS = [['overview', 'Overview'], ['subscription', 'Subscription'], ['devices', 'Devices'], ['payments', 'Payments'], ['people', 'People'], ['activity', 'Activity']];

export async function renderBusiness(root, org, tab = '') {
  const mode = state.mode;
  const [det, pr, pp, stg] = await Promise.all([
    supabase.rpc('dev_business_detail', { p_org: org }),
    supabase.from('platform_pricing').select('*'),
    supabase.from('platform_pricing_periods').select('*').order('months'),
    supabase.from('platform_settings').select('*'),
  ]);
  if (det.error) throw new Error(det.error.message);
  const d = det.data;
  const prices = Object.fromEntries((pr.data || []).map((p) => [p.mode, p]));
  const periods = pp.data || [];
  const settings = Object.fromEntries((stg.data || []).map((s) => [s.key, s.value]));
  const sub = d.subscription;
  const card = sub ? (await supabase.from('platform_paystack_customers').select('*').eq('organization_id', org).eq('mode', sub.mode).maybeSingle()).data : null;
  const ro = !state.canWrite();
  const dis = ro ? 'disabled' : '';
  const name = d.shops[0]?.name || 'Business';
  const val = (k, def = '') => esc(sub?.[k] ?? def);
  const inUse = d.seats.filter((s) => !s.revoked_at).length;
  // Email add-on: on for every business until a developer switches it off. Price = this business's own, else the list price.
  const addons = d.addons || { email_enabled: true, email_price_month: null };
  const emailList = prices[sub?.mode || mode]?.email_addon_price_month ?? null;
  const emailState = { enabled: addons.email_enabled !== false, own: addons.email_price_month ?? '' };
  const emailNow = () => emailMonthly({ enabled: emailState.enabled, own: emailState.own, list: emailList });

  let current = TABS.some(([k]) => k === tab) ? tab : 'overview';
  const cur = prices[sub?.mode || mode]?.currency || fx.base;   // prices are saved in the base currency
  const ocur = orgCurrency(org);                                  // what this business pays in (TZS for Tanzania)
  const q = sub ? quote({ pricePerDevice: sub.price_per_device_month ?? prices[sub.mode]?.price_per_device_month, devices: sub.devices_allowed, months: sub.period_months || 1,
    periodDiscount: periods.find((p) => p.mode === sub.mode && p.months === (sub.period_months || 1))?.discount_percent || 0, clientDiscount: sub.discount_percent || 0, addonMonthly: emailNow() }) : null;
  const st = d.state?.state || 'none';
  const endsLabel = st === 'trial' ? 'Trial ends' : 'Paid until';
  const left = daysUntil(d.state?.ends_at);
  const crumb = document.getElementById('crumb-title'); if (crumb) crumb.textContent = name;

  // what to do next, in one banner
  let next = '';
  if (!sub) next = `<div class="banner info">${icon('user-plus', 20)}<span class="grow">No plan yet. Set one up to start billing.</span><a class="btn" href="#/onboard/${encodeURIComponent(org)}">Set up plan</a></div>`;
  else if (['read_only', 'suspended'].includes(st)) next = `<div class="banner bad">${icon('circle-alert', 20)}<span class="grow">${st === 'suspended' ? 'Suspended.' : `Expired ${fmtDate(d.state?.ends_at)}.`} Record a payment or add free days to restore access.</span></div>`;
  else if (st === 'trial' && left != null && left <= 3 && left >= 0) next = `<div class="banner warn">${icon('clock', 20)}<span class="grow">Trial ends ${dayPhrase(left)}.</span></div>`;
  else if (inUse === 0) next = `<div class="banner info">${icon('smartphone', 20)}<span class="grow">No device has signed in yet. Add devices to start billing.</span><a class="btn" href="#/onboard/${encodeURIComponent(org)}">Install steps</a></div>`;

  // activity feed: payments and device sign-outs, newest first
  const events = [
    ...d.payments.map((p) => { const [t, c, i] = PAY_STATUS[p.status] || [p.status, 'muted', 'receipt']; return { at: p.paid_at || p.created_at, tone: c, ic: i === 'circle-check' ? 'banknote' : i, title: `${fmtMoney(p.amount, p.currency)} ${t.toLowerCase()}`, sub: `${SOURCES[p.source] || p.source}${p.reference ? ` · ${p.reference}` : ''}` }; }),
    ...d.seats.filter((x) => x.revoked_at).map((x) => ({ at: x.revoked_at, tone: 'muted', ic: 'monitor-off', title: 'Device signed out', sub: x.device_name || 'POS' })),
  ].filter((e) => e.at).sort((a, b) => new Date(b.at) - new Date(a.at));

  root.innerHTML = `
    <div class="biz-head">
      <div class="biz-top">
        <div class="biz-id">
          <a class="back" href="#/businesses">${icon('arrow-left', 18)}Businesses</a>
          <div class="biz-title"><h2>${esc(name)}</h2>${stateBadge(st)}</div>
          <div class="chips">
            <span class="chip">${icon('smartphone', 16)}${inUse}${sub ? ` / ${sub.devices_allowed}` : ''} devices</span>
            ${d.state?.ends_at ? `<span class="chip">${icon('calendar', 16)}${endsLabel} ${fmtDate(d.state.ends_at)}</span>` : ''}
            <span class="chip" title="Email add-on">${icon('mail', 16)}Email ${emailState.enabled ? 'on' : 'off'}</span>
            <span class="chip">${icon('store', 16)}${d.shops.length} shop${d.shops.length === 1 ? '' : 's'} &middot; ${d.staff} people</span>
          </div>
        </div>
        <div class="biz-actions">
          <button class="btn primary" type="button" id="act-pay" ${sub && !ro ? '' : 'disabled'}>${icon('banknote', 16)}Record payment</button>
          <button class="btn" type="button" id="act-days" ${sub && !ro ? '' : 'disabled'}>${icon('gift', 16)}Add days</button>
          <button class="btn" type="button" id="act-link" ${sub && !ro ? '' : 'disabled'}>${icon('link', 16)}Pay link</button>
        </div>
      </div>
      <div class="tabs" role="tablist" aria-label="Business sections">${TABS.map(([k, t]) => {
        const n = k === 'devices' ? inUse : k === 'payments' ? d.payments.length : k === 'people' ? d.people.length : null;
        return `<button class="tab" role="tab" type="button" data-tab="${k}" id="tab-${k}" aria-controls="panel-${k}" aria-selected="${k === current}" tabindex="${k === current ? 0 : -1}">${t}${n ? `<span class="n">${n}</span>` : ''}</button>`; }).join('')}</div>
    </div>
    ${ro ? `<div class="notice warn status-line">${icon('eye', 18)}<span>Read only</span></div>` : ''}
    ${st === 'grace' ? `<div class="notice warn">Ended ${fmtDate(d.state.ends_at)}. Full use until ${fmtDate(d.state.grace_ends_at)}.</div>` : ''}

    <section class="tab-panel" id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" data-panel="overview">
      ${next}
      <div class="card strip">
        <div><span>Status</span><b>${stateBadge(st)}</b></div>
        <div><span>Devices</span><b>${inUse}${sub ? ` / ${sub.devices_allowed}` : ''}</b></div>
        <div><span>${endsLabel}</span><b>${fmtDate(d.state?.ends_at)}</b></div>
        <div><span>Plan price</span><b>${q ? `${show(q.total, cur, ocur)}<small class="muted"> / ${sub.period_months || 1} mo</small>${ocur !== fx.mine ? `<small class="muted"> &asymp; ${inMine(q.total, cur)}</small>` : ''}` : '-'}</b></div>
      </div>
      <div class="grid two">
        <section class="card" id="cl"></section>
        <section class="card"><h2>Plan</h2>
          ${sub ? `<div class="kv"><span>Paid via</span><span>${esc(SOURCES[sub.source] || sub.source)}</span></div>
            <div class="kv"><span>Mode</span><span>${esc(sub.mode)}</span></div>
            <div class="kv"><span>Billing period</span><span>${sub.period_months || 1} month${(sub.period_months || 1) === 1 ? '' : 's'}</span></div>
            <div class="kv"><span>Email add-on</span><span>${emailState.enabled ? `On${emailNow() ? ` &middot; ${show(emailNow(), cur, ocur)} / mo` : ' &middot; free'}` : 'Off'}</span></div>
            <div class="kv"><span>Client discount</span><span>${sub.discount_percent ? `${esc(sub.discount_percent)}%` : 'None'}</span></div>
            <div class="kv"><span>Extra discounts</span><span>${(d.discounts || []).length}</span></div>
            ${sub.notes ? `<div class="kv"><span>Notes</span><span>${esc(sub.notes)}</span></div>` : ''}`
            : emptyState({ icon: 'tag', title: 'No plan yet', text: 'Set a plan to start billing.', action: { label: 'Set up plan', href: `#/onboard/${encodeURIComponent(org)}` } })}
        </section>
      </div>
    </section>

    <section class="tab-panel" id="panel-subscription" role="tabpanel" aria-labelledby="tab-subscription" data-panel="subscription" hidden>
      <div class="grid two">
        <form class="card" id="sub-form">
          <h2>Subscription</h2>
          <div class="row gap">
            <label class="grow">Mode<select name="mode" ${dis}><option value="live">Live</option><option value="test">Test</option></select></label>
            <label class="grow">Status<select name="status" ${dis}><option value="trial">Free trial</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option></select></label>
          </div>
          <div class="row gap">
            <label class="grow">Paid via<select name="source" ${dis}>${Object.entries(SOURCES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
            <label class="grow">Devices<input type="number" name="devices_allowed" min="1" max="500" value="${val('devices_allowed', 1)}" ${dis} /></label>
          </div>
          <div class="row gap">
            <label class="grow">Period<select name="period_months" ${dis}></select></label>
            <label class="grow">Client discount %<input type="number" name="discount_percent" min="0" max="100" step="0.5" value="${val('discount_percent', 0)}" ${dis} /></label>
          </div>
          <div class="row gap">
            <label class="grow">Own price per device<input type="number" name="price_per_device_month" min="0" step="0.01" value="${val('price_per_device_month')}" placeholder="List price" ${dis} /></label>
            <label class="grow">Grace days<input type="number" name="grace_days_override" min="0" max="90" value="${val('grace_days_override')}" placeholder="Default ${esc(settings.grace_days ?? 4)}" ${dis} /></label>
          </div>
          <div class="row gap">
            <label class="grow">Trial ends<input type="date" name="trial_ends_at" value="${toInputDate(sub?.trial_ends_at)}" ${dis} /></label>
            <label class="grow">Paid until<input type="date" name="current_period_end" value="${toInputDate(sub?.current_period_end)}" ${dis} /></label>
          </div>
          <label>Notes<textarea name="notes" rows="2" ${dis}>${esc(sub?.notes || '')}</textarea></label>
          <div class="calc" id="quote"></div>
          <div class="row gap"><button class="btn hold" type="button" id="sub-save" ${dis}>${holdLabel('save', 'Hold to save')}</button>
            <button class="btn" type="button" id="start-trial" ${dis}>${icon('clock', 16)}${esc(settings.default_trial_days ?? 14)}-day trial</button></div>
        </form>
        <div>
          <section class="card" id="email-card"><h2>Email add-on</h2>
            <label class="check"><input type="checkbox" id="em-on" ${emailState.enabled ? 'checked' : ''} ${dis} /> Email is on for this business</label>
            <label>Own price per month (${esc(cur)})<input type="number" id="em-price" min="0" step="0.01" value="${esc(emailState.own)}" placeholder="List price${emailList != null ? ` (${esc(emailList)})` : ': free'}" ${dis} /></label>
            <p class="hint" style="margin:0 0 12px">Off removes every email feature from this business's POS and Back Office: receipt emails, email notifications and the customer and supplier email fields. Staff sign-in emails are not affected.</p>
            <button class="btn" id="em-save" type="button" ${dis}>${holdLabel('save', 'Hold to save')}</button>
          </section>
          <section class="card"><h2>Free days</h2>
            ${sub ? `<div class="row gap"><label class="grow">Days<input type="number" id="free-days" min="1" max="3650" value="30" ${dis} /></label>
              <label class="grow">Reason<input type="text" id="free-why" ${dis} /></label></div>
              <button class="btn" id="free-save" ${dis}>${holdLabel('gift', 'Hold to add')}</button>` : '<p class="muted">Set the subscription first.</p>'}
          </section>
          <section class="card"><h2>Discounts</h2>
            <table class="stack"><tbody>${(d.discounts || []).map((x) => `<tr><td data-l="Discount">${x.kind === 'percent' ? `${esc(x.value)}%` : fmtMoney(x.value)}<span class="cell-sub">${esc(x.reason || '')}${x.renewals_left != null ? ` &middot; next ${esc(x.renewals_left)} payments` : ''}${x.ends_at ? ` &middot; until ${fmtDate(x.ends_at)}` : ''}</span></td>
              <td data-l="">${ro ? '' : `<button class="btn small danger hold" data-rmdisc="${esc(x.id)}">${holdLabel('trash-2', 'Hold to remove')}</button>`}</td></tr>`).join('') || `<tr><td colspan="2" class="empty">${emptyState({ icon: 'percent', title: 'No extra discounts' })}</td></tr>`}</tbody></table>
            <div class="row gap" style="margin-top:12px">
              <label class="grow">Type<select id="dc-kind" ${dis}><option value="percent">Percent</option><option value="fixed">Fixed</option></select></label>
              <label class="grow">Value<input type="number" id="dc-val" min="0" step="0.01" ${dis} /></label>
              <label class="grow">Payments<input type="number" id="dc-n" min="1" placeholder="All" ${dis} /></label></div>
            <label>Reason<input type="text" id="dc-why" ${dis} /></label>
            <button class="btn" id="dc-add" ${dis}>${holdLabel('plus', 'Hold to add')}</button>
          </section>
        </div>
      </div>
    </section>

    <section class="tab-panel" id="panel-devices" role="tabpanel" aria-labelledby="tab-devices" data-panel="devices" hidden>
      <section class="card"><div class="page-head"><h2>Devices</h2><small class="muted">${inUse}${sub ? ` / ${sub.devices_allowed}` : ''} in use</small></div>
        <table class="stack"><thead><tr><th>Device</th><th>Last seen</th><th></th></tr></thead><tbody>
        ${d.seats.map((s) => `<tr><td data-l="Device">${esc(s.device_name || 'POS')}</td>
          <td data-l="Last seen">${s.revoked_at ? `Signed out ${fmtDateTime(s.revoked_at)}` : `<span title="${esc(fmtDateTime(s.last_seen_at))}">${esc(relTime(s.last_seen_at))}</span>`}</td>
          <td data-l="">${!s.revoked_at && !ro ? `<button class="btn small danger hold" data-kick="${esc(s.id)}">${holdLabel('monitor-off', 'Hold to sign out')}</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="3" class="empty">${emptyState({ icon: 'smartphone', title: 'No devices yet', text: 'Devices appear when the POS is signed in.' })}</td></tr>`}</tbody></table>
      </section>
    </section>

    <section class="tab-panel" id="panel-payments" role="tabpanel" aria-labelledby="tab-payments" data-panel="payments" hidden>
      <div class="grid two">
        <section class="card"><h2>Record a payment</h2>
          ${sub ? `<div class="row gap">
            <label class="grow">Amount (${esc(ocur)})<input type="number" id="pay-amt" min="0" step="0.01" ${dis} /></label>
            <label class="grow">Months<input type="number" id="pay-mon" min="1" max="60" value="${esc(sub.period_months || 1)}" ${dis} /></label></div>
            <label>Receipt number<input type="text" id="pay-ref" ${dis} /></label>
            <label>Note<input type="text" id="pay-note" ${dis} /></label>
            <button class="btn primary hold" id="pay-save" ${dis}>${holdLabel('banknote', 'Hold to record')}</button>` : '<p class="muted">Set the subscription first.</p>'}
        </section>
        <section class="card"><h2>Pay online</h2>
          ${card ? `<p class="status-line muted">${icon('credit-card', 18)}<span>${esc(card.brand || 'Card')} ending ${esc(card.last4 || '')}${card.exp ? ` &middot; ${esc(card.exp)}` : ''}</span></p>` : '<p class="muted">No saved card.</p>'}
          ${sub ? `<div class="row gap"><label class="grow">Months<select id="lk-mon">${periods.filter((p) => p.mode === sub.mode && p.active).map((p) => `<option value="${p.months}">${p.months} month${p.months === 1 ? '' : 's'}</option>`).join('') || '<option value="1">1 month</option>'}</select></label></div>
            <button class="btn" id="lk-make" ${dis}>${icon('link', 16)}Create payment link</button><div id="lk-out"></div>` : '<p class="muted">Set the subscription first.</p>'}
        </section>
      </div>
      <section class="card"><div class="page-head"><h2>Payments</h2><div id="pay-dr" style="min-width:200px"></div></div>
        <table class="stack"><thead><tr><th>Date</th><th>Via</th><th>Reference</th><th>Period</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody id="pay-rows"></tbody></table></section>
    </section>

    <section class="tab-panel" id="panel-people" role="tabpanel" aria-labelledby="tab-people" data-panel="people" hidden>
      <section class="card"><h2>People</h2><table class="stack"><tbody>
        ${d.people.map((p) => `<tr><td data-l="Name">${esc(p.name || '-')}<span class="cell-sub">${esc(p.email || '')}</span></td><td data-l="Role">${esc(p.role || '')}</td></tr>`).join('') || `<tr><td colspan="2" class="empty">${emptyState({ icon: 'users', title: 'No people yet' })}</td></tr>`}</tbody></table></section>
    </section>

    <section class="tab-panel" id="panel-activity" role="tabpanel" aria-labelledby="tab-activity" data-panel="activity" hidden>
      <section class="card"><h2>Activity</h2>
        <div id="act-feed"></div>
        <p class="hint" id="act-note" style="margin:var(--sp-4) 0 0">Payments, device sign-outs and changes made through this dashboard.</p>
      </section>
    </section>`;

  // ---- activity: payments and sign-outs now, then the dashboard's audit log for this business as it loads ----
  const paintFeed = (list) => {
    const feed = root.querySelector('#act-feed'); if (!feed) return;
    feed.innerHTML = list.length ? `<ul class="timeline">${list.map((e) => `<li><span class="tl-ic ${e.tone}">${icon(e.ic, 16)}</span><div class="tl-main"><b>${esc(e.title)}</b><small>${esc(e.sub)}</small><small title="${esc(fmtDateTime(e.at))}">${esc(relTime(e.at))}</small></div></li>`).join('')}</ul>`
      : emptyState({ icon: 'activity', title: 'Nothing yet', text: 'Payments, device sign-outs and changes show up here.' });
  };
  paintFeed(events);
  getAudit().then((rows) => {
    const mine = auditForOrg(rows, org).map((r) => ({ at: r.at, tone: 'muted', ic: 'scroll-text', title: humanAction(r.action), sub: `By ${r.actor_email || 'the system'}${r.table_name ? ` · ${r.table_name}` : ''}` }));
    if (mine.length) paintFeed([...events, ...mine].sort((a, b) => new Date(b.at) - new Date(a.at)));
    const note = root.querySelector('#act-note'); if (note) note.textContent = `Payments, device sign-outs and changes made through this dashboard (matched from the latest ${rows.length} log entries).`;
  }).catch(() => { /* the audit log is optional here */ });

  // ---- tabs (the address changes without reloading, so a tab can be linked to) ----
  const tabBtns = [...root.querySelectorAll('.tab')];
  const selectTab = (k, { focus = false } = {}) => {
    if (!TABS.some(([t]) => t === k)) return;
    current = k;
    tabBtns.forEach((b) => { const on = b.dataset.tab === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    root.querySelectorAll('.tab-panel').forEach((p) => { const on = p.dataset.panel === k; p.hidden = !on; p.classList.toggle('show', on); });
    try { history.replaceState(null, '', `#/business/${encodeURIComponent(org)}${k === 'overview' ? '' : `/${k}`}`); } catch (e) { /* ignore */ }
    root.scrollTop = 0;
  };
  tabBtns.forEach((b, i) => {
    b.onclick = () => selectTab(b.dataset.tab);
    b.onkeydown = (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabBtns.length - 1 }[e.key];
      if (to != null) { e.preventDefault(); selectTab(tabBtns[(to + tabBtns.length) % tabBtns.length].dataset.tab, { focus: true }); }
    };
  });
  root.querySelector(`#panel-${current}`).hidden = false;
  root.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== current; });
  root.querySelector('#act-pay').onclick = () => { selectTab('payments'); root.querySelector('#pay-amt')?.focus(); };
  root.querySelector('#act-days').onclick = () => { selectTab('subscription'); root.querySelector('#free-days')?.focus(); };
  root.querySelector('#act-link').onclick = () => { selectTab('payments'); root.querySelector('#lk-make')?.click(); };

  // ---- payments table with a date filter ----
  let range = null;
  const paintPay = () => {
    const rows = d.payments.filter((p) => !range || ((p.paid_at || p.created_at).slice(0, 10) >= range.from && (p.paid_at || p.created_at).slice(0, 10) <= range.to));
    root.querySelector('#pay-rows').innerHTML = rows.map((p) => { const [t, c, i] = PAY_STATUS[p.status] || [p.status, 'muted', ''];
      return `<tr><td data-l="Date">${fmtDate(p.paid_at || p.created_at)}</td><td data-l="Via">${esc(SOURCES[p.source] || p.source)}</td><td data-l="Reference">${esc(p.reference || '-')}</td>
        <td data-l="Period">${p.period_from ? `${fmtDate(p.period_from)} - ${fmtDate(p.period_to)}` : '-'}</td><td data-l="Amount" class="num">${inMine(p.amount, p.currency)}${p.currency && p.currency !== fx.mine ? `<small class="muted"><br>${esc(fmt(p.amount, p.currency))}${p.charged_currency ? ` &middot; charged ${esc(fmt(p.charged_amount, p.charged_currency))}` : ''}</small>` : ''}</td><td data-l="Status">${badge(t, c, i)}</td></tr>`; }).join('')
      || `<tr><td colspan="6" class="empty">${emptyState({ icon: 'receipt', title: 'No payments', text: 'Recorded and online payments show up here.' })}</td></tr>`;
  };
  mountDateRange(root.querySelector('#pay-dr'), { onChange: (v) => { range = v; paintPay(); } });
  paintPay();

  // ---- subscription form ----
  const form = root.querySelector('#sub-form');
  form.onsubmit = (e) => e.preventDefault();
  form.mode.value = sub?.mode || mode;
  form.status.value = sub?.status || 'trial';
  form.source.value = sub?.source || 'paystack';
  const monthsFor = () => {
    const list = periods.filter((p) => p.mode === form.mode.value && (p.active || p.months === sub?.period_months));
    return list.length ? list : [{ months: 1, discount_percent: 0 }];
  };
  const paintMonths = () => {
    const keep = Number(form.period_months.value || sub?.period_months || 1);
    form.period_months.innerHTML = monthsFor().map((p) => `<option value="${p.months}">${p.months} month${p.months === 1 ? '' : 's'}${p.discount_percent ? ` (${p.discount_percent}% off)` : ''}</option>`).join('');
    form.period_months.value = String(monthsFor().some((p) => p.months === keep) ? keep : monthsFor()[0].months);
  };
  const paintQuote = () => {
    const m = form.mode.value, months = Number(form.period_months.value || 1), own = form.price_per_device_month.value, list = prices[m]?.price_per_device_month;
    const q = quote({ pricePerDevice: own !== '' ? Number(own) : list, devices: Number(form.devices_allowed.value), months,
      periodDiscount: periods.find((p) => p.mode === m && p.months === months)?.discount_percent || 0, clientDiscount: Number(form.discount_percent.value), addonMonthly: emailNow() });
    root.querySelector('#quote').innerHTML = q
      ? `${months} month${months === 1 ? '' : 's'}${q.addon ? ' (with email)' : ''}: ${show(q.base, prices[m]?.currency || fx.base, ocur)} &minus; ${q.periodDiscount}%${q.clientDiscount ? ` &minus; ${q.clientDiscount}%` : ''} = <b>${show(q.total, prices[m]?.currency || fx.base, ocur)}</b>`
      : `<span class="muted">Set the ${esc(m)} price in Pricing.</span>`;
  };
  paintMonths(); paintQuote();
  const emailForm = root.querySelector('#email-card');
  emailForm.addEventListener('input', () => { emailState.enabled = root.querySelector('#em-on').checked; emailState.own = root.querySelector('#em-price').value; paintQuote(); });
  onHold(root.querySelector('#em-save'), async () => {
    const own = root.querySelector('#em-price').value;
    if (own !== '' && !(Number(own) >= 0)) throw new Error('The price must be 0 or more.');
    if (!root.querySelector('#em-on').checked && !(await confirmDialog('Email receipts, email notifications and the email fields disappear for this business.', { title: 'Turn email off?', okLabel: 'Turn off', danger: true }))) return;
    await rpc('dev_set_addons', { p_org: org, p: { email_enabled: root.querySelector('#em-on').checked, email_price_month: own === '' ? null : Number(own) } });
    toast('Saved.'); again();
  });
  form.addEventListener('input', paintQuote);
  form.mode.addEventListener('change', () => { paintMonths(); paintQuote(); });
  root.querySelector('#start-trial').onclick = () => {
    form.status.value = 'trial';
    form.trial_ends_at.value = toInputDate(new Date(Date.now() + Number(settings.default_trial_days ?? 14) * 86400e3));
  };

  const again = () => renderBusiness(root, org, current);
  const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

  onHold(root.querySelector('#sub-save'), async () => {
    const num = (k) => (form[k].value === '' ? null : Number(form[k].value));
    const status = form.status.value;
    if (status === 'active' && !form.current_period_end.value) throw new Error('Set the paid-until date.');
    const payload = {
      mode: form.mode.value, status, source: form.source.value, devices_allowed: num('devices_allowed'), period_months: num('period_months'),
      price_per_device_month: num('price_per_device_month'), discount_percent: num('discount_percent') ?? 0, grace_days_override: num('grace_days_override'),
      trial_ends_at: status === 'trial' ? fromInputDate(form.trial_ends_at.value) : (sub?.trial_ends_at || null),
      current_period_start: sub?.current_period_start || (status === 'active' ? new Date().toISOString() : null),
      current_period_end: fromInputDate(form.current_period_end.value), notes: form.notes.value.trim(),
    };
    if (!(payload.devices_allowed >= 1)) throw new Error('Devices must be at least 1.');
    if (sub && payload.devices_allowed < sub.devices_allowed && inUse > payload.devices_allowed
        && !(await confirmDialog(`${inUse - payload.devices_allowed} device(s) used longest ago will be signed out.`, { title: 'Reduce devices?', okLabel: 'Reduce', danger: true }))) return;
    await rpc('dev_save_subscription', { p_org: org, p: payload });
    toast('Saved.'); again();
  });

  root.querySelectorAll('[data-kick]').forEach((b) => onHold(b, async () => { await rpc('dev_kick_seat', { p_seat: b.dataset.kick }); toast('Signed out.'); again(); }, { ms: 1100 }));
  root.querySelectorAll('[data-rmdisc]').forEach((b) => onHold(b, async () => { await rpc('dev_remove_discount', { p_id: b.dataset.rmdisc }); toast('Removed.'); again(); }, { ms: 1100 }));
  onHold(root.querySelector('#pay-save'), async () => {
    const r = await rpc('dev_record_payment', { p_org: org, p: { amount: root.querySelector('#pay-amt').value, period_months: root.querySelector('#pay-mon').value,
      reference: root.querySelector('#pay-ref').value, note: root.querySelector('#pay-note').value, currency: ocur } });
    toast(`Paid until ${fmtDate(r.period_to)}.`); again();
  });
  onHold(root.querySelector('#free-save'), async () => {
    const r = await rpc('dev_grant_free_days', { p_org: org, p_days: Number(root.querySelector('#free-days').value), p_reason: root.querySelector('#free-why').value });
    toast(`Now until ${fmtDate(r.until)}.`); again();
  });
  onHold(root.querySelector('#dc-add'), async () => {
    await rpc('dev_add_discount', { p_org: org, p: { kind: root.querySelector('#dc-kind').value, value: root.querySelector('#dc-val').value,
      renewals_left: root.querySelector('#dc-n').value, reason: root.querySelector('#dc-why').value } });
    toast('Added.'); again();
  });

  // payment link (online): the server works out the price, we only show the link
  root.querySelector('#lk-make')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const { data, error } = await supabase.functions.invoke('paystack-checkout', { body: { action: 'init', organization_id: org, months: Number(root.querySelector('#lk-mon').value) } });
      if (error || data?.error) throw new Error(data?.error || error.message || 'Could not create the link.');
      root.querySelector('#lk-out').innerHTML = `<div class="calc" style="margin-top:12px"><b>${esc(fmt(data.amount, data.currency))}</b>${data.charge_currency && data.charge_currency !== data.currency ? `<div class="muted">Card payment is taken as ${esc(fmt(data.charge_amount, data.charge_currency))}</div>` : ''}<div class="copy-row" style="margin-top:8px"><code>${esc(data.url)}</code>
        <button type="button" class="btn small" data-copy="${esc(data.url)}" aria-label="Copy">${icon('copy', 16)}</button></div></div>`;
      root.querySelector('#lk-out [data-copy]').onclick = (ev) => copyText(ev.currentTarget.dataset.copy);
    } catch (err) { toast(err.message, 'bad'); } finally { btn.disabled = false; }
  });

  loadSteps(org).then((steps) => { const host = root.querySelector('#cl'); if (host) renderChecklist(host, d, steps, org, () => renderChecklist(host, d, steps, org)); });
}
