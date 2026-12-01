import 'dotenv/config';
import argon2 from 'argon2';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile, chmod, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  assertExistingPresidentIdentity,
  resolveCredentialDirectory,
} from '../src/data/event-setup-safety.js';
import {
  EXPECTED_PROJECT_COUNTS,
  OFFICIAL_JUDGES,
  OFFICIAL_RUBRICS,
  OFFICIAL_RUBRIC_LEVELS,
  judgeLoginId,
} from '../src/data/official-event-setup.js';

const { Client } = pg;
const setupDatabaseUrl = process.env.EVENT_SETUP_DATABASE_URL;
const presidentDisplayName = process.env.PRESIDENT_DISPLAY_NAME?.trim();
const fixedCategories = [
  ['hardware-innovation', 'Hardware Innovation'],
  ['final-year-design-project', 'Final Year Design Project'],
  ['software-development', 'Software Development'],
  ['poster-design-competition', 'Poster Design Competition'],
];

if (!setupDatabaseUrl) {
  throw new Error('Set EVENT_SETUP_DATABASE_URL in backend/.env to a dedicated setup login that can SET ROLE techverse_owner.');
}

const parsedUrl = new URL(setupDatabaseUrl);
if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)
    || ['postgres', 'techverse_owner', 'techverse_app'].includes(decodeURIComponent(parsedUrl.username).toLowerCase())) {
  throw new Error('EVENT_SETUP_DATABASE_URL must use a dedicated, non-runtime setup login.');
}

const client = new Client({
  connectionString: setupDatabaseUrl,
  application_name: 'techverse-event-setup',
  connectionTimeoutMillis: 10_000,
});

const newCredentials = [];
let credentialFile;
let transactionOpen = false;

function assertEqual(actual, expected, label) {
  if (String(actual) !== String(expected)) {
    throw new Error(`${label}: expected ${expected}, found ${actual}`);
  }
}

async function verifySetupLogin() {
  const { rows } = await client.query(`
    SELECT current_user AS login_role, current_database() AS database_name,
           r.rolsuper, r.rolbypassrls, r.rolcanlogin,
           pg_catalog.pg_has_role(r.oid, 'techverse_owner', 'MEMBER') AS owner_member,
           pg_catalog.pg_has_role(r.oid, 'techverse_app', 'MEMBER') AS app_member
      FROM pg_catalog.pg_roles AS r
     WHERE r.rolname = current_user
  `);
  const login = rows[0];
  assertEqual(login?.database_name, 'techverse_evaluation', 'Target database');
  if (!login || !login.rolcanlogin || login.rolsuper || login.rolbypassrls
      || !login.owner_member || login.app_member) {
    throw new Error('Setup login must be a non-superuser, NOBYPASSRLS login that is a member of techverse_owner and not techverse_app.');
  }
}

async function assumeOwnerRole() {
  await client.query('SET LOCAL ROLE techverse_owner');
  const { rows } = await client.query('SELECT current_user AS role_name');
  assertEqual(rows[0]?.role_name, 'techverse_owner', 'Effective migration role');
}

async function setActor(userId, roleKey) {
  await client.query(
    `SELECT pg_catalog.set_config('app.user_id', $1, true),
            pg_catalog.set_config('app.role', $2, true)`,
    [userId, roleKey],
  );
}

