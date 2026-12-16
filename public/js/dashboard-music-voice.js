import { isDemoRoute as demo } from './demoData.js';
import { fetchJson } from './api.js';
import {
  renderMusicVoicePage, renderMusicVoiceError, renderPlayerOptions, renderPlayerQueue,
  renderSpotifyTracks, renderSpotifyPlaylists, renderSpotifyPlaylistTracks,
} from './pages/dashboard/MusicVoice.js';
import { mountFeaturePage } from './components/featureLifecycle.js';
import { createButtonLock } from './components/actionLock.js';
const SECTION = 'music-voice';
const endpoint = id => '/api/dashboard/servers/' + encodeURIComponent(id) + '/music/voice';
const demoState = () => ({ channels: [
  { id:'demo-general', name:'General', joinable:true, full:false },
  { id:'demo-music', name:'Music Lounge', joinable:true, full:false },
  { id:'demo-afk', name:'AFK', joinable:false, full:false },
], voice:{ connected:false, channelId:null, status:'disconnected' } });

const request = (url, options = {}) => fetchJson(url, { timeoutMs: 40000, ...options });

const playerCache = new Map();
const playerLoads = new WeakMap();
async function loadPlayer(id, root, force = false) {
  if (!root?.isConnected) return;
  const token = {};
  playerLoads.set(root, token);
  const current = () => root.isConnected && playerLoads.get(root) === token;
  const message = root.querySelector('[data-player-message]');
  try {
    const data = demo() ? { current: { title: 'Demo track' }, status: 'idle', queue: [{ title: 'Example song' }], tracks: [{ id: 'demo-song', title: 'Example song' }] } :
      (!force && playerCache.has(id) ? playerCache.get(id) : (await request('/api/dashboard/servers/' + encodeURIComponent(id) + '/music/player')).music);
    if (!current()) return;
    playerCache.set(id, data);
    root.querySelector('[data-player-status]').textContent = data.status || 'idle';
    root.querySelector('[data-player-current]').textContent = data.current?.title || 'Nothing playing';
    const selector = root.querySelector('[data-player-track]');
    const previous = selector.value;
    selector.innerHTML = renderPlayerOptions(data.tracks);
    if ([...selector.options].some(option => option.value === previous)) selector.value = previous;
    root.querySelector('[data-player-queue-list]').innerHTML = renderPlayerQueue(data.queue);
    if (!demo() && !data.tracks?.length) message.textContent = 'No tracks configured. Set MEOWZ_MUSIC_DIR on the bot Railway service and provide permitted audio files.';
  } catch (error) {
    if (current()) { message.textContent = error.message; root.querySelector('[data-player-track]').innerHTML = '<option value="">Catalog unavailable</option>'; }
  }
}
function bindPlayer(id, host, acquireAction) {
  const root = host.querySelector('[data-music-player]');
  if (!root) return;
  const path = '/api/dashboard/servers/' + encodeURIComponent(id) + '/music/player';
  const message = root.querySelector('[data-player-message]');
  root.querySelector('[data-player-refresh]')?.addEventListener('click', () => { playerCache.delete(id); loadPlayer(id, root, true); });
  async function mutate(url, body) {
    if (demo() || !root.isConnected) return;
    const release = acquireAction();
    if (!release) return;
    message.textContent = 'Updating player…';
    try {
      await request(url, { method: 'POST', body: JSON.stringify(body) });
      playerCache.delete(id);
      if (root.isConnected) {
        message.textContent = 'Player updated.';
        await loadPlayer(id, root, true);
      }
    } catch (error) {
      if (root.isConnected) message.textContent = error.message || 'Player action failed.';
    } finally { release(); }
  }
  root.querySelector('[data-player-queue]')?.addEventListener('click', () => {
    const trackId = root.querySelector('[data-player-track]').value;
    if (!trackId) { message.textContent = 'Choose a track first.'; return; }
    mutate(path + '/queue', { trackId });
  });
  root.querySelectorAll('[data-player-action]').forEach(button =>
    button.addEventListener('click', () => mutate(path + '/control', { action: button.dataset.playerAction })));
  void loadPlayer(id, root);
}
/** One search lifecycle for both catalog forms, scoped to this page mount. */
function bindCatalogSearch(root, { formHook, queryHook, resultHook, path, loading, render, beforeSearch }) {
  const form = root.querySelector(formHook);
  const results = root.querySelector(resultHook);
  if (!form || !results) return;
  const input = form.querySelector(queryHook);
  const button = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (demo() || !root.isConnected || button.disabled) return;
    const query = input.value.trim();
    if (query.length < 2 || query.length > 100) return;
    button.disabled = true;
    results.textContent = loading;
    beforeSearch?.();
    try {
      const data = await request(path + encodeURIComponent(query));
      if (root.isConnected) results.innerHTML = render(data);
    } catch (error) {
      if (root.isConnected) results.textContent = error.message || 'Search failed.';
    } finally { button.disabled = false; }
  });
}

