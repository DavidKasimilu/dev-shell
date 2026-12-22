// Import: bring a client's existing data in. Upload a CSV, match its columns, run a dry run, then commit.
// Nothing touches the business until the commit, and a snapshot is saved first. A committed batch can be rolled back.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { openModal, esc, toast, icon, badge, emptyState, onHold, holdLabel, fmtDateTime, downloadText } from '../ui.js';
import { parseCsv, toCsv, sha256 } from '../csv.js';
import { KINDS, KIND_LIST, guessMapping, templateCsv } from '../imports.js';
import { saveSnapshot } from '../snapshots.js';
import { forgetBusinesses } from '../data.js';

const enc = encodeURIComponent;
const CHUNK = 500, MAX_ROWS = 5000;
const STATUS = { staged: ['Not checked', 'muted'], checked: ['Checked', 'info'], committed: ['Imported', 'ok'], rolled_back: ['Rolled back', 'warn'] };
const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };

export async function renderImport(root, org) {
  if (!org) { root.innerHTML = `<div class="notice info">${icon('info', 18)}<span>Open a business and use "Import data" on its Data tab.</span></div>`; return; }
  const ro = !state.canWrite();
  const det = await rpc('dev_business_detail', { p_org: org });
  const shops = [...det.shops].sort((a, b) => (a.id < b.id ? -1 : 1));
  const bizName = shops[0]?.name || 'Business';
  const crumb = document.getElementById('crumb-title'); if (crumb) crumb.textContent = `Import: ${bizName}`;

  const S = { shop: shops[0]?.id, kind: '', file: null, map: {}, batch: null, result: null, busy: false };
  root.innerHTML = `
    <div class="page-head"><div><h2>Import data</h2><p class="muted">${esc(bizName)}. Bring the client's existing products, suppliers and customers into a shop. Nothing is changed until the last step, a snapshot is saved first, and you can undo an import afterwards.</p></div>
      <div class="biz-actions"><a class="btn" href="#/business/${enc(org)}/data">${icon('arrow-left', 16)}Back to the business</a></div></div>
    ${ro ? `<div class="notice warn">${icon('eye', 18)}<span>Read only. You can look at past imports but not start one.</span></div>` : ''}
    <div id="imp-main"></div>
    <section class="card" style="margin-top:var(--sp-5)"><h2>Past imports</h2><div id="imp-hist"></div></section>`;
  const main = root.querySelector('#imp-main'), hist = root.querySelector('#imp-hist');

  // ---------- history ----------
  const loadHist = async () => {
    let list = [];
    try { list = await rpc('dev_import_list', { p_org: org }); }
    catch (e) { hist.innerHTML = `<div class="notice bad">${esc(e.message)}. Has the import migration (20261234) been run?</div>`; return; }
    hist.innerHTML = list.length ? `<div class="table-wrap"><table class="stack"><thead><tr><th>When</th><th>What</th><th>Shop</th><th>Rows</th><th>Status</th><th></th></tr></thead><tbody>${list.map((b) => {
      const [t, tone] = STATUS[b.status] || [b.status, 'muted'];
      return `<tr><td data-l="When">${fmtDateTime(b.created_at)}<br><small class="muted">${esc(b.created_by_email || '')}</small></td>
        <td data-l="What"><b>${esc(KINDS[b.kind]?.label || b.kind)}</b><br><small class="muted">${esc(b.file_name || '')}</small></td><td data-l="Shop">${esc(b.shop_name || '')}</td>
        <td data-l="Rows">${b.row_count}${b.status === 'committed' || b.status === 'rolled_back' ? `<br><small class="muted">${b.create_count} added, ${b.skip_count} left out</small>` : b.error_count ? `<br><small class="muted">${b.error_count} with errors</small>` : ''}</td>
        <td data-l="Status">${badge(t, tone)}</td>
        <td data-l="">${b.status === 'committed' ? `<button class="btn small danger hold" type="button" data-rb="${b.id}" ${ro ? 'disabled' : ''}>${holdLabel('rotate-ccw', 'Hold to undo')}</button>`
          : (b.status === 'staged' || b.status === 'checked') ? `<button class="btn small" type="button" data-dc="${b.id}" ${ro ? 'disabled' : ''}>Discard</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`
      : emptyState({ icon: 'inbox', title: 'No imports yet', text: 'Start one above.' });
    hist.querySelectorAll('[data-rb]').forEach((b) => onHold(b, async () => {
      const r = await rpc('dev_import_rollback', { p_batch: b.dataset.rb });
      if (r.ok) { toast(`Removed ${r.removed} row${r.removed === 1 ? '' : 's'}.`); forgetBusinesses(); loadHist(); }
      else showBlockers(r.blockers);
    }, { ms: 1400 }));
    hist.querySelectorAll('[data-dc]').forEach((b) => { b.onclick = async () => { try { await rpc('dev_import_discard', { p_batch: b.dataset.dc }); toast('Discarded.'); loadHist(); } catch (e) { toast(e.message, 'bad'); } }; });
  };
  const showBlockers = (list) => {
    const m = openModal(`<h3>This import can't be undone</h3><p>Nothing was removed. These rows are already in use, for example sold, counted or used by other items:</p>
      <div class="table-wrap"><table><thead><tr><th>Row</th><th>Used by</th><th>Times</th></tr></thead><tbody>${(list || []).map((x) => `<tr><td>${esc(x.name || x.row_id)}</td><td>${esc(x.used_by || '')}</td><td>${x.count ?? ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="dialog-actions"><button class="btn primary" type="button" data-x>Close</button></div>`);
    m.el.querySelector('[data-x]').onclick = m.close;
  };

  // ---------- step 1: what and which file ----------
  const stepPick = () => {
    S.file = null; S.batch = null; S.result = null; S.map = {};
    main.innerHTML = `<section class="card"><h2>1. What are you bringing in?</h2>
      <p class="muted">Do these in order: categories and suppliers first if the client has a list of them, then products, then customers.</p>
      <label>Shop<select id="im-shop">${shops.map((s) => `<option value="${esc(s.id)}" ${s.id === S.shop ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      <div class="pick" id="im-kinds">${KIND_LIST.map(([k, v]) => `<button type="button" data-k="${k}" class="${k === S.kind ? 'on' : ''}"><b>${esc(v.label)}</b><small>${esc(v.hint)}</small></button>`).join('')}</div>
      <div id="im-file" ${S.kind ? '' : 'hidden'}></div></section>`;
    main.querySelector('#im-shop').onchange = (e) => { S.shop = e.target.value; };
    main.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { S.kind = b.dataset.k; main.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('on', x === b)); paintFile(); }; });
    if (S.kind) paintFile();
  };
  const paintFile = () => {
    const box = main.querySelector('#im-file'); box.hidden = false;
    box.innerHTML = `<div class="notice info" style="margin-top:var(--sp-4)">${icon('info', 18)}<span>Use a CSV file (in Excel: Save as, CSV). The first row must be the column names. Up to ${MAX_ROWS.toLocaleString()} rows.
      <button class="btn small" type="button" id="im-tpl" style="margin-left:8px">${icon('download', 14)}Download the ${esc(KINDS[S.kind].label.toLowerCase())} template</button></span></div>
      <label>The client's file<input type="file" id="im-f" accept=".csv,.txt,text/csv" ${ro ? 'disabled' : ''} /></label>`;
    box.querySelector('#im-tpl').onclick = () => { const [h, ex] = templateCsv(S.kind); downloadText(`${S.kind}-template.csv`, toCsv(h, [ex])); };
    box.querySelector('#im-f').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const text = await f.text(), p = parseCsv(text);
        if (!p.headers.length) throw new Error('That file looks empty.');
        if (p.rows.length > MAX_ROWS) throw new Error(`The file has ${p.rows.length.toLocaleString()} rows. A batch holds ${MAX_ROWS.toLocaleString()}. Split it into parts.`);
        if (!p.rows.length) throw new Error('The file has a header but no rows.');
        S.file = { name: f.name, text, ...p }; S.map = guessMapping(S.kind, p.headers); stepMap();
      } catch (err) { toast(err.message, 'bad'); }
    };
  };

  // ---------- step 2: match columns ----------
  const mapped = (row) => Object.fromEntries(Object.entries(S.map).filter(([, i]) => i !== '' && i != null && i >= 0).map(([k, i]) => [k, (row.cells[i] ?? '').trim()]));
  const stepMap = () => {
    const K = KINDS[S.kind], H = S.file.headers;
    main.innerHTML = `<section class="card"><h2>2. Match the columns</h2>
      <p class="muted">${esc(S.file.name)}: ${S.file.rows.length.toLocaleString()} rows. Say which column of the client's file holds each piece of information. Fields marked * are needed.</p>
      <div class="table-wrap"><table class="stack"><thead><tr><th>We need</th><th>Column in the client's file</th><th>First rows</th></tr></thead><tbody>${K.fields.map(([key, label, req]) => `<tr>
        <td data-l="We need"><b>${esc(label)}</b>${req ? ' *' : ''}</td>
        <td data-l="Column"><select data-f="${key}"><option value="">(not in the file)</option>${H.map((h, i) => `<option value="${i}" ${S.map[key] === i ? 'selected' : ''}>${esc(h || `Column ${i + 1}`)}</option>`).join('')}</select></td>
        <td data-l="First rows" class="muted" data-pv="${key}"></td></tr>`).join('')}</tbody></table></div>
      <div class="dialog-actions" style="justify-content:flex-start"><button class="btn" type="button" id="mp-back">Back</button><button class="btn primary" type="button" id="mp-go" ${ro ? 'disabled' : ''}>Check the file${icon('arrow-right', 16)}</button></div></section>`;
    const prev = () => main.querySelectorAll('[data-pv]').forEach((td) => { const i = S.map[td.dataset.pv]; td.textContent = i == null ? '' : S.file.rows.slice(0, 3).map((r) => r.cells[i] ?? '').join('  |  '); });
    main.querySelectorAll('[data-f]').forEach((s) => { s.onchange = () => { if (s.value === '') delete S.map[s.dataset.f]; else S.map[s.dataset.f] = Number(s.value); prev(); }; });
    prev();
    main.querySelector('#mp-back').onclick = stepPick;
    main.querySelector('#mp-go').onclick = () => {
      const miss = K.fields.filter(([k, , req]) => req && S.map[k] == null).map(([, l]) => l);
      if (miss.length) return toast(`Choose a column for: ${miss.join(', ')}.`, 'bad');
      runCheck();
    };
  };

  // ---------- step 3: stage and dry run ----------
  const progress = (text, f) => { main.innerHTML = `<section class="card"><h2>Checking the file</h2><p class="muted" id="pg-t">${esc(text)}</p><div class="meter"><i style="width:${Math.max(3, Math.round(f * 100))}%"></i></div><p class="hint">Nothing is being added to the business yet.</p></section>`; };
  const runCheck = async () => {
    try {
      progress('Starting', 0.02);
      const hash = await sha256(`${S.kind}|${S.shop}|${S.file.text}`);
      if (S.batch) { await rpc('dev_import_discard', { p_batch: S.batch }).catch(() => {}); S.batch = null; }
      const b = await rpc('dev_import_begin', { p_org: org, p_shop: S.shop, p_kind: S.kind, p_file_name: S.file.name, p_hash: hash });
      S.batch = b.id;
      if (b.duplicate_of && !window.confirm('This exact file was already uploaded for this shop (see Past imports). Check it again anyway?')) { await rpc('dev_import_discard', { p_batch: S.batch }); S.batch = null; return stepMap(); }
      const rows = S.file.rows.map((r) => ({ n: r.line, d: mapped(r) }));
      for (let i = 0; i < rows.length; i += CHUNK) {
        progress(`Sending rows ${i + 1} to ${Math.min(i + CHUNK, rows.length)} of ${rows.length}`, 0.05 + 0.75 * (i / rows.length));
        await rpc('dev_import_add_rows', { p_batch: S.batch, p_rows: rows.slice(i, i + CHUNK) });
      }
      progress('Checking every row', 0.9);
      S.result = await rpc('dev_import_check', { p_batch: S.batch });
      await showResult();
      loadHist();
    } catch (e) { toast(e.message, 'bad'); stepMap(); }
  };

  const showResult = async () => {
    const r = S.result, clean = r.error_count === 0;
    const problems = await rpc('dev_import_rows', { p_batch: S.batch, p_filter: 'problems', p_limit: 300, p_offset: 0 });
    const label = (d) => d.name || d.barcode || d.sku || Object.values(d).find((v) => v) || '';
    main.innerHTML = `<section class="card"><h2>3. Result of the check</h2>
      <div class="card strip"><div><span>Rows in file</span><b>${r.row_count}</b></div><div><span>Will be added</span><b>${r.create_count}</b></div><div><span>Left out (already there)</span><b>${r.skip_count}</b></div>
        <div><span>With errors</span><b>${r.error_count}</b></div><div><span>Warnings</span><b>${r.warning_count}</b></div></div>
      ${clean ? `<div class="notice ok">${icon('circle-check', 18)}<span>No errors. ${r.create_count} ${esc(KINDS[S.kind].label.toLowerCase())} will be added to the shop.</span></div>`
        : `<div class="notice bad">${icon('circle-alert', 18)}<span>${r.error_count} row${r.error_count === 1 ? ' has' : 's have'} errors. Fix the file and check it again. Nothing was added.</span></div>`}
      ${problems.length ? `<div class="table-wrap scroll" style="max-height:360px"><table class="stack"><thead><tr><th>Row</th><th>What the file says</th><th>Problem</th></tr></thead><tbody>${problems.map((p) => `<tr>
        <td data-l="Row">${p.row_no}</td><td data-l="File">${esc(label(p.data))}</td>
        <td data-l="Problem">${(p.errors || []).map((x) => `<div class="err-line">${icon('circle-alert', 14)} ${esc(x)}</div>`).join('')}${(p.warnings || []).map((x) => `<div class="muted">${icon('triangle-alert', 14)} ${esc(x)}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>
        ${problems.length >= 300 ? '<p class="hint">Showing the first 300 rows with problems. Download the list for all of them.</p>' : ''}` : ''}
      <div class="dialog-actions" style="justify-content:flex-start;flex-wrap:wrap">
        <button class="btn" type="button" id="rs-new">Upload a fixed file</button>
        ${problems.length ? `<button class="btn" type="button" id="rs-dl">${icon('download', 14)}Download the problem list</button>` : ''}
        ${clean && r.create_count > 0 ? `<button class="btn primary hold" type="button" id="rs-commit" ${ro ? 'disabled' : ''}>${holdLabel('check', `Hold to add ${r.create_count}`)}</button>` : ''}</div>
      ${clean && r.create_count > 0 ? '<p class="hint">A snapshot of this business is saved first, then the rows are added in one step. If anything fails, nothing is added.</p>' : ''}</section>`;
    main.querySelector('#rs-new').onclick = async () => { if (S.batch) await rpc('dev_import_discard', { p_batch: S.batch }).catch(() => {}); S.batch = null; loadHist(); stepPick(); };
    main.querySelector('#rs-dl')?.addEventListener('click', async () => {
      const all = await rpc('dev_import_rows', { p_batch: S.batch, p_filter: 'problems', p_limit: 1000, p_offset: 0 });
      downloadText(`${S.kind}-problems.csv`, toCsv(['Row', 'What the file says', 'Type', 'Problem'], all.flatMap((p) => [...(p.errors || []).map((x) => [p.row_no, label(p.data), 'Error', x]), ...(p.warnings || []).map((x) => [p.row_no, label(p.data), 'Warning', x])])));
    });
    const go = main.querySelector('#rs-commit');
    if (go) onHold(go, async () => {
      progress('Saving a snapshot first', 0.1);
      let snap;
      try { snap = await saveSnapshot(org, `Before importing ${S.kind}`, (t, f) => progress(t, 0.1 + 0.6 * f)); }
      catch (e) { toast(e.message, 'bad'); return showResult(); }
      progress('Adding the rows', 0.85);
      try {
        const res = await rpc('dev_import_commit', { p_batch: S.batch, p_snapshot: snap.id });
        forgetBusinesses(); S.batch = null; loadHist();
        main.innerHTML = `<section class="card"><h2>Done</h2><div class="notice ok">${icon('circle-check', 18)}<span>Added ${res.created} ${esc(KINDS[S.kind].label.toLowerCase())}${res.categories_created ? `, and created ${res.categories_created} categor${res.categories_created === 1 ? 'y' : 'ies'}` : ''}${res.skipped ? `. ${res.skipped} were already there and left alone` : ''}.</span></div>
          <p class="muted">You can undo this from Past imports while nothing has used the new rows.</p><button class="btn primary" type="button" id="dn-more">Import something else</button></section>`;
        main.querySelector('#dn-more').onclick = () => { S.kind = ''; stepPick(); };
      } catch (e) { toast(e.message, 'bad'); S.result = null; stepMap(); }
    }, { ms: 1400 });
  };

  stepPick();
  loadHist();
}
