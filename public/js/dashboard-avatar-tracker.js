// Fallback for an already cached copy of the old standalone page.
const guildId = location.pathname.match(/^\/dashboard\/avatar-tracker\/(\d{15,25})\/?$/)?.[1];
location.replace(guildId ? '/dashboard/server/' + guildId + '#avatar-tracker' : '/dashboard');
