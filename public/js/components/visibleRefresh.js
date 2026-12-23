/** Refresh public live information only while visible, with one request at a time. */
export function startVisibleRefresh(task, intervalMs, {
  doc = document,
  now = () => Date.now(),
  schedule = (fn, ms) => setInterval(fn, ms),
  cancel = timer => clearInterval(timer),
} = {}) {
  let lastStarted = null;
  let running = false;
  let stopped = false;

  async function refresh() {
    if (stopped || running || doc.visibilityState === 'hidden') return;
    const time = now();
    if (lastStarted !== null && time >= lastStarted && time - lastStarted < intervalMs) return;
    lastStarted = time;
    running = true;
    try {
      await task();
    } finally {
      running = false;
    }
  }

  // Existing callers render their own error states; keep retries alive if an
  // unexpected error escapes, and surface it to the browser console.
  const tick = () => { void refresh().catch(error => console.error('Meowz refresh failed:', error)); };
  const timer = schedule(tick, intervalMs);
  doc.addEventListener('visibilitychange', tick);
  tick();

  return () => {
    stopped = true;
    cancel(timer);
    doc.removeEventListener('visibilitychange', tick);
  };
}
