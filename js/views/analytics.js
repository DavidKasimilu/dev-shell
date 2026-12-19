// Analytics: money, businesses, devices, app versions. Read-only.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { esc, icon, fmtMoney } from '../ui.js';
import { localizeAnalytics } from '../fx.js';
import { mountDateRange } from '../components/controls.js';

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const compact = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const MONTH = (s) => new Date(`${s}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short' });

export async function renderAnalytics(root) {
  const today = new Date(); const ago = new Date(today); ago.setDate(ago.getDate() - 29);
  let range = { from: ymd(ago), to: ymd(today) };
  root.innerHTML = `<div class="toolbar"><div id="dr"></div><span class="count" id="note"></span></div><div id="body"><div class="loading">Loading...</div></div>`;
  const dr = mountDateRange(root.querySelector('#dr'), { value: range, label: 'Last 30 days', onChange: (v) => { range = v || { from: ymd(ago), to: ymd(today) }; load(); } });
  const load = async () => {
    const body = root.querySelector('#body');
    const { data, error } = await supabase.rpc('dev_analytics', { p_from: range.from, p_to: range.to, p_mode: state.mode });
    localizeAnalytics(data);
    if (error) { body.innerHTML = `<div class="notice bad">${esc(error.message)}</div>`; return; }
    paint(body, data);
  };
  await load();
}

function paint(body, a) {
  const cur = a.currency;
  const st = a.by_state || {};
  const conv = a.subs_created ? Math.round((100 * a.subs_converted) / a.subs_created) : null;
  const kpi = (label, value, hint = '') => `<div class="card kpi"><span>${esc(label)}</span><b>${esc(value)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
  const rev = a.revenue_by_source || {};
  body.innerHTML = `
    <div class="grid kpis">
      ${kpi('Monthly revenue', fmtMoney(a.mrr, cur), 'MRR')}
      ${kpi('Yearly', fmtMoney(a.arr, cur), 'ARR')}
      ${kpi('Revenue', fmtMoney(a.revenue_total, cur), `${a.payments_count} payment${a.payments_count === 1 ? '' : 's'}`)}
      ${kpi('Active', st.active ?? 0, `${st.trial ?? 0} on trial`)}
      ${kpi('Devices', `${a.devices_in_use} / ${a.devices_paid}`, 'in use / paid')}
      ${kpi('Active devices', a.active_24h, `${a.active_7d} in 7 days`)}
      ${kpi('Trial to paid', conv == null ? '-' : `${conv}%`, `${a.subs_converted} of ${a.subs_created} new`)}
      ${kpi('Renewals, 14 days', fmtMoney(a.renewals_14d?.amount, cur), `${a.renewals_14d?.count ?? 0} business${a.renewals_14d?.count === 1 ? '' : 'es'}`)}
    </div>
    <section class="card viz" id="chart-card"><div class="page-head"><h2>Revenue by month</h2><div class="row-actions" style="margin:0">
      <button class="btn small" type="button" id="tgl">${icon('scroll-text', 16)}Table</button></div></div>
      <div class="legend"><span><i class="sw s1"></i>Online payment</span><span><i class="sw s2"></i>Direct</span></div>
      <div id="chart"></div><div id="tbl" hidden></div><div class="tip" id="tip" hidden></div></section>
    <div class="grid two">
      <section class="card"><h2>Billing states</h2><table class="stack"><tbody>${Object.entries(st).map(([k, n]) => `<tr><td data-l="State">${esc(LABEL[k] || k)}</td><td data-l="Businesses">${n}</td></tr>`).join('') || '<tr><td class="empty">No subscriptions.</td></tr>'}</tbody></table>
        <p class="status-line muted" style="margin:10px 0 0">${icon('circle-alert', 16)}<span>${a.failed} failed, ${a.pending_stuck} stuck pending</span></p></section>
      <section class="card"><h2>Top businesses</h2><table class="stack"><tbody>${(a.top || []).map((t) => `<tr class="click" data-org="${esc(t.organization_id)}"><td data-l="Business">${esc(t.name || 'Unnamed')}</td><td data-l="Revenue">${fmtMoney(t.revenue, cur)}</td></tr>`).join('') || '<tr><td class="empty">No payments in this period.</td></tr>'}</tbody></table></section>
    </div>
    <div class="grid two">
      <section class="card"><h2>POS app versions</h2>${versions(a.app_versions || [])}</section>
      <section class="card"><h2>Revenue by source</h2><table class="stack"><tbody>
        <tr><td data-l="Source">Online payment</td><td data-l="Amount">${fmtMoney(rev.paystack || 0, cur)}</td></tr>
        <tr><td data-l="Source">Direct</td><td data-l="Amount">${fmtMoney(rev.cash || 0, cur)}</td></tr>
        ${a.sales ? `<tr><td data-l="Sold through POS">${a.sales.count} sales</td><td data-l="Amount">${Number(a.sales.total || 0).toLocaleString('en-US')} <small class="muted">shop currency</small></td></tr>` : ''}</tbody></table></section>
    </div>`;
  body.querySelectorAll('tr[data-org]').forEach((tr) => { tr.onclick = () => { window.location.hash = `#/business/${encodeURIComponent(tr.dataset.org)}`; }; });
  chart(body, a);
}

const LABEL = { active: 'Active', trial: 'Trial', grace: 'Grace period', read_only: 'Expired', suspended: 'Suspended', cancelled: 'Cancelled', none: 'Not set up' };

function versions(list) {
  if (!list.length) return '<div class="empty">No devices reported.</div>';
  const max = Math.max(...list.map((v) => v.devices));
  return `<div class="hbars">${list.map((v) => `<div class="hb"><span>${esc(v.version)}</span><div class="bar"><i style="width:${Math.max(4, (100 * v.devices) / max)}%"></i></div><b>${v.devices}</b></div>`).join('')}</div>`;
}

function chart(body, a) {
  const rows = a.monthly || [];
  const W = 640, H = 230, L = 44, B = 26, T = 10, R = 8;
  const max = Math.max(1, ...rows.map((r) => r.paystack + r.cash));
  const mag = 10 ** Math.floor(Math.log10(max / 3)); const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => max / x <= 3) || 10 * mag; const top = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / rows.length, bw = Math.min(34, slot * 0.62);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue by month, online payment and direct" class="vz">`;
  for (let i = 0; i <= top / step; i++) { const v = step * i; svg += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${compact(v)}</text>`; }
  rows.forEach((r, i) => {
    const x = L + slot * i + (slot - bw) / 2;
    const hp = y(0) - y(r.paystack), hc = y(0) - y(r.cash);
    if (r.paystack > 0) svg += `<path class="s1f" d="${roundTop(x, y(r.paystack), bw, hp, r.cash > 0 ? 0 : 4)}"/>`;
    if (r.cash > 0) svg += `<path class="s2f" d="${roundTop(x, y(r.paystack + r.cash) , bw, hc - (r.paystack > 0 ? 2 : 0), 4)}"/>`;
    svg += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" class="ax">${MONTH(r.month)}</text>`;
    svg += `<rect class="hit" data-i="${i}" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" fill="transparent"/>`;
  });
  svg += '</svg>';
  const c = body.querySelector('#chart'); c.innerHTML = svg;
  const tip = body.querySelector('#tip'), card = body.querySelector('#chart-card');
  const show = (e) => {
    const i = Number(e.target.dataset.i); if (Number.isNaN(i)) return;
    const r = rows[i]; const box = card.getBoundingClientRect();
    tip.hidden = false;
    tip.innerHTML = `<b>${esc(r.month)}</b><br>Online payment ${fmtMoney(r.paystack, a.currency)}<br>Direct ${fmtMoney(r.cash, a.currency)}<br><b>Total ${fmtMoney(r.paystack + r.cash, a.currency)}</b>`;
    const x = Math.min(Math.max(8, e.clientX - box.left + 12), box.width - tip.offsetWidth - 8);
    tip.style.left = `${x}px`; tip.style.top = `${Math.max(40, e.clientY - box.top - 70)}px`;
  };
  c.addEventListener('pointermove', show); c.addEventListener('pointerdown', show); c.addEventListener('pointerleave', () => { tip.hidden = true; });
  body.querySelector('#tbl').innerHTML = `<table class="stack"><thead><tr><th>Month</th><th>Online payment</th><th>Direct</th><th>Total</th></tr></thead><tbody>${rows.map((r) => `<tr><td data-l="Month">${esc(r.month)}</td><td data-l="Paystack">${fmtMoney(r.paystack, a.currency)}</td><td data-l="Direct">${fmtMoney(r.cash, a.currency)}</td><td data-l="Total">${fmtMoney(r.paystack + r.cash, a.currency)}</td></tr>`).join('')}</tbody></table>`;
  body.querySelector('#tgl').onclick = () => { const t = body.querySelector('#tbl'); t.hidden = !t.hidden; c.hidden = !t.hidden; };
}

// a bar with rounded top corners only (r) and a flat bottom
function roundTop(x, y0, w, h, r) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y0 + h} V${y0 + rr} Q${x},${y0} ${x + rr},${y0} H${x + w - rr} Q${x + w},${y0} ${x + w},${y0 + rr} V${y0 + h} Z`;
}
