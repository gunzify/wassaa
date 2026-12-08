# WASSAA

**For people who are done with casual.**

A dating and matchmaking platform for verified professionals. It began with Nigeria's uniformed services and civilian professionals and is now **US-first**, with an 18-country residence/phone catalogue. A verified email (or Google sign-in) is required to create an account; adding a phone number is optional. ID and selfie review checks identity. Service branch is self-reported and is not independently verified.

This repository holds the mobile-first React PWA, the staff console at `/admin/`, the Supabase Auth/Postgres/Edge API it calls, and the migrations that back it.

```
frontend/   React 18 + Vite 6 + Tailwind CSS 4 (PWA + static /admin console)
supabase/   Postgres migrations + Edge Functions (api, notifications)
scripts/    Smoke, deployment, moderation, and maintenance scripts
docs/       Architecture, readiness, moderation, and operating notes
legal/      Legal copy sources
```

---

## Design system — Warm Terracotta & Editorial

The interface was rebuilt around one design language. The tokens and component kit live in [`frontend/src/index.css`](frontend/src/index.css) and are the single source of truth; screens compose the kit classes and Tailwind arbitrary values that match that palette.

**Palette**

| Role | Hex | Use |
|---|---|---|
| Canvas | `#F7F5F0` | Page background, app shell |
| Surface | `#FFFFFF` | Cards, sheets, modals |
| Border | `#E8E4DC` | Hairline rules and card outlines |
| Ink | `#1A1816` | Primary text |
| Secondary | `#6B665F` | Supporting copy |
| Muted | `#9C958D` | Meta, unselected nav |
| Terracotta (brand) | `#B85A3C` | Primary actions, active state, brand marks |
| Terracotta hover | `#A04E33` | Pressed/hover |
| Terracotta wash | `#F5EAE5` | Selected chips, upgrade banners |
| Olive | `#2A3A2C` | Editorial accent |
| Verified | `#2C6B56` | Verification badge and success |
| Danger | `#9B2C2C` | Destructive actions, reports |

**Type**

- `Cormorant Garamond` — editorial display serif for screen titles, names, quotes.
- `Plus Jakarta Sans` — UI sans for body copy, buttons, form fields.
- `Space Mono` — uppercase micro-labels, section numbering (`01 / Profile Photos`), IDs and meta.

All three are loaded from Google Fonts in [`frontend/index.html`](frontend/index.html); there is no bundled font dependency.

**Shape and rhythm** — 8–24px radii (2xl cards, pill buttons), soft shadows (`0 1px 3px` / `0 4px 16px -2px`), 4px spacing scale, a 480px centred content column, and a fixed four-tab bottom dock (Discover / Matches / Messages / Profile) with safe-area padding.

**Screen flow** — splash → sign-up → email confirmation → onboarding → discover → profile view → match celebration → messages → profile & settings → subscription plans. Phone verification is an optional step opened from Profile & Settings. The shell and routing live in [`frontend/src/App.tsx`](frontend/src/App.tsx); each step is a screen in [`frontend/src/components/screens`](frontend/src/components/screens).

---

## Quick start

Requires Node.js 20+.

The frontend authenticates with Supabase and calls `https://<project-ref>.supabase.co/functions/v1/api`. Configure `frontend/.env`, apply the SQL migrations, deploy the Edge Functions, and set provider secrets as described in [`docs/SUPABASE-EDGE-MIGRATION.md`](docs/SUPABASE-EDGE-MIGRATION.md) before opening the app.

```bash
cd frontend
npm ci
cp .env.example .env      # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_GOOGLE_CLIENT_ID
npm run dev               # http://localhost:5173

npm run build             # production bundle; also copies public/admin to dist/admin
npm run preview           # serve the production bundle locally
npm run typecheck
```

Root helpers:

```bash
npm run typecheck        # frontend TypeScript check
npm run build:frontend   # production build
npm run smoke            # end-to-end smoke against the hosted API
npm run deploy:supabase  # deploy the api Edge Function
```

### Supabase Auth configuration

Email is the primary sign-in method and the email address must be confirmed; Google is the alternative. Phone verification is optional and lives in Profile & Settings.

- **Email provider** — enabled by default. Sign-up uses email + password, then the Supabase confirmation link; older OTP helpers remain in the client but are not the primary flow. Customise **Authentication → Email Templates → Confirm signup** for the brand.
- **Site URL and redirect allow-list** — set **Authentication → URL Configuration** to the canonical origin (`https://www.wassaadating.com`) and allow `https://www.wassaadating.com/**`, `https://wassaadating.com/**`, `https://c2.wassaadating.com/**`, and `http://localhost:5173/**` so confirmation links return to the right host. Full instructions: [`docs/DOMAINS.md`](docs/DOMAINS.md).
- **Google** — follow [`docs/GOOGLE-SIGN-IN.md`](docs/GOOGLE-SIGN-IN.md); a Google account no longer needs a phone number.
- **Phone (optional)** — needs an SMS provider plus the Send SMS hook. Without it, the optional phone step reports that the code could not be sent; nothing else depends on it.
- **Custom SMTP** — the built-in mailer is rate-limited to a few messages per hour. Configure a provider before real traffic.

