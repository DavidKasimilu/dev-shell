// "Go-live" checklist for one business. Four steps are detected from the data, two are ticked by hand.
import { supabase } from '../supabase.js';
import { state } from '../state.js';
import { esc, toast, fmtDate, icon } from '../ui.js';

export function checklistItems(d, steps = {}) {
  const sub = d.subscription;
  const st = d.state?.state;
  const live = sub && ['trial', 'active'].includes(sub.status) && !['read_only', 'suspended'].includes(st);
  return [
    { key: 'registered', auto: true, done: true, title: 'Registered', hint: `${d.shops.length} shop${d.shops.length === 1 ? '' : 's'}, ${d.staff} people` },
    { key: 'plan', auto: true, done: !!sub, title: 'Plan set', hint: sub ? `${sub.devices_allowed} device${sub.devices_allowed === 1 ? '' : 's'}, ${sub.period_months} month period` : '' },
    { key: 'billing', auto: true, done: !!live, title: sub?.status === 'trial' ? 'Free trial' : 'Paid',
      hint: !sub ? '' : sub.status === 'trial' ? `Ends ${fmtDate(sub.trial_ends_at)}` : `Until ${fmtDate(sub.current_period_end)}` },
    { key: 'shop_checked', auto: false, done: !!steps.shop_checked, title: 'Shop set up', hint: 'Details, receipt, taxes, products' },
    { key: 'staff_trained', auto: false, done: !!steps.staff_trained, title: 'Staff ready', hint: 'Added and shown how to open a shift' },
    { key: 'device', auto: true, done: d.seats.some((s) => !s.revoked_at), title: 'POS signed in', hint: `${d.seats.filter((s) => !s.revoked_at).length} device(s)` },
  ];
}

export async function loadSteps(org) {
  const { data } = await supabase.from('platform_onboarding').select('steps').eq('organization_id', org).maybeSingle();
  return data?.steps || {};
}

export function renderChecklist(host, d, steps, org, onChange) {
  const items = checklistItems(d, steps);
  const done = items.filter((i) => i.done).length;
  const ro = !state.canWrite();
  host.innerHTML = `<div class="page-head"><h2>Go live</h2><small class="muted">${done} / ${items.length}</small></div>
    <ul class="check-list">${items.map((i) => `<li class="${i.done ? 'done' : ''}"><span class="dot">${i.done ? icon('check', 14) : ''}</span>
      <div class="grow"><b>${esc(i.title)}</b>${i.hint ? `<span class="cell-sub">${esc(i.hint)}</span>` : ''}</div>
      ${i.auto ? '' : `<label class="check" style="margin:0"><input type="checkbox" data-step="${i.key}" ${i.done ? 'checked' : ''} ${ro ? 'disabled' : ''} /></label>`}</li>`).join('')}</ul>`;
  host.querySelectorAll('[data-step]').forEach((c) => {
    c.onchange = async () => {
      const { error } = await supabase.rpc('dev_set_onboarding', { p_org: org, p_step: c.dataset.step, p_done: c.checked });
      if (error) { toast(error.message, 'bad'); c.checked = !c.checked; return; }
      steps[c.dataset.step] = c.checked;
      onChange?.();
    };
  });
}
