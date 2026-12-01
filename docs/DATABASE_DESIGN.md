# TechVerse 2.0 PostgreSQL Database Design

**Status:** implementation design for the single TechVerse 2.0 event. Migrations after `001_initial_schema.sql` extend the applied schema without editing it. The companion [event-data audit](EVENT_DATA_AUDIT.md) records the source data and remaining confirmations.

## 1. Design goals and boundaries

- One event only. There is intentionally no reusable `events` or multi-event tenancy table.
- PostgreSQL with plain SQL migrations; Node.js will access the database with `pg` and parameterized SQL. No ORM is used.
- Judges and administrators are individual accounts. The common QR code opens the login page; it is not an authentication credential and grants no project access.
- Category assignment is the source of truth: every active judge assigned to a category may evaluate every active academic project in that category. A derived view exposes this scope; there is no manually maintained judge/project assignment table.
- Each judge/project pair has an independent evaluation, protected by a unique constraint. RLS limits category, project, project-member, assignment, evaluation, score, and audit-log rows using backend-provided request context; that context is not an independently verified database identity.
- PUBG is a separate fun competition. It is excluded from academic categories, projects, assignments, rubrics, evaluations, scores, and schema seed data.
- IDs are UUIDs. Application-created records use Node's `crypto.randomUUID()`; audit rows created by protected database triggers use PostgreSQL's built-in `gen_random_uuid()`; no extension is required.
- The applied initial migration seeded `judge` and `admin`; `002_application_roles.sql` adds `super_admin`. `004_seed_event_catalog.sql` seeds the four official academic categories and 44 projects only.

### Relationship overview

```mermaid
erDiagram
    roles ||--o{ users : grants
    users ||--o{ user_sessions : owns
    users ||--o{ judge_category_assignments : receives
    categories ||--o{ judge_category_assignments : covers
    categories ||--o{ projects : classifies
    projects ||--o{ project_members : includes
    categories ||--o{ rubrics : evaluated_by
    rubrics ||--|{ rubric_criteria : defines
    rubric_criteria ||--|{ rubric_levels : describes
    judge_category_assignments ||--o{ evaluations : scopes
    users ||--o| judge_evaluation_sets : submits_as
    users ||--o{ judge_evaluation_submission_history : has_snapshots
    projects ||--o{ evaluations : evaluated
    rubrics ||--o{ evaluations : selected_for
    evaluations ||--o{ evaluation_scores : records
    rubric_criteria ||--o{ evaluation_scores : scored_as
    users ||--o{ audit_log_entries : performs
```

## 2. Tables

UUID primary keys are abbreviated as `UUID PK` below. Foreign-key actions use `RESTRICT` for records whose deletion could erase academic history; deactivate accounts, projects, categories, and assignments instead of hard-deleting them.

