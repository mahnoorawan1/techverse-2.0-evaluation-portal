# Deployment preparation

## Recommended hosting layout

Use a Render Static Site for `frontend/` and a Render Web Service for `backend/`, connected to the existing hosted PostgreSQL database. Do not provision another database as part of this deployment. Keep frontend and API on HTTPS subdomains of the same custom site (for example, `portal.example.edu` and `api.example.edu`) so the HttpOnly cookie can use `SameSite=Lax` without relying on cross-site cookies.

Render service settings:

| Service | Root directory | Build command | Publish/start | Health check |
| --- | --- | --- | --- | --- |
| Frontend Static Site | `frontend` | `npm ci && npm run build` | Publish `dist`; add rewrite `/*` → `/index.html` with status `200` for React Router deep links | Static site |
| Backend Web Service | `backend` | `npm ci` | `npm start` | `/api/health` |

Set the frontend `VITE_API_BASE_URL` at build time to the complete HTTPS API base, including `/api`. Use the variable names in `frontend/production.env.example` and `backend/production.env.example`; those files contain examples only. Configure actual secret values in Render's environment settings. Do not upload or commit `.env` files.

## Backend production settings

Set these in the backend service:

- `NODE_ENV=production`
- `DATABASE_URL` to the existing PostgreSQL URL for the dedicated `techverse_runtime` login that inherits `techverse_app`; never use `postgres`, `techverse_owner`, or `techverse_app` as the login.
- `DATABASE_SSL=true`; the configured database certificate must validate.
- `CORS_ORIGINS` to the exact frontend origin, with no path or trailing slash.
- `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax`, and leave `COOKIE_DOMAIN` blank for a host-only cookie unless the deployment has a reviewed domain requirement.
- `TRUST_PROXY_HOPS=1` when the service is behind Render's single proxy. Confirm this if the hosting topology changes.
- `PORTAL_EVENT_MODE=live_event` for production. Keep `ALLOW_TEST_EVENT_RESETS=false` and `ALLOW_LIVE_EVENT_RESETS=false`; global resets are disabled by default.
- `PORT` is supplied by Render; the server reads it from the environment.

The API health check reports only service/database availability. It does not confirm migration state, account setup, RLS isolation, or event data counts.

## Existing database release steps

Do not rerun applied migrations 001–005 or the role scripts. Read-only inspection found the `bootstrap_first_super_admin` function absent, so migration 006 is still pending. Migration 007 is new and pending; it supplies public catalogue and admin read models used by the current UI. Before a release:

1. Take and verify a database backup. Confirm the target database is `techverse_evaluation` and inspect the migration account before executing any SQL.
2. Apply `database/migrations/006_first_super_admin_bootstrap.sql` using the trusted setup/migration login permitted to `SET ROLE techverse_owner`.
3. Apply `database/migrations/007_portal_read_models.sql` using the controlled migration login permitted to `SET ROLE techverse_owner`.
4. Apply `database/migrations/008_fix_judge_set_submission.sql` as a trusted operator after 007. This replaces the judge-set submission function to fix an ambiguous SQL reference.
5. Apply `database/migrations/009_super_admin_reset_controls.sql` after 008. It adds super-admin-only reset preview and execution routines; it does not execute a reset.
6. Review `backend/scripts/setup-event.js`, then run the official event setup only if the target database does not already contain the event setup. It provisions the President and judges, assignments, rubrics and scoring levels in one transaction. It does not use the runtime `DATABASE_URL`.
7. Sign in as the President, change the temporary password, and create the three teacher supervisors as `admin` accounts in the super-admin **Accounts** screen only if they do not already exist. Enter an audit reason for each account and deliver each one-time temporary credential privately; each teacher must change it at first sign-in.
8. Perform the admin-only count checks (12 judges, 4 published rubrics, 20 criteria, 80 scoring levels, 44 projects and 132 judge/project pairs before status exclusions). Do not infer these from an anonymous health endpoint.
9. Set the backend runtime `DATABASE_URL` to the restricted runtime login, then run API and browser checks with separate judge and admin accounts.

Example PowerShell commands after the variables are set and the backup is verified:

```powershell
$env:MIGRATION_DATABASE_URL = "<trusted migration URL>"
psql -X -v ON_ERROR_STOP=1 "$env:MIGRATION_DATABASE_URL" -f database/migrations/006_first_super_admin_bootstrap.sql
psql -X -v ON_ERROR_STOP=1 "$env:MIGRATION_DATABASE_URL" -f database/migrations/007_portal_read_models.sql
psql -X -v ON_ERROR_STOP=1 "$env:MIGRATION_DATABASE_URL" -f database/migrations/008_fix_judge_set_submission.sql
psql -X -v ON_ERROR_STOP=1 "$env:MIGRATION_DATABASE_URL" -f database/migrations/009_super_admin_reset_controls.sql
```

Do not paste actual connection URLs into shell history, documentation, tickets or chat. Use your approved secret manager or a temporary PowerShell session; clear temporary variables when finished. No SQL is executed by the app's start command.

For private credentials generated by the event setup script, set `EVENT_SETUP_CREDENTIALS_DIR` to a new absolute folder outside the repository (for example, a restricted folder under the current Windows user's local application data). The script rejects repository paths and does not print credentials. Restrict access to that directory and deliver credentials privately, then delete the file securely according to the university's credential-handling policy. Do not use the President UI to recreate the initial President account.

## Backup and restore

Use PostgreSQL client tools matching the hosted PostgreSQL major version. Keep backup files outside the repository and protect them as sensitive event data.

```powershell
$env:BACKUP_DATABASE_URL = "<backup-authorized database URL>"
pg_dump --format=custom --no-owner --file="$env:LOCALAPPDATA\TechVerse-2.0\techverse-before-release.dump" --dbname="$env:BACKUP_DATABASE_URL"
```

Restore into a newly created, verified empty recovery database, not over the live database:

```powershell
$env:RESTORE_DATABASE_URL = "<empty recovery database URL>"
pg_restore --no-owner --dbname="$env:RESTORE_DATABASE_URL" "$env:LOCALAPPDATA\TechVerse-2.0\techverse-before-release.dump"
```

Validate the restored database and application using a restricted test runtime before considering a recovery complete. Never add `--clean` or target the live database unless a separately reviewed recovery plan explicitly requires it.

## Release checks and current limits

- Run `npm test` from `backend/`, and `npm run lint` plus `npm run build` from `frontend/`.
- Verify `/api/health`, login/logout, password change, judge draft saving/submission, and admin read/action flows over HTTPS.
- Test with two separate judges in different categories and separate teacher/President accounts. Confirm each judge cannot access another judge's scores or category projects.
- Review browser console and network errors, cookie flags, exact CORS origin, host TLS, database TLS, and runtime role membership.
- Do not call the service deployed until the hosted URL and authenticated workflows have been tested.

The local code/build checks do not provide database RLS integration tests, browser automation, hosted TLS/CORS checks, or an authenticated admin data audit. These remain release gates and require the pending migrations, completed event setup, and authorized accounts.
