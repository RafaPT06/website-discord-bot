const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MAX_ASSET_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 16 * 1024 * 1024;
const TYPES = { css: 'css', js: 'js', data: 'json' };

// Build a bounded, process-local index of public text assets once per deployment.
// Never inspect arbitrary request paths or compress authenticated API responses.
function buildStaticTextIndex(publicRoot) {
  const assets = new Map();
  let totalBytes = 0;
  let originalBytes = 0;
  let brotliBytes = 0;
  let gzipBytes = 0;

  function walk(directory, extension) {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) { walk(filename, extension); continue; }
      // No symlinks, executable content outside the public folders, or big files.
      if (!entry.isFile() || path.extname(filename) !== '.' + extension) continue;
      const size = fs.statSync(filename).size;
      if (size < 256 || size > MAX_ASSET_BYTES || totalBytes + size * 3 > MAX_TOTAL_BYTES) continue;
      try {
        const original = fs.readFileSync(filename);
        const br = zlib.brotliCompressSync(original, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
        const gzip = zlib.gzipSync(original, { level: 6 });
        // Keep only variants that actually reduce transfer size.
        if (br.length >= original.length || gzip.length >= original.length) continue;
        const href = '/' + path.relative(publicRoot, filename).split(path.sep).join('/');
        assets.set(href, { extension, br, gzip, identity: original });
        totalBytes += original.length + br.length + gzip.length;
        originalBytes += original.length;
        brotliBytes += br.length;
        gzipBytes += gzip.length;
      } catch {
        // A failed asset preparation must not prevent startup; express.static
        // remains the ordinary fallback for it.
      }
    }
  }

  for (const [folder, extension] of Object.entries(TYPES)) walk(path.join(publicRoot, folder), extension);
  return { assets, stats: { files: assets.size, originalBytes, brotliBytes, gzipBytes, totalBytes } };
}

function createStaticTextDelivery(publicRoot) {
  const { assets } = buildStaticTextIndex(publicRoot);
  return function staticTextDelivery(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const asset = assets.get(req.path);
    if (!asset) return next();
    // The fallback and every encoded variant must have the same Vary field.
    res.vary('Accept-Encoding');
    if (req.headers.range) return next();
    // Express negotiates encoding using q-values (including identity and q=0).
    const encoding = req.acceptsEncodings('br', 'gzip', 'identity');
    if (!encoding) return res.sendStatus(406);
    const body = asset[encoding];
    if (!body) return next();
    res.type(asset.extension);
    res.set('Cache-Control', 'public, max-age=0, must-revalidate');
    res.set('X-Content-Type-Options', 'nosniff');
    if (encoding !== 'identity') res.set('Content-Encoding', encoding);
    // res.send supplies an ETag for the actual encoded bytes, handles HEAD,
    // and supports conditional GET. Every deployment is immediately revalidated.
    return res.send(body);
  };
}

module.exports = { buildStaticTextIndex, createStaticTextDelivery };
