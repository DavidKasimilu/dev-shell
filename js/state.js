// Who is signed in and which mode (test / live) the dashboard is looking at.
const MODE_KEY = 'dd-mode';
export const state = {
  admin: null,                                   // row of platform_admins for the signed-in developer
  mode: (() => { try { return localStorage.getItem(MODE_KEY) === 'test' ? 'test' : 'live'; } catch (e) { return 'live'; } })(),
  setMode(m) { this.mode = m === 'test' ? 'test' : 'live'; try { localStorage.setItem(MODE_KEY, this.mode); } catch (e) { /* ignore */ } },
  canWrite() { return !!this.admin && ['owner', 'finance'].includes(this.admin.role); },
};
