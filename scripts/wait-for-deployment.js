const { setTimeout: delay } = require('node:timers/promises');
const base = (process.env.MONITOR_URL || 'https://meowz.up.railway.app').replace(/\/$/, '');
const expected = process.env.GITHUB_SHA;
async function main() {
  if (!expected) throw new Error('Expected GitHub commit is missing.');
  const until = Date.now() + 180000;
  do {
    try {
      const response = await fetch(base + '/api/site-version', { signal: AbortSignal.timeout(7000), cache: 'no-store' });
      const data = await response.json();
      if (response.ok && data.version === expected) {
        console.log('Expected website commit is live.');
        return;
      }
    } catch { /* Retry during Railway restart. */ }
    await delay(5000);
  } while (Date.now() < until);
  throw new Error('Expected website commit did not become live within three minutes.');
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
