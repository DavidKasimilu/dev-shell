import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { CONFIG, VERSION } from '../config.js';
import { esc, toast, onHold, holdLabel, icon } from '../ui.js';
import { changePin } from './auth.js';
import { fx, loadFx, rateLine, fmt } from '../fx.js';

export async function renderSettings(root) {
  const { data: admins } = await supabase.from('platform_admins').select('email, display_name, role, pin_changed, disabled');
  root.innerHTML = `
    <div class="grid two">
      <form class="card" id="pin-form" autocomplete="off">
        <h2>Change PIN</h2>
        <label>Current PIN<input type="password" name="cur" inputmode="numeric" autocomplete="current-password" /></label>
        <label>New PIN<input type="password" name="next" inputmode="numeric" autocomplete="new-password" /></label>
        <label>Repeat new PIN<input type="password" name="again" inputmode="numeric" autocomplete="new-password" /></label>
        <button class="btn" type="button" id="pin-save">${holdLabel('key-round', 'Hold to save')}</button>
      </form>
      <div class="card">
        <h2>Developers</h2>
        <table class="stack"><tbody>
          ${(admins || []).map((a) => `<tr><td data-l="Email">${esc(a.email)}${a.disabled ? ' (off)' : ''}</td><td data-l="Role">${esc(a.role)}</td><td data-l="PIN">${a.pin_changed ? 'Own PIN' : '<span class="badge warn">Starting PIN</span>'}</td></tr>`).join('')}
        </tbody></table>
      </div>
    </div>
    ${currencyCards()}
    <div class="card" id="pay-card">
      <div class="page-head"><h2>Online payment</h2><button class="btn small" id="ps-check">${icon('refresh-cw', 16)}Check</button></div>
      <div id="ps-status" class="muted">Not checked yet.</div>
    </div>
    <p class="hint">Devs ver${esc(VERSION)}</p>`;
  wireCurrency(root, () => renderSettings(root));
  const form = root.querySelector('#pin-form');
  form.onsubmit = (e) => e.preventDefault();
  onHold(form.querySelector('#pin-save'), async () => {
    if (form.next.value !== form.again.value) throw new Error('The two new PINs are not the same.');
    await changePin(state.admin.email, form.cur.value, form.next.value);
    toast('PIN changed.'); form.reset();
  });
  const check = async () => {
    const box = root.querySelector('#ps-status');
    box.textContent = 'Checking...';
    const { data, error } = await supabase.functions.invoke('paystack-checkout', { body: { action: 'status' } });
    if (error || !data) { box.innerHTML = `<span class="badge bad">Not deployed</span>`; return; }
    const row = (label, ok) => `<div class="status-line">${icon(ok ? 'circle-check' : 'circle-alert', 18)}<span>${esc(label)}</span><span class="badge ${ok ? 'ok' : 'bad'}">${ok ? 'Set' : 'Missing'}</span></div>`;
    box.innerHTML = row('Test secret key', data.test) + row('Live secret key', data.live) + row('Renewal secret', data.cron);
  };
  root.querySelector('#ps-check').onclick = check;
}

// ---- Currency: each developer's own display currency, and the exchange rates every conversion uses ----
const CUR_NAMES = { KES: 'Kenyan shilling', TZS: 'Tanzanian shilling', USD: 'US dollar', UGX: 'Ugandan shilling', EUR: 'Euro', GBP: 'Pound sterling', RWF: 'Rwandan franc' };