async function verifyExistingCatalogue() {
  const { rows: categories } = await client.query(`
    SELECT c.category_key, c.display_name, c.is_active,
           COUNT(p.project_id)::integer AS total_project_count,
           COUNT(p.project_id) FILTER (WHERE p.is_active)::integer AS active_project_count
      FROM public.categories AS c
      LEFT JOIN public.projects AS p
        ON p.category_id = c.category_id AND p.is_active
     GROUP BY c.category_id, c.category_key, c.display_name, c.is_active
     ORDER BY c.category_key
  `);
  assertEqual(categories.length, 4, 'Academic category count');
  for (const [key, name] of fixedCategories) {
    const row = categories.find((category) => category.category_key === key);
    if (!row || row.display_name !== name || !row.is_active) {
      throw new Error(`Expected active canonical category ${key} (${name}).`);
    }
    assertEqual(row.total_project_count, EXPECTED_PROJECT_COUNTS[key], `${name} project count`);
    assertEqual(row.active_project_count, EXPECTED_PROJECT_COUNTS[key], `${name} active project count`);
  }
  assertEqual(categories.reduce((sum, row) => sum + row.total_project_count, 0), 44, 'Project count');
  const { rows: pubg } = await client.query(`
    SELECT COUNT(*)::integer AS count
      FROM public.categories
     WHERE category_key ILIKE 'pubg%'
  `);
  assertEqual(pubg[0].count, 0, 'Academic PUBG category count');
}

async function getOrCreatePresident() {
  const { rows } = await client.query(`
    SELECT u.user_id, u.login_id, u.display_name, u.is_active,
           r.role_key
      FROM public.users AS u
      JOIN public.roles AS r ON r.role_id = u.role_id
     WHERE r.role_key = 'super_admin'
     ORDER BY u.created_at, u.user_id
  `);
  if (rows.length > 1) throw new Error('More than one super_admin exists; resolve accounts manually before event setup.');
  if (rows.length === 1) {
    if (!rows[0].is_active) throw new Error('The existing super_admin is inactive; restore it through the approved administrative process first.');
    if (rows[0].login_id !== 'tv2-president') {
      throw new Error('An existing super_admin uses a different login ID. Confirm the President account manually before event setup.');
    }
    assertExistingPresidentIdentity(rows[0], presidentDisplayName);
    return rows[0].user_id;
  }
  if (!presidentDisplayName) {
    throw new Error('No super_admin exists. Set PRESIDENT_DISPLAY_NAME to the President’s official name before setup.');
  }

  const loginId = 'tv2-president';
  const tempPassword = randomBytes(24).toString('base64url');
  const passwordHash = await argon2.hash(tempPassword, { type: argon2.argon2id });
  const userId = randomUUID();
  await client.query(
    `SELECT public.bootstrap_first_super_admin($1::uuid, $2::text, $3::text, $4::text)`,
    [userId, loginId, passwordHash, presidentDisplayName],
  );
  newCredentials.push({
    role: 'super_admin', displayName: presidentDisplayName, loginId,
    temporaryPassword: tempPassword, mustChangePasswordAtFirstLogin: true,
  });
  return userId;
}

async function findExistingJudge(displayName, loginId) {
  const { rows } = await client.query(`
    SELECT u.user_id, u.login_id, u.display_name, u.is_active,
           r.role_key
      FROM public.users AS u
      JOIN public.roles AS r ON r.role_id = u.role_id
     WHERE pg_catalog.lower(pg_catalog.btrim(u.login_id)) = pg_catalog.lower($1)
        OR (r.role_key = 'judge'
            AND pg_catalog.lower(pg_catalog.btrim(u.display_name)) = pg_catalog.lower($2))
  `, [loginId, displayName]);
  if (rows.length > 1) throw new Error(`Multiple accounts match official judge ${displayName}; resolve manually.`);
  if (rows.length === 0) return null;
  const account = rows[0];
  if (account.role_key !== 'judge' || !account.is_active
      || account.login_id !== loginId || account.display_name !== displayName) {
    throw new Error(`Existing account for ${displayName} has an unexpected role, active status, login ID or display name.`);
  }
  return account.user_id;
}

async function getOrCreateJudges() {
  const accounts = [];
  for (const judge of OFFICIAL_JUDGES) {
    const loginId = judgeLoginId(judge.displayName);
    const existingUserId = await findExistingJudge(judge.displayName, loginId);
    if (existingUserId) {
      accounts.push({ ...judge, loginId, userId: existingUserId });
      continue;
    }

    const tempPassword = randomBytes(24).toString('base64url');
    const passwordHash = await argon2.hash(tempPassword, { type: argon2.argon2id });
    const userId = randomUUID();
    await client.query(
      `SELECT public.create_application_account(
         $1::uuid, 'judge', $2::text, $3::text, $4::text, $5::text
       )`,
      [userId, loginId, passwordHash, judge.displayName, 'Initial official judge account provisioning for TechVerse 2.0.'],
    );
    newCredentials.push({
      role: 'judge', displayName: judge.displayName, categoryKey: judge.categoryKey,
      loginId, temporaryPassword: tempPassword, mustChangePasswordAtFirstLogin: true,
    });
    accounts.push({ ...judge, loginId, userId });
  }
  return accounts;
}

