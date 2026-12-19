// Small shared cache so the palette, the bell and the shortcuts do not each ask the database for the same list.
import { supabase } from './supabase.js';
import { state } from './state.js';
import { attentionItems } from './views/overview.js';

let biz = { at: 0, p: null };
export function getBusinesses(force = false) {
  if (force || !biz.p || Date.now() - biz.at > 60000) {
    biz = { at: Date.now(), p: supabase.rpc('dev_list_businesses').then((r) => { if (r.error) throw new Error(r.error.message); return r.data || []; }) };
    biz.p.catch(() => { biz = { at: 0, p: null }; });
  }
  return biz.p.then((list) => list.filter((b) => !b.subscription || b.subscription.mode === state.mode));
}
export const forgetBusinesses = () => { biz = { at: 0, p: null }; };

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let att = { at: 0, p: null, mode: '' };
// what needs attention right now (the same list as the Overview page)
export function getAttention(force = false) {
  if (force || !att.p || att.mode !== state.mode || Date.now() - att.at > 60000) {
    const today = new Date(), ago = new Date(today); ago.setDate(ago.getDate() - 29);
    att = { at: Date.now(), mode: state.mode, p: Promise.all([
      getBusinesses(force),
      supabase.rpc('dev_analytics', { p_from: ymd(ago), p_to: ymd(today), p_mode: state.mode }).then((r) => (r.error ? null : r.data), () => null),
    ]).then(([rows, a]) => attentionItems(rows, a)) };
    att.p.catch(() => { att = { at: 0, p: null, mode: '' }; });
  }
  return att.p;
}
