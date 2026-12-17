import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { esc, stateBadge, fmtDate, SOURCES } from '../ui.js';

export async function renderBusinesses(root) {
  const { data, error } = await supabase.rpc('dev_list_businesses');
  if (error) throw new Error(error.message);
  const all = (data || []).filter((b) => !b.subscription || b.subscription.mode === state.mode);
  root.innerHTML = `
    <div class="row between"><h1>Businesses</h1></div>
    <div class="toolbar">
      <input type="search" id="q" placeholder="Search business, owner or email" />
      <select id="st"><option value="">All states</option><option value="none">Not set up</option><option value="trial">Trial</option><option value="active">Active</option>
        <option value="grace">Grace period</option><option value="read_only">Expired</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option></select>
      <span class="muted" id="count"></span>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Business</th><th>Owner</th><th>Shops</th><th>State</th><th>Devices</th><th>Ends</th><th>Paid via</th></tr></thead><tbody id="rows"></tbody></table></div>`;
  const paint = () => {
    const q = root.querySelector('#q').value.trim().toLowerCase();
    const st = root.querySelector('#st').value;
    const rows = all.filter((b) => (!st || (b.state?.state || 'none') === st)
      && (!q || [b.name, b.owner_name, b.owner_email].some((x) => String(x || '').toLowerCase().includes(q))));
    root.querySelector('#count').textContent = `${rows.length} of ${all.length}`;
    root.querySelector('#rows').innerHTML = rows.length ? rows.map((b) => `
      <tr class="click" data-org="${esc(b.organization_id)}">
        <td><b>${esc(b.name || 'Unnamed')}</b></td>
        <td>${esc(b.owner_name || '-')}<br><small class="muted">${esc(b.owner_email || '')}</small></td>
        <td>${b.shops}</td><td>${stateBadge(b.state?.state || 'none')}</td>
        <td>${b.subscription ? `${b.seats_active} / ${b.subscription.devices_allowed}` : `${b.seats_active} in use`}</td>
        <td>${fmtDate(b.state?.ends_at)}</td><td>${esc(b.subscription ? (SOURCES[b.subscription.source] || b.subscription.source) : '-')}</td>
      </tr>`).join('') : '<tr><td colspan="7" class="empty">No businesses match.</td></tr>';
    root.querySelectorAll('tr[data-org]').forEach((tr) => { tr.onclick = () => { window.location.hash = `#/business/${encodeURIComponent(tr.dataset.org)}`; }; });
  };
  root.querySelector('#q').oninput = paint;
  root.querySelector('#st').onchange = paint;
  paint();
}
