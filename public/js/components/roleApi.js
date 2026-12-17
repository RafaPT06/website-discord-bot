import { fetchJson } from '../api.js';
import { isDemoRoute } from '../demoData.js';

export async function createGuildRole(guildId, name) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real Discord roles cannot be created.');
  const data = await fetchJson(
    `/api/dashboard/servers/${encodeURIComponent(guildId)}/roles`,
    { method: 'POST', body: JSON.stringify({ name }), timeoutMs: 10000, timeoutMessage: 'Role creation timed out. Try again in a few seconds.' },
  );
  if (!data?.role?.id) throw new Error('Discord created the role but did not return a usable role ID.');
  return data;
}

export async function deleteGuildRole(guildId, roleId, expectedName) {
  if (isDemoRoute()) throw new Error('Demo mode is read-only. Real Discord roles cannot be deleted.');
  const data = await fetchJson(
    `/api/dashboard/servers/${encodeURIComponent(guildId)}/roles/${encodeURIComponent(roleId)}`,
    { method: 'DELETE', body: JSON.stringify({ expectedName }), timeoutMs: 10000, timeoutMessage: 'Role deletion timed out. Try again in a few seconds.', acceptPartial: true },
  );
  return data;
}
