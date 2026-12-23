const BUTTON = '[data-simulation-event]';

function showResult(panel, success, message) {
  const result = panel?.querySelector('[data-simulation-result]');
  if (!result) return;
  result.hidden = false;
  result.className = 'dash-simulation-result ' + (success ? 'is-success' : 'is-error');
  result.textContent = message;
}

/**
 * The simulation action is coupled to the real save result, not a save bar's
 * DOM presence. Retain the source host and render identity across async work.
 */
export function createDashboardSimulationControls({
  isDemo, getDraftStatus, save, simulate, isActiveTarget, notify,
}) {
  const mounts = new WeakMap();
  const runningPanels = new WeakSet();

  function sync(host, guildId) {
    if (!host) return;
    const pending = !isDemo() && getDraftStatus(guildId).pending;
    for (const button of host.querySelectorAll(BUTTON)) {
      if (!button.dataset.baseSimulationLabel) {
        button.dataset.baseSimulationLabel = button.textContent.trim() || 'Run Simulation';
      }
      if (button.disabled || runningPanels.has(button.closest('[data-simulation-panel]'))) continue;
      const base = button.dataset.baseSimulationLabel;
      const label = pending ? 'Save & ' + base : base;
      if (button.textContent !== label) button.textContent = label;
    }
  }

  async function activate(host, guildId, button) {
    const panel = button?.closest('[data-simulation-panel]');
    if (!panel || !host.contains(button) || !host.contains(panel) || button.disabled || runningPanels.has(panel)) return;
    const renderId = host.dataset.serverRender;
    const section = host.dataset.activeSection;
    const current = () => host.isConnected && button.isConnected && host.contains(button) &&
      host.dataset.serverRender === renderId && host.dataset.activeSection === section &&
      isActiveTarget(guildId, section);
    if (!current()) return;
    if (isDemo()) {
      notify('info', 'Demo mode is read-only', 'Real changes are disabled in preview mode.');
      return;
    }
    const before = getDraftStatus(guildId);
    if (before.busy) {
      notify('info', 'Another action is running', 'Wait for it to finish before running this simulation.');
      return;
    }

    // Only the active panel is locked; preserve pre-existing disabled states.
    sync(host, guildId);
    const buttons = [...panel.querySelectorAll(BUTTON)].map(item => [item, item.disabled]);
    runningPanels.add(panel);
    for (const [item] of buttons) item.disabled = true;
    const eventName = button.dataset.simulationEvent;
    try {
      if (before.pending) {
        button.textContent = 'Saving settings…';
        const outcome = await save(guildId);
        if (!current()) return;
        const after = getDraftStatus(guildId);
        if (!outcome?.ok) {
          showResult(panel, false, 'Settings could not be saved. Fix the save error before running this simulation.');
          return;
        }
        // Newer edits can be made while the submitted snapshot saves. Do not
        // run against stale saved configuration or a separate active save.
        if (outcome.pending || after.pending || after.busy) {
          showResult(panel, false, 'Newer changes remain unsaved. Save them before running this simulation.');
          return;
        }
      }
      if (!current()) return;
      button.textContent = 'Running...';
      const data = await simulate(guildId, eventName);
      if (!current()) return;
      if (data?.ok === false) throw new Error(data.error || 'Simulation failed.');
      const message = data?.message || 'Simulation completed.';
      showResult(panel, true, message);
      notify('success', 'Simulation completed', data?.message || 'The bot completed the test.');
    } catch (error) {
      if (!current()) return;
      const message = error?.message || 'Could not run the test event.';
      showResult(panel, false, message);
      notify('error', 'Simulation failed', message);
    } finally {
      runningPanels.delete(panel);
      for (const [item, disabled] of buttons) item.disabled = disabled;
      if (current()) sync(host, guildId);
    }
  }

  function mount(host, guildId) {
    if (!host) return;
    let entry = mounts.get(host);
    if (!entry) {
      entry = { guildId };
      mounts.set(host, entry);
      host.addEventListener('click', event => {
        const button = event.target.closest?.(BUTTON);
        if (button && host.contains(button)) void activate(host, entry.guildId, button);
      });
    } else entry.guildId = guildId;
    sync(host, guildId);
  }
  return { mount, sync };
}