| Table | Purpose and principal columns |
| --- | --- |
| `roles` | `role_id SMALLINT PK`; unique `role_key` in `judge`, `admin`, `super_admin`. Participants have no account role. |
| `users` | `user_id UUID PK`; `role_id FK`; `login_id`; `password_hash`; `display_name`; `is_active`; `must_change_password`; `created_at`, `updated_at`, `password_changed_at`. Stores judges, teacher admins, and the President super-admin. It does not store raw passwords. |
| `user_sessions` | `session_id UUID PK`; `user_id FK`; `token_hash BYTEA`; `created_at`, `expires_at`, `last_seen_at`, `revoked_at`. Stores only the digest of a random opaque session token. |
| `categories` | `category_id UUID PK`; normalized `category_key` (unique); source-facing `display_name`; `is_active`; timestamps. This catalog is for academic judging categories only. |
| `projects` | `project_id UUID PK`; `category_id FK`; exact `project_name`; `is_active`; `participation_status` (`registered`, `exhibited`, `not_exhibited`, `withdrawn`); status reason/actor/time; timestamps. Project names are unique after trimming and case folding within a category. |
| `project_members` | `member_id UUID PK`; `project_id FK`; `member_name`; nullable `roll_number`; `member_order`. Team members are records, not login users. The source's concatenated names and roll numbers must be cleaned before import. |
| `judge_category_assignments` | `category_assignment_id UUID PK`; `judge_user_id FK`; `category_id FK`; `assigned_by_user_id FK`; `assigned_at`; `is_active`. This is the sole persisted assignment source of truth; one row grants scope over every active project in the category. |
| `judge_project_scope` (view) | Derived `category_assignment_id`, `judge_user_id`, `category_id`, `project_id` rows from active category assignments joined to every active project in the same active category. It is read-only and not manually populated. |
| `judge_evaluation_scope` (view) | The required-score scope: assigned active projects whose participation is `registered` or `exhibited`. The judge project list uses the broader `judge_project_scope`, so non-exhibited/withdrawn statuses remain visible. |
| `rubrics` | `rubric_id UUID PK`; `category_id FK`; `version_no`; `rubric_name`; `max_score`; `status` (`draft`, `published`, `retired`); `created_by_user_id FK`; timestamps; `published_at`. Versions are unique per category and become immutable after publication. |
| `rubric_criteria` | `criterion_id UUID PK`; `rubric_id FK`; `sort_order`; exact source `criterion_name`; `max_score`. Criteria are unique by rubric order and name. |
| `rubric_levels` | `level_id UUID PK`; `rubric_id`; `criterion_id`; `level_key`; exact `level_name`; `sort_order`; `min_score`; `max_score`; exact `description`. Stores the four source performance bands/descriptions per criterion and is normalized separately from criteria. |
| `evaluations` | `evaluation_id UUID PK`; `category_assignment_id FK`; `judge_user_id FK`; `project_id FK`; `category_id`; `rubric_id`; `status` (`draft` or `submitted`); `created_at`, `updated_at`, `submitted_at`. Unique `(judge_user_id, project_id)` gives each judge an independent evaluation per project in their derived scope. |
| `judge_evaluation_sets` | One row per judge; `status` (`open` or `submitted`), `submission_no`, and `submitted_at` track the whole eligible assigned set. Judges and admins read under RLS; state changes occur through restricted routines. |
| `judge_evaluation_submission_history` | Append-only snapshot per judge and submission number, including the project/rubric/criterion scores as submitted. Preserves prior submitted results through later reopen/edit/resubmit cycles. |
| `evaluation_scores` | Composite PK `(evaluation_id, criterion_id)`; `rubric_id`; integer `score`; FK to the evaluation's pinned rubric and to a criterion in that rubric. One row stores one criterion score. |
| `audit_log_entries` | `audit_log_id UUID PK` (database UUID default); nullable `actor_user_id FK`; `action_key`; `target_type`; nullable `target_id`; required `reason` for administrative correction/reopen actions; `before_data`/`after_data JSONB`; `request_id`; `occurred_at`. App role cannot update/delete/truncate; protected admin-change rows are inserted by database triggers. |

### Why the additional tables are needed

- `user_sessions` supports server-side revocation and expiration without storing bearer tokens in the database.
- `project_members` represents the multiple student members shown for each registered team project without creating student login accounts.
- `judge_project_scope` is a view, not a second assignment table. It derives all judge/project pairs from category assignments and project categories, so the two sources cannot drift.
- `evaluations` stores each pair's draft/submission. A unique judge/project key prevents duplicate evaluations for a pair.
- `judge_evaluation_sets` provides one atomic final-submission state for all of a judge's eligible assigned projects; history snapshots preserve each complete submission.
- `rubric_levels` stores the source rubric's four named score bands and their per-criterion wording without repeating those descriptions in score records.

There is no PUBG table in this academic schema. If a separate competition is managed later, it requires its own approved scope and schema decision.

### Category-wide judge scope

An active `judge_category_assignments` row grants a judge visibility over every active category project. The score-required `judge_evaluation_scope` excludes `not_exhibited` and `withdrawn` projects. Such projects remain stored and visible with their status, but cannot receive new evaluations and do not count against judge completion. `Not Exhibited` and `Withdrawn` status changes require a reason and are recorded in `audit_log_entries` atomically. Returning either status to eligible requires reopening any affected submitted judge sets first. The official catalogue has 11 Hardware Innovation, 11 Final Year Design Project, 10 Software Development, and 12 Poster Design Competition projects. With 3 judges per category, the eligible initial workload is 132 pairs, before any participation status changes.

