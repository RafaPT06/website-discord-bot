import { cardHeader, headingCopy } from '../../components/dashboardCards.js';
import { escapeHtml as esc } from '../../utils.js';

const disabled = value => value ? ' disabled' : '';
const rows = value => Array.isArray(value) ? value.filter(Boolean) : [];

export function renderVoiceOptions(channels, selected) {
  return '<option value="">Select a voice channel</option>' + rows(channels).map(channel =>
    `<option value="${esc(channel.id)}"${String(channel.id) === String(selected ?? '') ? ' selected' : ''}${disabled(!channel.joinable || channel.full)}>${esc(channel.name)}${channel.full ? ' (Full)' : !channel.joinable ? ' (Unavailable)' : ''}</option>`
  ).join('');
}

export function renderPlayerOptions(tracks) {
  const available = rows(tracks);
  return `<option value="">${available.length ? 'Select a track' : 'No tracks available'}</option>` + available.map(track =>
    `<option value="${esc(track.id)}">${esc(track.title)}</option>`
  ).join('');
}

export function renderPlayerQueue(queue) {
  return rows(queue).map(track => `<li>${esc(track.title)}</li>`).join('') || '<li>Queue is empty</li>';
}

function playerCard(demo) {
  const locked = disabled(demo);
  const controls = [['pause', 'Pause'], ['resume', 'Resume'], ['skip', 'Skip'], ['stop', 'Stop']];
  return `<article class="dash-card music-voice-card music-player-card" data-music-player>
    ${cardHeader('', 'Music player', '', '<span class="music-voice-status" data-player-status>Idle</span>')}
    <div class="music-player-now"><span class="music-player-cover">♫</span><div><small>NOW PLAYING</small><strong data-player-current>Nothing playing</strong></div></div>
    <label for="music-player-track">Available tracks</label><select id="music-player-track" data-player-track><option value="">Loading music catalog…</option></select>
    <div class="music-voice-actions"><button type="button" class="dash-primary-btn" data-player-queue${locked}>Add to queue</button><button type="button" class="dash-secondary-btn" data-player-refresh>Refresh</button></div>
    <div class="music-voice-actions">${controls.map(([action, label]) => `<button type="button" class="dash-secondary-btn" data-player-action="${action}"${locked}>${label}</button>`).join('')}</div>
    <div class="music-player-queue"><h3>Up next</h3><ol data-player-queue-list></ol></div>
    <p class="music-voice-message" data-player-message role="status">${demo ? 'Demo player is read-only.' : 'Only tracks configured on the bot are playable.'}</p>
  </article>`;
}

function voiceCard(data, demo) {
  const connected = Boolean(data.voice?.connected);
  return `<article class="dash-card music-voice-card" data-music-voice-connection>
    ${cardHeader('', 'Voice connection', '', `<span class="music-voice-status">${connected ? 'Connected' : 'Disconnected'}</span>`)}
    <label for="music-voice-channel">Voice channel</label><select id="music-voice-channel" data-music-voice-select>${renderVoiceOptions(data.channels, data.voice?.channelId)}</select>
    <div class="music-voice-actions">
      <button type="button" class="dash-primary-btn" data-music-voice-join${disabled(demo)}>Join channel</button>
      <button type="button" class="dash-secondary-btn" data-music-voice-leave${disabled(demo || !connected)}>Disconnect</button>
      <button type="button" class="dash-secondary-btn" data-music-voice-refresh>Refresh</button>
    </div>
    <p class="music-voice-message" data-music-voice-message role="status">${demo ? 'Demo mode is read-only. These are sample voice channels.' : 'Meowz needs View Channel and Connect permissions.'}</p>
  </article>`;
}

function spotifySearchForm(kind, demo) {
  const playlist = kind === 'playlist';
  const formHook = playlist ? 'playlist-form' : 'search-form';
  const queryHook = playlist ? 'playlist-query' : 'query';
  const inputId = 'music-spotify-' + queryHook;
  return `<form data-spotify-${formHook} class="music-spotify-search">
    <label for="${inputId}">${playlist ? 'Search public playlists' : 'Search tracks'}</label>
    <div class="music-spotify-search-row"><input id="${inputId}" data-spotify-${queryHook} type="search" minlength="2" maxlength="100" placeholder="${playlist ? 'Playlist name or genre' : 'Artist or track name'}" required${disabled(demo)}><button type="submit" class="dash-secondary-btn"${disabled(demo)}>${playlist ? 'Find playlists' : 'Search'}</button></div>
  </form>`;
}

