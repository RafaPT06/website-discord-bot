const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');

function renderPages(read) {
  const config = JSON.parse(read('views/pages.json'));
  const base = read('views/layouts/base.html');
  const navbar = read('views/partials/navbar.html').trimEnd();
  const footer = read('views/partials/footer.html').trimEnd();
  const socialMeta = read('views/partials/social-meta.html').trimEnd();
  const escapeAttribute = value => String(value).replace(/[&"<>]/g, c => ({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
  const output = {};
  for (const [name, page] of Object.entries(config.pages)) {
    const styles = page.stylesGroup === 'dashboard' ? [...config.sharedDashboardStyles] : [...page.styles];
    if (page.ownerControls) styles.splice(styles.indexOf('/css/responsive/desktop.css'), 0, '/css/dashboard/owner-controls.css');
    if (page.shell) styles.push('/css/components/site-shell.css');
    if (page.stylesGroup === 'dashboard') styles.push(...config.sharedDashboardLateStyles);
    const scripts = [...page.scripts];
    if (page.shell) scripts.unshift('/js/main.js');
    const meta = [];
    if (page.description) meta.push('  <meta name="description" content="' + escapeAttribute(page.description) + '" />');
    if (page.shell) meta.push(socialMeta);
    if (page.themeColor) meta.push('  <meta name="theme-color" content="' + escapeAttribute(page.themeColor) + '" />');
    if (!page.legacy) meta.push('  <meta name="color-scheme" content="dark" />');
    if (page.shell) meta.push('  <meta name="twitter:card" content="summary_large_image" />');
    if (!page.legacy) meta.push('  <link rel="icon" type="image/png" sizes="128x128" href="/assets/icons/meowz-mark.png" />');
    const values = {
      htmlStyle: page.htmlStyle ? ' style="color-scheme: dark;"' : '',
      title: escapeAttribute(page.title),
      bodyAttributes: page.bodyAttributes,
      metadata: meta.join('\n'),
      styles: ['/css/main.css', ...styles].map(href => '  <link rel="stylesheet" href="' + escapeAttribute(href) + '" />').join('\n'),
      headExtra: page.headExtra ? read('views/pages/' + name + '.head.html').trimEnd() : '',
      glows: page.glows ? '  <div class="bg-glow bg-glow-one"></div>\n  <div class="bg-glow bg-glow-two"></div>' : '',
      navbar: page.shell ? navbar.replace('{{demoClass}}', page.demo ? ' is-demo' : '').replace('{{authText}}', page.demo ? 'Loading demo...' : 'Checking login...') : '',
      content: read('views/pages/' + name + '.html').trimEnd(),
      footer: page.shell ? footer : '',
      scripts: scripts.map(src => '  <script type="module" src="' + escapeAttribute(src) + '"></script>').join('\n'),
    };
    output['public/' + name + '.html'] = base.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      if (!Object.hasOwn(values, key)) throw new Error('Unknown layout slot: ' + key);
      return values[key];
    });
  }
  return output;
}

function main() {
  const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
  const check = process.argv.includes('--check');
  let stale = false;
  for (const [file, html] of Object.entries(renderPages(read))) {
    const target = path.join(ROOT, file);
    if (check) {
      if (!fs.existsSync(target) || read(file) !== html) {
        console.error('Outdated generated page: ' + file);
        stale = true;
      }
    } else fs.writeFileSync(target, html);
  }
  if (stale) process.exitCode = 1;
  else console.log(check ? 'Shared page layouts are up to date.' : 'Generated shared page layouts.');
}

if (require.main === module) main();
module.exports = { renderPages };
