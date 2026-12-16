import { escapeHtml as esc } from '../../utils.js';
import { cardHeader, countBadge, headingCopy } from '../../components/dashboardCards.js';

const array = value => Array.isArray(value) ? value : [];
const position = item => Number(item.position ?? 0);
const sorted = items => [...items].sort((a, b) => position(a) - position(b));
const parentId = channel => String(channel.parentId ?? channel.parent_id ?? '');
const overrides = channel => array(channel.permissionOverwrites ?? channel.permission_overwrites);

function formatDate(value) {
  if (!value) return 'Unknown';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function channelType(channel = {}) {
  const raw = String(channel.typeName ?? channel.type ?? '').toLowerCase();
  if (raw.includes('category') || raw === '4') return 'category';
  if (raw.includes('voice') || raw === '2' || raw === '13' || raw.includes('stage')) return 'voice';
  if (raw.includes('forum') || raw === '15') return 'forum';
  if (raw.includes('announcement') || raw === '5') return 'announcement';
  return 'text';
}
const channelIcon = type => ({ voice: '◖', forum: '▤', announcement: '◉' })[type] || '#';

function normalizeLayout(input) {
  return { roles: array(input?.roles), channels: array(input?.channels) };
}

/** Every non-category channel appears once, including channels whose parent is absent. */
export function groupLayoutChannels(channels = []) {
  const categories = sorted(channels.filter(channel => channelType(channel) === 'category'));
  const categoryIds = new Set(categories.map(category => String(category.id)));
  const children = channels.filter(channel => channelType(channel) !== 'category');
  const uncategorized = children.filter(channel => !categoryIds.has(parentId(channel)));
  return [
    ...(uncategorized.length ? [{ title: 'Uncategorized', channels: sorted(uncategorized) }] : []),
    ...categories.map(category => ({
      title: category.name || 'Category',
      channels: sorted(children.filter(channel => parentId(channel) === String(category.id))),
    })),
  ];
}

function renderOverrides(channel, roles) {
  return overrides(channel).map(override => {
    const member = Number(override.type) === 1;
    const role = member ? null : roles.find(item => String(item.id) === String(override.id));
    const target = role ? '@' + role.name : 'ID ' + override.id;
    return `<div class="layout-permission-row"><div><strong>${esc(target)}</strong><small>${member ? 'Member override' : 'Role override'}</small></div><span class="allow">Allow ${esc(override.allow ?? '0')}</span><span class="deny">Deny ${esc(override.deny ?? '0')}</span></div>`;
  }).join('');
}

function renderChannel(channel, roles) {
  const type = channelType(channel);
  const count = overrides(channel).length;
  const content = `<span class="layout-channel-icon" aria-hidden="true">${channelIcon(type)}</span><div><strong>${esc(channel.name || 'channel')}</strong><small>${esc(type)}${count ? ' · ' + count + ' override' + (count === 1 ? '' : 's') : ''}</small></div><em>${count ? 'Permissions' : esc(position(channel) + 1)}</em>`;
  const row = count
    ? `<button type="button" class="layout-channel has-permissions" data-layout-channel-permissions aria-expanded="false">${content}</button><div class="layout-permission-panel" hidden><div class="layout-permission-head"><strong>Permission overrides</strong><span>Raw Discord allow/deny bitfields</span></div>${renderOverrides(channel, roles)}</div>`
    : `<div class="layout-channel">${content}</div>`;
  return `<div class="layout-channel-wrap">${row}</div>`;
}

function renderChannelTree(layout) {
  const groups = groupLayoutChannels(layout.channels);
  return groups.map(group => `<section class="layout-category"><div class="layout-category-head"><strong>${esc(group.title)}</strong><span>${group.channels.length}</span></div><div class="layout-channel-list">${group.channels.length ? group.channels.map(channel => renderChannel(channel, layout.roles)).join('') : '<div class="layout-empty-row">No channels</div>'}</div></section>`).join('') || '<div class="layout-empty">No channels were returned.</div>';
}

function renderRoles(roles) {
  return [...roles].sort((a, b) => position(b) - position(a)).map(role => {
    const color = Number(role.color);
    const dot = Number.isInteger(color) && color > 0 && color <= 0xffffff ? '#' + color.toString(16).padStart(6, '0') : 'currentColor';
    return `<div class="layout-role"><span style="--role-color:${dot}"></span><div><strong>@${esc(role.name || 'role')}</strong><small>Position ${esc(role.position ?? 0)}${role.managed ? ' · Managed' : ''}</small></div>${role.permissions != null && role.permissions !== '' ? `<button type="button" class="layout-role-perms" data-role-permissions="${esc(role.permissions)}">Permissions</button>` : ''}</div>`;
  }).join('') || '<div class="layout-empty">No roles were returned.</div>';
}

function renderSnapshots(snapshots) {
  return snapshots.map(snapshot => `<button class="layout-snapshot" type="button" data-layout-snapshot="${esc(snapshot.id)}"><span><strong>${esc(snapshot.name || 'Snapshot')}</strong><small>${esc(formatDate(snapshot.createdAt || snapshot.created_at))}${snapshot.reason ? ' · ' + esc(snapshot.reason) : ''}</small></span><em>Compare</em></button>`).join('') || '<div class="layout-empty"><strong>No snapshots yet</strong><span>Create one before making major server changes.</span></div>';
}

function stat(label, count) {
  return `<article><span>${esc(label)}</span><strong>${esc(count)}</strong></article>`;
}

export function renderServerLayoutPage(id, data = {}, { demo = false } = {}) {
  const layout = normalizeLayout(data.layout);
  const snapshots = array(data.snapshots);
  const categories = layout.channels.filter(channel => channelType(channel) === 'category').length;
  return `<section class="server-layout-page" data-server-layout-page data-guild-id="${esc(id)}">
    ${demo ? '<div class="dash-note demo-note"><strong>Demo Mode</strong><span>Server Layout uses fake structure and snapshots here. Creating snapshots is disabled.</span></div>' : ''}
    <div class="layout-hero">
      <div class="dash-heading-copy dash-heading-feature">${headingCopy('Server Structure', 'Server Layout', 'Inspect the Discord structure and capture safe restore points before major changes.', { feature: true })}</div>
      <button type="button" class="dash-save-btn" data-create-layout-snapshot${demo ? ' disabled' : ''}>Create Snapshot</button>
    </div>
    <div class="layout-stats">${stat('Categories', categories)}${stat('Channels', layout.channels.length - categories)}${stat('Roles', layout.roles.length)}${stat('Snapshots', snapshots.length)}</div>
    <div class="layout-main-grid">
      <article class="dash-card layout-structure-card">
        ${cardHeader(demo ? 'Demo structure' : 'Live Discord', 'Channel structure', 'Open channels with overrides to inspect their permission targets.', demo ? countBadge('Demo') : '<b class="status enabled">Live</b>')}
        <div class="layout-tree">${renderChannelTree(layout)}</div>
      </article>
      <aside class="layout-side">
        <article class="dash-card">
          ${cardHeader('Hierarchy', 'Roles', 'Highest roles are shown first. Permission values can be inspected without editing Discord.', countBadge(layout.roles.length))}
          <div class="layout-role-list">${renderRoles(layout.roles)}</div>
          <div class="layout-role-permission-detail" data-role-permission-detail hidden></div>
        </article>
        <article class="dash-card">
          ${cardHeader('Restore points', 'Snapshots', 'Compare a saved structure with the server as it exists now.', '<button type="button" class="layout-refresh" data-refresh-layout aria-label="Refresh server layout">↻</button>')}
          <div class="layout-snapshot-list">${renderSnapshots(snapshots)}</div>
        </article>
      </aside>
    </div>
    <div class="layout-diff-host" data-layout-diff-host hidden></div>
  </section>`;
}

export function renderLayoutDiff(diff = {}, snapshot) {
  const summary = diff.summary || {};
  const sections = diff.changes || diff;
  const rows = [];
  const add = (label, values, kind) => array(values).forEach(item => rows.push({ label, item, kind }));
  add('Channel', sections.addedChannels || sections.channels?.added || sections.added, 'added');
  add('Channel', sections.removedChannels || sections.channels?.removed || sections.removed, 'removed');
  add('Channel', sections.changedChannels || sections.channels?.changed || sections.changed, 'changed');
  add('Role', sections.addedRoles || sections.roles?.added, 'added');
  add('Role', sections.removedRoles || sections.roles?.removed, 'removed');
  add('Role', sections.changedRoles || sections.roles?.changed, 'changed');
  const total = summary.total ?? rows.length;
  const count = kind => summary[kind] ?? (Number(total) === rows.length ? rows.filter(row => row.kind === kind).length : '—');
  const details = rows.map(({ label, item, kind }) => `<div class="layout-diff-row ${kind}"><b>${label}</b><span>${esc(item.name || item.label || item.id || 'Item')}</span><em>${kind}</em></div>`).join('');
  return `<article class="dash-card layout-diff-card">
    ${cardHeader('Snapshot comparison', snapshot?.name || 'Saved snapshot', Number(total) ? total + ' structural change' + (Number(total) === 1 ? '' : 's') + ' detected.' : 'No structural changes detected.', '<button type="button" class="dash-secondary-btn" data-close-layout-diff>Close</button>')}
    <div class="layout-diff-summary"><span class="added">+ ${esc(count('added'))} added</span><span class="removed">− ${esc(count('removed'))} removed</span><span class="changed">~ ${esc(count('changed'))} changed</span></div>
    <div class="layout-diff-list">${details || (Number(total) ? '<div class="layout-empty">The comparison did not include individual change details.</div>' : '<div class="layout-empty"><strong>Structure matches this snapshot</strong><span>No channel or role differences were returned.</span></div>')}</div>
    <div class="dash-note"><strong>Preview only</strong><span>Meowz cannot restore or replace server structure from this page yet.</span></div>
  </article>`;
}

export function renderRolePermissionDetail(permissions) {
  return `<strong>Discord permission bitfield</strong><code>${esc(permissions)}</code><small>Read-only raw value captured from Discord. Editing permissions will be introduced only through the restore/deploy preview workflow.</small>`;
}

export const renderLayoutLoading = () => '<div class="layout-loading"><strong>Loading server structure…</strong><span>Reading channels, roles and snapshots.</span></div>';
export const renderLayoutError = error => '<div class="dash-card layout-error"><span>Server Layout</span><h2>Could not load server structure</h2><p>' + esc(error?.message || 'Try again later.') + '</p><button type="button" class="dash-secondary-btn" data-refresh-layout data-layout-load-error>Try Again</button></div>';
