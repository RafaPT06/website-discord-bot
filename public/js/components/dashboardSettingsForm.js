import { getFormValues, payloadForSection } from './dashboardSettings.js';
import { welcomeChannelPermissions, updateChannelOptionPermissions } from './channelPermissions.js';
import { updateStatusBadge } from './dashboardCards.js';

export function syncSettingsFormStatus(form, section) {
  if (!form) return;
  const names = section === 'welcome' ? ['welcomeEnabled', 'goodbyeEnabled'] : ['enabled'];
  for (const name of names) {
    const input = form.querySelector(`input[name="${name}"]`);
    const status = input?.closest('.dash-card')?.querySelector('.dash-card-head .status');
    if (input) updateStatusBadge(status, input.checked);
  }
}

const mounted = new WeakSet();

/** The four core forms share one draft/submit and text-variable lifecycle. */
export function mountDashboardSettingsForm(form, {
  section, onDraft, onPreview = () => {}, onSubmit, notify, mountExtra = () => {},
}) {
  if (!form || mounted.has(form)) return;
  mounted.add(form);
  function refresh() {
    for (const textarea of form.querySelectorAll('textarea[maxlength]')) {
      const counter = form.querySelector(`[data-count-for="${CSS.escape(textarea.name)}"]`);
      if (counter) counter.textContent = textarea.value.length;
    }
    const values = getFormValues(form);
    if (section === 'welcome') {
      for (const kind of ['welcome', 'goodbye']) {
        const channel = form.elements.namedItem(kind + 'ChannelId');
        const style = form.elements.namedItem(kind + 'Style');
        const permissions = welcomeChannelPermissions(style?.value);
        const field = channel?.closest('[data-channel-picker]');
        if (field?.dataset.channelPermissions) field.dataset.channelPermissions = permissions.join(',');
        if (channel?.tagName === 'SELECT') updateChannelOptionPermissions(channel, permissions);
      }
    }
    onDraft(payloadForSection(section, values));
    syncSettingsFormStatus(form, section);
    onPreview(values, form);
  }

  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  form.addEventListener('click', event => {
    const button = event.target.closest?.('[data-insert-variable]');
    if (!button || !form.contains(button) || button.disabled) return;
    const target = button.dataset.insertTarget || 'welcomeMessage';
    const textarea = form.querySelector(`textarea[name="${CSS.escape(target)}"]`);
    if (!textarea || textarea.disabled || textarea.readOnly) return;
    const value = button.dataset.insertVariable || '';
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    if (textarea.maxLength >= 0 && textarea.value.length - (end - start) + value.length > textarea.maxLength) {
      notify('info', 'Message limit reached', 'Remove some text before inserting this variable.');
      return;
    }
    textarea.value = textarea.value.slice(0, start) + value + textarea.value.slice(end);
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = start + value.length;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    await onSubmit();
  });
  syncSettingsFormStatus(form, section);
  mountExtra();
  refresh();
}