async function createOrVerifyAssignments(accounts, presidentId) {
  await setActor(presidentId, 'super_admin');
  for (const account of accounts) {
    const { rows } = await client.query(`
      SELECT jca.category_id, c.category_key, jca.is_active
        FROM public.judge_category_assignments AS jca
        JOIN public.categories AS c ON c.category_id = jca.category_id
       WHERE jca.judge_user_id = $1::uuid
    `, [account.userId]);
    const other = rows.filter((row) => row.category_key !== account.categoryKey);
    if (other.length) throw new Error(`Judge ${account.displayName} has an unexpected category assignment.`);
    const current = rows.find((row) => row.category_key === account.categoryKey);
    if (current && !current.is_active) throw new Error(`Judge ${account.displayName} has an inactive category assignment; review it manually.`);
    if (!current) {
      const { rows: categoryRows } = await client.query(
        'SELECT category_id FROM public.categories WHERE category_key = $1',
        [account.categoryKey],
      );
      await client.query(`
        INSERT INTO public.judge_category_assignments
          (category_assignment_id, judge_user_id, category_id, assigned_by_user_id)
        VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid)
      `, [randomUUID(), account.userId, categoryRows[0].category_id, presidentId]);
    }
  }
}

async function getOrCreateRubric(rubric, presidentId) {
  const { rows: categoryRows } = await client.query(
    'SELECT category_id FROM public.categories WHERE category_key = $1 AND is_active',
    [rubric.categoryKey],
  );
  if (categoryRows.length !== 1) throw new Error(`Category is missing or ambiguous for rubric ${rubric.categoryKey}.`);
  const categoryId = categoryRows[0].category_id;
  let result = await client.query(
    `SELECT rubric_id, rubric_name, max_score, status
       FROM public.rubrics WHERE category_id = $1::uuid AND version_no = 1`,
    [categoryId],
  );
  let rubricId;
  if (result.rows.length === 0) {
    rubricId = randomUUID();
    await client.query(`
      INSERT INTO public.rubrics
        (rubric_id, category_id, version_no, rubric_name, max_score, status, created_by_user_id)
      VALUES ($1::uuid, $2::uuid, 1, $3::text, $4::smallint, 'draft', $5::uuid)
    `, [rubricId, categoryId, rubric.sourceTitle, rubric.maxScore, presidentId]);
  } else {
    if (result.rows.length !== 1) throw new Error(`Rubric version 1 is ambiguous for ${rubric.categoryKey}.`);
    const existing = result.rows[0];
    if (existing.rubric_name !== rubric.sourceTitle || existing.max_score !== rubric.maxScore
        || existing.status === 'retired') {
      throw new Error(`Existing rubric for ${rubric.categoryKey} conflicts with the official source; no changes made.`);
    }
    rubricId = existing.rubric_id;
  }

  for (const [index, sourceCriterion] of rubric.criteria.entries()) {
    const sortOrder = index + 1;
    result = await client.query(
      `SELECT criterion_id, criterion_name, max_score
         FROM public.rubric_criteria WHERE rubric_id = $1::uuid AND sort_order = $2::smallint`,
      [rubricId, sortOrder],
    );
    let criterionId;
    if (result.rows.length === 0) {
      criterionId = randomUUID();
      await client.query(`
        INSERT INTO public.rubric_criteria
          (criterion_id, rubric_id, sort_order, criterion_name, max_score)
        VALUES ($1::uuid, $2::uuid, $3::smallint, $4::text, $5::smallint)
      `, [criterionId, rubricId, sortOrder, sourceCriterion.name, sourceCriterion.maxScore]);
    } else {
      const existing = result.rows[0];
      if (result.rows.length !== 1 || existing.criterion_name !== sourceCriterion.name
          || existing.max_score !== sourceCriterion.maxScore) {
        throw new Error(`Existing criterion ${sortOrder} in ${rubric.categoryKey} conflicts with the official source.`);
      }
      criterionId = existing.criterion_id;
    }

    for (const [levelIndex, level] of OFFICIAL_RUBRIC_LEVELS.entries()) {
      const description = sourceCriterion.descriptions[levelIndex];
      result = await client.query(
        `SELECT level_key, level_name, sort_order, min_score, max_score, description
           FROM public.rubric_levels WHERE criterion_id = $1::uuid AND sort_order = $2::smallint`,
        [criterionId, level.order],
      );
      if (result.rows.length === 0) {
        await client.query(`
          INSERT INTO public.rubric_levels
            (level_id, rubric_id, criterion_id, level_key, level_name, sort_order,
             min_score, max_score, description)
          VALUES ($1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::smallint,
                  $7::smallint, $8::smallint, $9::text)
        `, [randomUUID(), rubricId, criterionId, level.key, level.name, level.order,
          level.min, level.max, description]);
      } else {
        const existing = result.rows[0];
        if (result.rows.length !== 1 || existing.level_key !== level.key
            || existing.level_name !== level.name || existing.sort_order !== level.order
            || existing.min_score !== level.min || existing.max_score !== level.max
            || existing.description !== description) {
          throw new Error(`Existing score band ${level.order} for ${sourceCriterion.name} conflicts with the official source.`);
        }
      }
    }
  }

  result = await client.query('SELECT status FROM public.rubrics WHERE rubric_id = $1::uuid', [rubricId]);
  if (result.rows[0]?.status === 'draft') {
    await client.query(
      `UPDATE public.rubrics SET status = 'published' WHERE rubric_id = $1::uuid`,
      [rubricId],
    );
  } else if (result.rows[0]?.status !== 'published') {
    throw new Error(`Rubric ${rubric.categoryKey} is not in a publishable state.`);
  }
}

