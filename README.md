# QuickSell Devs

Control room for the whole platform. Plain HTML and JavaScript, no build step, same style as the Back Office and POS repos. It uses the **same Supabase database**.

## Pages
- **Overview**: businesses, devices paid vs in use, billing states.
- **Businesses**: search and filter by state, payment type and end date. Open one to set its subscription, sign devices out, record a cash payment, give free days, add discounts, create an online payment link, and follow its go-live checklist.
- **Onboard a client**: pick a registered business, choose how it starts (free trial, paid directly, complimentary), record the first payment, install steps.
- **Pricing & rules**: price per device per month (Test and Live separate), longer-period discounts, grace days, trial days, offline limit, calculator.
- **Audit log**: every change, filterable by text, action and date.
- **Settings**: change your PIN, developers, online payment check and webhook URL.
- Account menu (top right): Test / Live mode, light / dark theme, sign out.
- Saving and deleting need a **hold** on the button (it fills while you hold).

## Set up
1. Run these in the Supabase SQL editor, in order (each is safe to run again):
   `20261223_platform_foundation.sql`, `20261224_platform_client_policy.sql`, `20261225_dev_directory.sql`, `20261226_dev_onboarding.sql`, `20261227_paystack.sql`, `20261228_dev_analytics_terminal.sql`.
2. Host this folder as a static site (same way as your other repos). Nothing to build.
3. Sign in with `dev1@gmail.com` or `dev2@gmail.com`. You are asked to set your own PIN straight away.
4. Set the Live price in **Pricing & rules** before onboarding paying clients.

## Paystack
Your publishable keys are in `js/config.js` (safe in a repo). The **secret keys never go in any repo or chat.**
1. Supabase > Edge Functions > Secrets: add `PAYSTACK_SECRET_TEST` (sk_test_...), `PAYSTACK_SECRET_LIVE` (sk_live_...). `CRON_SECRET` is the one you already set. Optional: `PAYSTACK_CALLBACK_URL` (where a client lands after paying, default https://quicksellke.com/).
2. Deploy both functions from `Back-Office/supabase/functions/`, with **Verify JWT turned off** for each (they check the caller or the Paystack signature themselves):
   `supabase functions deploy paystack-checkout --no-verify-jwt` and `supabase functions deploy paystack-webhook --no-verify-jwt`.
3. In Paystack > Settings > API Keys & Webhooks, set the Test webhook URL and the Live webhook URL to the address shown in **Settings** here (`.../functions/v1/paystack-webhook`).
4. Run `paystack-schedule.sql` once (after replacing the two placeholders) for automatic card renewals.
5. In **Settings** press Check to see which secrets are set.

How money flows: the server works out the price (never the browser) and creates a pending payment. Paystack takes the money. Only the webhook, after verifying the signature and asking Paystack to confirm the reference and amount, marks it paid and moves the paid-until date. A repeated event changes nothing. M-PESA cannot be charged automatically, so those clients get a pay link; cards are renewed from the saved card.

## Roles
`owner` and `finance` can change things; `support` can only look.

## Analytics and Terminal

- **Analytics** (`#/analytics`): income now and by month (online vs direct), billing states, top businesses, app versions in use, renewals due, and POS sales if the `sales` table has `total` and `created_at`. Pick a date range at the top.
- **Terminal** (`#/terminal`): fixed commands only, no free SQL. Type `help`. Examples: `systeminfo`, `ping db`, `ping fn`, `db status`, `db tables`, `jobs`, `payments status`, `biz mama`, `sub mama`, `sessions mama`, `audit 10`. Commands that change data (`kick`, `grant`) only show what they would do until you add `--yes`, and run through the same audited functions as the buttons. The read-only support role cannot run them.
