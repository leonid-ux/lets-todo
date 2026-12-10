const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const values = new Map(), notices = []; let handler, response;
class Event { constructor(type, data = {}) { this.type = type; Object.assign(this, data); } }
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname, '../src/device-sync.js'), 'utf8'), {
  crypto: webcrypto, TextEncoder, setTimeout, clearTimeout, StorageEvent: Event, CustomEvent: Event,
  localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
  window: { addEventListener() {}, dispatchEvent() {}, letsTodo: { showNotification: payload => notices.push(payload), sync: { getState: async () => ({ deviceId: 'local' }), onMessage: fn => { handler = fn; }, respond: (_id, data) => { response = data; } } } },
});
(async () => {
  await new Promise(resolve => setTimeout(resolve, 1));
  let counter = 100;
  async function push(id, value, deleted = false, author = 'remote') {
    const snapshot = { version: 1, deviceId: 'remote', collections: { tasks: { [id]: { value, deleted, modifiedAt: Date.now(), revision: { counter: counter++, deviceId: author } } } } };
    await handler({ requestId: 'test', message: { type: 'sync.push', snapshot } });
    assert.equal(response.ok, true);
  }
  await push('existing', { id: 'existing', title: 'Существующая задача', completed: false }); assert.equal(notices.length, 0, 'Initial sync must be silent');
  let task = { id: 'new', title: 'Новая задача', completed: false };
  await push('new', task); assert.equal(notices.at(-1).title, 'Задача добавлена');
  task = { ...task, title: 'Переименована' }; await push('new', task); assert.equal(notices.at(-1).title, 'Задача изменена');
  const count = notices.length;
  await push('new', { completed: false, title: task.title, id: task.id }); assert.equal(notices.length, count, 'Key ordering must not cause notifications');
  task = { ...task, reminderSentFor: 'metadata' }; await push('new', task); assert.equal(notices.length, count, 'Reminder metadata must be silent');
  task = { ...task, startedAt: Date.now() }; await push('new', task); assert.equal(notices.at(-1).title, 'Задача начата');
  task = { ...task, completed: true }; await push('new', task); assert.equal(notices.at(-1).title, 'Задача выполнена');
  await push('new', undefined, true); assert.equal(notices.at(-1).title, 'Задача удалена');
  const beforeEcho = notices.length; await push('own', { id: 'own', title: 'My task' }, false, 'local'); assert.equal(notices.length, beforeEcho, 'Own edits echoed back must be silent');
  console.log('PASS: add, edit, start, complete, delete; silent initial sync, key reordering, reminder metadata and own echoes');
})().catch(error => { console.error(error); process.exitCode = 1; });
