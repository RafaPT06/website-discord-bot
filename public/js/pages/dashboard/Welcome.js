import { cardHeader, editorPair, statusBadge } from '../../components/dashboardCards.js';
import { welcomeChannelPermissions } from '../../components/channelPermissions.js';
import { escapeHtml } from '../../utils.js';
import { switchField, switchGroup, channelSelectField, variableButtons, textareaField, saveBtn } from '../../components/forms.js';

function messageSettings(server, settings, kind) {
  const joining = kind === 'welcome';
  const label = joining ? 'Welcome' : 'Goodbye';
  const style = settings[`${kind}Style`];
  return `<article class="dash-card dash-form-card" data-message-editor="${kind}">
    ${cardHeader('', `${label} messages`, joining ? 'Send a message when a member joins.' : 'Send a message when a member leaves.', statusBadge(settings[`${kind}Enabled`]))}
    ${switchField(`${kind}Enabled`, settings[`${kind}Enabled`], `Enable ${kind} messages`, joining ? 'Notify the selected channel about new members.' : 'Notify the selected channel about departing members.')}
    <hr/>
    ${channelSelectField(server, `${kind}ChannelId`, `${label} Channel`, settings[`${kind}ChannelId`], joining ? 'welcome' : 'bye', welcomeChannelPermissions(style))}
    <label class="dash-field"><span>${label} Style</span><select name="${kind}Style">${(joining ? ['Custom Card (Modern)', 'Text only'] : ['Text only', 'Custom Card (Modern)']).map(option => `<option ${style === option ? 'selected' : ''}>${option}</option>`).join('')}</select></label>
    ${variableButtons(`${kind}Message`)}
    ${textareaField(`${kind}Message`, `${label} Message`, settings[`${kind}Message`], 200)}
    ${joining ? switchGroup('Card options', [switchField('showMember', settings.showMember, 'Show member number on the card', 'Display the member position in the server.'), switchField('showAvatar', settings.showAvatar, 'Show avatar on the card', 'Display the member avatar on the profile card.')]) : ''}
  </article>`;
}

/** One form and one draft, with the corresponding preview beside each editor. */
export function renderWelcomePage(server, s, { welcomePreview, simulationPanel }) {
  return `<form class="dash-feature-editor" data-settings-form="welcome" data-guild-id="${escapeHtml(server.id)}">
    ${editorPair(messageSettings(server, s, 'welcome'), welcomePreview(server, s, 'welcome'))}
    ${editorPair(messageSettings(server, s, 'goodbye'), welcomePreview(server, s, 'goodbye'))}
    ${simulationPanel('Send test events', 'Send safe welcome and goodbye simulations to the saved Discord channels.', [{ event: 'welcome', label: 'Simulate Join', primary: true }, { event: 'goodbye', label: 'Simulate Leave' }])}
    ${saveBtn()}
  </form>`;
}
