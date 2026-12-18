import assert from 'node:assert/strict';
import { SERVER_SECTIONS, CORE_SERVER_SECTIONS, mountFeatureNavigation, getServerSection, normalizeCoreServerSection, coreServerSectionTitle, activeServerNavigationKey, serverNavigationItems, renderNavigationLink, normalizeServerSection, serverSectionTitle, parseDashboardRoute, createDashboardRouteDispatcher } from '../public/js/components/serverNavigation.js';
import { renderDashboardSidebarNav } from '../public/js/components/dashboardSidebar.js';

const keys = ['overview','welcome','leveling','ai-image-access','logs','moderation','avatar-tracker','starboard','backups','server-layout','music-voice'];
assert.deepEqual(SERVER_SECTIONS.map(item => item.key), keys);
assert.deepEqual(CORE_SERVER_SECTIONS.map(item => item.key), keys.slice(0, 6));
assert.equal(CORE_SERVER_SECTIONS.filter(item => item.description).length, 5);
assert.equal(SERVER_SECTIONS.filter(item => item.description).length, 10);
assert.equal(coreServerSectionTitle('welcome'), 'Welcome Messages');
assert.equal(normalizeCoreServerSection('#ai'), 'ai-image-access');
assert.equal(normalizeCoreServerSection('starboard'), 'overview');
assert.equal(activeServerNavigationKey('overview', '#STARBOARD'), 'starboard');
assert.equal(activeServerNavigationKey('logs', ''), 'logs');
assert.equal(getServerSection('constructor'), undefined);
assert.equal(normalizeServerSection('#STARBOARD'), 'starboard');
assert.equal(serverSectionTitle('music-voice'), 'Music & Voice');
assert.deepEqual(parseDashboardRoute({ pathname: '/demo/server/demo%20server/backups', hash: '' }), { id: 'demo server', section: 'backups', demo: true });
assert.deepEqual(parseDashboardRoute({ pathname: '/demo/dashboard/server/demo%20server/backups', hash: '#ai' }), { id: 'demo server', section: 'ai-image-access', demo: true });
assert.deepEqual(parseDashboardRoute({ pathname: '/dashboard/server/123', hash: '#%zz' }), { id: '123', section: 'overview', demo: false });
assert.deepEqual(parseDashboardRoute({ pathname: '/dashboard/server/%zz', hash: '#logs' }), { home: true, demo: false });
assert.deepEqual(parseDashboardRoute({ pathname: '/dashboard/settings' }), { settings: true, demo: false });
let routeLocation = { pathname: '/demo/server/123', hash: '#starboard' };
const routed = [];
const dispatch = createDashboardRouteDispatcher({ getLocation: () => routeLocation, onRoute: route => routed.push(route) });
dispatch();
dispatch(); // popstate + hashchange for one route
assert.equal(routed.length, 1);
routeLocation = { pathname: '/demo/server/123/backups', hash: '' };
dispatch();
routeLocation = { pathname: '/demo/dashboard/server/123', hash: '#backups' };
dispatch(); // canonical and legacy spelling describe the same route
assert.equal(routed.length, 2);
routeLocation.hash = '#logs';
dispatch();
routeLocation.hash = '#backups';
dispatch();
assert.deepEqual(routed.map(route => route.section), ['starboard','backups','logs','backups']);
dispatch({ force: true });
assert.equal(routed.length, 5);
routeLocation = { pathname: '/dashboard/server/123', hash: '#backups' };
dispatch();
assert.equal(routed.length, 6);
assert.equal(routed.at(-1).demo, false);
const catalog = serverNavigationItems({ guildId: 'demo server', coreHref: key => '/demo/dashboard/server/demo%20server#' + key, path: '/demo/server/demo%20server' });
assert.deepEqual(catalog.map(item => item.key), keys);
assert.equal(catalog.find(item => item.key === 'avatar-tracker').href, '/demo/server/demo%20server#avatar-tracker');
assert.equal(catalog.find(item => item.key === 'logs').href, '/demo/dashboard/server/demo%20server#logs');
const tabsMarkup = catalog.map(item => renderNavigationLink({ ...item, active: 'starboard' })).join('');
assert.equal((tabsMarkup.match(/<a /g) || []).length, 11);
assert.equal((tabsMarkup.match(/aria-current="page"/g) || []).length, 1);
assert.match(tabsMarkup, /class="is-active"[^>]+data-starboard-tab="true" aria-current="page"/);
const shortcuts = catalog.filter(item => item.description).map(item => renderNavigationLink(item, { shortcut: true })).join('');
assert.equal((shortcuts.match(/data-overview-shortcut=/g) || []).length, 10);
assert.equal((shortcuts.match(/data-[a-z-]+-tab="true"/g) || []).length, 5);
assert.ok(shortcuts.includes('data-overview-shortcut="backups"'));
assert.ok(!renderNavigationLink({ key: 'logs', href: '" onclick="bad', label: '<img>', description: '<script>' }, { shortcut: true }).includes('<script>'));
const sidebarMarkup = renderDashboardSidebarNav({ serverSections: catalog, active: 'starboard', dashboardHref: '/demo/dashboard', settingsHref: '/demo/settings' });
assert.equal((sidebarMarkup.match(/data-[a-z-]+-tab="true"/g) || []).length, 5);
assert.ok(sidebarMarkup.includes('data-server-feature-nav'));
assert.ok(!sidebarMarkup.includes('data-dashboard-nav-group="Account"'));
assert.ok(!sidebarMarkup.includes('href="/demo/settings"'));
assert.ok(renderDashboardSidebarNav({ active: 'settings', dashboardHref: '/demo/dashboard', settingsHref: '/demo/settings' }).includes('href="/demo/settings"'));
assert.ok(!renderDashboardSidebarNav({ active: 'settings', dashboardHref: '/demo/dashboard', settingsHref: '/demo/settings' }).includes('data-server-feature-nav'));
assert.ok(!renderNavigationLink({ key: 'logs', active: 'logs', href: '" onclick="bad', label: '<img>' }).includes('<img>'));

