const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const { buildStaticTextIndex, createStaticTextDelivery } = require('../server/middleware/staticTextDelivery');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meowz-static-'));
for (const folder of ['css', 'js', 'data', 'api']) fs.mkdirSync(path.join(root, folder));
const css = Buffer.from('body { color: silver; background: black; }\n'.repeat(100));
fs.writeFileSync(path.join(root, 'css/main.css'), css);
fs.writeFileSync(path.join(root, 'css/tiny.css'), 'body{}');
fs.writeFileSync(path.join(root, 'css/too-big.css'), Buffer.alloc(1024 * 1024 + 1));
fs.writeFileSync(path.join(root, 'js/main.js'), 'console.log("fixture");\n'.repeat(100));
fs.writeFileSync(path.join(root, 'data/archive.json'), JSON.stringify(Array.from({ length: 100 }, () => ({ text: 'fixture' }))));
fs.writeFileSync(path.join(root, 'api/private.json'), css);
fs.writeFileSync(path.join(root, 'css/.hidden.css'), css);
fs.symlinkSync(path.join(root, 'api/private.json'), path.join(root, 'css/link.css'));

async function main() {
  const { assets, stats } = buildStaticTextIndex(root);
  assert.deepEqual([...assets.keys()].sort(), ['/css/main.css', '/data/archive.json', '/js/main.js']);
  assert.equal(stats.files, 3);
  assert.ok(stats.brotliBytes < stats.originalBytes / 2);
  assert.ok(stats.gzipBytes < stats.originalBytes / 2);
  assert.deepEqual(zlib.brotliDecompressSync(assets.get('/css/main.css').br), css);
  assert.deepEqual(zlib.gunzipSync(assets.get('/css/main.css').gzip), css);
  assert.deepEqual(assets.get('/css/main.css').identity, css);

  const delivery = createStaticTextDelivery(root);
  let forwarded = 0;
  let headers = {};
  const res = {
    vary(name) { headers.Vary = name; },
    type(value) { headers.type = value; },
    set(name, value) { headers[name] = value; },
    send(value) { this.body = value; },
    sendStatus(status) { this.code = status; },
  };
  const makeReq = (pathname, encoding, method = 'GET', extra = {}) => ({ path: pathname, method, headers: extra, acceptsEncodings: () => encoding });
  delivery(makeReq('/css/main.css', 'br'), res, () => forwarded++);
  assert.equal(headers['Content-Encoding'], 'br');
  assert.equal(headers.Vary, 'Accept-Encoding');
  assert.match(headers['Cache-Control'], /must-revalidate/);
  assert.deepEqual(zlib.brotliDecompressSync(res.body), css);
  headers = {};
  delivery(makeReq('/css/main.css', 'identity'), res, () => forwarded++);
  assert(!headers['Content-Encoding']);
  assert.deepEqual(res.body, css);
  delivery(makeReq('/css/main.css', false), res, () => forwarded++);
  assert.equal(res.code, 406);
  for (const request of [
    makeReq('/css/main.css', 'gzip', 'GET', { range: 'bytes=0-9' }),
    makeReq('/api/private.json', 'br'),
    makeReq('/css/../api/private.json', 'br'),
    makeReq('/css/main.css', 'br', 'POST'),
  ]) delivery(request, res, () => forwarded++);
  assert.equal(forwarded, 4);
  console.log('Static text encoding, allowlist, limits and byte-equivalence tests passed.');

  if (process.argv.includes('--http')) await testExpress(delivery);
}

async function testExpress(delivery) {
  const express = require('express');
  const app = express();
  app.use(delivery);
  app.get('/api/private.json', (_req, res) => res.set('Cache-Control', 'no-store').json({ ok: true }));
  app.use(express.static(root));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const request = (pathname, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: pathname, headers, method }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
  try {
    const br = await request('/css/main.css', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(br.status, 200);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.match(br.headers['content-type'], /^text\/css/);
    assert.match(br.headers.vary, /Accept-Encoding/i);
    assert.deepEqual(zlib.brotliDecompressSync(br.body), css);
    assert.equal(br.headers['content-length'], String(br.body.length));
    const gzip = await request('/css/main.css', { 'Accept-Encoding': 'br;q=0, gzip' });
    assert.equal(gzip.headers['content-encoding'], 'gzip');
    assert.deepEqual(zlib.gunzipSync(gzip.body), css);
    const identity = await request('/css/main.css');
    assert.equal(identity.headers['content-encoding'], undefined);
    assert.deepEqual(identity.body, css);
    assert.notEqual(br.headers.etag, gzip.headers.etag);
    assert.notEqual(br.headers.etag, identity.headers.etag);
    const fresh = await request('/css/main.css', { 'Accept-Encoding': 'br', 'If-None-Match': br.headers.etag });
    assert.equal(fresh.status, 304);
    assert.equal(fresh.body.length, 0);
    const changed = await request('/css/main.css', { 'Accept-Encoding': 'gzip', 'If-None-Match': br.headers.etag });
    assert.equal(changed.status, 200);
    const head = await request('/css/main.css', { 'Accept-Encoding': 'br' }, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(head.headers['content-length'], String(br.body.length));
    const ranged = await request('/css/main.css', { 'Accept-Encoding': 'br', Range: 'bytes=0-9' });
    assert.equal(ranged.status, 206);
    assert.equal(ranged.headers['content-encoding'], undefined);
    assert.deepEqual(ranged.body, css.subarray(0, 10));
    assert.equal((await request('/css/main.css', { 'Accept-Encoding': 'identity;q=0, br;q=0, gzip;q=0' })).status, 406);
    const api = await request('/api/private.json', { 'Accept-Encoding': 'br' });
    assert.equal(api.headers['cache-control'], 'no-store');
    assert.equal(api.headers['content-encoding'], undefined);
    console.log('Express encoding negotiation, ETags, HEAD, range and API isolation tests passed.');
  } finally { await new Promise(resolve => server.close(resolve)); }
}

main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => fs.rmSync(root, { recursive: true, force: true }));
