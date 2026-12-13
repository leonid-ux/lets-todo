const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const values = new Map(), notices = [], events = [];
const taskKey = 'lets-todo.tasks.v1';
let handler, response, duringDigest, digestCount = 0;
class Event { constructor(type, data = {}) { this.type = type; Object.assign(this, data); } }
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname, '../src/device-sync.js'), 'utf8'), {
  crypto: { subtle: { digest: (...args) => {
    digestCount++;
    const callback = duringDigest;
    duringDigest = null;
    callback?.();
    return webcrypto.subtle.digest(...args);
  } } }, TextEncoder, setTimeout, clearTimeout, StorageEvent: Event, CustomEvent: Event,
  localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
  window: { letsTodoUi: { t: (text, ...values) => typeof text === 'string' ? text : String.raw({ raw: text }, ...values) }, addEventListener() {}, dispatchEvent: event => events.push(event), letsTodo: { showNotification: payload => notices.push(payload), sync: { getState: async () => ({ deviceId: 'local' }), onMessage: fn => { handler = fn; }, respond: (_id, data) => { response = data; } } } },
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
  const privateTask = { id: 'private', title: 'Личная задача', private: true };
  const readTasks = () => JSON.parse(values.get(taskKey));
  values.set(taskKey, JSON.stringify([...readTasks(), privateTask]));
  await push('private', { id: 'private', title: 'Старая публичная копия' });
  assert.deepEqual(readTasks().filter(task => task.id === 'private'), [privateTask]);
  assert.equal(response.snapshot.collections.tasks.private.deleted, true);
  assert.equal(notices.length, beforeEcho);

  duringDigest = () => values.set(taskKey, JSON.stringify(readTasks().map(task => task.id === 'own' ? { ...task, title: 'Локальная правка' } : task)));
  await push('concurrent', { id: 'concurrent', title: 'Изменение на втором устройстве' });
  assert.equal(readTasks().find(task => task.id === 'own').title, 'Локальная правка');
  assert.equal(readTasks().find(task => task.id === 'concurrent').title, 'Изменение на втором устройстве');

  events.length = 0;
  await push('concurrent', { id: 'concurrent', title: 'Изменение на втором устройстве' });
  assert.equal(events.some(event => event.type === 'storage' || event.type === 'lets-todo:data-changed'), false);
  const digestsBeforePull = digestCount;
  await handler({ requestId: 'test', message: { type: 'sync.pull' } });
  assert.equal(response.ok, true);
  assert.equal(digestCount, digestsBeforePull, 'An unchanged pull reuses the saved hashes');
  console.log('PASS: task notifications, private records, concurrent local changes and unchanged snapshots');
})().catch(error => { console.error(error); process.exitCode = 1; });