Forced RLS on categories, projects, project members, category assignments, evaluations, scores, judge evaluation sets, and submission history limits judges to assigned projects and their own evaluations/history. Both admin tiers can monitor event data; only `admin` and `super_admin` may perform audited result reopening/correction or participation-status updates. The audit table is deliberately not `FORCE`d so owner-controlled SECURITY DEFINER routines can append protected records. Request context uses transaction-local `app.user_id`, `app.role`, and (where needed) `app.audit_reason`. The backend must derive identity and role from a validated server-side session cookie; it must never accept a user ID or role from request JSON, query parameters, or headers. Custom PostgreSQL settings remain caller-settable and are not independent identity proofs: RLS does not protect against arbitrary SQL execution or compromised application database credentials. The application login must remain backend-only, non-owner, non-superuser, and `NOBYPASSRLS` with no owner-role membership.

## 3. Keys, constraints, and indexes

The migration implements these key rules:

- `users.login_id` is trimmed, non-empty, and unique case-insensitively through a unique expression index on `lower(btrim(login_id))`.
- `users.password_hash` must be an Argon2id PHC-format string (prefix `$argon2id$`). A role FK restricts the account to a seeded role. The app receives no direct `users` table privileges: `lookup_app_login_credential(login_id)` returns the active account's minimum login fields for one normalized login ID, while `change_current_user_password(hash)` changes only the authenticated user's hash and lets the existing trigger set password-change flags/timestamps and revoke sessions.
- `categories.category_key` is a unique lowercase key. The database check rejects keys beginning with `pubg`; PUBG is not an academic category.
- Active project names are unique after trim/case folding within their category. The project-list audit found no duplicate project titles.
- Project members have a unique position within a project. A partial unique index prevents a non-empty roll number being repeated within one project, without assuming a student can only participate in one project.
- A judge can have one category assignment per category. Assignment identity is immutable; admins deactivate the row and audit the change instead of repointing or deleting it.
- `judge_project_scope` joins each active category assignment to every active project in the same active category. Adding an active project to a category adds it to each assigned judge's derived scope automatically.
- Composite foreign keys require each evaluation's category assignment to match its judge/category and require the project and rubric to use that category.
- A rubric version is unique per category; criterion order and level order are unique within their parents.
- An evaluation is unique per `(judge_user_id, project_id)`. A score is unique per criterion within an evaluation and must refer to the rubric pinned by that evaluation.
- Score values are whole-number `SMALLINT`s, non-negative, and no greater than the criterion maximum. The supplied rubric ranges use integer marks 0–10; the audit flags this as a decision to confirm before score entry is built.
- A submitted evaluation must have one score for every criterion in its pinned rubric. A check constraint keeps `submitted_at` set exactly while status is `submitted`; the transition trigger makes `submitted_at` immutable while submitted and controls reopening.
- Published rubric content cannot be edited in place. The publication trigger checks that criteria sum to the rubric maximum and that each criterion has four ordered, contiguous score bands covering zero through its maximum.
- Judges cannot directly submit individual evaluations or change submitted scores. The database exposes a judge-wide submit routine and admin/super-admin reopen routine. Submitted score corrections require an admin/super-admin and reason and are automatically audited.
- Participation states are constrained to `registered`, `exhibited`, `not_exhibited`, and `withdrawn`. Admin/super-admin status changes are audited; the last two states require a reason. Competitive results include only `exhibited` projects for which all active assigned judges have submitted.
- `audit_log_entries` is append-only for the application role: RLS has no UPDATE/DELETE policies and its grants omit UPDATE/DELETE/TRUNCATE. Protected correction actions are not directly insertable by the app role; fixed trigger functions append them.
- RLS is enabled and forced on categories, projects, project members, category assignments, evaluations, and evaluation scores. Judge SELECT policies follow active category assignments; evaluation and score policies also restrict judges to their own rows. Admin context sees all these rows. No policy grants DELETE. Audit-log RLS allows admin reads and actor-scoped inserts; protected reopen/correction entries are created by fixed SECURITY DEFINER triggers.
- A BEFORE UPDATE trigger rejects a submitted-to-draft transition unless the current context identifies an active admin and includes a non-empty audit reason. That trigger inserts the reopen audit record in the same transaction. A changed score on a submitted evaluation has the same active-admin/reason requirement and is automatically audited in the same transaction. Judges cannot make this transition.
- The application database role must be separate from the schema owner, non-owner, non-superuser, and `NOBYPASSRLS`; no application grants include `TRUNCATE`, catalog writes, audit UPDATE, or audit DELETE. The browser never connects to PostgreSQL.

Indexes in the migration cover:

