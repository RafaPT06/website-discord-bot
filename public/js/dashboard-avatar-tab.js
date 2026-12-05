const SECTION = 'avatar-tracker';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const guildId = () => location.pathname.match(/\/(?:dashboard|demo)\/server\/([^/]+)/)?.[1];
const active = () => location.hash.toLowerCase() === '#avatar-tracker';
let busy = false;
let lastGuild = null;
function nav() {
  const id = guildId();
  document.getElementById('meowz-avatar-tracker-link')?.remove();
  if (!id) return;
  for (const [selector, attr] of [['.dash-tabs','tab'],['.dash-side-nav','side'],['.dash-mobile-drawer .dash-drawer-group','mobile']]) {
    document.querySelectorAll(selector).forEach(container => {
      if (attr !== 'tab' && container.querySelector('small')?.textContent?.trim() !== 'Dashboard') return;
      if (!container.querySelector('[data-avatar-tracker-tab]')) {
        const link = document.createElement('a');
        link.dataset.avatarTrackerTab = 'true';
        link.href = (location.pathname.startsWith('/demo') ? '/demo' : '/dashboard') + '/server/' + id + '#avatar-tracker';
        link.textContent = 'Avatar Tracker';
        container.append(link);
      }
    });
  }
  document.querySelectorAll('[data-avatar-tracker-tab]').forEach(link => link.classList.toggle('is-active', active()));
}
async function api(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options, headers: {'content-type':'application/json'} });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || 'Request failed (' + response.status + ')');
  return data;
}
let channels = [];
const options = selected => '<option value="">Choose channel</option>' + channels.map(c => '<option value="' + esc(c.id) + '" ' + (String(c.id) === String(selected) ? 'selected' : '') + '># ' + esc(c.name) + '</option>').join('');
async function render() {
  if (!active() || busy || !guildId()) return;
  const host = document.querySelector('[data-server-tab-content]');
  if (!host) return;
  busy = true;
  const id = guildId();
  lastGuild = id;
  host.dataset.activeSection = SECTION;
  document.querySelectorAll('.dash-tabs a, .dash-side-nav a').forEach(link => link.classList.toggle('is-active', !!link.dataset.avatarTrackerTab));
  document.querySelectorAll('[data-dashboard-active-crumb]').forEach(crumb => { crumb.textContent = 'Avatar Tracker'; crumb.hidden = false; });
  host.innerHTML = '<article class="dash-card"><h2>Loading Avatar Tracker…</h2></article>';
  try {
    const [trackers, server] = location.pathname.startsWith('/demo') ? [{trackers:[{userId:'123456789',username:'DemoRobloxUser',channelId:'demo-channel',enabled:true}]},{server:{channels:[{id:'demo-channel',name:'avatar-updates',type:0}]}}] : await Promise.all([api('/api/dashboard/servers/' + id + '/avatar-trackers'),api('/api/dashboard/servers/' + id)]);
    if (!active() || id !== guildId() || !host.isConnected) return;
    channels = (server?.server?.channels || []).filter(c => {
      const type = String(c.typeName ?? c.type ?? '').toLowerCase();
      return !type || type === '0' || type.includes('text') || type.includes('announcement');
    });
    const rows = (trackers.trackers || []).map(t => `<div class="avatar-tracker-row" data-avatar-user="${esc(t.userId)}">
      <h3>${esc(t.username)}</h3><p>Roblox ID: ${esc(t.userId)}</p>
      <label class="dash-field"><span>Notification channel</span><select data-avatar-channel>${options(t.channelId)}</select></label>
      <label class="dash-switch"><input data-avatar-enabled type="checkbox" ${t.enabled ? 'checked' : ''}><i></i><span><strong>Enabled</strong></span></label>
      <div class="avatar-tracker-actions"><button type="button" class="dash-save-btn" data-avatar-save>Save</button>
      <button type="button" class="dash-secondary-btn" data-avatar-remove>Remove</button></div>
    </div>`).join('');
    host.innerHTML = `<section class="avatar-tracker-page" data-avatar-page>
      <article class="dash-card"><span>Roblox Avatar Tracker</span><h2>Track Roblox avatar changes</h2><p>Meowz checks every five minutes and notifies your selected Discord channel.</p></article>
      <form class="dash-card avatar-tracker-form" data-avatar-add><h2>Add Roblox user</h2>
      <label class="dash-field"><span>Roblox user</span><input name="user" required maxlength="150" placeholder="Username, user ID or profile link"></label>
      <label class="dash-field"><span>Notification channel</span><select name="channelId" required>${options('')}</select></label>
      <button class="dash-save-btn" type="submit">Add tracker</button></form>
      <article class="dash-card avatar-tracker-list"><h2>Tracked users</h2>${rows || '<p>No users tracked yet.</p>'}</article>
      <p data-avatar-message role="status"></p>
    </section>`;
    if (location.pathname.startsWith('/demo')) host.querySelectorAll('input, select, button').forEach(control => { control.disabled = true; });
    document.title = 'Avatar Tracker — Meowz';
  } catch(err) {
    if (!active() || id !== guildId() || !host.isConnected) return;
    host.innerHTML = '<article class="dash-card"><h2>Could not load Avatar Tracker</h2><p>' + esc(err.message) + '</p><button data-avatar-retry>Try again</button></article>';
  } finally { busy = false; }
}
async function refresh() {
  const host = document.querySelector('[data-server-tab-content]');
  if (host) host.dataset.activeSection = '';
  await render();
}
document.addEventListener('click', async event => {
  const tab = event.target.closest('[data-avatar-tracker-tab]');
  if (tab) {
    event.preventDefault();event.stopImmediatePropagation();
    if (!active()) history.pushState(null, '', '#avatar-tracker');
    nav();await refresh();return;
  }
  if (event.target.closest('[data-avatar-retry]')) { await refresh();return; }
  const row = event.target.closest('[data-avatar-user]');
  const action = event.target.closest('[data-avatar-save],[data-avatar-remove]');
  if (!row || !action) return;
  const id = guildId();if (!id || location.pathname.startsWith('/demo')) return;
  const url = '/api/dashboard/servers/' + id + '/avatar-trackers/' + encodeURIComponent(row.dataset.avatarUser);
  const msg = document.querySelector('[data-avatar-message]');
  try {
    if (action.hasAttribute('data-avatar-remove')) {
      if (!confirm('Remove this tracked user?')) return;
      await api(url, {method:'DELETE'});
    } else {
      await api(url, {method:'PATCH',body:JSON.stringify({channelId:row.querySelector('[data-avatar-channel]').value,enabled:row.querySelector('[data-avatar-enabled]').checked})});
    }
    await refresh();
  } catch(err) { if(msg) msg.textContent = err.message; }
}, true);
document.addEventListener('submit',async event => {
  if (!event.target.matches('[data-avatar-add]')) return;
  event.preventDefault();event.stopImmediatePropagation();
  if (location.pathname.startsWith('/demo')) return;
  const form = event.target;
  const msg = document.querySelector('[data-avatar-message]');
  try {
    await api('/api/dashboard/servers/' + guildId() + '/avatar-trackers',{method:'POST',body:JSON.stringify({user:form.elements.user.value,channelId:form.elements.channelId.value})});
    await refresh();
  } catch(err) { if(msg) msg.textContent = err.message; }
},true);
function schedule() {
  nav();
  if (active()) {
    const host = document.querySelector('[data-server-tab-content]');
    if (host && (host.dataset.activeSection !== SECTION || !host.querySelector('[data-avatar-page], [data-avatar-retry]'))) render();
  }
}
window.addEventListener('hashchange',schedule);
window.addEventListener('popstate',schedule);
new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});
schedule();
