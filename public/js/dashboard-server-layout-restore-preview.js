import { escapeHtml as esc } from './utils.js';
import { isDemoRoute } from './demoData.js';
import { fetchJson } from './api.js';

function demoPlan(mode){return{mode,previewOnly:true,requiresPreRestoreSnapshot:true,idRemappingRequired:true,summary:{create:2,update:5,remove:mode==='replace'?1:0,preserve:mode==='merge'?1:0},roles:{create:[{name:'Events'}],update:[{name:'Moderator'},{name:'Members'}],remove:[],preserve:[]},channels:{create:[{name:'media',type:'text'}],update:[{name:'welcome',type:'text'},{name:'general',type:'text'},{name:'General',type:'voice'}],remove:mode==='replace'?[{name:'old-chat',type:'text'}]:[],preserve:mode==='merge'?[{name:'old-chat',reason:'Merge mode preserves resources not present in the snapshot.'}]:[]},warnings:['This is a preview only. No Discord resources will be changed.',...(mode==='replace'?['Replace mode would remove current resources that are absent from the snapshot.']:[]),'Recreated Discord roles/channels receive new IDs, so restore execution must remap references.','Restore execution must create an automatic pre-restore snapshot before applying any changes.']}}

function items(plan){const rows=[];for(const [group,data] of [['Roles',plan.roles||{}],['Channels',plan.channels||{}]])for(const action of ['create','update','remove','preserve'])for(const item of Array.isArray(data[action])?data[action]:[])rows.push(`<div class="restore-plan-row ${action}"><span>${esc(group.slice(0,-1))}</span><strong>${esc(item.name||item.id||'Item')}</strong><em>${esc(action)}</em></div>`);return rows.join('')||'<div class="restore-plan-empty">No structural operations are required for this mode.</div>'}
function render(plan){const s=plan.summary||{},replace=plan.mode==='replace';return `<div class="restore-preview-result ${replace?'is-replace':'is-merge'}"><div class="restore-preview-summary"><article><span>Create</span><strong>${esc(s.create??0)}</strong></article><article><span>Update</span><strong>${esc(s.update??0)}</strong></article><article class="danger"><span>Remove</span><strong>${esc(s.remove??0)}</strong></article><article><span>Preserve</span><strong>${esc(s.preserve??0)}</strong></article></div><div class="restore-preview-flags"><span>${plan.requiresPreRestoreSnapshot?'Automatic safety snapshot required':'Safety snapshot not reported'}</span><span>${plan.idRemappingRequired?'Discord ID remapping required':'No ID remapping required'}</span></div><div class="restore-plan-list">${items(plan)}</div>${Array.isArray(plan.warnings)&&plan.warnings.length?`<div class="restore-preview-warnings"><strong>Before restore execution</strong>${plan.warnings.map(w=>`<p>${esc(w)}</p>`).join('')}</div>`:''}<div class="restore-preview-lock"><div><strong>Preview only</strong><span>${replace?'Replace will require typing the server name before execution is enabled.':'Actual restore execution is not enabled yet.'}</span></div><button type="button" disabled>${replace?'Replace disabled':'Restore disabled'}</button></div></div>`}
function shell(){return `<section class="restore-preview-shell" data-restore-preview-shell><div class="restore-preview-head"><div><span>Restore planning</span><h3>Preview restore strategy</h3><p>Choose how this snapshot would be applied. Nothing here changes Discord.</p></div><div class="restore-mode-switch" role="group" aria-label="Restore mode"><button type="button" data-restore-mode="merge" class="is-active">Merge</button><button type="button" data-restore-mode="replace">Replace</button></div></div><div class="restore-mode-explainer" data-restore-mode-explainer><strong>Merge is the safer default.</strong><span>Snapshot resources are restored while extra resources currently on the server are preserved.</span></div><div data-restore-plan-result><div class="restore-plan-empty">Select a mode to load the restore plan.</div></div></section>`}

// Every comparison owns its own mode selection and preview cache. A result
// from an older selection must never replace a newer mode or a detached panel.
export function createRestorePreviewLoader({ load, onResult, onError, isCurrent = () => true }) {
  let sequence = 0;
  const cache = new Map();
  return async function select(mode) {
    const token = ++sequence;
    const current = () => sequence === token && isCurrent();
    try {
      const plan = cache.has(mode) ? cache.get(mode) : await load(mode);
      if (!current()) return;
      cache.set(mode, plan);
      onResult(plan);
    } catch (error) {
      if (current()) onError(error);
    }
  };
}

export function mountRestorePreview(diff, guildId, snapshotId) {
  if (!diff || !guildId || !snapshotId) return;
  diff.insertAdjacentHTML('beforeend', shell());
  const el = diff.querySelector('[data-restore-preview-shell]');
  const host = el.querySelector('[data-restore-plan-result]');
  const choose = createRestorePreviewLoader({
    async load(mode) {
      if (isDemoRoute()) return demoPlan(mode);
      const data = await fetchJson('/api/dashboard/servers/' + encodeURIComponent(guildId) + '/layout/snapshots/' + encodeURIComponent(snapshotId) + '/restore-plan?mode=' + encodeURIComponent(mode), { timeoutMs: 40000 });
      return data.plan || data;
    },
    isCurrent: () => el.isConnected,
    onResult: plan => { host.innerHTML = render(plan); },
    onError: error => { host.innerHTML = '<div class="restore-plan-error"><strong>Could not build restore preview</strong><span>' + esc(error?.message || 'Try again later.') + '</span></div>'; },
  });

  function select(mode) {
    el.querySelectorAll('[data-restore-mode]').forEach(button => button.classList.toggle('is-active', button.dataset.restoreMode === mode));
    el.querySelector('[data-restore-mode-explainer]').innerHTML = mode === 'replace'
      ? '<strong>Replace is destructive.</strong><span>Current resources absent from the snapshot may be removed. Managed Discord roles stay protected.</span>'
      : '<strong>Merge is the safer default.</strong><span>Snapshot resources are restored while extra resources currently on the server are preserved.</span>';
    host.innerHTML = '<div class="restore-plan-loading">Building restore preview…</div>';
    return choose(mode);
  }
  el.querySelectorAll('[data-restore-mode]').forEach(button => button.addEventListener('click', () => { void select(button.dataset.restoreMode); }));
  void select('merge');
}