- case-insensitive login ID lookup;
- active sessions by user and expiry;
- category/project listing;
- project-member order;
- active assignments by judge and category, plus FK lookups on assignment category/assigner, project category, and evaluation category assignment;
- rubric criteria and bands in display order;
- sessions by owning user (full FK index plus active-session lookup); evaluations by judge/status, project/status, category assignment, and rubric; rubrics by creator;
- score lookup by rubric/criterion;
- audit history by time, actor/time, and target.

## 4. Authentication and session flow

1. The shared QR code points only to the public judge login URL. It contains no login ID, password, session token, or project assignment. Participants use public pages and have no application account.
2. The President has the distinct `super_admin` role. Three teacher supervisors have separate `admin` accounts. Judges have individual accounts and category assignments. The event setup script creates the initial President and judges; after the President signs in and changes the temporary password, the President creates each teacher account in the super-admin **Accounts** screen. That form permits only `judge` or `admin`, requires an audit reason, uses the audited super-admin-only database routine, generates a random temporary password, hashes it with Argon2id, and returns it once with no-store response headers. Deliver each temporary credential privately and require a password change at first sign-in. It cannot create another `super_admin`. No credentials are seeded by migrations. Role changes and account activation changes also require a reason and revoke sessions.
3. For login, the Express server calls `lookup_app_login_credential(login_id)`, which returns only an active matching account's user ID, role, Argon2id hash, and forced-change flag. The app role has no direct privileges on `users`; this function is the narrow credential lookup path. The server verifies the submitted password against the returned Argon2id PHC hash and returns the same generic message for unknown/inactive IDs and wrong passwords. For a password change, it verifies the current password (except a forced first-login change after successful authentication), creates a new Argon2id hash, and calls `change_current_user_password(hash)` in the authenticated transaction. That routine accepts no target user ID; the existing trigger clears `must_change_password`, updates password/account timestamps, and revokes the user's active sessions. Plaintext passwords are never stored or logged.
4. On successful login, the server creates a cryptographically random opaque session token and stores only its SHA-256 digest through `create_current_user_session()`. Before that call, it sets transaction-local `app.user_id` and `app.role` only from the account row returned by the credential lookup after successful password verification; neither value may come from request fields, URL parameters, headers, or other client-controlled data. It sends the raw token only in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie over HTTPS. On later requests, the backend hashes that cookie and calls `resolve_app_session()`; the routine verifies the active, unexpired, unrevoked session and derives the user ID and role from the database. The app role has no direct session INSERT and can only update `last_seen_at`/`revoked_at`. Rotate sessions at login and after credential/role changes; expire and revoke them on logout, account disable, password reset, or expiry.
5. Cookie-authenticated state-changing requests also require CSRF protection. Apply login throttling and generic error responses. Do not use the QR code as an authorization factor.
6. Each request resolves the active session to one active user and role by calling `resolve_app_session()` with a hash of the HttpOnly cookie. Role checks distinguish `super_admin`, `admin`, and `judge`; the browser is never allowed to set the acting user or role. Within one transaction on one `pg` client, the routine sets transaction-local `app.user_id` and `app.role`; reopen/correction calls also supply a non-empty reason. Never use session-level `SET` with a pooled connection, and always commit/rollback before returning that client to the pool. RLS applies to project/catalog, assignment, evaluation, score, set/history, and audit rows. A project or target-judge ID supplied by the browser is never sufficient authorization.

`pg` usage must use parameterized statements (`$1`, `$2`, …), a bounded connection pool, TLS to the hosted database, and a least-privilege application database role. Keep the connection string in a deployment secret/environment variable, never source code. The app must not return password hashes, raw session tokens, or other credentials.

## 4A. Database role and privilege setup

The database-owner and application roles are provisioned separately from the schema migration in `database/roles/001_role_setup.sql` and `database/roles/002_app_grants.sql`. The first creates a `NOLOGIN` `techverse_owner` and a `NOLOGIN` `techverse_app` group role without superuser, database/role creation, replication, or RLS-bypass attributes, and grants them CONNECT to the named `techverse_evaluation` database. A controlled migration/import operator receives membership in `techverse_owner` and uses `SET ROLE techverse_owner` for the schema migration and catalog imports, so objects and SECURITY DEFINER trigger functions are owned by that restricted role rather than PostgreSQL's `postgres` superuser. The application provider creates a separate LOGIN/INHERIT role with `NOSUPERUSER NOBYPASSRLS`, no owner-role membership, and grants it membership in `techverse_app` only. The role bootstrap revokes `CREATE` on `public` from `PUBLIC` and grants it only to the owner role. Never run the application as `postgres` or the schema owner.

