const assert = require('node:assert/strict');
const { test } = require('node:test');
const { create } = require('../src/statistics.js');
const schedule = require('../src/habit-schedule.js');

const date = day => new Date(2026, 11, day);
const toIsoDate = value => [value.getFullYear(), value.getMonth() + 1, value.getDate()]
  .map(part => String(part).padStart(2, '0')).join('-');

test('scheduled and legacy habits appear in statistics', () => {
  const habits = [
    { id: 'scheduled', name: 'По расписанию', createdAt: '2026-12-01',
      scheduleHistory: [{ from: '2026-12-01', mode: 'days', days: [1, 3] }] },
    { id: 'legacy', name: 'Старая запись', completedDates: [null, '2026-12-02'] },
    { id: 'private', name: 'Личная', private: true },
  ];
  const history = { scheduled: { '2026-12-01': 1, '2026-12-02': 1 } };
  const storage = { getItem: key => JSON.stringify(key === 'lets-todo.habits.v1' ? habits : history) };
  const statistics = create({ storage, schedule, toIsoDate });
  const result = statistics.habitStatistics({ start: date(1), end: date(8) });
  assert.deepEqual(result.rows.map(row => [row.name, row.reached, row.eligibleDays]), [
    ['По расписанию', 1, 2],
    ['Старая запись', 1, 6],
  ]);
});

test('the last day of the month stays in that month', context => {
  context.mock.timers.enable({ apis: ['Date'], now: date(31) });
  const { periodBounds } = create({});
  assert.deepEqual(periodBounds('month'), { start: date(1), end: date(32) });
  assert.deepEqual(periodBounds('week'), { start: date(25), end: date(32) });
});

test('completed task statistics omit private tasks', () => {
  const { completedTaskCount } = create({ toIsoDate });
  const when = date(2).getTime();
  const tasks = [
    { completedAt: when },
    { completionHistory: [when, date(8).getTime()] },
    { completedAt: when, private: true },
  ];
  assert.equal(completedTaskCount(tasks, { start: date(1), end: date(8) }), 2);
});
