# Deploy BIZINTEL AI on Render Free + Supabase Free

This configuration serves the website and Python API together on one Render
service. Accounts and saved reports live in Supabase PostgreSQL, so Render
restarts do not erase them. Your Windows edition continues to use local SQLite.

This is a small, invite-only pilot. It is not an unlimited or always-on service.
No payment or domain purchase is needed to use the supplied Render address.
You must create your own Render and Supabase accounts; this repository contains
no credentials and does not create either service automatically.

## 1. Create the free database

1. Sign in at [Supabase](https://supabase.com/dashboard) and create a project on
   the **Free** plan. Choose a region near Singapore, where the Render blueprint runs.
2. Set and save the database password in your password manager.
3. Wait until the project is ready. Click **Connect**, select **Session pooler**,
   then copy its PostgreSQL connection URI (normally port **5432**).
4. Replace the password placeholder with your database password. Special
   characters in the password must be URL-encoded; use the dashboard's connection
   instructions. Do not use the public anon key or service-role API key here.
5. Keep this URI private. It is only entered into Render's secret environment
   settings, never into GitHub, frontend code, screenshots or a chat message.

The IPv4-compatible Session pooler avoids requiring Supabase's paid IPv4 add-on.
The backend requires TLS and creates its own `bizintel` schema on first startup.
Tables have row-level security enabled and are accessed only by the trusted
Python backend, which checks each account's ownership. **Do not add `bizintel`
to Supabase's exposed API schemas.** Supabase Auth is not used in this edition;
email is a login identifier, and email verification/password reset is not yet included.

## 2. Deploy the repository

1. Sign in at [Render](https://dashboard.render.com/) using GitHub.
2. Choose **New > Blueprint** and select `anjalikhatri019-hub/BIZINTEL-AI`, branch
   `main`. Render reads `render.yaml` from the repository root.
3. Confirm that the only service is a **Free** Docker web service. No Render
   database or paid disk is required.
4. Paste the private Supabase Session pooler URI into **DATABASE_URL**.
5. Apply the blueprint. Render builds the frontend and Python image from
   `Dockerfile`; no build commands or local ZIP upload are needed.
6. Wait for a successful deployment, then open its `https://...onrender.com`
   address. Render supplies the hostname automatically.

[Start a Render deployment](https://render.com/deploy?repo=https://github.com/anjalikhatri019-hub/BIZINTEL-AI)

The Docker image runs as an unprivileged user, uses one application worker and
listens on Render's `PORT`. It serves both frontend and API on the same origin.
`/health` checks the application; it does not contact or keep the database awake.
Database configuration is validated during startup. A missing database causes
startup to fail rather than silently saving reports to disposable local storage.

## 3. Create your first account

1. Open your service's **Environment** section in Render.
2. Reveal/copy **BIZINTEL_SIGNUP_CODE**, which Render generated automatically.
3. Open the website, choose **Sign in > Create an account**, and enter your name,
   email, password and that access code.
4. Share the code only with people you want to test the pilot. Existing users do
   not need it to log in. Changing the code blocks new registrations with the old
   code; it does not delete existing accounts or sessions.

People can browse the homepage and try sample charts without signing in.
Sign in to import files, save work or download server-generated PDF reports.
Quick answers and statistical forecasts need no paid AI service. Browser AI
runs on the visitor's device and may need a separate model download.

## 4. Verify before sharing

1. Sign in, import `samples/BIZINTEL_Test_Sales.xlsx`, and check Data Studio,
   Dashboard, Forecasts and Reports.
2. Save a report. Sign out, sign back in and reopen it.
3. Restart the Render service and confirm the saved report still opens.
4. Create a second invited account and verify it cannot see the first account's
   reports. Check PDF/CSV exports and a phone-sized browser window.
5. Keep exported backups of valuable work. Free hosting is intended for a pilot.

## What changes in the cloud edition?

| Feature | Free cloud edition | Local Windows edition |
| --- | --- | --- |
| File size | 5 MiB | 20 MiB |
| Table size | 25,000 rows / 500,000 cells / 200 columns | 100,000 rows / 2 million cells / 200 columns |
| Saved file | 2 MiB, up to 50 reports per account | 20 MiB, up to 150 reports per account |
| Saved data budget | 10 MiB/account, 100 MiB/site | Local disk |
| Accounts | Up to 50; owner access code required for registration | Local registration |
| Report-backup request | Up to 10 MiB, respecting saved-file/account limits | Up to 20 MiB |
| Accounts and saved reports | Supabase PostgreSQL | Local SQLite |
| Tally/Marg live connections and Ollama | Use exported files or the Windows edition | Available with the relevant local software |
| Simultaneous write/import requests | One at a time; retry message when busy | Existing local behavior |

Saved reports include the active table and settings, not the original uploaded
file. Open tabs and cleaning history still require workspace backup or optional
browser recovery. Browser recovery belongs to the browser, origin and account;
switching domains does not transfer it. Upload bytes are processed in memory
and are not retained as original files on the Render disk.

## Free-plan limits and costs

As checked on 31 December 2026:

- [Render Free](https://render.com/docs/free) sleeps after 15 minutes without
  traffic; the next visit can take about a minute to wake it. Its monthly usage
  limits apply. Do not add paid instances/disks to this blueprint.
- [Supabase Free](https://supabase.com/pricing) includes a 500 MB database and may
  pause after a week without activity. Restore a paused project in its dashboard.
  Application quotas leave room for indexes, account records and database overhead,
  but are not a guarantee that every provider quota can never be reached.
- No keep-alive bots or background polling are included to defeat idle limits.
- A custom domain is optional and paid separately. Hosting remains subject to
  provider terms, resource limits and any future pricing changes.

## Update the website

Push your changes to GitHub and wait for **Validate local and cloud editions**
to pass in the Actions tab. It checks the local build, Python behavior, actual
PostgreSQL persistence and a production Docker build.

Automatic deployment is deliberately off. In Render choose **Manual Deploy >
Deploy latest commit** after the checks pass. This reduces accidental deployments
and unnecessary free build usage. Keep the existing Supabase project and URI.

## Optional GoDaddy domain

Add your domain under Render's **Settings > Custom Domains** and copy Render's
exact DNS instructions into GoDaddy. Once Render verifies the domain and provides
HTTPS, set **BIZINTEL_PUBLIC_URL** to the exact primary origin, for example
`https://example.com`, with no path. Redeploy, then use that address consistently.
Configure any `www` alias to redirect to your chosen primary domain.

## Move existing local work

Use the Windows website's workspace/report backup export, create a separate
cloud account, then import compatible backups into the cloud site. Large reports
may need splitting to fit cloud limits. Old local passwords and sessions are not
automatically migrated. Never upload `backend/private/workspace.sqlite3` to GitHub.

## Troubleshooting

- **Startup/database error:** check DATABASE_URL is the Session pooler URI, its
  password is correct and URL-encoded, and the Supabase project is running.
  Never paste the connection URI into a public issue or logs.
- **Invalid host or origin:** verify BIZINTEL_PUBLIC_URL matches the exact HTTPS
  domain used in your browser. Leave it unset for the default Render hostname.
- **Access code rejected:** use the current BIZINTEL_SIGNUP_CODE from Render.
- **401 when importing:** sign in first. Expired sessions require signing in again.
- **413:** split the file or backup; cloud size limits are smaller than local limits.
- **429:** wait and retry. The server admits one expensive/write request at a time
  and limits repeated authentication/API requests. Rate counters reset on restart.
- **Storage full:** export and delete older reports, or deliberately upgrade and
  review the limits before increasing them.
- **Live connector unavailable:** upload a Tally/Marg export; cloud servers cannot
  directly reach business software running on your PC.

Developer verification with an isolated PostgreSQL database uses
`TEST_DATABASE_URL`; its database name must end with `_test`. The integration
test resets BIZINTEL tables in that database. Never point it at a live database.