The grants file starts by revoking existing table and prior column privileges from `techverse_app`, then grants schema usage; catalog/session reads; SELECT/INSERT/UPDATE on assignments, evaluations, and scores; SELECT/INSERT on audit entries; and only session activity/revocation column updates. It grants no direct SELECT or UPDATE privilege on `users`. `005_auth_credential_lookup.sql` grants EXECUTE only to `techverse_app` on the active-account credential lookup and self-password-change routines. `003_evaluation_workflow.sql` revokes direct session INSERT and direct evaluation UPDATE, grants only the project participation status/reason columns, gives read access to judge set/history/results views, and grants EXECUTE on restricted session, submit, reopen, and account-management routines. Account-management routines require an active super-admin; teachers cannot use them successfully. There are no direct `users` INSERT/UPDATE grants, nor DDL, category/project/member writes, DELETE, TRUNCATE, audit UPDATE, or audit DELETE. RLS still applies to the non-owner app role.

For controlled event-data loading, the schema migration adds SELECT/INSERT/UPDATE policies on `categories`, `projects`, and `project_members` specifically for `techverse_owner`. These policies do not grant DELETE and do not apply to `techverse_app`. Only a controlled migration/import operator may receive membership in `techverse_owner`; use `SET ROLE techverse_owner` for those imports. The owner remains subject to `FORCE ROW LEVEL SECURITY`, with these role-specific policies providing only the required catalog load/update path.

## Security limitations

- `app.user_id`, `app.role`, and `app.audit_reason` are custom PostgreSQL settings. Any holder of a SQL session can set custom settings. They are backend request context, not independently verified identity. At login, the backend must derive identity only from the active row returned by `lookup_app_login_credential()` after successful password verification. On every later request, it must call `resolve_app_session()` with the hash of the HttpOnly cookie and use the returned database identity. Never accept a user ID, role, or audit actor from client-supplied fields. The database design does not claim protection from arbitrary SQL execution, stolen application database credentials, or a compromised application session; those threats can forge context. Keep SQL parameterized, database credentials server-only, and the app role narrowly restricted.
- The database records the user ID asserted by the backend context and verifies that it is an active admin account for protected admin actions. It cannot prove that the person controlling a compromised backend session is that user.
- SECURITY DEFINER audit triggers are safe only while owned by the non-login, non-superuser `techverse_owner`, use their fixed trusted `search_path`, and remain unmodifiable by the app role. Keep `public` schema object creation restricted to trusted operators.
- RLS is an additional data boundary, not a replacement for backend session authorization, route checks, CSRF defenses, secure cookies, and review of privileged database-role memberships.

## 5. Evaluation lifecycle

### Assignment and draft

- Admins or the super-admin create/activate category-level assignments. A trigger verifies the assigned account is an active judge and attributes the assignment to the active admin/super-admin in request context; no per-project assignment rows are entered.
- `judge_project_scope` keeps eligible and non-exhibited projects visible to assigned judges. `judge_evaluation_scope` excludes `not_exhibited` and `withdrawn` projects from required counts and scoring. FYDP and FYP are source aliases for Final Year Design Project.
- When a judge opens an eligible project, the API selects the category's published rubric and creates a `draft` evaluation for the `(judge_user_id, project_id)` pair if needed. A unique constraint makes repeated creation safe. Required progress is computed from `judge_evaluation_scope LEFT JOIN evaluations`.
- Saving a draft runs in a transaction and inserts/updates only the supplied criterion scores for that evaluation. Partial drafts are allowed; every score still must be an integer from zero through that criterion's maximum. A judge cannot read, score, or submit another judge's project.

### Final submission

- The UI enables **Submit All Evaluations** only when every project in `judge_evaluation_scope` has exactly five valid saved criterion scores. The database routine repeats the checks; the UI is not the enforcement boundary.
- `submit_current_judge_evaluation_set()` locks the judge's set, assigned project/assignment rows, and evaluations; verifies each eligible project has a draft with exactly five scores; then submits all rows, updates the one judge-level status, writes an immutable score snapshot and appends an audit event in one transaction. Any failure rolls the entire call back.
- Direct application UPDATE of evaluation status is revoked. Submitted evaluations and scores are locked to the judge. History rows are append-only; each resubmission gets the next submission number and a fresh snapshot.

