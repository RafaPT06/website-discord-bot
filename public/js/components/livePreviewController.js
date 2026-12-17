import { escapeHtml, stableStringify } from '../utils.js';

function setPreviewState(host, phase, message, detail = '') {
  host.classList.toggle('is-loading', phase === 'loading');
  host.classList.toggle('is-error', phase === 'error');
  const box = host.querySelector('.dash-live-preview-state');
  if (box) box.innerHTML = `<strong>${escapeHtml(message)}</strong><span>${escapeHtml(detail)}</span>`;
}

/**
 * Each preview kind owns one current request and at most one displayed URL.
 * Cached blobs are independent of displayed URLs, so eviction cannot break an
 * already-visible image. New input invalidates older work before debouncing.
 */
export function createLivePreviewController({
  request, delay = 320, maxCache = 24,
  setTimer = setTimeout, clearTimer = clearTimeout,
  createUrl = blob => URL.createObjectURL(blob),
  revokeUrl = url => URL.revokeObjectURL(url),
}) {
  const active = new Map();
  const displayed = new Map();
  const cache = new Map();

  function stop(kind) {
    const entry = active.get(kind);
    active.delete(kind);
    if (!entry) return;
    if (entry.timer != null) clearTimer(entry.timer);
    entry.controller?.abort();
  }

  function releaseImage(kind) {
    const image = displayed.get(kind);
    if (!image) return;
    displayed.delete(kind);
    if (image.element.src === image.url) {
      image.element.removeAttribute('src');
      image.element.hidden = true;
    }
    revokeUrl(image.url);
  }

  function cancel(kind) {
    stop(kind);
    releaseImage(kind);
  }

  function cancelAll() {
    for (const kind of new Set([...active.keys(), ...displayed.keys()])) cancel(kind);
  }

  function current(entry) {
    return active.get(entry.kind) === entry && entry.host.isConnected && !entry.controller?.signal.aborted;
  }

  function show(entry, blob) {
    if (!current(entry)) return;
    const element = entry.host.querySelector('img');
    if (!element) return;
    const previous = displayed.get(entry.kind);
    // Returning to the currently displayed payload needs no replacement URL.
    if (previous?.key !== entry.key || previous.element !== element) {
      const url = createUrl(blob);
      releaseImage(entry.kind);
      element.src = url;
      element.hidden = false;
      displayed.set(entry.kind, { key: entry.key, url, element, host: entry.host });
    }
    entry.phase = 'ready';
    setPreviewState(entry.host, 'ready', 'Preview ready');
  }

  function cacheBlob(key, blob) {
    cache.delete(key);
    cache.set(key, blob);
    while (cache.size > maxCache) cache.delete(cache.keys().next().value);
  }

  async function run(entry) {
    entry.timer = null;
    if (!current(entry)) return;
    const controller = new AbortController();
    entry.controller = controller;
    entry.phase = 'loading';
    try {
      const blob = await request(entry.kind, entry.payload, { signal: controller.signal });
      // Some transports complete even after abort. Identity, not transport
      // cancellation alone, determines whether a result may update the UI.
      if (!current(entry)) return;
      cacheBlob(entry.key, blob);
      show(entry, blob);
    } catch (error) {
      if (!current(entry)) return;
      entry.phase = 'error';
      setPreviewState(entry.host, 'error', 'Preview unavailable', error?.message || 'The live preview could not be generated.');
    } finally {
      if (current(entry)) entry.controller = null;
    }
  }

  function schedule(host, kind, payload) {
    if (!host?.isConnected || !payload) { cancel(kind); return; }
    const key = `${kind}:${stableStringify(payload)}`;
    const previous = active.get(kind);
    if (previous?.host === host && previous.key === key && previous.phase !== 'error') return;

    stop(kind);
    if (displayed.get(kind)?.host !== host) releaseImage(kind);
    const entry = { host, kind, payload, key, phase: 'pending', timer: null, controller: null };
    active.set(kind, entry);
    const cached = cache.get(key);
    if (cached) {
      cacheBlob(key, cached);
      show(entry, cached);
      return;
    }
    setPreviewState(host, 'loading', 'Generating preview…', 'Updates live while you edit.');
    entry.timer = setTimer(() => run(entry), delay);
  }

  return { schedule, cancel, cancelAll };
}