function spotifyCard(demo) {
  return `<article class="dash-card music-voice-card">
    ${cardHeader('', 'Spotify catalog', 'Find tracks and open them in Spotify. Personal playlists and account linking are planned next.')}
    ${spotifySearchForm('track', demo)}
    <div class="music-spotify-results" data-spotify-results role="status">${demo ? 'Demo mode is read-only.' : 'Search Spotify tracks to see titles, artists and albums.'}</div>
    ${spotifySearchForm('playlist', demo)}
    <div class="music-spotify-results" data-spotify-playlists role="status">${demo ? 'Sample mode — searching is disabled.' : 'Search public Spotify playlists.'}</div>
    <div class="music-spotify-results" data-spotify-playlist-tracks role="status"></div>
    <div class="music-voice-spotify-note">Spotify tracks open in Spotify. Meowz cannot stream Spotify audio into Discord voice.</div>
  </article>`;
}

/** Keep the view independent of the active route, network and event handlers. */
export function renderMusicVoicePage(data = {}, { demo = false } = {}) {
  return `<section class="music-voice-page" data-music-voice-page>
    <header class="music-voice-header dash-heading-copy dash-heading-feature">${headingCopy('Server Utilities', 'Music & Voice', 'Connect Meowz to a voice channel without joining it yourself.', { feature: true })}</header>
    <div class="music-voice-grid">${playerCard(demo)}${voiceCard(data, demo)}${spotifyCard(demo)}</div>
  </section>`;
}

export function renderMusicVoiceError(error) {
  return `<article class="dash-card music-voice-card">${cardHeader('', 'Could not load voice channels', error?.message || 'Try again later.')}<button type="button" class="dash-secondary-btn" data-music-voice-retry>Retry</button></article>`;
}

function httpsUrl(value, kind) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    if (kind && (url.hostname !== 'open.spotify.com' || !url.pathname.startsWith('/' + kind + '/'))) return '';
    return url.href;
  } catch { return ''; }
}

/** All Spotify results share one row; each caller supplies its metadata and action. */
function catalogRow({ title, metadata = [], image, url, kind, linkLabel, action = '' }) {
  const safeImage = httpsUrl(image);
  const safeLink = httpsUrl(url, kind);
  return `<article class="music-spotify-track">${safeImage ? `<img loading="lazy" alt="" src="${esc(safeImage)}">` : ''}
    <div><strong>${esc(title)}</strong>${metadata.filter(Boolean).map(line => `<small>${esc(line)}</small>`).join('')}</div>
    ${action}${safeLink ? `<a href="${esc(safeLink)}" target="_blank" rel="noopener noreferrer">${esc(linkLabel)}</a>` : ''}
  </article>`;
}

const artistsOf = track => rows(track.artists).join(', ');
function trackRow(track, playlist = false) {
  return catalogRow({
    title: track.title, metadata: [[artistsOf(track), playlist ? '' : track.album].filter(Boolean).join(' · ')],
    image: track.image, url: track.url, kind: 'track', linkLabel: playlist ? 'Open' : 'Open Spotify',
  });
}

export function renderSpotifyTracks(tracks) {
  return rows(tracks).map(track => trackRow(track)).join('') || 'No tracks found.';
}

export function renderSpotifyPlaylists(playlists) {
  return rows(playlists).map(playlist => catalogRow({
    title: playlist.name, metadata: [`${playlist.owner || ''} · ${playlist.totalTracks ?? 0} tracks`, playlist.description],
    image: playlist.image, url: playlist.url, kind: 'playlist', linkLabel: 'Open',
    action: `<button type="button" class="dash-secondary-btn" data-spotify-playlist-id="${esc(playlist.id)}">View tracks</button>`,
  })).join('') || 'No public playlists found.';
}

export function renderSpotifyPlaylistTracks(data = {}) {
  const tracks = rows(data.tracks);
  return '<h3>Playlist tracks</h3>' + (tracks.length ? tracks.map(track => trackRow(track, true)).join('') : '<p>No accessible tracks in this playlist.</p>')
    + (Number(data.total) > tracks.length ? `<p>Showing the first ${tracks.length} of ${esc(data.total)} tracks.</p>` : '');
}
