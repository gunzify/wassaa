# Custom domains

Production hosts:

| Host | Purpose |
|---|---|
| `https://www.wassaadating.com` | Canonical member app. The apex `https://wassaadating.com` currently 308-redirects here. |
| `https://c2.wassaadating.com` | Staff integrity console. Same Vercel project; live at the bare subdomain. |
| `https://wassaa.vercel.app` | Old deployment alias kept as a fallback while the DNS/certs settle. |

The repo now knows these hosts:

- `frontend/proxy.ts` runs before the static filesystem and serves `/admin/index.html` for c2 `/` and `/index.html`. Vercel rewrites alone cannot replace the existing root `index.html`; the proxy is what makes the bare c2 host show the console.
- `frontend/vercel.json` binds `proxy.ts` to `/` + `/index.html`, rewrites the remaining c2 paths to `/admin/*`, and 308-redirects `/admin` to `/admin/`.
- `frontend/public/admin/index.html` loads `/admin/styles.css` and `/admin/app.js`, so the console works at `/admin`, `/admin/`, and the c2 root. The admin HTML is served with `Cache-Control: no-store` so a stale page cannot strip the auth gate styling.
- `supabase/functions/api/index.ts` defaults its allow-list and Paystack fallback to the new hosts.
- `r2-cors.json` lists the apex, www, c2 and local origins.

Deploying `frontend` publishes both the member app and the console.

---

## 1. Vercel and DNS

In Vercel → Project `wassaa` → Settings → Domains:

- `wassaadating.com` and `www.wassaadating.com` are assigned to the project.
- `c2.wassaadating.com` is assigned to the project and live.

The domain is on Cloudflare nameservers (`sergi.ns.cloudflare.com`, `ullis.ns.cloudflare.com`). The c2 record now exists in **Cloudflare → wassaadating.com → DNS** and resolves through Cloudflare to Vercel.

If you ever rebuild this record, the target Vercel requests is:

| Type | Name | Content | Proxy status |
|---|---|---|---|
| `A` | `c2` | `76.76.21.21` | DNS only until Vercel issues the cert |

Once Vercel shows c2 as **Valid Configuration**, Cloudflare proxying can be enabled with SSL/TLS set to **Full (strict)** — never **Flexible**.

A **525** seen during first setup is Cloudflare failing its TLS handshake to Vercel while the c2 certificate is still being issued. It clears after issuance; it is not an app error. If it returns, confirm the Vercel certificate is active and Full (strict) is selected, or temporarily switch the record to DNS-only.

Deploy production after changing `frontend/proxy.ts` or `frontend/vercel.json`:

```bash
cd frontend
npx vercel --prod --yes
```

Verify:

```text
https://www.wassaadating.com/          -> member app
https://c2.wassaadating.com/           -> console gate (title: WASSAA - Integrity Console)
https://c2.wassaadating.com/app.js     -> console JS
https://c2.wassaadating.com/styles.css -> console CSS
```

If c2 root shows the member app instead of the console, the deployment predates the proxy, `frontend/proxy.ts` is missing, or the `proxy` entry in `frontend/vercel.json` is not bound. Check both and redeploy.

If `/admin` shows raw, unstyled HTML, hard-refresh once. Older cached copies used relative assets, so `/admin` looked for `/app.js` and `/styles.css`. Current builds use `/admin/...` assets, serve the HTML with `no-store`, and 308-redirect `/admin` to `/admin/`; do not remove those safeguards.

---

## 2. Supabase Auth URL configuration

Supabase Dashboard → **Authentication → URL Configuration**:

- **Site URL:** `https://www.wassaadating.com`
- **Redirect URLs:** add

```text
https://www.wassaadating.com/**
https://wassaadating.com/**
https://c2.wassaadating.com/**
http://localhost:5173/**
```

Email confirmation links are built from the origin the member signed up on (`emailRedirectTo` is `${window.location.origin}/`), so every origin that can start sign-up must be allowed.

The admin console uses Google Identity Services and exchanges the ID token directly; it does not need an email redirect. It still needs `c2.wassaadating.com` in Google's authorized JavaScript origins.

---

## 3. Google sign-in

Google Cloud Console → **APIs & Services → Credentials → OAuth 2.0 Client IDs → your Web application client**:

Add these **Authorized JavaScript origins**:

```text
https://wassaadating.com
https://www.wassaadating.com
https://c2.wassaadating.com
https://wassaa.vercel.app
http://localhost:5173
http://localhost:5174
http://localhost:4173
```

Keep the existing **Authorized redirect URI**:

```text
https://avlbsficfejvwokxkgyl.supabase.co/auth/v1/callback
```

Do **not** add the app root as a redirect URI; this app uses the ID-token flow. Also set the OAuth consent screen's authorized domain to `wassaadating.com`.

The client ID does not change, so you do not need to rebuild for this step. If you replace the OAuth client instead, update both:

- Vercel build env `VITE_GOOGLE_CLIENT_ID`, then redeploy.
- Supabase Edge secret `GOOGLE_CLIENT_ID`.

The client secret stays only in Supabase → Authentication → Providers → Google.

---

## 4. Edge Function origins and callback

Hosted secrets are separate from `.env`. Run these with an Owner/Administrator Supabase login:

```bash
npx supabase secrets set \
  APP_ORIGINS="https://wassaadating.com,https://www.wassaadating.com,https://c2.wassaadating.com,https://wassaa.vercel.app,http://localhost:5173,http://localhost:5174,http://localhost:4173" \
  --project-ref avlbsficfejvwokxkgyl

npx supabase secrets set \
  PAYSTACK_CALLBACK_URL="https://www.wassaadating.com/payment/callback" \
  --project-ref avlbsficfejvwokxkgyl
```

`APP_ORIGINS` is exact-match. A trailing slash will not match a browser `Origin` header. Include every host that opens the app.

**Current status (2026-12-08 13:52 UTC):** the hosted `APP_ORIGINS` secret is live and preflight now echoes the apex, www, c2, old Vercel alias and localhost origins. No CORS workaround is needed. The deployed API revision is still `moderators-2026-11-18`, so the repo's origin-union and Paystack callback-fallback code are not on the function yet; deploy from an Owner/Administrator session when convenient. Secrets take effect without a code deploy.

Redeploy the function only to pick up the code changes that are already in the repo:

```bash
npx supabase functions deploy api --no-verify-jwt --project-ref avlbsficfejvwokxkgyl
```

Verify CORS before debugging anything else:

```bash
curl -i -X OPTIONS 'https://avlbsficfejvwokxkgyl.supabase.co/functions/v1/api/health' \
  -H 'Origin: https://www.wassaadating.com' \
  -H 'Access-Control-Request-Method: GET'
```

The response must contain:

```text
Access-Control-Allow-Origin: https://www.wassaadating.com
```

Repeat with `https://c2.wassaadating.com`. If the header falls back to `https://www.wassaadating.com` for the c2 request, the secret is missing the c2 origin or the function is still using an older list.

---

## 5. R2 storage (this is Cloudflare R2, not AWS S3)

The media layer is Cloudflare R2 with the S3-compatible API. The AWS SDK is only used inside the Edge Function; there is no AWS S3 bucket to configure.

### 5a. Public photo domain

Cloudflare Dashboard → **R2 → `wassaa-public` → Settings → Custom Domains → Connect Domain**:

1. Enter `media.wassaadating.com`.
2. Cloudflare manages the DNS because the zone uses Cloudflare nameservers. Accept the `CNAME` it creates and let it proxy as Cloudflare recommends.
3. Wait for the certificate to become active.
4. Set the Edge secret:

```bash
npx supabase secrets set \
  R2_PUBLIC_BASE_URL="https://media.wassaadating.com" \
  --project-ref avlbsficfejvwokxkgyl
```

The `https://pub-90fd040b0f2f472da193086253476916.r2.dev` URL on the bucket settings page is Cloudflare's **Public Development URL**. It is rate-limited, uncached, and not intended for production traffic. Keep it only as a temporary fallback.

`media.wassaadating.com` is live on the same bucket. A real object returns `200 image/jpeg` on the custom domain, and `https://media.wassaadating.com/` itself returns 404 because there is no object at the bucket root — that 404 is normal.

The existing DB URL prefix has been migrated. On **2026-12-08**, `scripts/migrate-public-media-urls.mjs` verified and rewrote:

- 783 profiles
- 1,582 `profiles.photos` URL references
- 556 unique objects
- 0 old `r2.dev` references remain
- backup: `backups/public-media-urls-2026-12-08T14-02-02-712Z.json`

Run it in dry-run first after any future domain move:

```bash
node scripts/migrate-public-media-urls.mjs
node scripts/migrate-public-media-urls.mjs --apply
node scripts/migrate-public-media-urls.mjs --rollback backups/<file>.json
```

The script only rewrites `profiles.photos` URLs on the old public host. It does not copy or delete objects, does not touch private chat/verification keys, and aborts before writing if any new URL fails HTTP verification. The root `.env` now points `R2_PUBLIC_BASE_URL` at `https://media.wassaadating.com`.