Apply [`supabase/migrations/20261024000006_email_identity.sql`](supabase/migrations/20261024000006_email_identity.sql) so confirmed emails create and link profiles the same way confirmed phone numbers do.

### Database and Edge API

The API is a Supabase Edge Function in [`supabase/functions/api`](supabase/functions/api). The service-role key stays server-side; the browser only receives the publishable/anon key. Apply the migrations in [`supabase/migrations`](supabase/migrations) before deploying an API that depends on them, then deploy with `npm run deploy:supabase` (or `npx supabase functions deploy api`). `scripts/apply-sql.mjs` can run one SQL file against the linked project when the CLI migration path is not suitable.

### Object storage (Cloudflare R2)

Set the `R2_*` variables from [docs/GETTING-KEYS.md](docs/GETTING-KEYS.md) to upload ID documents, selfies and photos straight from the browser. Use a private bucket for verification material and a separate public bucket for profile photos. Without private bucket credentials the API falls back to data-URLs in the database (development only); profile photo uploads also require the public bucket and its asset domain. For production, connect a custom R2 asset domain (for example `media.wassaadating.com`), set `R2_PUBLIC_BASE_URL` to it, and apply [`r2-cors.json`](r2-cors.json) to both buckets.

### Hardening already in place

JWT verification at the function boundary; owner/admin/moderator capability checks before every admin route; row-level security on the tables and RPC-only writes for the sensitive paths; the service-role key is server-side only; per-user and per-IP rate limits in Postgres; CORS allow-listing, `no-store` responses and security headers; signed R2 upload URLs; Paystack webhook signature checks; audit rows for staff decisions; and a deletion cascade that queues R2 objects for purging.

## Configuration

Every secret belongs to the Edge Function; set hosted secrets with `npx supabase secrets set --project-ref <ref> KEY=value`. The browser build only reads the `VITE_*` values in [`frontend/.env.example`](frontend/.env.example):

| Service | Hosted Edge secrets | Behaviour without them |
|---|---|---|
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Injected automatically by hosted Supabase; required for auth and database access |
| Origin allow-list | `APP_ORIGINS` | Must list `https://www.wassaadating.com`, `https://wassaadating.com`, `https://c2.wassaadating.com`, the old Vercel alias and localhost. The currently deployed function still returns the old `https://wassaa.app` header, so update the hosted secret before relying on API calls from the new domain. |
| R2 media | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_PRIVATE_BUCKET`, `R2_PUBLIC_BUCKET`, `R2_PUBLIC_BASE_URL` | Upload/photo endpoints return "storage is not configured" |
| SMS / OTP | Termii/Twilio secrets plus the Supabase Send SMS hook; optional | Email OTP and Google still work; the phone step reports it could not send |
| Payments | `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `PAYSTACK_CALLBACK_URL` | Billing endpoints return "payments are not configured" |
| Google | `GOOGLE_CLIENT_ID` | The console's Google button does not render |
| AI persona replies | `AI_API_KEY`, optional `AI_API_URL`, `AI_MODEL` | Personas use the hand-written script pool; AI replies stay off per persona |

Database schema: [`supabase/migrations`](supabase/migrations). The canonical runtime description is [`knowledgebase.md`](knowledgebase.md).

## Trust & safety

Identity review is manual: a member submits an ID and selfie for moderator review. It does not establish military or other service employment, and there is no automated liveness check. Reviews happen in the `/admin` console and decisions are audited. Account deletion cascades relational rows and queues R2 objects for purging (`scripts/account-deletion.mjs --purge-queue`).

## Documentation

- [Knowledge base](knowledgebase.md) — canonical architecture, contracts, invariants and change history.
- [Custom domains](docs/DOMAINS.md) — Vercel, DNS, Supabase Auth, Google, R2 and Paystack for `wassaadating.com` + `c2.wassaadating.com`.
- [Audit — 2026-12-06](docs/AUDIT-2026-12-06.md) — current state, gaps, risks and the prioritised roadmap.
- [Moderator console](docs/moderators.md) — roles, persona assignment, thread leases and escalation.
- [Global readiness](docs/GLOBAL-READINESS.md) — what still blocks a US/EU launch.
- [State invariants](docs/state-invariants.md) — the rules the database and API must preserve.
- [Getting the keys](docs/GETTING-KEYS.md) — Supabase, SMS, Paystack, Cloudflare R2, Google.
- [Google sign-in setup](docs/GOOGLE-SIGN-IN.md) — Google Cloud configuration and account linking.
- [Implementation plan](docs/IMPLEMENTATION-PLAN.md) — architecture, API surface, requirements coverage, roadmap.
- [Monetization & economy](docs/MONETIZATION-ECONOMY.md) — plans, pricing, revenue model and legal limits.
