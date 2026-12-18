import { supabase } from '../supabase.js';
import { esc, fmtDateTime, icon } from '../ui.js';
import { mountDateRange } from '../components/controls.js';

export async function renderAudit(root) {
  const { data, error } = await supabase.from('platform_audit_log').select('*').order('id', { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const all = data || [];
  const actions = [...new Set(all.map((r) => r.action))].sort();
  root.innerHTML = `
    <div class="toolbar">
      <div class="search grow-s">${icon('search', 18)}<input type="search" id="q" placeholder="Search" /></div>
      <select id="act"><option value="">All actions</option>${actions.map((a) => `<option>${esc(a)}</option>`).join('')}</select>
      <div id="dr"></div>
      <span class="count" id="count"></span>
    </div>
    <div class="table-wrap"><table class="stack"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Where</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>`;
  let range = null;
  mountDateRange(root.querySelector('#dr'), { onChange: (v) => { range = v; paint(); } });
  const paint = () => {
    const q = root.querySelector('#q').value.trim().toLowerCase();
    const act = root.querySelector('#act').value;
    const rows = all.filter((r) => (!act || r.action === act)
      && (!range || (r.at.slice(0, 10) >= range.from && r.at.slice(0, 10) <= range.to))
      && (!q || [r.actor_email, r.action, r.table_name, r.row_id].some((x) => String(x || '').toLowerCase().includes(q))));
    root.querySelector('#count').textContent = `${rows.length} of ${all.length}`;
    root.querySelector('#rows').innerHTML = rows.map((r) => `<tr><td data-l="When">${fmtDateTime(r.at)}</td><td data-l="Who">${esc(r.actor_email || '-')}</td><td data-l="Action"><b>${esc(r.action)}</b></td>
      <td data-l="Where">${esc(r.table_name || '')}</td><td data-l="">${r.detail ? `<button class="btn small" data-d="${r.id}">${icon('eye', 16)}Details</button>` : ''}</td></tr>`).join('')
      || '<tr><td colspan="5" class="empty">Nothing found.</td></tr>';
  };
  root.querySelector('#q').oninput = paint;
  root.querySelector('#act').onchange = paint;
  root.querySelector('#rows').onclick = (e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const row = all.find((r) => String(r.id) === b.dataset.d);
    const wrap = document.createElement('div');
    wrap.className = 'backdrop';
    wrap.innerHTML = `<div class="dialog wide"><h3>${esc(row.action)}</h3><pre class="pre">${esc(JSON.stringify(row.detail, null, 2))}</pre><div class="dialog-actions"><button class="btn primary">Close</button></div></div>`;
    wrap.onclick = (ev) => { if (ev.target === wrap || ev.target.tagName === 'BUTTON') wrap.remove(); };
    document.body.appendChild(wrap);
  };
  paint();
}
