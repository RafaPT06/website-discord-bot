import { deleteLevelReward, getGuildRoles, getLevelRewards, invalidateLevelingResources, saveLevelReward } from '../api.js';
import { showStatusToast } from '../toast.js';
import { guildRoles } from './forms.js';
import { createGuildRole, deleteGuildRole } from './roleApi.js';
import { openDashboardDialog } from './dashboardDialog.js';
import { COLLAPSED_REWARD_LIMIT, linkedRewardLevels, renderLevelingRewards, suggestedRoleName } from './levelingRewards.js';

/** Load each resource independently so a temporary failure is not an empty list. */
export async function loadLevelingResources(guildId, previous = {}) {
  const results = await Promise.allSettled([getGuildRoles(guildId), getLevelRewards(guildId)]);
  const data = {};
  ['roles', 'rewards'].forEach((key, index) => {
    const result = results[index];
    const value = result.value;
    const valid = result.status === 'fulfilled' && !value?.fallback && value?.ok !== false && Array.isArray(value?.[key]);
    data[key] = valid ? value[key] : previous[key] || [];
    data[key + 'Error'] = valid ? '' : result.reason?.message || value?.error || `Could not load ${key}.`;
  });
  return data;
}

const pendingGuilds = new Set();

/** A single mounted controller owns each reward form, not the document. */
export function mountLevelingRoleManager(form, { guildId, initial, readOnly, onResourcesChanged }) {
  const holder = form.querySelector('[data-level-rewards]');
  if (!holder) return;
  let resources = initial;
  let expanded = false;
  const value = selector => holder.querySelector(selector)?.value || '';
  const selection = () => ({
    level: value('input[name="rewardLevel"]'),
    roleId: value('select[name="rewardRoleId"]'),
    newName: value('[data-new-role-name]'),
    expanded, readOnly,
  });
  const selectedRole = () => guildRoles(resources).find(role => role.id === selection().roleId);
  function paint(overrides = {}) {
    if (form.isConnected) holder.innerHTML = renderLevelingRewards(resources, { ...selection(), ...overrides });
  }
  function syncSelection() {
    const role = selectedRole();
    holder.querySelector('[data-selected-role-label]').textContent = role ? '@' + role.name : 'No role selected';
    holder.querySelector('[data-delete-selected-role]').disabled = readOnly || !role || pendingGuilds.has(guildId) || Boolean(resources.rolesError || resources.rewardsError);
  }
  async function refresh(overrides = {}) {
    invalidateLevelingResources(guildId);
    resources = await loadLevelingResources(guildId, resources);
    paint(overrides);
    // Always invalidate the original guild, including when a request finishes
    // after navigation. A newly mounted form must not keep an older snapshot.
    await onResourcesChanged(resources, form);
    return !resources.rolesError && !resources.rewardsError;
  }
  async function run(button, pendingLabel, task) {
    if (readOnly || !form.isConnected || pendingGuilds.has(guildId)) return;
    pendingGuilds.add(guildId);
    const original = button.textContent;
    const controls = [...holder.querySelectorAll('[data-add-level-reward], [data-remove-level-reward], [data-create-guild-role], [data-delete-selected-role], [data-retry-level-resources]')];
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    button.textContent = pendingLabel;
    try {
      await task();
    } finally {
      pendingGuilds.delete(guildId);
      controls.forEach((control, index) => { if (control.isConnected) control.disabled = disabled[index]; });
      if (button.isConnected) button.textContent = original;
      if (form.isConnected) syncSelection();
    }
  }
  function reportFailure(title, error) {
    showStatusToast('error', title, error.message || 'Try again in a few seconds.');
  }
  function reportSuccess(title, message, refreshed) {
    showStatusToast(refreshed ? 'success' : 'error', title, refreshed ? message : `${message} Some data could not be refreshed; use Retry.`);
  }
  function confirm(button, options, action) {
    openDashboardDialog({ ...options, onConfirm: async () => {
      if (!form.isConnected || pendingGuilds.has(guildId)) throw new Error('The reward editor has changed or is busy.');
      try {
        await run(button, options.pendingLabel, action);
      } catch (error) {
        reportFailure(options.failureTitle, error);
        throw error;
      }
    } });
  }
  holder.addEventListener('input', event => {
    if (event.target.name === 'rewardLevel') {
      holder.querySelector('[data-new-role-name]').placeholder = suggestedRoleName(event.target.value) || 'Level 60';
    }
  });
  holder.addEventListener('change', event => {
    if (event.target.name === 'rewardRoleId') syncSelection();
  });
  holder.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('[data-new-role-name]')) {
      event.preventDefault();
      holder.querySelector('[data-create-guild-role]').click();
    }
  });
  holder.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.matches('[data-toggle-level-rewards]')) {
      // Only expand/collapse the existing rows, keeping focus and selections.
      expanded = button.getAttribute('aria-expanded') !== 'true';
      const list = holder.querySelector('[data-level-reward-list]');
      list.classList.toggle('is-expanded', expanded);
      [...list.children].forEach((row, index) => { row.hidden = !expanded && index >= COLLAPSED_REWARD_LIMIT; });
      button.setAttribute('aria-expanded', String(expanded));
      button.textContent = expanded ? 'Show fewer rewards' : `Show all ${list.children.length} rewards`;
      return;
    }
    const actions = '[data-add-level-reward], [data-remove-level-reward], [data-create-guild-role], [data-delete-selected-role], [data-retry-level-resources]';
    if (!button.matches(actions)) return;
    event.preventDefault();
    if (readOnly || pendingGuilds.has(guildId)) return;

    if (button.matches('[data-retry-level-resources]')) {
      await run(button, 'Loading...', async () => {
        if (await refresh()) showStatusToast('success', 'Leveling data refreshed', 'Roles and rewards are up to date.');
        else showStatusToast('error', 'Leveling data unavailable', 'Could not refresh all roles and rewards.');
      });
    } else if (button.matches('[data-add-level-reward]')) {
      const level = Number(selection().level);
      const role = selectedRole();
      if (!Number.isInteger(level) || level < 1 || level > 1000) return showStatusToast('error', 'Invalid reward level', 'Use a whole number between 1 and 1000.');
      if (!role || !/^\d{15,25}$/.test(role.id)) return showStatusToast('error', 'Missing reward role', 'Choose an editable Discord role.');
      try {
        await run(button, 'Saving...', async () => {
          await saveLevelReward(guildId, level, role.id);
          resources = { ...resources, rewards: [...resources.rewards.filter(reward => Number(reward.level) !== level), { level, roleId: role.id, roleName: role.name }] };
          reportSuccess('Reward role saved', `Level ${level} now uses @${role.name}.`, await refresh());
        });
      } catch (error) { reportFailure('Reward save failed', error); }
    } else if (button.matches('[data-create-guild-role]')) {
      const input = holder.querySelector('[data-new-role-name]');
      const name = String(input.value || suggestedRoleName(selection().level)).replace(/\s{2,}/g, ' ').trim();
      if (!name || name.length > 100) {
        showStatusToast('error', 'Invalid role name', 'Use a role name between 1 and 100 characters.');
        input.focus();
        return;
      }
      input.disabled = true;
      try {
        await run(button, 'Creating...', async () => {
          const data = await createGuildRole(guildId, name);
          resources = { ...resources, roles: [...resources.roles.filter(role => String(role.id) !== String(data.role.id)), data.role] };
          const refreshed = await refresh({ roleId: String(data.role.id), newName: '' });
          reportSuccess(data.created ? 'Discord role created' : 'Existing role selected', data.message || `@${data.role.name || name} is ready to use as a reward.`, refreshed);
        });
      } catch (error) { reportFailure('Role creation failed', error); }
      finally { if (input.isConnected) input.disabled = false; }
    } else if (button.matches('[data-remove-level-reward]')) {
      const level = Number(button.dataset.removeLevelReward);
      const reward = resources.rewards.find(item => Number(item.level) === level);
      if (!reward || !Number.isInteger(level)) return;
      const name = reward.roleName || reward.role || reward.roleId || 'the selected role';
      confirm(button, {
        label: 'Level reward', title: `Remove the Level ${level} reward?`,
        description: `Members will no longer receive @${name} when they reach Level ${level}.`,
        impact: 'The Discord role itself will remain in the server.',
        confirmLabel: 'Remove reward', pendingLabel: 'Removing reward...', failureTitle: 'Reward removal failed',
      }, async () => {
        await deleteLevelReward(guildId, level);
        resources = { ...resources, rewards: resources.rewards.filter(item => Number(item.level) !== level) };
        reportSuccess('Reward removed', `The Level ${level} reward mapping was removed.`, await refresh());
      });
    } else if (button.matches('[data-delete-selected-role]')) {
      const role = selectedRole();
      if (!role) return;
      const levels = linkedRewardLevels(resources.rewards, role.id);
      confirm(button, {
        label: 'Discord role', title: `Delete @${role.name}?`,
        description: 'This permanently deletes the role from Discord and cannot be undone.',
        impact: levels.length ? `Also removes ${levels.length} linked reward mapping${levels.length === 1 ? '' : 's'}: ${levels.map(level => `Level ${level}`).join(', ')}.` : 'No configured level rewards currently use this role.',
        confirmText: role.name, confirmLabel: 'Delete role', pendingLabel: 'Deleting role...', failureTitle: 'Role deletion failed',
      }, async () => {
        const data = await deleteGuildRole(guildId, role.id, role.name);
        const removed = Array.isArray(data.removedRewardLevels) ? data.removedRewardLevels.map(Number) : levels;
        resources = { ...resources, roles: resources.roles.filter(item => String(item.id) !== role.id), rewards: resources.rewards.filter(item => !removed.includes(Number(item.level))) };
        const refreshed = await refresh({ roleId: '' });
        if (data.ok === false) showStatusToast('error', 'Role deleted with warning', data.message || `Deleted @${role.name} with a warning.`);
        else reportSuccess('Discord role deleted', data.message || `Deleted @${role.name}.`, refreshed);
      });
    }
  });
}
