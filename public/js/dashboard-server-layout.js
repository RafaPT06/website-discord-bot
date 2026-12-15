import { escapeHtml as esc } from './utils.js';
import { isDemoRoute as isDemo } from './demoData.js';
import { fetchJson } from './api.js';
import { cardHeader, countBadge, headingCopy } from './components/dashboardCards.js';
import { mountFeaturePage } from './components/featureLifecycle.js';
import { mountRestorePreview } from './dashboard-server-layout-restore-preview.js';
const SECTION='server-layout';
const fmtDate=v=>{if(!v)return'Unknown';const d=new Date(v);return Number.isNaN(d.getTime())?'Unknown':new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(d)};
function demoData(){return{layout:{guild:{name:'Meowz Community'},roles:[{id:'r1',name:'Admin',position:4,color:9131510,permissions:'8'},{id:'r2',name:'Moderator',position:3,color:2282478,permissions:'1099511627776'},{id:'r3',name:'Members',position:1,color:0,permissions:'1024'}],channels:[{id:'c1',name:'INFORMATION',type:'category',position:0},{id:'c2',name:'welcome',type:'text',parentId:'c1',position:0,permissionOverwrites:[{id:'r3',type:0,allow:'1024',deny:'2048'}]},{id:'c3',name:'rules',type:'text',parentId:'c1',position:1},{id:'c4',name:'COMMUNITY',type:'category',position:1},{id:'c5',name:'general',type:'text',parentId:'c4',position:0},{id:'c6',name:'General',type:'voice',parentId:'c4',position:1,permissionOverwrites:[{id:'r2',type:0,allow:'1048576',deny:'0'}]},{id:'c7',name:'suggestions',type:'forum',parentId:'c4',position:2}]},snapshots:[{id:'demo-snapshot-1',name:'Before channel cleanup',reason:'Safe demo snapshot',createdAt:new Date(Date.now()-86400000).toISOString(),source:'dashboard'}]}}
const json = (url, options = {}) => fetchJson(url, { timeoutMs: 40000, ...options });

