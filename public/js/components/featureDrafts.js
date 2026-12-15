// Feature tabs retain their own normalized data and API endpoints, while the
// dashboard is the single owner of the save/discard workflow.
export function createFeatureDraftRegistry() {
  const handlers = new Map();
  const listeners = new Set();
  const busyGuilds = new Set();
  return {
    register(section, handler) {
      handlers.set(section, { section, ...handler });
    },
    has(section) { return handlers.has(section); },
    dirty(guildId) {
      return [...handlers.values()].filter(handler => handler.store.get(guildId)?.dirty);
    },
    capture(guildId) {
      return [...handlers.values()].filter(handler => handler.store.get(guildId)?.dirty)
        .map(handler => ({ ...handler, submitted: handler.store.snapshot(guildId) }));
    },
    async saveBatch(guildId, batch) {
      const failures = [];
      for (const feature of batch) {
        try {
          if (!await feature.save(guildId, feature.submitted)) throw new Error('Feature settings could not be saved.');
        } catch (error) {
          failures.push({ label: feature.label, error });
        }
      }
      return failures;
    },
    begin(guildId) {
      if (busyGuilds.has(guildId)) return false;
      busyGuilds.add(guildId);
      return true;
    },
    isBusy(guildId) { return busyGuilds.has(guildId); },
    end(guildId) { busyGuilds.delete(guildId); },
    changed(guildId) {
      for (const listener of listeners) listener(guildId);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const featureDrafts = createFeatureDraftRegistry();

export function createFeatureDraftStore({ normalize, editable = normalize, onChange = () => {} }) {
  const drafts = new Map();
  function same(a, b) {
    const left = editable(a);
    const right = editable(b);
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && Object.is(left[key], right[key]));
  }
  function ensure(guildId, original) {
    if (!drafts.has(guildId)) {
      const base = normalize(original);
      drafts.set(guildId, { original: { ...base }, current: { ...base }, dirty: false });
    }
    return drafts.get(guildId);
  }
  function update(guildId, values) {
    const state = ensure(guildId, values);
    state.current = { ...state.current, ...editable(values) };
    state.dirty = !same(state.original, state.current);
    onChange(guildId);
    return state;
  }
  function commit(guildId, saved, submitted) {
    const state = ensure(guildId, saved);
    const latest = state.current;
    const newerEdits = submitted != null && !same(latest, submitted);
    state.original = { ...normalize(saved) };
    state.current = newerEdits ? { ...state.original, ...editable(latest) } : { ...state.original };
    state.dirty = !same(state.original, state.current);
    onChange(guildId);
    return state;
  }
  function discard(guildId) {
    const state = drafts.get(guildId);
    if (!state?.dirty) return false;
    state.current = { ...state.original };
    state.dirty = false;
    onChange(guildId);
    return true;
  }
  return {
    get: guildId => drafts.get(guildId),
    snapshot: guildId => {
      const state = drafts.get(guildId);
      return state ? { ...state.current } : null;
    },
    ensure, update, commit, discard,
  };
}