async function verifyExpectedCounts(accounts) {
  const [{ rows: users }, { rows: assignments }, { rows: rubrics }, { rows: criteria }, { rows: levels }, { rows: projects }] = await Promise.all([
    client.query(`SELECT COUNT(*)::integer AS count, COUNT(*) FILTER (WHERE u.is_active)::integer AS active_count FROM public.users u JOIN public.roles r USING (role_id) WHERE r.role_key = 'judge'`),
    client.query(`SELECT COUNT(*)::integer AS count FROM public.judge_category_assignments WHERE is_active`),
    client.query(`SELECT COUNT(*)::integer AS count FROM public.rubrics WHERE status = 'published'`),
    client.query('SELECT COUNT(*)::integer AS count FROM public.rubric_criteria'),
    client.query('SELECT COUNT(*)::integer AS count FROM public.rubric_levels'),
    client.query('SELECT COUNT(*)::integer AS count FROM public.projects WHERE is_active'),
  ]);
  assertEqual(accounts.length, 12, 'Official judge manifest size');
  assertEqual(users[0].count, 12, 'Judge account count');
  assertEqual(users[0].active_count, 12, 'Active judge account count');
  assertEqual(assignments[0].count, 12, 'Active judge-category assignment count');
  assertEqual(rubrics[0].count, 4, 'Published official rubric count');
  assertEqual(criteria[0].count, 20, 'Official criterion count');
  assertEqual(levels[0].count, 80, 'Official four-band rubric level count');
  assertEqual(projects[0].count, 44, 'Active project count');

  const { rows: groups } = await client.query(`
    SELECT c.category_key,
           COUNT(DISTINCT jca.judge_user_id)::integer AS judge_count,
           COUNT(DISTINCT p.project_id)::integer AS project_count,
           COUNT(DISTINCT jca.judge_user_id) * COUNT(DISTINCT p.project_id)::integer AS pair_count
      FROM public.categories c
      LEFT JOIN public.judge_category_assignments jca
        ON jca.category_id = c.category_id AND jca.is_active
      LEFT JOIN public.projects p ON p.category_id = c.category_id AND p.is_active
     GROUP BY c.category_key
  `);
  let totalPairs = 0;
  for (const [key, expectedProjects] of Object.entries(EXPECTED_PROJECT_COUNTS)) {
    const group = groups.find((row) => row.category_key === key);
    assertEqual(group?.judge_count, 3, `${key} active judge count`);
    assertEqual(group?.project_count, expectedProjects, `${key} project count`);
    totalPairs += Number(group.pair_count);
  }
  assertEqual(totalPairs, 132, 'Derived judge-project evaluation pair count');
  return { totalPairs };
}

