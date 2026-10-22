import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLeadCreatedAt } from './leadTime.js';

test('India and Melbourne show the same instant in their own local time', () => {
  assert.equal(formatLeadCreatedAt('2026-10-13T06:15:00Z', 'Asia/Kolkata'), '13-10-2026 11:45');
  assert.equal(formatLeadCreatedAt('2026-10-13T06:15:00Z', 'Australia/Melbourne'), '13-10-2026 17:15');
});
test('Melbourne daylight saving and Brisbane standard time are respected', () => {
  assert.equal(formatLeadCreatedAt('2026-07-13T06:15:00Z', 'Australia/Melbourne'), '13-07-2026 16:15');
  assert.equal(formatLeadCreatedAt('2026-10-13T06:15:00Z', 'Australia/Brisbane'), '13-10-2026 16:15');
});
test('legacy UTC timestamps and date rollover are handled', () => {
  assert.equal(formatLeadCreatedAt('2026-10-13T20:00:00', 'Asia/Kolkata'), '14-10-2026 01:30');
  assert.equal(formatLeadCreatedAt(null), '—');
});
