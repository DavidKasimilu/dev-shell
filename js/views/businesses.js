import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { esc, stateBadge, fmtDate, SOURCES, icon, emptyState, daysUntil } from '../ui.js';
import { mountDateRange } from '../components/controls.js';

const PRESET_STATES = ['none', 'trial', 'active', 'grace', 'read_only', 'suspended', 'cancelled'];

export async function renderBusinesses(root, preset = '') {
  const { data, error } = await supabase.rpc('dev_list_businesses');
  if (error) throw new Error(error.message);
  const all = (data || []).filter((b) => !b.subscription || b.subscription.mode === state.mode);
  root.innerHTML = `
    ${preset === 'ending' ? `<div class="banner info">${icon('clock', 18)}<span class="grow">Showing trials and renewals ending within 7 days.</span><a class="btn small" href="#/businesses">Show all</a></div>` : ''}
    <div class="toolbar">
      <div class="search grow-s">${icon('search', 18)}<input type="search" id="q" placeholder="Search" /></div>
      <select id="st"><option value="">All states</option><option value="none">Not set up</option><option value="trial">Trial</option><option value="active">Active</option>
        <option value="grace">Grace period</option><option value="read_only">Expired</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option></select>
      <select id="src"><option value="">Any payment type</option>${Object.entries(SOURCES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
      <div id="dr"></div>
      <span class="count" id="count"></span>
    </div>
    <div class="table-wrap"><table class="stack"><thead><tr><th>Business</th><th>State</th><th>Devices</th><th>Ends</th><th>Paid via</th></tr></thead><tbody id="rows"></tbody></table></div>`;
  let range = null;
  if (PRESET_STATES.includes(preset)) root.querySelector('#st').value = preset;
  mountDateRange(root.querySelector('#dr'), { label: 'Any end date', onChange: (v) => { range = v; paint(); } });
  const paint = () => {
    const q = root.querySelector('#q').value.trim().toLowerCase();
    const st = root.querySelector('#st').value, src = root.querySelector('#src').value;
    const soon = (b) => ['trial', 'active'].includes(b.state?.state) && b.state?.ends_at && daysUntil(b.state.ends_at) >= 0 && daysUntil(b.state.ends_at) <= 7;
    const rows = all.filter((b) => (preset !== 'ending' || soon(b)) && (!st || (b.state?.state || 'none') === st)
      && (!src || b.subscription?.source === src)
      && (!range || (b.state?.ends_at && b.state.ends_at.slice(0, 10) >= range.from && b.state.ends_at.slice(0, 10) <= range.to))
      && (!q || [b.name, b.owner_name, b.owner_email].some((x) => String(x || '').toLowerCase().includes(q))));
    root.querySelector('#count').textContent = `${rows.length} of ${all.length}`;
    root.querySelector('#rows').innerHTML = rows.length ? rows.map((b) => `
      <tr class="click" data-org="${esc(b.organization_id)}">
        <td data-l="Business"><span><b>${esc(b.name || 'Unnamed')}</b><span class="cell-sub">${esc(b.owner_email || b.owner_name || '')}</span></span></td>
        <td data-l="State">${stateBadge(b.state?.state || 'none')}</td>
        <td data-l="Devices">${b.subscription ? `${b.seats_active} / ${b.subscription.devices_allowed}` : `${b.seats_active} in use`}</td>
        <td data-l="Ends">${fmtDate(b.state?.ends_at)}</td>
        <td data-l="Paid via">${esc(b.subscription ? (SOURCES[b.subscription.source] || b.subscription.source) : '-')}</td>
      </tr>`).join('') : `<tr><td colspan="5" class="empty">${all.length ? emptyState({ icon: 'search', title: 'No businesses match', text: 'Try a different search or clear a filter.' }) : emptyState({ icon: 'store', title: 'No businesses yet', text: 'Businesses show up here once they register.', action: { label: 'Start onboarding', href: '#/onboard' } })}</td></tr>`;
    root.querySelectorAll('tr[data-org]').forEach((tr) => { tr.onclick = () => { window.location.hash = `#/business/${encodeURIComponent(tr.dataset.org)}`; }; });
  };
  root.querySelector('#q').oninput = paint;
  root.querySelector('#st').onchange = paint;
  root.querySelector('#src').onchange = paint;
  paint();
}