function element(tag = 'a', title = '') {
  const el = { tag, title, children: [], attrs: {}, classes: new Set(), href: '', parent: null };
  el.classList = { toggle(key, on) { on ? el.classes.add(key) : el.classes.delete(key); } };
  el.setAttribute = (key, value) => { el.attrs[key] = value; };
  el.hasAttribute = key => Object.hasOwn(el.attrs, key);
  el.removeAttribute = key => { delete el.attrs[key]; };
  el.append = child => { el.children.push(child); if (typeof child === 'object') child.parent = el; };
  el.remove = () => { if (el.parent) el.parent.children = el.parent.children.filter(child => child !== el); };
  el.querySelectorAll = selector => el.children.filter(child => typeof child === 'object' && selector.startsWith('[') && Object.hasOwn(child.attrs, selector.slice(1, -1)));
  el.querySelector = selector => selector === 'small' ? { textContent: title } : el.querySelectorAll(selector)[0] || null;
  return el;
}
const tabs = element('nav'), sidebar = element('nav', 'Dashboard'), resources = element('nav', 'Resources'), mobile = element('nav', 'Dashboard');
const containers = [tabs, sidebar, resources, mobile];
// Declared server groups survive translated titles; an account group named
// Dashboard must not receive feature links, even during a partial render.
sidebar.title = 'Painel';
sidebar.setAttribute('data-dashboard-nav-group', 'Dashboard');
sidebar.setAttribute('data-server-feature-nav', '');
resources.title = 'Dashboard';
resources.setAttribute('data-dashboard-nav-group', 'Dashboard');
globalThis.location = { pathname: '/dashboard/server/123', origin: 'https://example.test', hash: '#starboard' };
globalThis.document = {
  createElement: tag => element(tag),
  getElementById: () => null,
  querySelectorAll(selector) {
    if (selector === '.dash-tabs') return [tabs];
    if (selector === '.dash-side-nav') return [sidebar, resources];
    if (selector === '.dash-mobile-drawer .dash-drawer-group') return [mobile];
    if (selector.startsWith('[')) return containers.flatMap(c => c.querySelectorAll(selector));
    if (selector.includes('.dash-tabs a')) return containers.flatMap(c => c.children.filter(x => x.tag === 'a'));
    return [];
  },
};
for (const section of ['starboard','backups','avatar-tracker','server-layout','music-voice']) {
  mountFeatureNavigation(section, '123');
  mountFeatureNavigation(section, '123');
  const selector = '[data-' + section + '-tab]';
  assert.equal(document.querySelectorAll(selector).length, 3);
  assert.equal(resources.querySelectorAll(selector).length, 0);
  assert.equal(tabs.querySelector(selector).href, '/dashboard/server/123#' + section);
}
assert.equal(tabs.querySelector('[data-starboard-tab]').attrs['aria-current'], 'page');
assert.equal(sidebar.querySelector('[data-server-layout-tab]').children[0].tag, 'span');
location.hash = '#music-voice';
mountFeatureNavigation('music-voice', '123');
assert.equal(tabs.querySelector('[data-music-voice-tab]').attrs['aria-current'], 'page');
assert.equal(tabs.querySelector('[data-starboard-tab]').attrs['aria-current'], undefined);
for (const section of ['starboard','backups','avatar-tracker','server-layout','music-voice']) mountFeatureNavigation(section, null);
assert.equal(tabs.children.length, 0);
location.pathname = '/demo/server/demo-id';
location.hash = '#avatar-tracker';
mountFeatureNavigation('avatar-tracker', 'demo-id');
assert.equal(tabs.querySelector('[data-avatar-tracker-tab]').href, '/demo/server/demo-id#avatar-tracker');
mountFeatureNavigation('avatar-tracker', null);
location.pathname = '/demo/server/demo%20server';
mountFeatureNavigation('avatar-tracker', 'demo server');
assert.equal(tabs.querySelector('[data-avatar-tracker-tab]').href, '/demo/server/demo%20server#avatar-tracker');
console.log('Shared feature navigation tests passed');
