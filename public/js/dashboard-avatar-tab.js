import { textChannels, renderChannelOptions } from './components/forms.js';
import { escapeHtml as esc, getServerGuildId as guildId } from './utils.js';
import { isDemoRoute } from './demoData.js';
import { fetchJson } from './api.js';
import { mountFeaturePage } from './components/featureLifecycle.js';
const SECTION = 'avatar-tracker';
const api = (url, options = {}) => fetchJson(url, { timeoutMs: 40000, ...options });

async function load(id) {
  const [trackers, server] = isDemoRoute() ? [{trackers:[{userId:'123456789',username:'DemoRobloxUser',channelId:'demo-channel',enabled:true}]},{server:{channels:[{id:'demo-channel',name:'avatar-updates',type:0}]}}] : await Promise.all([api('/api/dashboard/servers/' + encodeURIComponent(id) + '/avatar-trackers'),api('/api/dashboard/servers/' + encodeURIComponent(id))]);
  return { trackers, server };
}

function renderPage(host, id, { trackers, server }) {
  const channels = textChannels(server?.server, { sort: false });
  const options = value => renderChannelOptions(channels, value, { placeholder: 'Choose channel', prefix: '# ' });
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
  if (isDemoRoute()) host.querySelectorAll('input, select, button').forEach(control => { control.disabled = true; });
}

const feature = mountFeaturePage({
  section: SECTION,
  label: 'Avatar Tracker',
  pageSelector: '[data-avatar-page]',
  retrySelector: '[data-avatar-retry]',
  loadingMarkup: () => '<article class="dash-card"><h2>Loading Avatar Tracker…</h2></article>',
  errorMarkup: error => '<article class="dash-card"><h2>Could not load Avatar Tracker</h2><p>' + esc(error?.message || 'Try again later.') + '</p><button data-avatar-retry>Try again</button></article>',
  load,
  render: renderPage,
});

document.addEventListener('click', async event => {
  const row = event.target.closest('[data-avatar-user]');
  const action = event.target.closest('[data-avatar-save],[data-avatar-remove]');
  if (!row || !action) return;
  const id = guildId();if (!id || isDemoRoute()) return;
  const url = '/api/dashboard/servers/' + encodeURIComponent(id) + '/avatar-trackers/' + encodeURIComponent(row.dataset.avatarUser);
  const msg = document.querySelector('[data-avatar-message]');
  try {
    if (action.hasAttribute('data-avatar-remove')) {
      if (!confirm('Remove this tracked user?')) return;
      await api(url, {method:'DELETE'});
    } else {
      await api(url, {method:'PATCH',body:JSON.stringify({channelId:row.querySelector('[data-avatar-channel]').value,enabled:row.querySelector('[data-avatar-enabled]').checked})});
    }
    await feature.reload(id);
  } catch(err) { if(msg) msg.textContent = err.message; }
}, true);
document.addEventListener('submit',async event => {
  if (!event.target.matches('[data-avatar-add]')) return;
  event.preventDefault();event.stopImmediatePropagation();
  const id = guildId();
  if (!id || isDemoRoute()) return;
  const form = event.target;
  const msg = document.querySelector('[data-avatar-message]');
  try {
    await api('/api/dashboard/servers/' + encodeURIComponent(id) + '/avatar-trackers',{method:'POST',body:JSON.stringify({user:form.elements.user.value,channelId:form.elements.channelId.value})});
    await feature.reload(id);
  } catch(err) { if(msg) msg.textContent = err.message; }
},true);
