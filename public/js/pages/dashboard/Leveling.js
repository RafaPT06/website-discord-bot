import { cardHeader, editorPair, statusBadge } from '../../components/dashboardCards.js';
import { escapeHtml, formatNumber } from '../../utils.js';
import { switchField, numberField, channelSelectField, roleSelectField, saveBtn } from '../../components/forms.js';
import { emptyState } from '../../components/feedback.js';

/** Render leveling settings and rewards without owning API or draft state. */
export function renderLevelingPage(server, s, rewards, firstRole, previewStats, { livePreviewShell, simulationPanel }) {
  const settings = `<article class="dash-card dash-form-card">
    ${cardHeader('', 'Leveling settings', 'Configure how members earn XP and receive level-up messages.', statusBadge(s.enabled))}
    ${switchField('enabled', s.enabled, 'Enable leveling', 'Members earn XP when they chat.')}
    <hr/>
    <div class="dash-editor-fields">
      ${numberField('xpPerMessage', 'XP per message', s.xpPerMessage ?? s.xp, 1)}
      ${numberField('cooldownSeconds', 'Cooldown seconds', s.cooldownSeconds ?? s.cooldown, 5)}
    </div>
    ${channelSelectField(server, 'channelId', 'Level-up channel', s.channelId ?? s.channel, 'level-up')}
    ${switchField('stackRoles', s.stackRoles !== false, 'Keep previous level roles', 'Do not remove older rewards when members level up.')}
    ${saveBtn()}
  </article>`;
  const preview = `<article class="dash-card dash-editor-preview" data-level-preview-card>
    ${cardHeader('', 'Level-up preview', 'See the card using your current unsaved settings.')}
    ${livePreviewShell('level-up', 'Level up card preview')}
    <div class="dash-level-meta" data-level-preview-meta><strong>Level ${formatNumber(previewStats.level)} → ${formatNumber(previewStats.nextLevel)}</strong><span>${formatNumber(previewStats.currentXp)} / ${formatNumber(previewStats.requiredXp)} XP · ${previewStats.progress}% progress</span></div>
  </article>`;
  const rewardSettings = `<article class="dash-card dash-reward-card">
    <div class="dash-role-table" data-level-rewards>
      <div class="dash-role-table-head"><h2>Reward roles</h2></div>
      <div class="dash-inline-form dash-reward-editor">${numberField('rewardLevel', 'Reward level', 5, 1)}${roleSelectField(server, 'rewardRoleId', 'Reward role', firstRole)}<button type="button" class="dash-save-btn" data-add-level-reward>Add Role</button></div>
      ${rewards.length ? rewards.map(r => `<div class="dash-role-row"><span>Level ${escapeHtml(r.level)}</span><strong>@${escapeHtml(r.roleName || r.role || r.roleId)}</strong><button type="button" data-remove-level-reward="${escapeHtml(r.level)}">Remove</button></div>`).join('') : emptyState('No reward roles configured.', 'Choose a level and an editable Discord role to add a reward.')}
    </div>
    <small class="preview-note">Reward roles are saved separately from leveling settings.</small>
  </article>`;
  return `<form class="dash-feature-editor" data-settings-form="leveling" data-guild-id="${escapeHtml(server.id)}">
    ${editorPair(settings, preview)}
    ${editorPair(rewardSettings, simulationPanel('Simulate level-up', 'Send a level-up card without changing XP or granting reward roles.', [{ event: 'level-up', label: 'Simulate Level Up', primary: true }]))}
  </form>`;
}
