import { textChannels, renderChannelOptions } from './components/forms.js';
import { escapeHtml as esc } from './utils.js';
import { getAvatarTrackerData, addAvatarTracker, updateAvatarTracker, removeAvatarTracker } from './api.js';
const guildId = location.pathname.match(/\/dashboard\/avatar-tracker\/(\d{15,25})\/?$/)?.[1];
const root = document.getElementById('list');
const message = document.getElementById('message');
const channels = document.getElementById('channel');
let channelList = [];
function channelOptions(value) {
  return renderChannelOptions(channelList, value, { placeholder: 'Choose channel', prefix: '# ' });
}
async function load() {
  try {
    const { trackers: data, server } = await getAvatarTrackerData(guildId);
    channelList = textChannels(server?.server, { sort: false });
    channels.innerHTML = channelOptions('');
    if (!channelList.length) {
      message.textContent = 'No text channels were returned for this server. Check that Meowz can access the channels.';
    }
    const users = data.trackers || [];
    root.innerHTML = users.length ? users.map(t=>'<div class="entry" data-id="'+esc(t.userId)+'"><strong>'+esc(t.username)+'</strong><small>'+esc(t.userId)+'</small><select aria-label="Notification channel">'+channelOptions(t.channelId)+'</select><label><input type="checkbox" '+(t.enabled?'checked':'')+'> Enabled</label><button data-action="save">Save</button><button data-action="delete">Remove</button></div>').join('') : '<p>No Roblox users tracked yet.</p>';
  } catch(err) { message.textContent = err.message; root.textContent = 'Could not load trackers.'; }
}
document.getElementById('add').addEventListener('submit',async event=>{
  event.preventDefault();message.textContent='Saving…';
  try { await addAvatarTracker(guildId, document.getElementById('user').value, channels.value);document.getElementById('user').value='';message.textContent='Tracker added.';await load(); }
  catch(err){message.textContent=err.message;}
});
root.addEventListener('click',async event=>{
  const action=event.target.dataset.action;if(!['save','delete'].includes(action))return;
  const entry=event.target.closest('[data-id]');const userId=entry?.dataset.id;
  if(!userId)return;
  if(action==='delete' && !confirm('Remove this Roblox user from tracking?'))return;
  message.textContent='Saving…';
  try {
    if (action === 'delete') await removeAvatarTracker(guildId, userId);
    else await updateAvatarTracker(guildId, userId, entry.querySelector('select').value, entry.querySelector('input[type=checkbox]').checked);
    message.textContent=action==='delete'?'Tracker removed.':'Tracker saved.';await load();
  } catch(err){message.textContent=err.message;}
});
if(guildId){document.getElementById('back').href='/dashboard/server/'+guildId;load();}
else {message.textContent='Invalid Discord server ID.';}
