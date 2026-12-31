# Deploy BIZINTEL AI with Netlify

The website runs on Netlify Free; its Python API runs on Render Free; accounts
and saved reports use Supabase Free. A frontend-only deploy is not a working
replacement for these three services. The Windows edition still works locally.

## 1. Prepare the backend

Follow steps 1–2 in [DEPLOY-FREE.md](DEPLOY-FREE.md) to create the Supabase Free
database and Render Free web service from this repository. Keep the database
connection URI and the generated signup access code private.

Wait until the Render deployment is healthy. Record only its public address,
such as `https://your-service.onrender.com`. Never use a database URI as this address.

## 2. Connect Netlify to GitHub

1. Sign in at [Netlify](https://app.netlify.com/), choosing the Free plan.
2. Add a project by importing the GitHub repository
   `anjalikhatri019-hub/BIZINTEL-AI`, branch `main`.
3. Use the repository root as the base directory. The checked-in `netlify.toml`
   supplies the build command `node scripts/build-netlify.mjs` and publish folder `out`.
4. Add **BIZINTEL_API_ORIGIN** to Netlify's build environment, with your Render
   HTTPS origin and no path. This is a public URL, not a secret.
5. Deploy. The build deliberately fails if the backend address is missing or invalid.
6. Record the resulting primary HTTPS `netlify.app` address.

The configuration selects Node.js 24, the cloud interface and static export.
The build generates `_redirects` for `/api/*`, `/upload/*`, `/upload` and `/health`.
There is no catch-all homepage rewrite: every page keeps its own exported HTML.
Only `out` is published; source code, local databases and environment files are
not deployment assets. Do not drag the complete project folder into Netlify Drop.

## 3. Allow the final website address

In Render's Environment settings, set **BIZINTEL_PUBLIC_URL** to the exact
Netlify HTTPS origin, for example `https://your-project.netlify.app`, then redeploy
the backend. Use the primary website address consistently.

| Setting | Where it belongs |
| --- | --- |
| `BIZINTEL_API_ORIGIN` | Netlify build environment: public Render origin |
| `NEXT_PUBLIC_BIZINTEL_MODE=cloud` | Already supplied by `netlify.toml` |
| `DATABASE_URL` | Render secrets only: private Supabase Session pooler URI |
| `BIZINTEL_SIGNUP_CODE` | Render secrets only: generated registration access code |
| `BIZINTEL_PUBLIC_URL` | Render: exact public Netlify HTTPS origin |

Do not put database credentials or the signup code in `NEXT_PUBLIC_*` variables,
Netlify's public build output, GitHub, screenshots or chat. Supabase Auth is not
used here; app accounts are managed by the Python backend.

Login cookies remain Secure, HttpOnly and SameSite=Strict. In cloud mode they
cover both `/api` and `/upload`; logout clears both current and older cookie paths.
Private API responses and uploaded results are marked no-store at the backend.

## 4. Check the complete website

- Open Home, Data Studio, Dashboard, Forecasts and Reports directly and refresh each.
- Register using the owner access code; sign in and sign out.
- Import a practice CSV/XLSX through inspection and preparation, then use its charts.
- Save and reopen a report; confirm another invited account cannot read it.
- Export PDF/CSV and check small-screen navigation.
- Restart Render and check that the saved report persists.
- After the backend has slept, try an import or login and confirm the readiness
  message appears. Only health GETs retry; saves and uploads are never automatically repeated.

Netlify proxies have a [26-second timeout](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/).
The client allows up to three bounded readiness attempts before submitting data.
Cloud spreadsheet processing is limited to 20 seconds so slow imports can return
a useful error before that proxy deadline. Split files that exceed the limit.
If a save times out, inspect saved reports before submitting it again.

## 5. Updates, previews and free limits

Wait for GitHub Actions checks to pass before deploying a release. For coordinated
API changes, deploy the compatible backend first, then the Netlify frontend.
Keep a previous successful deploy available for rollback on both hosts.

Production cookies and origin checks apply to the primary hostname. Deploy
Preview URLs may show the interface but must not be used as production account
testing URLs; use a separate backend/database for authenticated staging. Do not
allow all `*.netlify.app` origins.

Use Free plans without paid add-ons. Netlify's credit limit, Render's idle/usage
limits and Supabase's inactivity policy still apply; see the official
[Netlify pricing](https://www.netlify.com/pricing/), [Render Free](https://render.com/docs/free)
and [Supabase pricing](https://supabase.com/pricing) pages. This is a small pilot,
not an unlimited or always-on production service. Live PC connectors remain in
the Windows edition. The cloud file/account limits are listed in DEPLOY-FREE.md.

A custom domain is optional. Add it to Netlify, follow Netlify's exact DNS records
at the registrar, wait for HTTPS, and update Render's BIZINTEL_PUBLIC_URL to the
new primary origin. The API origin remains the Render address.
