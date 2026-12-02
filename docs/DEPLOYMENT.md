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

Current handoff (2026-12-02): the owner reports Neon production has migrations 001–009 and the event catalogue/accounts/rubrics loaded. Migration 010 was applied only to the isolated `verify-neon-workflows` branch, where the reported integration and security tests passed. This local workspace cannot independently verify Neon production because Neon API requests are blocked in this environment.

Before releasing migration 010 or deploying:

1. Use the Neon Console or a private, approved connection source to verify the project (`tiny-frog-15233243`), production branch, database (`techverse_evaluation`), and migration status. Never paste connection strings into chat or save them in tracked files.
2. Take a production backup using a trusted database-owner/backup role. Verify the dump can be listed/restored into a separate recovery database before migration. Store it outside this repository.
3. Compare the production 001–009 schema with the tested isolated branch. Apply only `database/migrations/010_fix_invoker_users_permissions.sql` using a migration login allowed to `SET ROLE techverse_owner`; never use `techverse_runtime` for migration execution.
4. Verify the functions, `competitive_project_results` view, grants, RLS/runtime role checks, category/project counts, and health/catalog endpoints against production. Keep `verify-neon-workflows` until these checks and backup verification are complete.
5. Deploy `backend/` as a Render Web Service (`npm ci`, `npm start`, health check `/api/health`) and `frontend/` as a Render Static Site (`npm ci && npm run build`, publish `dist`, rewrite unknown paths to `/index.html`). Configure frontend `VITE_API_BASE_URL` and backend secrets only in Render's private environment settings.
6. Set backend production variables from `backend/production.env.example`, using only the restricted Neon runtime login in `DATABASE_URL`. Set the exact frontend HTTPS origin in `CORS_ORIGINS`, `NODE_ENV=production`, `DATABASE_SSL=true`, secure cookies, `PORTAL_EVENT_MODE=live_event`, and both reset flags to `false`.
7. Verify live URLs and smoke-test role access. Do not submit test scores, run reset operations, rerun setup scripts, or rerun migrations 001–009 on production.

The migration must not be applied until the verified backup and production target are confirmed. Never use local development environment files as the Neon production connection.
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
