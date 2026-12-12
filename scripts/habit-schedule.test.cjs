const assert = require('node:assert/strict');
const { breakOn, isPlanned, scheduleOn, summarize, weeklyProgress } = require('../src/habit-schedule.js');

const entry = { createdAt: '2026-12-01', scheduleHistory: [
  { from: '2026-12-04', mode: 'days', days: [0, 2, 4] },
  { from: '2026-12-14', mode: 'weekly', target: 3 },
], breaks: [
  { from: '2026-12-07', until: '2026-12-08', kind: 'skip' },
  { from: '2026-12-11', until: '2026-12-14', kind: 'pause' },
] };
const marks = new Set(['2026-12-03', '2026-12-04', '2026-12-09', '2026-12-14', '2026-12-15', '2026-12-17', '2026-12-19']);
const reached = key => marks.has(key);

assert.equal(isPlanned({}, '2026-12-02'), true);
assert.equal(isPlanned(entry, '2026-11-30'), false);
assert.equal(scheduleOn(entry, '2026-12-03').mode, 'daily');
assert.equal(isPlanned(entry, '2026-12-05'), false);
assert.equal(breakOn(entry, '2026-12-07').kind, 'skip');
assert.equal(isPlanned(entry, '2026-12-07'), false);
assert.equal(isPlanned(entry, '2026-12-09'), true);
assert.equal(isPlanned(entry, '2026-12-11'), false);
assert.equal(isPlanned(entry, '2026-12-14'), true);
assert.deepEqual(weeklyProgress(entry, '2026-12-17', reached), { done: 3, goal: 3 });
assert.deepEqual(weeklyProgress(entry, '2026-12-21', reached), { done: 0, goal: 3 });
assert.deepEqual(summarize(entry, '2026-12-01', '2026-12-21', reached), { eligible: 8, completed: 6 });
assert.deepEqual(summarize(entry, '2026-12-14', '2026-12-16', reached), { eligible: 2, completed: 2 });
console.log('PASS: historical schedules, rest days, pause and weekly progress');