async function load(id){if(isDemo())return demoData();const[layoutResult,snapshotResult]=await Promise.all([json(`/api/dashboard/servers/${encodeURIComponent(id)}/layout`),json(`/api/dashboard/servers/${encodeURIComponent(id)}/layout/snapshots`)]);const data={layout:layoutResult.layout||layoutResult.serverLayout||layoutResult,snapshots:snapshotResult.snapshots||[]};return data}
function typeName(ch={}){const raw=String(ch.typeName??ch.type??'').toLowerCase();if(raw.includes('category')||raw==='4')return'category';if(raw.includes('voice')||raw==='2'||raw==='13')return'voice';if(raw.includes('forum')||raw==='15')return'forum';if(raw.includes('announcement')||raw==='5')return'announcement';return'text'}const icon=t=>t==='voice'?'◖':t==='forum'?'▤':t==='announcement'?'◉':'#';const normalizeLayout=input=>({guild:input?.guild||{},roles:Array.isArray(input?.roles)?input.roles:[],channels:Array.isArray(input?.channels)?input.channels:[]});
function overwriteList(ch,layout){const list=Array.isArray(ch.permissionOverwrites)?ch.permissionOverwrites:Array.isArray(ch.permission_overwrites)?ch.permission_overwrites:[];if(!list.length)return'<div class="layout-permission-empty">No channel-specific permission overrides.</div>';return list.map(o=>{const role=layout.roles.find(r=>String(r.id)===String(o.id));const target=role?`@${role.name}`:`ID ${o.id}`;return`<div class="layout-permission-row"><div><strong>${esc(target)}</strong><small>${Number(o.type)===1?'Member override':'Role override'}</small></div><span class="allow">Allow ${esc(o.allow||'0')}</span><span class="deny">Deny ${esc(o.deny||'0')}</span></div>`}).join('')}
function channelRow(ch,layout){const type=typeName(ch),ows=Array.isArray(ch.permissionOverwrites)?ch.permissionOverwrites:Array.isArray(ch.permission_overwrites)?ch.permission_overwrites:[],has=ows.length>0;return`<div class="layout-channel-wrap"><button type="button" class="layout-channel ${has?'has-permissions':''}" ${has?'data-layout-channel-permissions':''} aria-expanded="false"><span class="layout-channel-icon">${icon(type)}</span><div><strong>${esc(ch.name||'channel')}</strong><small>${esc(type)}${has?` · ${ows.length} override${ows.length===1?'':'s'}`:''}</small></div><em>${has?'Permissions':Number(ch.position??0)+1}</em></button>${has?`<div class="layout-permission-panel" hidden><div class="layout-permission-head"><strong>Permission overrides</strong><span>Raw Discord allow/deny bitfields</span></div>${overwriteList(ch,layout)}</div>`:''}</div>`}
function channelTree(layout){const channels=layout.channels,cats=channels.filter(c=>typeName(c)==='category').sort((a,b)=>(a.position??0)-(b.position??0)),uncat=channels.filter(c=>typeName(c)!=='category'&&!c.parentId&&!c.parent_id);const group=(title,items)=>`<section class="layout-category"><div class="layout-category-head"><strong>${esc(title)}</strong><span>${items.length}</span></div><div class="layout-channel-list">${items.length?items.sort((a,b)=>(a.position??0)-(b.position??0)).map(c=>channelRow(c,layout)).join(''):'<div class="layout-empty-row">No channels</div>'}</div></section>`;return`${uncat.length?group('UNCATEGORIZED',uncat):''}${cats.map(cat=>group(cat.name||'CATEGORY',channels.filter(c=>String(c.parentId??c.parent_id??'')===String(cat.id)))).join('')}`||'<div class="layout-empty">No channels were returned.</div>'}
function roleList(roles){return[...roles].sort((a,b)=>(b.position??0)-(a.position??0)).map(r=>{const color=Number(r.color||0),dot=color?`#${color.toString(16).padStart(6,'0')}`:'currentColor';return`<div class="layout-role"><span style="--role-color:${esc(dot)}"></span><div><strong>@${esc(r.name||'role')}</strong><small>Position ${esc(r.position??0)}${r.managed?' · Managed':''}</small></div>${r.permissions?`<button type="button" class="layout-role-perms" data-role-permissions="${esc(r.permissions)}">Permissions</button>`:''}</div>`}).join('')||'<div class="layout-empty">No roles were returned.</div>'}
function snapshotList(items){return items.length?items.map(s=>`<button class="layout-snapshot" type="button" data-layout-snapshot="${esc(s.id)}"><span><strong>${esc(s.name||'Snapshot')}</strong><small>${esc(fmtDate(s.createdAt||s.created_at))}${s.reason?` · ${esc(s.reason)}`:''}</small></span><em>Compare</em></button>`).join(''):'<div class="layout-empty"><strong>No snapshots yet</strong><span>Create one before making major server changes.</span></div>'}
function page(id,data){const layout=normalizeLayout(data.layout),categories=layout.channels.filter(c=>typeName(c)==='category').length,channels=layout.channels.length-categories;return`<section class="server-layout-page" data-server-layout-page data-guild-id="${esc(id)}">${isDemo()?'<div class="dash-note demo-note"><strong>Demo Mode</strong><span>Server Layout uses fake structure and snapshots here. Creating snapshots is disabled.</span></div>':''}<div class="layout-hero"><div class="dash-heading-copy dash-heading-feature">${headingCopy("Server Structure", "Server Layout", "Inspect the live Discord structure and capture safe restore points before major changes.", { feature: true })}</div><button type="button" class="dash-save-btn" data-create-layout-snapshot ${isDemo()?'disabled':''}>Create Snapshot</button></div><div class="layout-stats"><article><span>Categories</span><strong>${categories}</strong></article><article><span>Channels</span><strong>${channels}</strong></article><article><span>Roles</span><strong>${layout.roles.length}</strong></article><article><span>Snapshots</span><strong>${data.snapshots.length}</strong></article></div><div class="layout-main-grid"><article class="dash-card layout-structure-card">${cardHeader("Live Discord", "Channel structure", "Open channels with overrides to inspect their permission targets.", "<b class=\"status enabled\">Live</b>")}<div class="layout-tree">${channelTree(layout)}</div></article><aside class="layout-side"><article class="dash-card">${cardHeader("Hierarchy", "Roles", "Highest roles are shown first. Permission values can be inspected without editing Discord.", countBadge(layout.roles.length))}<div class="layout-role-list">${roleList(layout.roles)}</div><div class="layout-role-permission-detail" data-role-permission-detail hidden></div></article><article class="dash-card">${cardHeader("Restore points", "Snapshots", "Compare a saved structure with the server as it exists now.", "<button type=\"button\" class=\"layout-refresh\" data-refresh-layout>↻</button>")}<div class="layout-snapshot-list">${snapshotList(data.snapshots)}</div></article></aside></div><div class="layout-diff-host" data-layout-diff-host hidden></div></section>`}
function renderDiff(diff,snapshot){const summary=diff?.summary||{},sections=diff?.changes||diff,rows=[];const add=(label,val,kind)=>{if(Array.isArray(val))val.forEach(x=>rows.push(`<div class="layout-diff-row ${kind}"><b>${esc(label)}</b><span>${esc(x.name||x.label||x.id||'Item')}</span><em>${kind}</em></div>`))};add('Channel',sections.addedChannels||sections.channels?.added||sections.added,'added');add('Channel',sections.removedChannels||sections.channels?.removed||sections.removed,'removed');add('Changed',sections.changedChannels||sections.channels?.changed||sections.changed,'changed');add('Role',sections.addedRoles||sections.roles?.added,'added');add('Role',sections.removedRoles||sections.roles?.removed,'removed');add('Role',sections.changedRoles||sections.roles?.changed,'changed');const total=summary.total??rows.length;return`<article class="dash-card layout-diff-card">${cardHeader("Snapshot comparison", snapshot?.name || 'Saved snapshot', total ? `${total} structural change${Number(total) === 1 ? '' : 's'} detected.` : 'No structural changes detected.', "<button type=\"button\" class=\"dash-secondary-btn\" data-close-layout-diff>Close</button>")}<div class="layout-diff-summary"><span class="added">+ ${esc(summary.added??'—')} added</span><span class="removed">− ${esc(summary.removed??'—')} removed</span><span class="changed">~ ${esc(summary.changed??'—')} changed</span></div><div class="layout-diff-list">${rows.length?rows.join(''):'<div class="layout-empty"><strong>Structure matches this snapshot</strong><span>No channel or role differences were returned.</span></div>'}</div><div class="dash-note"><strong>Preview only</strong><span>Meowz cannot restore or replace server structure from this page yet.</span></div></article>`}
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
    detail.hidden = false;
    detail.innerHTML = `<strong>Discord permission bitfield</strong><code>${esc(button.dataset.rolePermissions)}</code><small>Read-only raw value captured from Discord. Editing permissions will be introduced only through the restore/deploy preview workflow.</small>`;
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
      diffHost.innerHTML = renderDiff(result.diff || result, snap);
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
  label: 'Server Layout',
  cacheData: true,
  retrySelector: '[data-layout-load-error]',
  loadingMarkup: () => '<div class="layout-loading"><strong>Loading server structure…</strong><span>Reading channels, roles and snapshots.</span></div>',
  errorMarkup: error => '<div class="dash-card layout-error"><span>Server Layout</span><h2>Could not load server structure</h2><p>' + esc(error?.message || 'Try again later.') + '</p><button class="dash-secondary-btn" data-refresh-layout data-layout-load-error>Try Again</button></div>',
  load,
  render(host, id, data) {
    host.innerHTML = page(id, data);
    bind(id, data, host);
  },
});
