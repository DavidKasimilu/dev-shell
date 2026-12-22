// Small CSV reader and writer. Handles quoted cells, commas inside quotes, line breaks inside quotes, ; and tab separated files, and a BOM.
export function parseCsv(text) {
  const t = String(text).replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false, line = 1, rowLine = 1;
  const push = () => { row.push(cell); cell = ''; };
  const end = () => { push(); if (row.some((c) => c.trim() !== '')) rows.push({ line: rowLine, cells: row }); row = []; rowLine = line + 1; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else { if (c === '\n') line++; cell += c; }
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) push();
    else if (c === '\n') { end(); line++; rowLine = line; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) end();
  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].cells.map((h) => h.trim());
  return { headers, rows: rows.slice(1).map((r) => ({ line: r.line, cells: r.cells })) };
}

const cellOut = (v) => { const s = v == null ? '' : String(v); return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (header, rows) => [header, ...rows].map((r) => r.map(cellOut).join(',')).join('\r\n');

export async function sha256(text) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return `x${text.length}-${h}`; }
}