### Admin correction or reopening

- `reopen_judge_evaluation_set(judge_user_id, reason)` is available to an active teacher admin or super-admin and requires a non-empty reason. It reopens the set and currently eligible submitted evaluations atomically; triggers append per-evaluation and set-level audit records. If an audit insert fails, the operation rolls back.
- The judge may then edit drafts and resubmit. An admin/super-admin correction to a submitted score must use `correct_submitted_evaluation_score(evaluation_id, criterion_id, score, reason)`. It locks the evaluation, requires an active authorized actor and non-empty reason, and the score trigger writes the before/after audit record in the same transaction. Prior set snapshots remain unchanged. No application grant allows changing or deleting audit rows.
- Teachers can monitor all project participation and judge progress and manage authorized results, but the app role has no general users/roles UPDATE and cannot create or promote super-admin accounts.

### Participation status and results

- Participation changes are limited to the four allowed states. `Not Exhibited` and `Withdrawn` require a reason and an audit row in the same transaction; status changes never delete the project.
- Assigned judges continue to see non-exhibited projects and their status, but they cannot create a new evaluation for them and these projects do not affect completion counts.
- `competitive_project_results` includes only `exhibited` projects with submitted evaluations from every active category judge. It does not fabricate zero scores. A final rank/tie-break rule still needs organizer approval.
- A project's assignment/category/rubric history is retained; disable/deactivate records instead of deleting them. Revoked assignments no longer grant judge access, while admins retain read access to history.

## 6. Audit and credential protections

- Store only Argon2id password hashes. A PHC string includes algorithm parameters and salt; use a maintained Argon2id library in the backend when authentication is implemented. Never seed a usable password in SQL.
- Store only a SHA-256 digest of each high-entropy session token; set token expiry, revoke sessions, and clean up expired session rows on a regular schedule.
- The application role cannot update, delete, or truncate audit entries. Generic application audit inserts are limited by RLS to the current actor and exclude protected reopen/correction action keys. Protected entries come from fixed owner-controlled triggers. Use allowlisted payloads and never log passwords, password hashes, cookie values, or session token digests.
- Log account activation/deactivation, role changes, assignment changes, rubric publication/retirement, draft/submission/reopen actions, and administrative score changes. Do not log every keystroke or raw request body.
- Use HTTPS, secure cookie flags, CSRF checks, login throttling, account deactivation instead of deletion, and least-privilege SQL. Restrict database network access to the backend service where hosting supports it.

## 7. Applied and forward migration sequence

1. Use **Final Year Design Project** as the single canonical category name; FYDP and FYP are aliases. Resolve rubric wording before creating live category/rubric records.
2. Load the 44 project titles and categories from the project register after review. Do not parse/import student-to-roll-number pairs from the concatenated cells until a corrected roster is supplied.
3. Create the twelve judge accounts and three admin accounts through a secure provisioning procedure; do not put credentials into SQL files or source control.
4. Record category-level judge assignments from the confirmed judge list. The scope view derives every judge/project pair; do not create a second manual project assignment list.
5. Insert rubric versions and criteria from the corrected approved rubrics. Publish only after criteria totals, level ranges, and wording are reviewed.
6. `001_initial_schema.sql` remains unchanged and is already applied. On a fresh install, create the database, run the role bootstrap, apply the initial schema, and then run `002_app_grants.sql`. Next, as `techverse_owner`, run migrations `002_application_roles.sql`, `003_evaluation_workflow.sql`, `004_seed_event_catalog.sql`, and `005_auth_credential_lookup.sql` in numerical order; each migration is transactional. The grants file must run before these forward migrations because it revokes table privileges before granting the base set. Do not rerun it after migration 003, or it will remove grants on workflow tables/views added by that migration. For an existing database with migrations 002–004 already applied, apply migration 005 only; do not rerun the grants script. Use `psql -X -v ON_ERROR_STOP=1`. Do not apply any script from this documentation against production without first reviewing it and taking a backup.
7. The catalogue migration imports only four canonical academic categories and the 44 exact project titles with deterministic UUIDs. It excludes PUBG and does not create project members, user accounts, judge assignments, credentials, rubrics, scores, or evaluations. No rubric rows may be created until a real creator-user account ID is provisioned; no judge assignments may be created until real judge and admin account IDs exist. Bootstrap the first President account through a trusted out-of-band process; no migration contains a super-admin login or password hash.

