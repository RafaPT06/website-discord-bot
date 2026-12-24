const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getUserGuilds } = require('../server/services/discordGuilds');
test('concurrent lookups share requests, isolate tokens and retry failures', async t => {
  let calls = 0;
  let fail = false;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return { ok: !fail, status: fail ? 429 : 200, json: async () => fail ? {} : [{id:'123', permissions:'32'}] };
  });
  const session = {user:{id:'one'},accessToken:'token-a'};
  const results = await Promise.all([getUserGuilds(session),getUserGuilds(session)]);
  assert.deepEqual(results[0], results[1]);
  await getUserGuilds(session);
  assert.equal(calls,1);
  await getUserGuilds({...session,accessToken:'token-b'});
  assert.equal(calls,2);
  fail = true;
  const other = {...session,accessToken:'token-c'};
  await assert.rejects(getUserGuilds(other), {statusCode:429});
  fail = false;
  await getUserGuilds(other);
  assert.equal(calls,4);
  await assert.rejects(getUserGuilds({}), {statusCode:401});
});

test('fresh writes reject revoked permissions and never reuse a failed grant', async t => {
  let calls = 0;
  let permissions = '32';
  let status = 200;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return { ok: status === 200, status, json: async () => status === 200 ? [{ id: '123', permissions }] : {} };
  });
  const session = { user: { id: 'fresh-user' }, accessToken: 'fresh-token' };
  assert.equal((await getUserGuilds(session))[0].permissions, '32');
  permissions = '0';
  assert.equal((await getUserGuilds(session))[0].permissions, '32');
  assert.equal(calls, 1);
  assert.equal((await getUserGuilds(session, { fresh: true }))[0].permissions, '0');
  assert.equal((await getUserGuilds(session))[0].permissions, '0');
  assert.equal(calls, 2);

  permissions = '32';
  await getUserGuilds(session, { fresh: true });
  status = 429;
  await assert.rejects(getUserGuilds(session, { fresh: true }), { statusCode: 429 });
  // A failed fresh check evicts the old successful grant; reads must retry.
  await assert.rejects(getUserGuilds(session), { statusCode: 429 });
  status = 200;
  permissions = '0';
  assert.equal((await getUserGuilds(session))[0].permissions, '0');
  assert.equal(calls, 6);
});

test('fresh checks supersede older pending reads and coalesce concurrent writes', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => requests.push(resolve)));
  const session = { user: { id: 'concurrent-user' }, accessToken: 'concurrent-token' };
  const old = getUserGuilds(session);
  const write = getUserGuilds(session, { fresh: true });
  const parallelWrite = getUserGuilds(session, { fresh: true });
  const readDuringWrite = getUserGuilds(session);
  assert.equal(requests.length, 2, 'old read must not authorize the write; fresh checks share one lookup');
  const result = permissions => ({ ok: true, status: 200, json: async () => [{ id: '123', permissions }] });
  requests[1](result('0'));
  assert.equal((await write)[0].permissions, '0');
  assert.equal((await parallelWrite)[0].permissions, '0');
  assert.equal((await readDuringWrite)[0].permissions, '0');
  // A slow prior lookup reports the old permission after the fresh denial.
  requests[0](result('32'));
  assert.equal((await old)[0].permissions, '0');
  assert.equal((await getUserGuilds(session))[0].permissions, '0');
  assert.equal(requests.length, 2);
});

test('a superseded read cannot restore cached permission after a fresh failure', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => requests.push(resolve)));
  const session = { user: { id: 'failure-user' }, accessToken: 'failure-token' };
  const old = getUserGuilds(session);
  // Attach handlers before settling either request.
  const oldFailure = assert.rejects(old, { statusCode: 429 });
  const write = getUserGuilds(session, { fresh: true });
  const writeFailure = assert.rejects(write, { statusCode: 429 });
  requests[1]({ ok: false, status: 429, json: async () => ({}) });
  await writeFailure;
  requests[0]({ ok: true, status: 200, json: async () => [{ id: '123', permissions: '32' }] });
  await oldFailure;
  const retry = getUserGuilds(session);
  assert.equal(requests.length, 3);
  requests[2]({ ok: true, status: 200, json: async () => [] });
  assert.deepEqual(await retry, []);
});
