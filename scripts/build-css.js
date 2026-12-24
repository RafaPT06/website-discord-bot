const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');

function listModules(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const name = prefix + entry.name;
    if (entry.isDirectory()) return listModules(path.join(dir, entry.name), name + '/');
    if (entry.isFile() && name.endsWith('.css')) return [name];
    return [];
  });
}

function assembleCss(sourceDir) {
  const order = JSON.parse(fs.readFileSync(path.join(sourceDir, 'manifest.json'), 'utf8'));
  if (!Array.isArray(order) || order.length === 0 || !order.every(file =>
    typeof file === 'string' && /^(?:[a-z0-9][a-z0-9-]*\/)+[a-z0-9][a-z0-9-]*\.css$/.test(file)
  )) {
    throw new Error('CSS manifest must be a non-empty array of relative module paths.');
  }
  if (new Set(order).size !== order.length) throw new Error('CSS manifest lists a module more than once.');

  // Every source module must appear exactly once. The manifest, not directory
  // traversal or alphabetical order, controls the browser cascade.
  const available = new Set(listModules(sourceDir));
  for (const file of order) {
    if (!available.delete(file)) throw new Error('Missing CSS module: ' + file);
  }
  if (available.size) throw new Error('Unlisted CSS module(s): ' + [...available].sort().join(', '));

  return Buffer.concat(order.map(file => {
    const content = fs.readFileSync(path.join(sourceDir, file));
    if (!content.length || content.at(-1) !== 10) {
      throw new Error('CSS module must be non-empty and end with a newline: ' + file);
    }
    return content;
  }));
}

function buildCss({
  sourceDir = path.join(ROOT, 'styles/main'),
  output = path.join(ROOT, 'public/css/main.css'),
  check = false,
} = {}) {
  const generated = assembleCss(sourceDir);
  if (check) {
    if (!fs.existsSync(output) || !fs.readFileSync(output).equals(generated)) {
      throw new Error('Outdated generated stylesheet: public/css/main.css. Run npm run build:css.');
    }
  } else {
    fs.writeFileSync(output, generated);
  }
}

if (require.main === module) {
  try {
    const check = process.argv.includes('--check');
    buildCss({ check });
    console.log(check ? 'Shared stylesheet is up to date.' : 'Generated shared stylesheet.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { assembleCss, buildCss };
