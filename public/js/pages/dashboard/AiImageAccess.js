import { editorPair } from '../../components/dashboardCards.js';
import { renderAccessCard } from '../../components/accessList.js';

export function renderAiPage(server, { simulationPanel }) {
  return `<section class="dash-feature-editor" data-ai-page>
    ${editorPair(renderAccessCard('ai', { title: 'AI image access', description: `Control who can use the image editing command in ${server.name}.` }), simulationPanel('Test your access', 'Ask the bot whether your current Discord account can use AI image editing in this server.', [{ event: 'image-access', label: 'Test AI Access', primary: true }]))}
  </section>`;
}
