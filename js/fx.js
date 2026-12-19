// Currency. Prices live in ONE base currency (KES). Everything else is converted at the saved exchange rates.
//   fx.rates[CUR].per_base  = how many CUR you get for 1 base unit (KES 1, TZS 19, USD 0.0077 ...)
//   fx.mine                 = this developer's own currency (Settings > Currency)
//   fx.orgs[orgId]          = the currency a business pays in, only listed when it is not the base (Tanzania = TZS)
// If the database step has not been run yet, everything quietly stays in the base currency.
import { supabase } from './supabase.js';

export const fx = { base: 'KES', rates: { KES: { per_base: 1 } }, mine: 'KES', orgs: {}, loaded: false };
const WHOLE = ['TZS', 'UGX', 'RWF', 'JPY'];                      // currencies without cents

export async function loadFx() {
  try {
    const { data, error } = await supabase.rpc('dev_currency_context');
    if (error || !data) return false;
    fx.base = data.base || 'KES';
    fx.rates = data.rates && Object.keys(data.rates).length ? data.rates : { [fx.base]: { per_base: 1 } };
    fx.mine = fx.rates[data.mine] ? data.mine : fx.base;
    fx.orgs = data.orgs || {};
    fx.loaded = true;
    return true;
  } catch (e) { return false; }
}

export const decimals = (cur) => (WHOLE.includes(String(cur).toUpperCase()) ? 0 : 2);
export const orgCurrency = (org) => fx.orgs[org] || fx.base;
export const hasRate = (cur) => !!fx.rates[cur]?.per_base;

// amount in `from` -> amount in `to` (through the base). Null when a rate is missing.
export function convert(n, from = fx.base, to = fx.mine) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return null;
  if (from === to) return Number(n);
  const f = fx.rates[from]?.per_base, t = fx.rates[to]?.per_base;
  return f && t ? (Number(n) / f) * t : null;
}
export const round = (n, cur) => { const k = 10 ** decimals(cur); return Math.round(n * k) / k; };
export const fmt = (n, cur) => (n == null ? '-' : `${Number(n).toLocaleString('en-US', { minimumFractionDigits: decimals(cur), maximumFractionDigits: decimals(cur) })} ${cur}`);

// "12,000.00 KES" shown as TZS, or as it is when no rate exists for TZS.
export function show(n, from = fx.base, to = fx.mine) {
  if (n == null || n === '') return '-';
  const v = convert(n, from, to);
  return v == null ? fmt(n, from) : fmt(round(v, to), to);
}
export const mine = (n, from = fx.base) => show(n, from, fx.mine);
export const forOrg = (n, org, from = fx.base) => show(n, from, orgCurrency(org));

// Dashboard figures arrive in the base currency. Turn them into this developer's currency once, right after loading.
export function localizeAnalytics(a) {
  if (!a || a._local) return a;
  const k = (n) => (n == null ? n : round(convert(n, a.currency || fx.base, fx.mine) ?? n, fx.mine));
  const to = fx.mine, was = a.currency || fx.base;
  if (convert(1, was, to) == null) return a;                     // no rate: leave everything in the base currency
  ['mrr', 'arr', 'revenue_total'].forEach((f) => { a[f] = k(a[f]); });
  Object.keys(a.revenue_by_source || {}).forEach((s) => { a.revenue_by_source[s] = k(Number(a.revenue_by_source[s])); });
  (a.monthly || []).forEach((m) => { m.paystack = k(m.paystack); m.cash = k(m.cash); });
  (a.top || []).forEach((t) => { t.revenue = k(t.revenue); });
  if (a.renewals_14d) a.renewals_14d.amount = k(a.renewals_14d.amount);
  a.currency = to; a._local = true;
  return a;
}

// The rate people read: "1 USD = 129.87 KES" (for strong currencies) or "1 KES = 19 TZS" (for weak ones).
export function rateLine(cur) {
  const p = fx.rates[cur]?.per_base;
  if (!p || cur === fx.base) return '';
  return p > 1 ? `1 ${fx.base} = ${+p.toFixed(4)} ${cur}` : `1 ${cur} = ${+(1 / p).toFixed(2)} ${fx.base}`;
}