async function lockDownPath(targetPath, isDirectory) {
  if (process.platform === 'win32') {
    const account = execFileSync('whoami', [], { encoding: 'utf8' }).trim();
    execFileSync('icacls', [
      targetPath,
      '/inheritance:r',
      '/grant:r',
      `${account}:${isDirectory ? '(OI)(CI)' : ''}F`,
    ], { stdio: 'ignore' });
  } else {
    await chmod(targetPath, isDirectory ? 0o700 : 0o600);
  }
}

async function writePrivateCredentialFile() {
  if (newCredentials.length === 0) return null;
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const directory = resolveCredentialDirectory({
    configuredDirectory: process.env.EVENT_SETUP_CREDENTIALS_DIR,
    projectRoot,
  });
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const [realDirectory, realProjectRoot] = await Promise.all([realpath(directory), realpath(projectRoot)]);
  const safeDirectory = resolveCredentialDirectory({
    configuredDirectory: realDirectory,
    projectRoot: realProjectRoot,
  });
  await lockDownPath(safeDirectory, true);
  const filename = `techverse-2.0-initial-credentials-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const target = path.join(safeDirectory, filename);
  try {
    await writeFile(target, `${JSON.stringify({ generatedAt: new Date().toISOString(), accounts: newCredentials }, null, 2)}\n`, {
      encoding: 'utf8', flag: 'wx', mode: 0o600,
    });
    await lockDownPath(target, false);
  } catch (error) {
    await rm(target, { force: true });
    throw error;
  }
  return target;
}

async function main() {
  await client.connect();
  await verifySetupLogin();
  await client.query('BEGIN');
  transactionOpen = true;
  await client.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
  await client.query('SELECT pg_catalog.pg_advisory_xact_lock(74112004)');
  await assumeOwnerRole();
  await verifyExistingCatalogue();

  const presidentId = await getOrCreatePresident();
  await setActor(presidentId, 'super_admin');
  const judges = await getOrCreateJudges();
  await createOrVerifyAssignments(judges, presidentId);
  for (const rubric of OFFICIAL_RUBRICS) await getOrCreateRubric(rubric, presidentId);
  const { totalPairs } = await verifyExpectedCounts(judges);

  credentialFile = await writePrivateCredentialFile();
  await client.query('COMMIT');
  transactionOpen = false;

  console.log('TechVerse 2.0 event setup completed.');
  console.log('Verified: 12 judges, 12 active category assignments, 4 published rubrics, 20 criteria, 44 projects, 132 derived judge-project pairs.');
  console.log('Official rubric source has four performance bands per criterion (the database publication guard requires four).');
  if (credentialFile) {
    console.log(`A private one-time credential file was created at: ${credentialFile}`);
    console.log('Deliver those credentials individually through a private channel and ask each person to change the temporary password at first login.');
  } else {
    console.log('No new credentials were generated. Existing account passwords were not reset.');
  }
}

try {
  await main();
} catch (error) {
  if (transactionOpen) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
  }
  if (credentialFile) await rm(credentialFile, { force: true }).catch(() => {});
  console.error(`Event setup stopped safely: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