## 8. Current installation and verification status

The installation-status bullets below are historical notes from an earlier inspection and may no longer match the database you are using. Before any installation, query the intended target and apply only missing migrations. The current forward migration order is 006, 007, 008, then 009; migration 009 must run after the schema and functions in 001–008.

- Migrations `001_initial_schema.sql` through `005_auth_credential_lookup.sql` have been reported applied. A read-only check confirmed the expected tables and core authentication/evaluation functions in `techverse_evaluation`, but could not verify event counts through the restricted runtime connection.
- `006_first_super_admin_bootstrap.sql` was absent from the inspected database and is pending. It must be applied by a trusted migration operator before the event setup script can create the first President account.
- `007_portal_read_models.sql` is new and pending. The public catalogue and admin monitoring/evaluation/account list endpoints depend on its functions. Apply it after 006; do not rerun migrations 001–005 or the grants script on the existing database.
- `backend/scripts/setup-event.js` contains the official judge/rubric manifest and provisions the President, twelve judges, category assignments, four rubrics, twenty criteria and eighty scoring bands in a single transaction. It has not been run against the database. It requires a separate trusted `EVENT_SETUP_DATABASE_URL`, a completed 006 bootstrap migration, and a private credential directory outside the repository.
- The Express authentication and judge APIs are implemented. Public catalogue and admin APIs are also implemented but cannot return their data until 007 is applied. Frontend builds and backend unit/security tests do not replace authenticated database and browser workflow checks.
- Three teacher admin accounts still need to be created by the President after the first successful login, with credentials delivered privately and changed at first sign-in. The event setup script does not create teacher admin accounts.
- Project member/roll-number imports remain out of scope until the corrected roster is provided. No participant accounts or PUBG academic records are created.
- Before evaluation opens, confirm official rubric descriptions and approve the rubric publication. Apply migrations only after checking the target database and taking a backup. Test category isolation with two separate judge accounts, and test teacher and President permissions with their respective accounts.

## 9. Super-admin reset controls (migration 009)

- `preview_super_admin_reset()` and `execute_super_admin_reset()` are owner-owned SECURITY DEFINER routines. They check the active database request context is an active `super_admin`; they use a fixed `pg_catalog, pg_temp` search path and are executable by `techverse_app` only after PUBLIC access is revoked. The runtime role gets no direct DELETE or TRUNCATE access from this migration.
- Evaluation reset removes score and evaluation rows and reopens judge sets in one transaction. It retains category/project/member data, all accounts and assignments, rubrics, append-only submission snapshots, and prior audit rows. Submission numbers are not reset.
- Full event-data reset additionally removes project members, projects, and judge-category assignments. It deliberately retains categories, rubrics/criteria/levels, all accounts and roles, sessions, bootstrap marker, submission snapshots, and audit history. A new audit row records actor, reason, preview counts, and reset scope; the existing submitted-to-draft trigger also records the evaluation reopen operations.
- Both reset operations take table locks, recalculate counts inside the transaction, compare them to the preview, reject an empty/repeated reset, and commit changes plus audit entries atomically. Database errors roll back all changes. Do not edit or delete audit entries or submission history to make a reset appear clean.
- `PORTAL_EVENT_MODE` controls the visible TESTING/LIVE EVENT label. Development defaults to `testing`; production defaults to `live_event`. Resets are disabled by default in both environments and require `ALLOW_TEST_EVENT_RESETS=true` or `ALLOW_LIVE_EVENT_RESETS=true` in the backend environment. Live-event resets also require a stronger live-event confirmation phrase. This environment gate is enforced by the backend, not by the SQL function. Keep deployment variables under trusted operator control; never point a testing server at the event database.
- The UI requires a reason, matching preview counts, a verified-backup acknowledgement, and a typed confirmation. These checks reduce mistakes but do not replace a real verified backup and restore plan. Never use either reset against production test data without a reviewed recovery point and explicit operator approval.
- RLS custom settings such as `app.user_id` and `app.role` remain request context established after the backend resolves the HttpOnly session. They are not independent proof against arbitrary SQL under the runtime credential or a compromised backend.
