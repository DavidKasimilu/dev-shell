import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { esc, toast, withBusy, fmtDateTime } from '../ui.js';
import { changePin } from './auth.js';

export async function renderSettings(root) {
  const { data: admins } = await supabase.from('platform_admins').select('email, display_name, role, pin_changed, disabled');
  root.innerHTML = `
    <h1>Settings</h1>
    <div class="grid two">
      <form class="card" id="pin-form">
        <h2>Change PIN</h2>
        <p class="muted">Signed in as ${esc(state.admin.email)}. The PIN is 8 to 12 digits.</p>
        <label>Current PIN<input type="password" name="cur" required inputmode="numeric" autocomplete="current-password" /></label>
        <label>New PIN<input type="password" name="next" required inputmode="numeric" autocomplete="new-password" /></label>
        <label>Repeat the new PIN<input type="password" name="again" required inputmode="numeric" autocomplete="new-password" /></label>
        <button class="btn primary" type="submit">Change PIN</button>
      </form>
      <div class="card">
        <h2>Developers</h2>
        <table><thead><tr><th>Email</th><th>Role</th><th>PIN</th></tr></thead><tbody>
          ${(admins || []).map((a) => `<tr><td>${esc(a.email)}${a.disabled ? ' <small class="muted">(disabled)</small>' : ''}</td><td>${esc(a.role)}</td><td>${a.pin_changed ? 'Own PIN' : '<span class="badge warn">Starting PIN</span>'}</td></tr>`).join('')}
        </tbody></table>
        <p class="muted">Developers are added or removed in the Supabase SQL editor, so nobody can promote themselves from here.</p>
      </div>
    </div>`;
  const form = root.querySelector('#pin-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.next.value !== form.again.value) { toast('The two new PINs are not the same.', 'bad'); return; }
    await withBusy(form.querySelector('button'), 'Saving...', async () => {
      await changePin(state.admin.email, form.cur.value, form.next.value);
      toast('PIN changed.');
      form.reset();
    });
  };
}
