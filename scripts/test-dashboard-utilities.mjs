import assert from 'node:assert/strict';
import { escapeHtml, getServerGuildId } from '../public/js/utils.js';
import { isDemoRoute } from '../public/js/demoData.js';

assert.equal(escapeHtml(`<a title="O'Reilly">&</a>`), '&lt;a title=&quot;O&#39;Reilly&quot;&gt;&amp;&lt;/a&gt;');
assert.equal(escapeHtml('&lt;'), '&amp;lt;');
assert.equal(escapeHtml(null), '');
assert.equal(escapeHtml(undefined), '');
assert.equal(escapeHtml(0), '0');
assert.equal(escapeHtml(false), 'false');
for (const path of ['/dashboard/server/123', '/dashboard/server/123/', '/dashboard/server/123/starboard', '/demo/server/123', '/demo/dashboard/server/123', '/demo/server/123/backups/']) {
  assert.equal(getServerGuildId(path), '123', path);
}
assert.equal(getServerGuildId('/demo/server/demo%2Dserver'), 'demo-server');
for (const path of ['/dashboard', '/dashboard/settings', '/demo', '/demo/settings', '/dashboard/avatar-tracker/123', '/other/dashboard/server/123', '/dashboard/server/123/a/b', '/dashboard/server/%ZZ']) {
  assert.equal(getServerGuildId(path), null, path);
}
assert.equal(isDemoRoute('/demo'), true);
assert.equal(isDemoRoute('/demo/server/demo-id'), true);
assert.equal(isDemoRoute('/demolition'), false);
assert.equal(isDemoRoute('/dashboard/server/123'), false);
console.log('Shared dashboard utilities tests passed');
