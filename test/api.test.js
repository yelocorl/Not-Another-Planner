import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../src/db.js';
import { createApp } from '../src/app.js';

// Needs a throwaway database: DATABASE_URL=postgres://... npm test
let db, server, base;
before(async () => {
  db = await createDb(process.env.DATABASE_URL);
  server = createApp({ db, secret: 'x'.repeat(40) }).listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(async () => { server.close(); await db.query("DELETE FROM users WHERE email LIKE '%@test.local'"); await db.end(); });

const call = async (path, { method = 'GET', body, cookie } = {}) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const register = (email) => call('/api/register', { method: 'POST', body: { name: 'Test', email, password: 'password123' } });

test('accounts, saving, conflicts and isolation', async () => {
  const a = await register(`a${Date.now()}@test.local`), b = await register(`b${Date.now()}@test.local`);
  assert.equal(a.status, 200);
  assert.equal((await call('/api/planner')).status, 401);

  const put = (who, version, data = { days: {}, theList: [] }, userId = who.body.user.id) =>
    call('/api/planner', { method: 'PUT', cookie: who.cookie, body: { data, version, userId } });
  assert.equal((await put(a, 0, { days: {}, secret: 'only A' })).body.version, 1);
  assert.equal((await put(a, 1)).body.version, 2);
  assert.equal((await put(a, 1)).status, 409);
  assert.equal((await put(a, 2, { junk: true })).status, 400);
  assert.equal((await put(b, 0, undefined, a.body.user.id)).status, 401);
  assert.equal((await call('/api/planner', { cookie: b.cookie })).body.data, null);

  const bad = await call('/api/login', { method: 'POST', body: { email: a.body.user.email, password: 'nope-nope' } });
  assert.equal(bad.status, 401);
});
