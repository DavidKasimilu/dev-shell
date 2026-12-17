import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { esc, stateBadge, fmtDate } from '../ui.js';

export async function renderOverview(root) {
  const [ov, list] = await Promise.all([supabase.rpc('dev_overview'), supabase.rpc('dev_list_businesses')]);
  if (ov.error) throw new Error(ov.error.message);
  if (list.error) throw new Error(list.error.message);
  const o = ov.data || {};
  const rows = (list.data || []).filter((b) => !b.subscription || b.subscription.mode === state.mode);
  const by = o.by_state || {};
  const soon = Date.now() + 7 * 86400e3;
  const attention = rows.filter((b) => {
    const st = b.state?.state;
    if (['grace', 'read_only', 'suspended'].includes(st)) return true;
    const end = b.state?.ends_at && new Date(b.state.ends_at).getTime();
    return ['trial', 'active'].includes(st) && end && end < soon;
  });
  const card = (label, value, hint = '') => `<div class="card kpi"><span>${esc(label)}</span><b>${esc(value)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
  root.innerHTML = `
    <h1>Overview</h1>
    <div class="grid kpis">
      ${card('Businesses', o.businesses ?? 0, `${o.shops ?? 0} shops`)}
      ${card('With a subscription', o.with_subscription ?? 0, `${(o.businesses ?? 0) - (o.with_subscription ?? 0)} not set up yet`)}
      ${card('Devices paid for', o.devices_paid ?? 0)}
      ${card('Devices signed in', o.devices_in_use ?? 0)}
      ${card('Active', by.active ?? 0)}
      ${card('Trials', by.trial ?? 0)}
      ${card('In grace period', by.grace ?? 0)}
      ${card('Expired / suspended', (by.read_only ?? 0) + (by.suspended ?? 0))}
    </div>
    ${rows.some((b) => !b.subscription) ? `<div class="notice warn">${list.data.filter((b) => !b.subscription).length} registered business(es) have no plan yet. <a href="#/onboard">Onboard them</a></div>` : ''}
    <h2>Needs attention <small class="muted">(${state.mode} mode)</small></h2>
    ${attention.length ? `<div class="table-wrap"><table><thead><tr><th>Business</th><th>State</th><th>Ends</th><th>Devices</th></tr></thead><tbody>
      ${attention.map((b) => `<tr class="click" data-org="${esc(b.organization_id)}"><td>${esc(b.name || 'Unnamed')}</td><td>${stateBadge(b.state?.state)}</td>
        <td>${fmtDate(b.state?.ends_at)}</td><td>${b.seats_active} / ${b.subscription?.devices_allowed ?? '-'}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">Nothing needs attention right now.</div>'}`;
  root.querySelectorAll('tr[data-org]').forEach((tr) => { tr.onclick = () => { window.location.hash = `#/business/${encodeURIComponent(tr.dataset.org)}`; }; });
}
