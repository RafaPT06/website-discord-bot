import assert from 'node:assert/strict';

// Exercise the real stats client against a tiny DOM fixture, without Discord or Railway.
const elements = new Map();
const statusContainer = { dataset: { statusState: 'loading' } };
const skeleton = { classList: { remove(name) { if (name === 'skeleton-card') this.cleared = true; } } };
function element(selector) {
  if (!elements.has(selector)) {
    const attrs = new Map();
    const node = {
      textContent: '', dataset: {}, style: {},
      classList: { add() {}, remove() {} },
      closest: () => statusContainer,
      setAttribute: (key, value) => attrs.set(key, value),
      removeAttribute: key => { attrs.delete(key); delete node[key]; },
      getAttribute: key => attrs.get(key) ?? null,
    };
    if (selector === '[data-invite-link]') node.setAttribute('aria-disabled', 'true');
    elements.set(selector, node);
  }
  return elements.get(selector);
}
globalThis.document = { querySelector: element, querySelectorAll: selector => selector === '.skeleton-card' ? [skeleton] : [] };
globalThis.window = { location: { pathname: '/' } };
const originalNow = Date.now;
const originalFetch = globalThis.fetch;
let now = originalNow();
Date.now = () => now;
let response = { status: 503, body: { ok: false, error: 'Fixture: API unavailable' } };
globalThis.fetch = async url => {
  assert.equal(url, '/api/bot-stats');
  return { ok: response.status === 200, status: response.status, json: async () => response.body };
};
const { loadBotStats } = await import('../public/js/stats.js');
const refresh = async (status, body) => {
  now += 31000;
  response = { status, body };
  await loadBotStats();
};
const checkState = (state, label, value) => {
  assert.equal(statusContainer.dataset.statusState, state);
  assert.equal(element('[data-status-pill]').textContent, label);
  assert.equal(element('[data-stat="status"]').textContent, value);
};
const invite = element('[data-invite-link]');
const validInvite = 'https://discord.com/oauth2/authorize?client_id=123&scope=bot';
const fixture = { ok: true, botName: 'Meowz', botTag: 'Meowz#1234', online: true, servers: 12, users: 1234, commands: 84, ping: 18, uptime: '3d', updatedAt: '2026-12-15T12:00:00.000Z', inviteUrl: validInvite };
try {
  await loadBotStats();
  checkState('unavailable', 'Bot status unavailable', 'Unavailable');
  assert.equal(invite.getAttribute('aria-disabled'), 'true');
  assert.equal(element('[data-bot-tag]').textContent, 'Live stats unavailable');
  assert.ok(skeleton.classList.cleared);
  const avatar = element('[data-bot-avatar]');
  const avatarUrl = 'https://cdn.discordapp.com/avatars/123/abc.png';
  await refresh(200, { ...fixture, avatarUrl });
  assert.ok(avatar.style.backgroundImage.includes(avatarUrl));
  assert.ok(avatar.style.backgroundImage.includes('/assets/icons/meowz-mark.png'), 'Local brand mark stays under the CDN image');
  checkState('online', 'Bot online', 'Live');
  assert.equal(element('[data-stat="users"]').textContent, '1,234');
  assert.equal(invite.href, validInvite);
  assert.equal(invite.getAttribute('aria-disabled'), null);
  await refresh(200, { ...fixture, online: false });
  assert.equal(avatar.style.backgroundImage, '', 'Missing live avatar restores the CSS brand mark');
  checkState('offline', 'Bot offline', 'Offline');
  await refresh(503, { ok: false, error: 'Fixture: private diagnostic' });
  checkState('unavailable', 'Bot status unavailable', 'Unavailable');
  assert.equal(element('[data-stat="users"]').textContent, '—');
  assert.equal(element('[data-updated]').textContent, 'Stats unavailable. Retrying automatically.');
  assert.equal(invite.href, validInvite, 'Transient stats failure must not invalidate an already verified invite');
  await refresh(200, { ...fixture, online: undefined, status: 'online', updatedAt: 'invalid' });
  checkState('online', 'Bot online', 'Live');
  assert.equal(element('[data-updated]').textContent, 'Live stats received');
  await refresh(200, { ...fixture, inviteUrl: 'https://example.test/not-a-discord-invite', avatarUrl: 'https://example.test/untrusted.png' });
  assert.equal(avatar.style.backgroundImage, '', 'Untrusted avatar URLs do not override the brand mark');
  assert.equal(invite.getAttribute('aria-disabled'), 'true');
  assert.equal(invite.href, undefined);
  console.log('Public bot stats tests passed');
} finally {
  Date.now = originalNow;
  globalThis.fetch = originalFetch;
  delete globalThis.window;
  delete globalThis.document;
}
