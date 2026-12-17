import { escapeHtml } from '../utils.js';
import { guildRoles, numberField, roleSelectField } from './forms.js';
import { emptyState } from './feedback.js';

export const COLLAPSED_REWARD_LIMIT = 4;
export const suggestedRoleName = level => Number.isInteger(Number(level)) && Number(level) > 0 ? `Level ${Number(level)}` : '';

export function linkedRewardLevels(rewards, roleId) {
  return rewards.filter(reward => String(reward.roleId) === String(roleId))
    .map(reward => Number(reward.level)).filter(Number.isInteger).sort((a, b) => a - b);
}

export function renderLevelingRewards({ roles = [], rewards = [], rolesError = '', rewardsError = '' }, {
  readOnly = false, level = 5, roleId = '', newName = '', expanded = false,
} = {}) {
  const editable = guildRoles({ roles });
  const selected = editable.find(role => role.id === String(roleId));
  const sorted = [...rewards].sort((a, b) => Number(a.level) - Number(b.level));
  const showAll = expanded && sorted.length > COLLAPSED_REWARD_LIMIT;
  const messages = [rolesError, rewardsError].filter(Boolean).join(' ');
  const unavailable = Boolean(rolesError || rewardsError);
  const rows = sorted.map((reward, index) => {
    const name = reward.roleName || reward.role || reward.roleId || 'Unknown role';
    return `<div class="dash-role-row" ${!showAll && index >= COLLAPSED_REWARD_LIMIT ? 'hidden' : ''}><span>Level ${escapeHtml(reward.level)}</span><strong>@${escapeHtml(name)}</strong><button type="button" class="dash-reward-remove-btn" data-remove-level-reward="${escapeHtml(reward.level)}" ${readOnly || rewardsError ? 'disabled' : ''}>Remove</button></div>`;
  }).join('');
  return `<div class="dash-role-table-head"><h2>Reward roles</h2><span class="dash-level-reward-count" data-level-reward-count>${rewardsError ? 'Unavailable' : `${sorted.length} configured`}</span></div>
    <div class="dash-inline-form dash-reward-editor">${numberField('rewardLevel', 'Reward level', level, 1)}${roleSelectField({ roles }, 'rewardRoleId', 'Reward role', roleId)}<button type="button" class="dash-save-btn" data-add-level-reward ${readOnly || unavailable || !editable.length ? 'disabled' : ''}>Save reward</button></div>
    <div class="dash-role-create-panel" data-level-role-creator>
      <div class="dash-role-create-copy"><strong>Create a Discord role</strong><span>Create the role here, then it will be selected automatically for the reward above.</span></div>
      <div class="dash-role-create-controls"><label class="dash-field"><span>Role name</span><input type="text" maxlength="100" placeholder="${escapeHtml(suggestedRoleName(level) || 'Level 60')}" value="${escapeHtml(newName)}" data-new-role-name ${readOnly || rolesError ? 'disabled' : ''} /></label><button type="button" class="dash-secondary-btn" data-create-guild-role ${readOnly || rolesError ? 'disabled' : ''}>Create &amp; select</button></div>
      <small>${readOnly ? 'Role creation is disabled in the read-only demo.' : 'Meowz needs Manage Roles permission and must be above the new role.'}</small>
      <div class="dash-role-delete-panel" data-role-delete-panel><div><small>Selected reward role</small><strong data-selected-role-label>${selected ? '@' + escapeHtml(selected.name) : 'No role selected'}</strong></div><button type="button" class="dash-role-delete-btn" data-delete-selected-role ${readOnly || unavailable || !selected ? 'disabled' : ''}>Delete role</button></div>
    </div>
    ${sorted.length ? `<div class="dash-level-reward-list${showAll ? ' is-expanded' : ''}" data-level-reward-list>${rows}</div>` : rewardsError ? '' : emptyState('No reward roles configured.', 'Choose a level and an editable Discord role to add a reward.')}
    ${sorted.length > COLLAPSED_REWARD_LIMIT ? `<button type="button" class="dash-secondary-btn dash-level-reward-toggle" data-toggle-level-rewards aria-expanded="${showAll}">${showAll ? 'Show fewer rewards' : `Show all ${sorted.length} rewards`}</button>` : ''}
    ${messages ? `<div class="dash-note dash-note-warning" data-level-resource-state><strong>Leveling data unavailable</strong><span>${escapeHtml(messages)}</span><button type="button" class="dash-secondary-btn" data-retry-level-resources>Retry</button></div>` : ''}`;
}
