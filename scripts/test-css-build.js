const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assembleCss, buildCss } = require('./build-css');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'meowz-css-build-'));
try {
  const sourceDir = path.join(temp, 'source');
  const output = path.join(temp, 'main.css');
  const manifest = order => fs.writeFileSync(path.join(sourceDir, 'manifest.json'), JSON.stringify(order));
  const moduleA = 'components/a.css';
  const moduleB = 'components/b.css';
  fs.mkdirSync(path.join(sourceDir, 'components'), { recursive: true });
  const a = '.same { color: red; }\n';
  const b = '@media (max-width: 720px) { .same { color: blue; } }\n';
  fs.writeFileSync(path.join(sourceDir, moduleA), a);
  fs.writeFileSync(path.join(sourceDir, moduleB), b);
  manifest([moduleB, moduleA]);
  assert.equal(assembleCss(sourceDir).toString(), b + a, 'manifest order must control output');
  buildCss({ sourceDir, output });
  assert.equal(fs.readFileSync(output, 'utf8'), b + a);
  assert.doesNotThrow(() => buildCss({ sourceDir, output, check: true }));

  fs.writeFileSync(path.join(sourceDir, moduleA), a + '/* change */\n');
  assert.throws(() => buildCss({ sourceDir, output, check: true }), /Outdated generated stylesheet/);
  assert.equal(fs.readFileSync(output, 'utf8'), b + a, 'check must not modify output');
  buildCss({ sourceDir, output });
  assert.doesNotThrow(() => buildCss({ sourceDir, output, check: true }));
  fs.unlinkSync(output);
  assert.throws(() => buildCss({ sourceDir, output, check: true }), /Outdated generated stylesheet/);
  assert.equal(fs.existsSync(output), false);

  manifest([moduleA, moduleA]);
  assert.throws(() => assembleCss(sourceDir), /more than once/);
  manifest([moduleA, 'components/missing.css']);
  assert.throws(() => assembleCss(sourceDir), /Missing CSS module/);
  manifest([moduleA]);
  assert.throws(() => assembleCss(sourceDir), /Unlisted CSS module/);
  manifest(['../escape.css', moduleB]);
  assert.throws(() => assembleCss(sourceDir), /relative module paths/);
  manifest([moduleA, moduleB]);
  fs.writeFileSync(path.join(sourceDir, moduleA), 'no newline');
  assert.throws(() => assembleCss(sourceDir), /end with a newline/);

  // The actual committed bundle must also match its source modules.
  assert.doesNotThrow(() => buildCss({ check: true }));
  console.log('CSS build regression tests passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
