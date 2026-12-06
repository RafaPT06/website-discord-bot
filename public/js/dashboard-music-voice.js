const SECTION = 'music-voice';
const cache = new Map();
let loading = false;
let errorVisible = false;
let generation = 0;
const demo = () => location.pathname.startsWith('/demo');
const guildId = () => location.pathname.match(/\/(?:dashboard\/server|demo\/server)\/([^/]+)/)?.[1] || null;
const active = () => location.hash.toLowerCase() === '#' + SECTION;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
const endpoint = id => '/api/dashboard/servers/' + encodeURIComponent(id) + '/music/voice';
const demoState = () => ({ channels: [
  { id:'demo-general', name:'General', joinable:true, full:false },
  { id:'demo-music', name:'Music Lounge', joinable:true, full:false },
  { id:'demo-afk', name:'AFK', joinable:false, full:false },
], voice:{ connected:false, channelId:null, status:'disconnected' } });

async function request(url, options) {
  const response = await fetch(url, { cache:'no-store', headers:{ 'content-type':'application/json' }, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(data.error || 'Request failed (' + response.status + ')');
  return data;
}
function ensureNav() {
  if (!guildId()) {
    document.querySelectorAll('[data-music-voice-tab]').forEach(link => link.remove());
    return;
  }

  const url = location.pathname + '#' + SECTION;
  for (const nav of document.querySelectorAll('.dash-tabs')) {
    if (!nav.querySelector('[data-music-voice-tab]')) {
      const a = document.createElement('a'); a.href = url; a.dataset.musicVoiceTab = 'true'; a.textContent = 'Music & Voice'; nav.append(a);
    }
  }
  for (const nav of document.querySelectorAll('.dash-side-nav')) {
    if (nav.querySelector('small')?.textContent?.trim() !== 'Dashboard' || nav.querySelector('[data-music-voice-tab]')) continue;
    const a = document.createElement('a'); a.href = url; a.dataset.musicVoiceTab = 'true'; a.textContent = 'Music & Voice'; nav.append(a);
  }
  for (const nav of document.querySelectorAll('.dash-mobile-drawer .dash-drawer-group')) {
    if (nav.querySelector('small')?.textContent?.trim() !== 'Dashboard' || nav.querySelector('[data-music-voice-tab]')) continue;
    const a = document.createElement('a'); a.href = url; a.dataset.musicVoiceTab = 'true'; a.textContent = 'Music & Voice'; nav.append(a);
  }
  document.querySelectorAll('[data-music-voice-tab]').forEach(a => a.classList.toggle('is-active', active()));
}
function page(data) {
  const selected = data.voice?.channelId || '';
  const channels = data.channels || [];
  const options = channels.map(c => '<option value="' + escapeHtml(c.id) + '"' +
    (c.id === selected ? ' selected' : '') + (c.joinable && !c.full ? '' : ' disabled') +
    '>' + escapeHtml(c.name) + (c.full ? ' (Full)' : !c.joinable ? ' (Unavailable)' : '') + '</option>').join('');
  return '<section class="music-voice-page" data-music-voice-page>' +
    '<header class="music-voice-header"><span>SERVER UTILITIES</span><h1>Music & Voice</h1><p>Connect Meowz to a voice channel without joining it yourself.</p></header>' +
    '<div class="music-voice-grid"><div class="dash-card music-voice-card music-player-card" data-music-player><div class="music-voice-heading"><h2>Music player</h2><span class="music-voice-status" data-player-status>Idle</span></div>' +
    '<div class="music-player-now"><span class="music-player-cover">♫</span><div><small>NOW PLAYING</small><strong data-player-current>Nothing playing</strong></div></div>' +
    '<label for="music-player-track">Available tracks</label><select id="music-player-track" data-player-track><option value="">Loading music catalog…</option></select>' +
    '<div class="music-voice-actions"><button type="button" class="dash-primary-btn" data-player-queue' + (demo() ? ' disabled' : '') + '>Add to queue</button><button type="button" class="dash-secondary-btn" data-player-refresh>Refresh</button></div>' +
    '<div class="music-voice-actions"><button type="button" class="dash-secondary-btn" data-player-action="pause"' + (demo() ? ' disabled' : '') + '>Pause</button><button type="button" class="dash-secondary-btn" data-player-action="resume"' + (demo() ? ' disabled' : '') + '>Resume</button><button type="button" class="dash-secondary-btn" data-player-action="skip"' + (demo() ? ' disabled' : '') + '>Skip</button><button type="button" class="dash-secondary-btn" data-player-action="stop"' + (demo() ? ' disabled' : '') + '>Stop</button></div>' +
    '<div class="music-player-queue"><h3>Up next</h3><ol data-player-queue-list></ol></div><p class="music-voice-message" data-player-message role="status">' + (demo() ? 'Demo player is read-only.' : 'Only tracks configured on the bot are playable.') + '</p></div>' +
    '<div class="dash-card music-voice-card"><div class="music-voice-heading"><h2>Voice connection</h2><span class="music-voice-status">' +
    (data.voice?.connected ? 'Connected' : 'Disconnected') + '</span></div>' +
    '<label for="music-voice-channel">Voice channel</label><select id="music-voice-channel" data-music-voice-select><option value="">Select a voice channel</option>' + options + '</select>' +
    '<div class="music-voice-actions"><button type="button" class="dash-primary-btn" data-music-voice-join' + (demo() ? ' disabled' : '') + '>Join channel</button>' +
    '<button type="button" class="dash-secondary-btn" data-music-voice-leave' + (demo() || !data.voice?.connected ? ' disabled' : '') + '>Disconnect</button>' +
    '<button type="button" class="dash-secondary-btn" data-music-voice-refresh>Refresh</button></div>' +
    '<p class="music-voice-message" data-music-voice-message role="status">' +
    (demo() ? 'Demo mode is read-only. These are sample voice channels.' : 'Meowz needs View Channel and Connect permissions.') + '</p></div>' +
    '<div class="dash-card music-voice-card"><h2>Spotify catalog</h2><p>Find tracks and open them in Spotify. Personal playlists and account linking are planned next.</p>' +
    '<form data-spotify-search-form class="music-spotify-search"><label for="music-spotify-query">Search tracks</label><div class="music-spotify-search-row"><input id="music-spotify-query" data-spotify-query type="search" minlength="2" maxlength="100" placeholder="Artist or track name" required' + (demo() ? ' disabled' : '') + '><button type="submit" class="dash-secondary-btn"' + (demo() ? ' disabled' : '') + '>Search</button></div></form>' +
    '<div class="music-spotify-results" data-spotify-results role="status">' + (demo() ? 'Demo mode is read-only.' : 'Search Spotify tracks to see titles, artists and albums.') + '</div>' +
    '<form data-spotify-playlist-form class="music-spotify-search"><label for="music-spotify-playlist-query">Search public playlists</label><div class="music-spotify-search-row"><input id="music-spotify-playlist-query" data-spotify-playlist-query type="search" minlength="2" maxlength="100" placeholder="Playlist name or genre" required' + (demo() ? ' disabled' : '') + '><button type="submit" class="dash-secondary-btn"' + (demo() ? ' disabled' : '') + '>Find playlists</button></div></form>' +
    '<div class="music-spotify-results" data-spotify-playlists role="status">' + (demo() ? 'Sample mode — searching is disabled.' : 'Search public Spotify playlists.') + '</div>' +
    '<div class="music-spotify-results" data-spotify-playlist-tracks role="status"></div>' +
    '<div class="music-voice-spotify-note">Spotify tracks open in Spotify. Meowz cannot stream Spotify audio into Discord voice.</div></div></div></section>';
}
async function render(force = false) {
  if (!active() || loading) return;
  const id = guildId(), host = document.querySelector('[data-server-tab-content]');
  if (!id || !host) return;
  if (!force && host.dataset.activeSection === SECTION && host.querySelector('[data-music-voice-page]')) return;
  const token = ++generation;
  loading = true;
  errorVisible = false;
  host.dataset.activeSection = SECTION;
  host.innerHTML = '<div class="music-voice-loading">Loading voice channels…</div>';
  try {
    const data = demo() ? demoState() : (!force && cache.has(id) ? cache.get(id) : await request(endpoint(id)));
    if (!active() || token !== generation || id !== guildId() || !host.isConnected) return;
    cache.set(id, data);
    host.innerHTML = page(data);
    bind(id, host);
  } catch (err) {
    if (!active() || token !== generation || id !== guildId() || !host.isConnected) return;
    if (token === generation) { errorVisible = true; host.innerHTML = '<div class="dash-card music-voice-card"><h2>Could not load voice channels</h2><p>' + escapeHtml(err.message) + '</p><button class="dash-secondary-btn" data-music-voice-retry>Retry</button></div>'; }
    host.querySelector('[data-music-voice-retry]')?.addEventListener('click', () => render(true));
  } finally { loading = false; }
}

const playerCache = new Map();
async function loadPlayer(id, host, force = false) {
  const root = host.querySelector('[data-music-player]');
  if (!root) return;
  const message = root.querySelector('[data-player-message]');
  try {
    const data = demo() ? { current: { title: 'Demo track' }, status: 'idle', queue: [{ title: 'Example song' }], tracks: [{ id: 'demo-song', title: 'Example song' }] } :
      (!force && playerCache.has(id) ? playerCache.get(id) : (await request('/api/dashboard/servers/' + encodeURIComponent(id) + '/music/player')).music);
    if (!root.isConnected) return;
    playerCache.set(id, data);
    root.querySelector('[data-player-status]').textContent = data.status || 'idle';
    root.querySelector('[data-player-current]').textContent = data.current?.title || 'Nothing playing';
    const selector = root.querySelector('[data-player-track]');
    const previous = selector.value;
    selector.innerHTML = '<option value="">' + (data.tracks?.length ? 'Select a track' : 'No tracks available') + '</option>' + (data.tracks || []).map(track =>
      '<option value="' + escapeHtml(track.id) + '">' + escapeHtml(track.title) + '</option>').join('');
    if ([...selector.options].some(option => option.value === previous)) selector.value = previous;
    root.querySelector('[data-player-queue-list]').innerHTML = (data.queue || []).map(track => '<li>' + escapeHtml(track.title) + '</li>').join('') || '<li>Queue is empty</li>';
    if (!demo() && !data.tracks?.length) message.textContent = 'No tracks configured. Set MEOWZ_MUSIC_DIR on the bot Railway service and provide permitted audio files.';
  } catch (error) {
    if (root.isConnected) { message.textContent = error.message; root.querySelector('[data-player-track]').innerHTML = '<option value="">Catalog unavailable</option>'; }
  }
}
function bindPlayer(id, host) {
  const root = host.querySelector('[data-music-player]');
  if (!root) return;
  const path = '/api/dashboard/servers/' + encodeURIComponent(id) + '/music/player';
  const message = root.querySelector('[data-player-message]');
  root.querySelector('[data-player-refresh]')?.addEventListener('click', () => { playerCache.delete(id); loadPlayer(id, host, true); });
  async function mutate(url, body) {
    if (demo()) return;
    const buttons = [...root.querySelectorAll('button')];
    buttons.forEach(button => button.disabled = true);
    message.textContent = 'Updating player…';
    try {
      await request(url, { method: 'POST', body: JSON.stringify(body) });
      playerCache.delete(id);
      message.textContent = 'Player updated.';
      await loadPlayer(id, host, true);
    } catch (error) { message.textContent = error.message; }
    finally { buttons.forEach(button => button.disabled = demo()); }
  }
  root.querySelector('[data-player-queue]')?.addEventListener('click', () => {
    const trackId = root.querySelector('[data-player-track]').value;
    if (!trackId) { message.textContent = 'Choose a track first.'; return; }
    mutate(path + '/queue', { trackId });
  });
  root.querySelectorAll('[data-player-action]').forEach(button =>
    button.addEventListener('click', () => mutate(path + '/control', { action: button.dataset.playerAction })));
  void loadPlayer(id, host);
}
function bind(id, host) {
  bindPlayer(id, host);
  const select = host.querySelector('[data-music-voice-select]');
  const message = host.querySelector('[data-music-voice-message]');
  host.querySelector('[data-music-voice-refresh]')?.addEventListener('click', () => { cache.delete(id); render(true); });

  host.querySelector('[data-spotify-playlist-form]')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (demo()) return;
    const query = host.querySelector('[data-spotify-playlist-query]')?.value.trim() || '';
    if (query.length < 2) return;
    const results = host.querySelector('[data-spotify-playlists]');
    const details = host.querySelector('[data-spotify-playlist-tracks]');
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    results.textContent = 'Searching playlists…';
    details.textContent = '';
    try {
      const data = await request('/api/music/spotify/playlists/search?q=' + encodeURIComponent(query));
      if (!data.playlists?.length) { results.textContent = 'No public playlists found.'; return; }
      results.innerHTML = data.playlists.map(playlist => '<article class="music-spotify-track">' +
        (playlist.image ? '<img loading="lazy" alt="" src="' + escapeHtml(playlist.image) + '">' : '') +
        '<div><strong>' + escapeHtml(playlist.name) + '</strong><small>' + escapeHtml(playlist.owner) + ' · ' + escapeHtml(playlist.totalTracks) + ' tracks</small><small>' + escapeHtml(playlist.description) + '</small></div>' +
        '<button type="button" class="dash-secondary-btn" data-spotify-playlist-id="' + escapeHtml(playlist.id) + '">View tracks</button>' +
        (playlist.url ? '<a href="' + escapeHtml(playlist.url) + '" target="_blank" rel="noopener noreferrer">Open</a>' : '') + '</article>').join('');
    } catch (error) { results.textContent = error.message; }
    finally { button.disabled = false; }
  });
  host.querySelector('[data-spotify-playlists]')?.addEventListener('click', async event => {
    const button = event.target.closest('[data-spotify-playlist-id]');
    if (!button || demo()) return;
    const playlistId = button.dataset.spotifyPlaylistId;
    const details = host.querySelector('[data-spotify-playlist-tracks]');
    button.disabled = true;
    details.textContent = 'Loading playlist tracks…';
    try {
      const data = await request('/api/music/spotify/playlists/' + encodeURIComponent(playlistId) + '/tracks');
      details.innerHTML = '<h3>Playlist tracks</h3>' + (data.tracks?.length ? data.tracks.map(track =>
        '<article class="music-spotify-track">' +
        (track.image ? '<img loading="lazy" alt="" src="' + escapeHtml(track.image) + '">' : '') +
        '<div><strong>' + escapeHtml(track.title) + '</strong><small>' + escapeHtml(track.artists.join(', ')) + '</small></div>' +
        (track.url ? '<a href="' + escapeHtml(track.url) + '" target="_blank" rel="noopener noreferrer">Open</a>' : '') +
        '</article>').join('') : '<p>No accessible tracks in this playlist.</p>') +
        (data.total > data.tracks.length ? '<p>Showing the first ' + escapeHtml(data.tracks.length) + ' of ' + escapeHtml(data.total) + ' tracks.</p>' : '');
    } catch (error) { details.textContent = error.message; }
    finally { button.disabled = false; }
  });
  host.querySelector('[data-spotify-search-form]')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (demo()) return;
    const query = host.querySelector('[data-spotify-query]')?.value.trim() || '';
    if (query.length < 2) return;
    const results = host.querySelector('[data-spotify-results]');
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    results.textContent = 'Searching Spotify…';
    try {
      const data = await request('/api/music/spotify/search?q=' + encodeURIComponent(query));
      if (!data.tracks?.length) { results.textContent = 'No tracks found.'; return; }
      results.innerHTML = data.tracks.map(track => '<article class="music-spotify-track">' +
        (track.image ? '<img loading="lazy" alt="" src="' + escapeHtml(track.image) + '">' : '') +
        '<div><strong>' + escapeHtml(track.title) + '</strong><small>' + escapeHtml(track.artists.join(', ')) + ' · ' + escapeHtml(track.album) + '</small></div>' +
        (track.url ? '<a href="' + escapeHtml(track.url) + '" target="_blank" rel="noopener noreferrer">Open Spotify</a>' : '') + '</article>').join('');
    } catch (error) { results.textContent = error.message; }
    finally { button.disabled = false; }
  });

  async function action(kind) {
    if (demo()) return;
    const channelId = select.value;
    if (kind === 'join' && !channelId) { message.textContent = 'Select a voice channel first.'; return; }
    const buttons = [...host.querySelectorAll('button')];
    buttons.forEach(button => button.disabled = true);
    message.textContent = kind === 'join' ? 'Connecting Meowz…' : 'Disconnecting Meowz…';
    try {
      await request(endpoint(id) + '/' + kind, { method:'POST', body:JSON.stringify(kind === 'join' ? { channelId } : {}) });
      cache.delete(id);
      playerCache.delete(id);
      if (active() && id === guildId() && host.isConnected) await render(true);
    } catch (err) {
      message.textContent = err.message;
      buttons.forEach(button => button.disabled = false);
    }
  }
  host.querySelector('[data-music-voice-join]')?.addEventListener('click', () => action('join'));
  host.querySelector('[data-music-voice-leave]')?.addEventListener('click', () => action('leave'));
}
function navigate() {
  ensureNav();
  if (active()) {
    const host = document.querySelector('[data-server-tab-content]');
    if (host) host.dataset.activeSection = '';
    render();
  }
}
document.addEventListener('click', event => {
  const link = event.target.closest?.('[data-music-voice-tab]');
  if (!link || new URL(link.href).pathname !== location.pathname) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!active()) history.pushState(null, '', '#' + SECTION);
  navigate();
}, true);
window.addEventListener('hashchange', navigate);
window.addEventListener('popstate', navigate);
new MutationObserver(() => {
  ensureNav();
  if (active() && !loading && !errorVisible && !document.querySelector('[data-music-voice-page]') && !document.querySelector('.music-voice-loading')) render();
}).observe(document.documentElement, { childList:true, subtree:true });
navigate();
