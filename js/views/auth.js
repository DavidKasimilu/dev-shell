// Sign-in (email + PIN) and the forced / voluntary PIN change.
import { supabase } from '../supabase.js';
import { esc, toast, withBusy } from '../ui.js';

export function renderLogin(root, notice = '') {
  root.innerHTML = `
    <main class="auth-wrap"><form class="auth-card" id="login-form" autocomplete="on">
      <div class="brand big"><img src="assets/logo.png" alt="QuickSell" /><div><b>QuickSell</b><small>Developer Dashboard</small></div></div>
      ${notice ? `<div class="notice bad">${esc(notice)}</div>` : ''}
      <label>Email<input type="email" name="email" required autocomplete="username" /></label>
      <label>PIN<input type="password" name="pin" required inputmode="numeric" autocomplete="current-password" /></label>
      <button class="btn primary block" type="submit">Sign in</button>
      <p class="hint">Developer accounts only.</p>
    </form></main>`;
  const form = root.querySelector('#login-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button');
    await withBusy(btn, 'Signing in...', async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: form.email.value.trim(), password: form.pin.value });
      if (error) throw new Error('Wrong email or PIN.');
      window.dispatchEvent(new CustomEvent('dd:signed-in'));
    });
  };
}

// a PIN is 8 to 12 digits and not an obvious one
export function pinProblem(pin, current) {
  if (!/^\d{8,12}$/.test(pin)) return 'The PIN must be 8 to 12 digits.';
  if (pin === current) return 'The new PIN must be different from the current one.';
  if (/^(\d)\1+$/.test(pin)) return 'Do not repeat one digit.';
  if ('01234567890123456789'.includes(pin) || '98765432109876543210'.includes(pin)) return 'Do not use a run of numbers like 12345678.';
  return '';
}

export async function changePin(email, current, next) {
  const bad = pinProblem(next, current);
  if (bad) throw new Error(bad);
  // prove the current PIN first (anyone who finds a signed-in screen cannot change it)
  const { error: reauth } = await supabase.auth.signInWithPassword({ email, password: current });
  if (reauth) throw new Error('The current PIN is not correct.');
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) throw new Error(error.message || 'The PIN could not be changed.');
  const { error: markErr } = await supabase.rpc('dev_mark_pin_changed');
  if (markErr) throw new Error(markErr.message);
}

export function renderForcePin(root, admin, onDone) {
  root.innerHTML = `
    <main class="auth-wrap"><form class="auth-card" id="pin-form">
      <div class="brand big"><img src="assets/logo.png" alt="QuickSell" /><div><b>Set your own PIN</b><small>${esc(admin.email)}</small></div></div>
      <div class="notice warn">You are using the starting PIN. Choose your own before you continue.</div>
      <label>Current PIN<input type="password" name="cur" required inputmode="numeric" autocomplete="current-password" /></label>
      <label>New PIN (8 to 12 digits)<input type="password" name="next" required inputmode="numeric" autocomplete="new-password" /></label>
      <label>Repeat the new PIN<input type="password" name="again" required inputmode="numeric" autocomplete="new-password" /></label>
      <button class="btn primary block" type="submit">Save PIN</button>
      <button class="btn block" type="button" id="pin-out">Sign out</button>
    </form></main>`;
  const form = root.querySelector('#pin-form');
  root.querySelector('#pin-out').onclick = () => supabase.auth.signOut().then(() => window.location.reload());
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.next.value !== form.again.value) { toast('The two new PINs are not the same.', 'bad'); return; }
    await withBusy(form.querySelector('button[type=submit]'), 'Saving...', async () => {
      await changePin(admin.email, form.cur.value, form.next.value);
      toast('PIN changed.');
      onDone();
    });
  };
}
