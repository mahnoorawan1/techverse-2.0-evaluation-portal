import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  createLoginLimiters, PER_ACCOUNT_LOGIN_LIMIT, PER_NETWORK_LOGIN_LIMIT,
} from '../src/auth/login-rate-limit.js';

async function withApp(run) {
  const app = express();
  app.use(express.json());
  app.post('/login', ...createLoginLimiters({ error: 'Invalid username or password.' }), (_request, response) => response.status(401).end());
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/login`;
  const login = (loginId) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login_id: loginId, password: 'x' }) }).then((r) => r.status);
  try { await run(login); } finally { server.close(); }
}

test('15 different accounts signing in from one shared venue IP are not blocked', async () => {
  await withApp(async (login) => {
    const statuses = [];
    for (let i = 1; i <= 15; i += 1) statuses.push(await login(`tv2-judge-${i}`));
    assert.deepEqual(new Set(statuses), new Set([401]), 'no 429 for distinct accounts');
  });
});

test('one account is limited after repeated attempts without blocking other accounts', async () => {
  await withApp(async (login) => {
    for (let i = 0; i < PER_ACCOUNT_LOGIN_LIMIT; i += 1) assert.equal(await login('tv2-judge-target'), 401);
    assert.equal(await login('tv2-judge-target'), 429, 'over the per-account limit');
    assert.equal(await login('  TV2-JUDGE-TARGET '), 429, 'case/whitespace variants share the bucket');
    assert.equal(await login('tv2-judge-someone-else'), 401, 'other judges unaffected');
  });
});

test('per-network cap stays far above the venue headcount', () => {
  assert.ok(PER_NETWORK_LOGIN_LIMIT >= 100);
  assert.ok(PER_ACCOUNT_LOGIN_LIMIT <= 10);
});