function currencyCards() {
  if (!fx.loaded) return `<div class="card"><h2>Currency</h2><div class="notice warn status-line">${icon('triangle-alert', 18)}<span>Currency is not set up on the server yet. Run <code>20261229_currency.sql</code> in Supabase, then reload.</span></div></div>`;
  const codes = Object.keys(fx.rates).sort((a, b) => (a === fx.base ? -1 : b === fx.base ? 1 : a.localeCompare(b)));
  const ro = !state.canWrite() ? 'disabled' : '';
  const row = (c) => {
    if (c === fx.base) return `<tr><td data-l="Currency"><b>${c}</b> <span class="badge muted">Base</span></td><td data-l="Rate">All prices are saved in ${c}</td><td data-l="Updated"></td></tr>`;
    const p = fx.rates[c].per_base, weak = p > 1;
    const v = weak ? p : 1 / p;
    const when = fx.rates[c].updated_at ? new Date(fx.rates[c].updated_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
    return `<tr><td data-l="Currency"><b>${c}</b> <small class="muted">${esc(CUR_NAMES[c] || '')}</small></td>
      <td data-l="Rate"><span class="row" style="gap:8px;align-items:center;flex-wrap:nowrap">1 ${weak ? fx.base : c} = <input type="number" min="0" step="any" style="width:130px;margin:0" data-fx="${c}" data-weak="${weak ? 1 : 0}" data-was="${v}" value="${+v.toFixed(6)}" ${ro} /> ${weak ? c : fx.base}</span></td>
      <td data-l="Updated">${when}${fx.rates[c].updated_by ? `<small class="muted"><br>${esc(fx.rates[c].updated_by)}</small>` : ''}</td></tr>`;
  };
  return `<div class="grid two">
    <section class="card" id="cur-card">
      <h2>My currency</h2>
      <p class="muted">Every amount on your screens is shown in this currency. Prices are saved in ${esc(fx.base)}, so nothing in the database changes.</p>
      <label>Show amounts in<select id="my-cur">${Object.keys(fx.rates).sort().map((c) => `<option value="${c}" ${c === fx.mine ? 'selected' : ''}>${c} ${CUR_NAMES[c] ? `- ${CUR_NAMES[c]}` : ''}</option>`).join('')}</select></label>
      <p class="muted" id="cur-eg" style="margin:8px 0 12px"></p>
      <button class="btn" id="cur-save" type="button">${icon('save', 16)}Save my currency</button>
    </section>
    <section class="card" id="fx-card">
      <h2>Exchange rates</h2>
      <p class="muted">Used to show Tanzanian businesses their price in TZS and to work out the US dollars Paystack charges. Set them to match your bank or Paystack.</p>
      <table class="stack"><tbody>${codes.map(row).join('')}</tbody></table>
      ${ro ? '' : `<div class="row gap" style="margin:12px 0;align-items:flex-end"><label class="grow">Add a currency<input type="text" id="fx-new" maxlength="3" placeholder="e.g. UGX" /></label>
        <label class="grow">1 unit = ? ${esc(fx.base)}<input type="number" id="fx-newv" min="0" step="any" placeholder="e.g. 0.035" /></label></div>
      <button class="btn" id="fx-save" type="button">${holdLabel('save', 'Hold to save rates')}</button>`}
    </section>
  </div>`;
}

function wireCurrency(root, again) {
  if (!fx.loaded) return;
  const sel = root.querySelector('#my-cur'), eg = root.querySelector('#cur-eg');
  const paintEg = () => { const c = sel.value; eg.textContent = c === fx.base ? '' : `${rateLine(c)}.`; };
  sel.onchange = paintEg; paintEg();
  root.querySelector('#cur-save').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const { error } = await supabase.rpc('dev_set_my_currency', { p_currency: sel.value });
      if (error) throw new Error(error.message);
      await loadFx();
      state.admin.display_currency = fx.mine;
      toast(`Amounts now show in ${fx.mine}.`);
      again();
    } catch (err) { toast(err.message, 'bad'); b.disabled = false; }
  };
  const save = root.querySelector('#fx-save');
  if (!save) return;
  onHold(save, async () => {
    const jobs = [];
    root.querySelectorAll('[data-fx]').forEach((i) => {
      const v = Number(i.value);
      if (!(v > 0)) throw new Error(`${i.dataset.fx}: the rate must be more than 0.`);
      if (Math.abs(v - Number(i.dataset.was)) < 1e-9) return;
      jobs.push([i.dataset.fx, i.dataset.weak === '1' ? v : 1 / v]);
    });
    const code = root.querySelector('#fx-new').value.trim().toUpperCase(), nv = Number(root.querySelector('#fx-newv').value);
    if (code || root.querySelector('#fx-newv').value) {
      if (!/^[A-Z]{3}$/.test(code)) throw new Error('A currency is 3 letters, like UGX.');
      if (!(nv > 0)) throw new Error('Enter how many KES one unit is worth.');
      jobs.push([code, 1 / nv]);
    }
    if (!jobs.length) throw new Error('No rate was changed.');
    for (const [c, per] of jobs) {
      const { error } = await supabase.rpc('dev_set_fx_rate', { p_currency: c, p_per_base: per });
      if (error) throw new Error(error.message);
    }
    await loadFx();
    toast('Rates saved.');
    again();
  });
}
