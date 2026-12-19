import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { CONFIG, VERSION } from '../config.js';
import { esc, toast, onHold, holdLabel, icon, copyText } from '../ui.js';
import { changePin } from './auth.js';

export async function renderSettings(root) {
  const { data: admins } = await supabase.from('platform_admins').select('email, display_name, role, pin_changed, disabled');
  const hook = `${CONFIG.SUPABASE_URL}/functions/v1/paystack-webhook`;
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
    <div class="card" id="pay-card">
      <div class="page-head"><h2>Online payment</h2><button class="btn small" id="ps-check">${icon('refresh-cw', 16)}Check</button></div>
      <div id="ps-status" class="muted">Not checked yet.</div>
      <label style="margin-top:12px">Webhook URL<div class="copy-row"><code>${esc(hook)}</code><button type="button" class="btn small" data-copy="${esc(hook)}" aria-label="Copy">${icon('copy', 16)}</button></div></label>
    </div>
    <p class="hint">Devs ver${esc(VERSION)}</p>`;
  const form = root.querySelector('#pin-form');
  form.onsubmit = (e) => e.preventDefault();
  onHold(form.querySelector('#pin-save'), async () => {
    if (form.next.value !== form.again.value) throw new Error('The two new PINs are not the same.');
    await changePin(state.admin.email, form.cur.value, form.next.value);
    toast('PIN changed.'); form.reset();
  });
  root.querySelector('[data-copy]').onclick = (e) => copyText(e.currentTarget.dataset.copy);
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
