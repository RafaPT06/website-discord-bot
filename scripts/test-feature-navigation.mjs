import assert from 'node:assert/strict';
import { mountFeatureNavigation } from '../public/js/components/serverNavigation.js';

function element(tag = 'a', title = '') {
  const el = { tag, title, children: [], attrs: {}, classes: new Set(), href: '', parent: null };
  el.classList = { toggle(key, on) { on ? el.classes.add(key) : el.classes.delete(key); } };
  el.setAttribute = (key, value) => { el.attrs[key] = value; };
  el.removeAttribute = key => { delete el.attrs[key]; };
  el.append = child => { el.children.push(child); if (typeof child === 'object') child.parent = el; };
  el.remove = () => { if (el.parent) el.parent.children = el.parent.children.filter(child => child !== el); };
  el.querySelectorAll = selector => el.children.filter(child => typeof child === 'object' && selector.startsWith('[') && Object.hasOwn(child.attrs, selector.slice(1, -1)));
  el.querySelector = selector => selector === 'small' ? { textContent: title } : el.querySelectorAll(selector)[0] || null;
  return el;
}
const tabs = element('nav'), sidebar = element('nav', 'Dashboard'), resources = element('nav', 'Resources'), mobile = element('nav', 'Dashboard');
const containers = [tabs, sidebar, resources, mobile];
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
