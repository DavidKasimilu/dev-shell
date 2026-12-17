import { supabase } from '../supabase.js';
import { esc, fmtDateTime } from '../ui.js';

export async function renderAudit(root) {
  const { data, error } = await supabase.from('platform_audit_log').select('*').order('id', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  root.innerHTML = `<h1>Audit log</h1><p class="muted">Every change a developer makes to prices, rules, subscriptions, payments and devices. The latest 200.</p>
    <div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Where</th><th>Row</th><th></th></tr></thead><tbody>
    ${(data || []).map((r) => `<tr><td>${fmtDateTime(r.at)}</td><td>${esc(r.actor_email || '-')}</td><td>${esc(r.action)}</td><td>${esc(r.table_name || '')}</td><td><small>${esc(r.row_id || '')}</small></td>
      <td>${r.detail ? `<button class="btn small" data-d="${r.id}">Details</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nothing recorded yet.</td></tr>'}</tbody></table></div>`;
  root.querySelectorAll('[data-d]').forEach((b) => {
    b.onclick = () => {
      const row = data.find((r) => String(r.id) === b.dataset.d);
      const wrap = document.createElement('div');
      wrap.className = 'backdrop';
      wrap.innerHTML = `<div class="dialog wide"><h3>${esc(row.action)} ${esc(row.table_name || '')}</h3><pre>${esc(JSON.stringify(row.detail, null, 2))}</pre><div class="dialog-actions"><button class="btn primary">Close</button></div></div>`;
      wrap.onclick = (e) => { if (e.target === wrap || e.target.tagName === 'BUTTON') wrap.remove(); };
      document.body.appendChild(wrap);
    };
  });
}