function bindSpotifyCatalog(root) {
  const details = root.querySelector('[data-spotify-playlist-tracks]');
  let playlistVersion = 0;
  bindCatalogSearch(root, {
    formHook: '[data-spotify-search-form]', queryHook: '[data-spotify-query]',
    resultHook: '[data-spotify-results]', path: '/api/music/spotify/search?q=',
    loading: 'Searching Spotify…', render: data => renderSpotifyTracks(data?.tracks),
  });
  bindCatalogSearch(root, {
    formHook: '[data-spotify-playlist-form]', queryHook: '[data-spotify-playlist-query]',
    resultHook: '[data-spotify-playlists]', path: '/api/music/spotify/playlists/search?q=',
    loading: 'Searching playlists…', render: data => renderSpotifyPlaylists(data?.playlists),
    beforeSearch: () => { playlistVersion++; details.textContent = ''; },
  });
  root.querySelector('[data-spotify-playlists]')?.addEventListener('click', async event => {
    const button = event.target.closest('[data-spotify-playlist-id]');
    if (!button || button.disabled || demo() || !root.isConnected) return;
    const version = ++playlistVersion;
    const current = () => root.isConnected && playlistVersion === version;
    const playlistId = button.dataset.spotifyPlaylistId;
    button.disabled = true;
    details.textContent = 'Loading playlist tracks…';
    try {
      const data = await request('/api/music/spotify/playlists/' + encodeURIComponent(playlistId) + '/tracks');
      if (current()) details.innerHTML = renderSpotifyPlaylistTracks(data);
    } catch (error) {
      if (current()) details.textContent = error.message || 'Could not load playlist tracks.';
    } finally { button.disabled = false; }
  });
}

function bind(id, root) {
  // Voice and playback operations affect the same bot connection. Serialize
  // those actions without disabling the independent Spotify search forms.
  const acquireAction = createButtonLock(root.querySelectorAll(
    '[data-player-queue], [data-player-action], [data-player-refresh], [data-music-voice-join], [data-music-voice-leave], [data-music-voice-refresh]'
  ));
  bindPlayer(id, root, acquireAction);
  bindSpotifyCatalog(root);
  const connection = root.querySelector('[data-music-voice-connection]');
  const select = connection.querySelector('[data-music-voice-select]');
  const message = connection.querySelector('[data-music-voice-message]');
  const join = connection.querySelector('[data-music-voice-join]');
  const leave = connection.querySelector('[data-music-voice-leave]');
  const refresh = connection.querySelector('[data-music-voice-refresh]');
  refresh.addEventListener('click', () => { void feature.reload(id); });

  async function action(kind) {
    if (demo() || !root.isConnected) return;
    const channelId = select.value;
    if (kind === 'join' && (!channelId || select.selectedOptions[0]?.disabled)) {
      message.textContent = 'Select an available voice channel first.';
      return;
    }
    const release = acquireAction();
    if (!release) return;
    message.textContent = kind === 'join' ? 'Connecting Meowz…' : 'Disconnecting Meowz…';
    try {
      await request(endpoint(id) + '/' + kind, { method: 'POST', body: JSON.stringify(kind === 'join' ? { channelId } : {}) });
      playerCache.delete(id);
      await feature.reload(id);
    } catch (error) {
      if (root.isConnected) message.textContent = error.message || 'Voice action failed.';
    } finally { release(); }
  }
  join.addEventListener('click', () => action('join'));
  leave.addEventListener('click', () => action('leave'));
}

const feature = mountFeaturePage({
  section: SECTION,
  cacheData: true,
  loadingMarkup: () => '<div class="music-voice-loading">Loading voice channels…</div>',
  errorMarkup: renderMusicVoiceError,
  load: id => demo() ? demoState() : request(endpoint(id)),
  render(host, id, data) {
    host.innerHTML = renderMusicVoicePage(data, { demo: demo() });
    bind(id, host.querySelector('[data-music-voice-page]'));
  },
});
