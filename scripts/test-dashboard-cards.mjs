import assert from 'node:assert/strict';
import { cardHeader, statusBadge, countBadge, infoRow } from '../public/js/components/dashboardCards.js';

assert.equal(statusBadge(true), '<b class="status enabled">Enabled</b>');
assert.equal(statusBadge(false), '<b class="status ">Disabled</b>');
assert.equal(statusBadge(false, 'disabled'), '<b class="status disabled">Disabled</b>');
assert.equal(countBadge(3), '<b>3</b>');
assert.equal(infoRow('Members', 42), '<div class="dash-info-row"><span>Members</span><strong>42</strong></div>');
assert.equal(cardHeader('Welcome', 'Welcome messages', 'Configure messages.', statusBadge(true)), '<div class="dash-card-head"><div><span>Welcome</span><h2>Welcome messages</h2><p>Configure messages.</p></div><b class="status enabled">Enabled</b></div>');
const malicious = '<img src=x onerror="alert(1)">';
const safe = cardHeader(malicious, malicious, malicious, countBadge(malicious));
assert.ok(!safe.includes('<img'));
assert.ok(safe.includes('&lt;img'));
assert.ok(!infoRow(malicious, malicious).includes('<img'));
const action = '<button type="button" data-refresh-layout>Refresh</button>';
assert.ok(cardHeader('Layout', 'Snapshots', 'Compare', action).includes(action));
console.log('Shared dashboard card component tests passed');
