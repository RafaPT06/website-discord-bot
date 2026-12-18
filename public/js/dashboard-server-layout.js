import { isDemoRoute as isDemo } from './demoData.js';
import { fetchJson } from './api.js';
import { renderServerLayoutPage, renderLayoutDiff, renderLayoutLoading, renderLayoutError, renderRolePermissionDetail } from './pages/dashboard/ServerLayout.js';
import { mountFeaturePage } from './components/featureLifecycle.js';
import { mountRestorePreview } from './dashboard-server-layout-restore-preview.js';
const SECTION='server-layout';
function demoData(){return{layout:{guild:{name:'Meowz Community'},roles:[{id:'r1',name:'Admin',position:4,color:9131510,permissions:'8'},{id:'r2',name:'Moderator',position:3,color:2282478,permissions:'1099511627776'},{id:'r3',name:'Members',position:1,color:0,permissions:'1024'}],channels:[{id:'c1',name:'INFORMATION',type:'category',position:0},{id:'c2',name:'welcome',type:'text',parentId:'c1',position:0,permissionOverwrites:[{id:'r3',type:0,allow:'1024',deny:'2048'}]},{id:'c3',name:'rules',type:'text',parentId:'c1',position:1},{id:'c4',name:'COMMUNITY',type:'category',position:1},{id:'c5',name:'general',type:'text',parentId:'c4',position:0},{id:'c6',name:'General',type:'voice',parentId:'c4',position:1,permissionOverwrites:[{id:'r2',type:0,allow:'1048576',deny:'0'}]},{id:'c7',name:'suggestions',type:'forum',parentId:'c4',position:2}]},snapshots:[{id:'demo-snapshot-1',name:'Before channel cleanup',reason:'Safe demo snapshot',createdAt:new Date(Date.now()-86400000).toISOString(),source:'dashboard'}]}}
const json = (url, options = {}) => fetchJson(url, { timeoutMs: 40000, ...options });

async function load(id){if(isDemo())return demoData();const[layoutResult,snapshotResult]=await Promise.all([json(`/api/dashboard/servers/${encodeURIComponent(id)}/layout`),json(`/api/dashboard/servers/${encodeURIComponent(id)}/layout/snapshots`)]);const data={layout:layoutResult.layout||layoutResult.serverLayout||layoutResult,snapshots:Array.isArray(snapshotResult.snapshots)?snapshotResult.snapshots:[]};return data}
function bind(id, data, host) {
  const root = host.querySelector('[data-server-layout-page]');
  if (!root) return;
  root.querySelector('[data-refresh-layout]')?.addEventListener('click', () => { void feature.reload(id); });
  root.querySelectorAll('[data-layout-channel-permissions]').forEach(button => button.addEventListener('click', () => {
    const panel = button.nextElementSibling;
    const open = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!open));
    if (panel) panel.hidden = open;
  }));
  root.querySelectorAll('[data-role-permissions]').forEach(button => button.addEventListener('click', () => {
    const detail = root.querySelector('[data-role-permission-detail]');
    if (!detail) return;
    const wasOpen = button.getAttribute('aria-expanded') === 'true';
    root.querySelectorAll('[data-role-permissions][aria-expanded="true"]').forEach(open => open.setAttribute('aria-expanded', 'false'));
    detail.hidden = wasOpen;
    if (wasOpen) return;
    button.setAttribute('aria-expanded', 'true');
    detail.innerHTML = renderRolePermissionDetail(button.dataset.rolePermissions, button.dataset.roleName);
    button.closest('.layout-role').after(detail);
  }));
  root.querySelector('[data-create-layout-snapshot]')?.addEventListener('click', async event => {
    if (isDemo()) return;
    const name = prompt('Snapshot name', 'Manual snapshot');
    if (name === null) return;
    const reason = prompt('Reason (optional)', 'Before server changes');
    const button = event.currentTarget;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Creating…';
    try {
      await json(`/api/dashboard/servers/${encodeURIComponent(id)}/layout/snapshots`, { method: 'POST', body: JSON.stringify({ name, reason }) });
      await feature.reload(id);
    } catch (err) {
      alert(`Could not create snapshot: ${err.message}`);
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  });

  // Keep the latest comparison paired with its own snapshot and restore modes.
  let comparison = 0;
  root.querySelectorAll('[data-layout-snapshot]').forEach(button => button.addEventListener('click', async () => {
    const token = ++comparison;
    const current = () => token === comparison && root.isConnected;
    const sid = button.dataset.layoutSnapshot;
    const snap = data?.snapshots?.find(snapshot => String(snapshot.id) === String(sid));
    const diffHost = root.querySelector('[data-layout-diff-host]');
    if (!diffHost) return;
    button.disabled = true;
    button.querySelector('em').textContent = 'Loading…';
    try {
      const result = isDemo() ? { summary: { total: 2, added: 1, removed: 0, changed: 1 }, changes: { addedChannels: [{ name: 'media' }], changedChannels: [{ name: 'general' }] } }
        : await json(`/api/dashboard/servers/${encodeURIComponent(id)}/layout/snapshots/${encodeURIComponent(sid)}/diff`);
      if (!current()) return;
      diffHost.hidden = false;
      diffHost.innerHTML = renderLayoutDiff(result.diff || result, snap);
      mountRestorePreview(diffHost.querySelector('.layout-diff-card'), id, sid);
      diffHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
      diffHost.querySelector('[data-close-layout-diff]')?.addEventListener('click', () => {
        comparison++;
        diffHost.hidden = true;
        diffHost.innerHTML = '';
      });
    } catch (err) {
      if (current()) alert(`Could not compare snapshot: ${err.message}`);
    } finally {
      button.disabled = false;
      button.querySelector('em').textContent = 'Compare';
    }
  }));
}

const feature = mountFeaturePage({
  section: SECTION,
  cacheData: true,
  retrySelector: '[data-layout-load-error]',
  loadingMarkup: renderLayoutLoading,
  errorMarkup: renderLayoutError,
  load,
  render(host, id, data) {
    host.innerHTML = renderServerLayoutPage(id, data, { demo: isDemo() });
    bind(id, data, host);
  },
});
