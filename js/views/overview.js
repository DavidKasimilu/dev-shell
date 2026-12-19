import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { esc, stateBadge, fmtDate, icon, emptyState } from '../ui.js';

export async function renderOverview(root) {
  const [ov, list] = await Promise.all([supabase.rpc('dev_overview'), supabase.rpc('dev_list_businesses')]);
  if (ov.error) throw new Error(ov.error.message);
  if (list.error) throw new Error(list.error.message);
  const o = ov.data || {};
  const rows = (list.data || []).filter((b) => !b.subscription || b.subscription.mode === state.mode);
  const by = o.by_state || {};
  const soon = Date.now() + 7 * 86400e3;
  const waiting = rows.filter((b) => !b.subscription).length;
  const attention = rows.filter((b) => {
    const st = b.state?.state;
    if (['grace', 'read_only', 'suspended'].includes(st)) return true;
    const end = b.state?.ends_at && new Date(b.state.ends_at).getTime();
    return ['trial', 'active'].includes(st) && end && end < soon;
  });
  const kpi = (label, value, hint = '') => `<div class="card kpi"><span>${esc(label)}</span><b>${esc(value)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
  root.innerHTML = `
    <div class="grid kpis">
      ${kpi('Businesses', o.businesses ?? 0, `${o.shops ?? 0} shops`)}
      ${kpi('Active', by.active ?? 0)}
      ${kpi('Trials', by.trial ?? 0)}
      ${kpi('Grace period', by.grace ?? 0)}
      ${kpi('Expired', (by.read_only ?? 0) + (by.suspended ?? 0))}
      ${kpi('Devices', `${o.devices_in_use ?? 0} / ${o.devices_paid ?? 0}`, 'in use / paid')}
    </div>
    ${waiting ? `<a class="notice warn status-line" href="#/onboard">${icon('user-plus', 18)}<span>${waiting} business${waiting === 1 ? '' : 'es'} waiting for a plan</span></a>` : ''}
    <div class="page-head"><h2>Needs attention</h2></div>
    ${attention.length ? `<div class="table-wrap"><table class="stack"><thead><tr><th>Business</th><th>State</th><th>Ends</th><th>Devices</th></tr></thead><tbody>
      ${attention.map((b) => `<tr class="click" data-org="${esc(b.organization_id)}"><td data-l="Business"><b>${esc(b.name || 'Unnamed')}</b></td><td data-l="State">${stateBadge(b.state?.state)}</td>
        <td data-l="Ends">${fmtDate(b.state?.ends_at)}</td><td data-l="Devices">${b.seats_active} / ${b.subscription?.devices_allowed ?? '-'}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card">${emptyState({ icon: 'circle-check', tone: 'ok', title: 'All good', text: 'No trials ending soon, and nothing in grace or expired.' })}</div>`}`;
  root.querySelectorAll('tr[data-org]').forEach((tr) => { tr.onclick = () => { window.location.hash = `#/business/${encodeURIComponent(tr.dataset.org)}`; }; });
}
