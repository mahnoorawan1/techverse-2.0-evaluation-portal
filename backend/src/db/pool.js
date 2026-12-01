import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: true } : false,
  max: config.poolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: 'techverse-evaluation-portal-backend',
});

pool.on('error', () => {
  // Never print connection strings, query text, or database error details.
  console.error('An unexpected PostgreSQL pool error occurred.');
});

export async function verifyRuntimeDatabaseRole() {
  const { rows } = await pool.query(`
    SELECT current_user AS role_name,
           role_info.rolsuper,
           role_info.rolbypassrls,
           role_info.rolinherit,
           role_info.rolcanlogin,
           pg_catalog.pg_has_role(role_info.oid, 'techverse_app', 'USAGE') AS app_role_usage,
           pg_catalog.pg_has_role(role_info.oid, 'techverse_owner', 'MEMBER') AS owner_role_member
      FROM pg_catalog.pg_roles AS role_info
     WHERE role_info.rolname = current_user
  `);

  const role = rows[0];
  if (!role
      || role.rolsuper
      || role.rolbypassrls
      || !role.rolinherit
      || !role.rolcanlogin
      || !role.app_role_usage
      || role.owner_role_member
      || ['postgres', 'techverse_owner', 'techverse_app'].includes(role.role_name.toLowerCase())) {
    throw new Error('The configured PostgreSQL login is not a permitted application runtime role.');
  }
}
