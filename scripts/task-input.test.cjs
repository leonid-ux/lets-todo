const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse, rebaseIgnored, nextRepeatDate } = require('../src/task-language.js');
const read = (raw, options = {}) => parse(raw, { now: new Date(2026, 10, 30, 12), ...options });
test('annual recurrence parses birthdays and retains leap-day and month-end anchors', () => {
  for (const phrase of ['каждый год', 'ежегодно', 'раз в год', 'every year', 'yearly']) {
    const task = read('День рождения 12 мая ' + phrase);
    assert.equal(task.recurrence.type, 'yearly');
    assert.equal(task.recurrence.month, 5);
    assert.equal(task.recurrence.day, 12);
  }
  const key = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  const monthly = { dueDate: '2026-01-31', recurrence: { type: 'monthly', day: 31 } };
  assert.equal(key(nextRepeatDate(monthly)), '2026-02-28');
  monthly.dueDate = key(nextRepeatDate(monthly));
  assert.equal(key(nextRepeatDate(monthly)), '2026-03-31');
  const annual = { dueDate: '2024-02-29', recurrence: { type: 'yearly', month: 2, day: 29 } };
  for (const expected of ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']) {
    annual.dueDate = key(nextRepeatDate(annual)); assert.equal(annual.dueDate, expected);
  }
});

test('weekday picker labels preserve all selected days and select a matching first date', () => {
  for (const [label, weekdays] of [
    ['каждое воскресенье', [0]], ['каждую субботу', [6]],
    ['каждый понедельник, среду, пятницу', [1, 3, 5]],
    ['каждую среду, пятницу, воскресенье', [3, 5, 0]],
  ]) {
    const result = read('Проверить ' + label, { fallbackDate: '2026-12-01' });
    assert.equal(result.title, 'Проверить');
    assert.deepEqual(result.recurrence.weekdays, weekdays);
    assert.ok(weekdays.includes(new Date(result.dueDate + 'T12:00:00').getDay()));
  }
});

test('date, time and consumed ranges agree with the saved title', () => {
  const result = read('Купить молоко завтра в 18:30');
  assert.equal(result.title, 'Купить молоко');
  assert.equal(result.dueDate, '2026-12-01');
  assert.equal(result.dueTime, '18:30');
  assert.deepEqual(result.tokens.map(token => token.raw), ['завтра', 'в 18:30']);
});
test('English dates, 12-hour times, recurrence and priorities preserve the user text', () => {
  const task = read('Send report tomorrow at 3:30 pm #work important');
  assert.deepEqual([task.title, task.dueDate, task.dueTime, task.priority, task.tags],
    ['Send report', '2026-12-01', '15:30', 'important', ['work']]);
  assert.deepEqual(task.tokens.map(token => token.raw), ['tomorrow', 'at 3:30 pm', '#work', 'important']);

  const weekly = read('Back up every Monday at 12 am');
  assert.equal(weekly.title, 'Back up');
  assert.equal(weekly.dueTime, '00:00');
  assert.deepEqual(weekly.recurrence.weekdays, [1]);
  assert.equal(read('Read "tomorrow"').tokens.length, 0);
});
test('words, years, invalid times and invalid dates remain literal', () => {
  for (const raw of ['Послезавтрашний план', 'Важноcть', 'Отчёт в 2026 году', 'Начало в 25:00', 'Событие 31 февраля', 'Событие 2026-02-29']) {
    const result = read(raw);
    assert.equal(result.title, raw);
    assert.equal(result.dueDate, null);
    assert.equal(result.tokens.length, 0);
  }
});
test('quoted text and URLs are protected, including against spanning matches', () => {
  for (const raw of ['Читать «Завтра»', 'Слово "сегодня"', 'https://example.org/завтра/18:30', 'Открыть [завтра](https://example.org)', 'Обсудить в «завтра» 10']) {
    assert.equal(read(raw).tokens.length, 0, raw);
  }
});
test('literal choices apply only to the selected occurrence', () => {
  const result = read('завтра обсудить завтра', { ignored: [{ start: 0, end: 6 }] });
  assert.equal(result.title, 'завтра обсудить');
  assert.equal(result.dueDate, '2026-12-01');
  assert.equal(result.tokens[0].start, 16);
});
test('literal choices move with surrounding edits and reset when their text changes', () => {
  const ranges = [{ start: 5, end: 11 }];
  assert.deepEqual(rebaseIgnored('План завтра', 'Новый План завтра', ranges), [{ start: 11, end: 17 }]);
  assert.deepEqual(rebaseIgnored('План завтра', 'План завтра вечером', ranges), ranges);
  assert.deepEqual(rebaseIgnored('План завтра', 'План сегодня', ranges), []);
});
test('time range is one editable token', () => {
  const result = read('Звонок с 09:00 до 10:30');
  assert.equal(result.title, 'Звонок');
  assert.equal(result.dueTime, '09:00'); assert.equal(result.endTime, '10:30');
  assert.equal(result.tokens.length, 1);
});
test('recurrence does not also consume a weekday from the title', () => {
  const result = read('Зарядка каждую среду и пятницу в 8');
  assert.equal(result.title, 'Зарядка'); assert.equal(result.dueDate, '2026-12-02');
  assert.deepEqual(result.recurrence.weekdays, [3, 5]);
  assert.deepEqual(result.tokens.map(token => token.kind), ['repeat', 'time']);
});
test('fallback date controls time-only and repeated tasks', () => {
  assert.equal(read('Звонок в 8', { fallbackDate: '2026-12-10' }).dueDate, '2026-12-10');
  assert.equal(read('Зарядка каждую неделю', { fallbackDate: '2026-12-10' }).dueDate, '2026-12-10');
});
test('calendar replacements and Russian date formats are recognized', () => {
  for (const raw of ['Звонок 2026-12-10', 'Звонок 10.12.2026', 'Звонок 10 декабря']) assert.equal(read(raw).dueDate, '2026-12-10');
});
test('priority and tags use the same ranges and respect literal choices', () => {
  const result = read('Ответить не срочно #Работа');
  assert.equal(result.title, 'Ответить'); assert.equal(result.priority, 'not-urgent');
  assert.deepEqual(result.tags, ['работа']);
  assert.equal(read('Ответить «срочно» #Работа').priority, null);
  const namedTags = read('План #завтра #вечером #среда #срочно');
  assert.equal(namedTags.title, 'План'); assert.equal(namedTags.dueDate, null); assert.equal(namedTags.priority, null);
  assert.deepEqual(namedTags.tags, ['завтра', 'вечером', 'среда', 'срочно']);
});
