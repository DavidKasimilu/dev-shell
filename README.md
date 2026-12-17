# QuickSell Developer Dashboard

Your control room for the whole platform. Plain HTML and JavaScript, no build step, same style as the Back Office and POS repos. It uses the **same Supabase database**.

## What it does
- Sign in with developer email + PIN. A starting PIN must be changed on first sign-in.
- **Overview**: businesses, devices paid vs in use, billing states.
- **Businesses**: search, open one, set its subscription (trial / active / suspended / cancelled), paid via Paystack / Cash / Complimentary, number of POS devices, period, client discount, own price, own grace days, paid-until date. Sign a device out completely.
- **Pricing & rules**: price per device per month (separate Test and Live), discounts for longer periods, grace days (default 4), trial length, how long a POS may stay offline.
- **Audit**: every change made here.
- **Settings**: change your PIN, see the developers.
- **Onboard a client**: pick a registered business, choose how it starts (free trial, paid directly to you, or complimentary), record the first payment, then follow the go-live checklist and install steps.
- **Business page** also has: record a cash / bank / M-PESA payment (moves the paid-until date), give free days, add or remove discounts, go-live progress.
- Same menu behaviour as the Back Office: icon rail on desktop, burger opens the full menu, burger in the top bar on phones. Light theme by default, dark from the account menu.
- Test / Live switch at the top. Test mode shows a banner.

Coming in later phases: Paystack checkout and webhook, analytics, terminal.

## Set up
1. Run the SQL in this order in the Supabase SQL editor (each is safe to run again):
   `20261223_platform_foundation.sql`, `20261224_platform_client_policy.sql`, `20261225_dev_directory.sql`, then `20261226_dev_onboarding.sql`.
2. Create a new Git repo with this folder and host it as a static site (same way as your other repos). Nothing to build.
3. Open it and sign in with `dev1@gmail.com` or `dev2@gmail.com`. The PIN is asked to be changed straight away.
4. Set the Live price in **Pricing & rules** before onboarding paying clients.

## Keys
`js/config.js` holds the Back Office and POS links shown on the onboarding page (change them if your addresses differ), the project URL, the publishable key and the Paystack **public** keys. These are safe in the repo.
Paystack **secret** keys (`sk_test_...`, `sk_live_...`) never go in this repo. They go in Supabase secrets when Paystack is connected in a later phase.

## Notes
- This talks to Supabase directly (not through the Back Office gateway). Developer access is enforced by the database: only emails in `platform_admins` can read or write the platform tables.
- Roles: `owner` and `finance` can change things; `support` can only look.
