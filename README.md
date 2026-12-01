# TechVerse 2.0 Evaluation Portal

The single-event evaluation portal for the Society of Computer Engineers (SCE), DUET Karachi. It uses React + Vite, Express, PostgreSQL, `pg`, Argon2id and database row-level security. PUBG is a separate fun activity and is excluded from academic judging.

## Project structure

- `frontend/` — public event catalogue, judge workspace and staff administration UI
- `backend/` — authentication, public catalogue, judge and administration APIs
- `database/migrations/` — ordered PostgreSQL schema, workflow, event and read-model migrations
- `database/roles/` — database role setup and grants
- `docs/` — event data, schema and deployment documentation

## Run locally

Use Node.js and npm. Install dependencies in each application once:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
# Fill DATABASE_URL with the dedicated restricted runtime login; never use postgres or techverse_owner.
npm run dev
```

In another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

The Vite server proxies `/api` requests to `http://localhost:3001`. The API health check is `http://localhost:3001/api/health`. Never commit either `.env` file.

## Database setup status and migration order

The project must use the established owner/app/runtime role separation. Apply scripts only to a verified target database with an approved backup and the account specified by the database setup documentation. The API must connect as the restricted runtime login that inherits `techverse_app`.

Current installation sequence for a fresh database is documented in [Database design](docs/DATABASE_DESIGN.md). Migration `007_portal_read_models.sql` is a new, pending migration for the public catalogue and staff screens; it has not been applied. Do not rerun already-applied migrations on the existing database. Migration `006_first_super_admin_bootstrap.sql` and event setup status must be checked before attempting event provisioning. The application cannot provide a first login until a trusted President bootstrap and official rubric/judge setup have completed.

No database migration is run by starting the API. Do not use the backend runtime connection for schema changes or event setup.

## Production build commands

```powershell
cd frontend
npm ci
npm run lint
npm run build
```

```powershell
cd backend
npm ci
npm test
npm start
```

For hosting environment variables, HTTPS cookies, CORS, migration sequence, backups and release checks, see [Deployment preparation](docs/DEPLOYMENT.md). The portal has not been deployed or tested at a public URL.

## Security notes

- Store secrets only in the host's environment settings or ignored local `.env` files.
- Use HTTPS, secure HttpOnly cookies and an exact frontend origin in production CORS settings.
- Never expose account credentials, password hashes, session tokens, connection strings or SQL errors in client responses or logs.
- Caller-settable PostgreSQL identity settings are request context. The backend must set them only after resolving the opaque session token with the database; never accept user IDs or roles from request payloads.
- RLS does not protect against a compromised backend session or arbitrary SQL access using the runtime login.

## Verification

Automated unit/security tests, frontend lint and production build are run separately. Database installation, event counts visible only to administrators, multi-judge isolation and browser workflows require authorized database/application accounts and are not inferred from a successful health check.
