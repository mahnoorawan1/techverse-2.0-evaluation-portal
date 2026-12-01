-- Run once with a cluster administrator. This creates roles only; it sets no passwords.
-- The migration operator must be explicitly granted membership in techverse_owner,
-- then SET ROLE techverse_owner before applying the schema migration.
BEGIN;

CREATE ROLE techverse_owner
    NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE techverse_app
    NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE techverse_evaluation TO techverse_owner, techverse_app;
GRANT USAGE, CREATE ON SCHEMA public TO techverse_owner;
GRANT USAGE ON SCHEMA public TO techverse_app;

COMMIT;