**Hosted secret is still pending.** The current CLI login gets 403 on Supabase secrets, so `R2_PUBLIC_BASE_URL` must be set in **Supabase Dashboard → Edge Functions → Secrets** (or Project Settings → Edge Functions → Secrets) by an Owner/Administrator. Until it is changed, *new* uploads still return an `r2.dev` public URL even though existing photos now use the custom domain.

After the hosted secret is set and one new upload returns a `media.wassaadating.com` URL, the Public Development URL can be disabled. Do not disable it before that test.

### 5b. Bucket CORS

The app PUTs directly to R2, so both buckets need the new origins. The repo file was applied to both buckets on **2026-12-08** and verified with `cors list`. Re-apply after adding an origin:

```bash
npx wrangler login
npx wrangler r2 bucket cors set wassaa        --file r2-cors.json
npx wrangler r2 bucket cors set wassaa-public --file r2-cors.json
npx wrangler r2 bucket cors list wassaa
npx wrangler r2 bucket cors list wassaa-public
```

`r2-cors.json` allows GET/HEAD/PUT from:

```text
https://wassaadating.com
https://www.wassaadating.com
https://c2.wassaadating.com
https://wassaa.vercel.app
http://localhost:5173
http://localhost:5174
http://localhost:4173
```

If uploads fail only on the custom domain, this is the file to check first. The browser error says "Check the storage CORS policy" for a reason.

Validate the storage path after the secret and CORS are set:

```bash
node scripts/r2-check.mjs
```

The script never prints credentials; it performs a signed PUT, reads through `R2_PUBLIC_BASE_URL`, and deletes the test object.

---

## 6. Paystack

Paystack Dashboard → **Settings → API Keys & Webhooks**:

- **Webhook URL** (this does not change with the domain):

```text
https://avlbsficfejvwokxkgyl.supabase.co/functions/v1/api/billing/webhook
```

- **Callback URL** / the value passed by the API:

```text
https://www.wassaadating.com/payment/callback
```

The API now defaults its fallback to that URL and reads `PAYSTACK_CALLBACK_URL` when set. The static callback page closes the popup; the webhook is the source of truth for fulfillment.

Confirm the live secret has `PAYSTACK_SECRET_KEY`, and that the webhook secret matches the Paystack dashboard. A domain change does not require reissuing keys.

---

## 7. Email, legal and metadata

- Create real mailboxes for `support@wassaadating.com`, `privacy@wassaadating.com` (and optionally `dpo@`) before publishing the legal pages. `legal/site.config.json` points at them, but DNS currently has no MX records for the domain.
- Legal pages are now served same-origin from `frontend/public/legal/` (`https://www.wassaadating.com/legal/terms.html`, `/privacy.html`, `/automated-profiles.html`), generated by `node scripts/build-legal.mjs`. They still render a draft banner and placeholder entity details until `legal/site.config.json` is completed and counsel approves.
- The app's canonical URL, `og:url`, PWA description and legal website now use `https://www.wassaadating.com`.
- PostHog does not need a domain allow-list change, but if you later add a reverse proxy, update `VITE_POSTHOG_HOST` and the CSP `connect-src`.
- Cloudflare/Google/Supabase dashboards are external settings. They are not stored in this repo.

---

## 8. Final smoke checklist

Run from the repo after the deploy and outside settings are done:

```bash
# 1. Frontend + console
curl -I https://www.wassaadating.com/
curl -I https://c2.wassaadating.com/
curl -I https://c2.wassaadating.com/app.js

# 2. API health and CORS
curl -s https://avlbsficfejvwokxkgyl.supabase.co/functions/v1/api/health
curl -i -X OPTIONS 'https://avlbsficfejvwokxkgyl.supabase.co/functions/v1/api/health' \
  -H 'Origin: https://www.wassaadating.com' \
  -H 'Access-Control-Request-Method: GET'

# 3. Storage
node scripts/r2-check.mjs
```

Then in a browser:

1. Open `https://www.wassaadating.com/`, sign in with Google, and confirm the redirect lands on the new host.
2. Open `https://c2.wassaadating.com/`, sign in with the owner Google account, and load Personas/Chats.
3. Upload a profile photo from the member app and confirm the resulting URL starts with `https://media.wassaadating.com/`.
4. Upload a persona photo from the c2 console and confirm it renders.
5. Start a Paystack test checkout and confirm it returns to `/payment/callback` and the credit balance updates.
6. Confirm a confirmation email link returns to `https://www.wassaadating.com/`.

If any step fails, check the matching section above before changing code.
