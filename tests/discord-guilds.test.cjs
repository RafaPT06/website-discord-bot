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
