const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const values = new Map(), notices = [], events = [];
const taskKey = 'lets-todo.tasks.v1';
let handler, response, duringDigest, digestCount = 0, failAtKey, testWindow;
let deviceState = { deviceId: 'local' };
class Event { constructor(type, data = {}) { this.type = type; Object.assign(this, data); } }
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname, '../src/device-sync.js'), 'utf8'), {
  crypto: { subtle: { digest: (...args) => {
    digestCount++;
    const callback = duringDigest;
    duringDigest = null;
    callback?.();
    return webcrypto.subtle.digest(...args);
  } } }, TextEncoder, setTimeout, clearTimeout, StorageEvent: Event, CustomEvent: Event,
  localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => { if (key === failAtKey) { failAtKey = null; throw Error('QuotaExceededError'); } values.set(key, value); }, removeItem: key => values.delete(key) },
  window: testWindow = { letsTodoUi: { t: (text, ...values) => typeof text === 'string' ? text : String.raw({ raw: text }, ...values) }, addEventListener() {}, dispatchEvent: event => events.push(event), letsTodo: { showNotification: payload => notices.push(payload), sync: { getState: async () => deviceState, onMessage: fn => { handler = fn; }, respond: (_id, data) => { response = data; } } } },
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
  const metaKey = 'lets-todo.sync-meta.v1', markerKey = 'lets-todo.sync-write-pending.v1';
  const tasksBefore = values.get(taskKey), metaBefore = values.get(metaKey);
  const pull = async () => { await handler({ requestId: 'test', message: { type: 'sync.pull' } }); return response; };
  for (const bad of ['{broken', '{}', 'null', '[{"title":"invalid"}]', '[{"id":"own"},{"id":"own"}]', null]) {
    if (bad == null) values.delete(taskKey); else values.set(taskKey,bad);
    assert.equal((await pull()).ok, false, 'Malformed/missing collection must block pull: '+bad);
    assert.equal(values.get(metaKey),metaBefore,'No destructive tombstones recorded');
    assert.equal(values.get(taskKey) ?? null,bad,'Source must remain byte-for-byte unchanged');
  }
  await handler({ requestId: 'test', message: { type: 'sync.push', snapshot: {version:1,deviceId:'remote',collections:{tasks:{incoming:{value:{id:'incoming',title:'Incoming'},revision:{counter:counter++,deviceId:'remote'},modifiedAt:Date.now()}}}} } });
  assert.equal(response.ok,false,'Incoming writes refused until storage is healthy');
  assert.equal(values.get(metaKey),metaBefore);
  values.set(taskKey,tasksBefore);
  values.set(metaKey,'{broken');assert.equal((await pull()).ok,false,'Corrupt metadata blocks sync');assert.equal(values.get(metaKey),'{broken');values.set(metaKey,metaBefore);
  values.set(markerKey,'interrupted');assert.equal((await pull()).ok,false,'Interrupted write blocks sync even with otherwise valid JSON');assert.equal(values.get(markerKey),'interrupted');values.delete(markerKey);
  assert.equal((await pull()).ok,true,'Healthy storage resumes sync');
  console.log('PASS: damaged, missing and malformed data, metadata and interrupted merge cannot propagate deletions');
  const beforeFailed = new Map(values);
  events.length = 0;
  failAtKey=metaKey;
  await handler({ requestId:'test',message:{type:'sync.push',snapshot:{version:1,deviceId:'remote',collections:{tasks:{rollback:{value:{id:'rollback',title:'Rollback'},revision:{counter:counter++,deviceId:'remote'},modifiedAt:Date.now()}},habits:{'new-habit':{value:{id:'new-habit',name:'New habit'},revision:{counter:counter++,deviceId:'remote'},modifiedAt:Date.now()}}}} } });
  assert.equal(response.ok,false,'Failed final metadata write must be reported');
  assert.deepEqual(values,beforeFailed,'All earlier collection writes rolled back, including absent keys and marker');
  assert.equal(events.some(event=>event.type==='storage'||event.type==='lets-todo:data-changed'),false,'No partial-change events');
  assert.equal((await pull()).ok,true,'Successful rollback permits subsequent sync');
  console.log('PASS: quota failure leaves every prior record and revision intact');
  let committed=false;deviceState={deviceId:'local',devices:[{id:'peer'}]};
  await assert.rejects(testWindow.letsTodoRestoreBackup(()=>{committed=true;}));assert.equal(committed,false,'Restore blocked while paired');
  deviceState={deviceId:'local',devices:[]};await testWindow.letsTodoRestoreBackup(()=>{committed=true;});assert.equal(committed,true,'Restore allowed outside group');
  values.set(taskKey,'[]');assert.equal((await pull()).ok,true,'Explicit empty collection remains a valid deletion');assert.equal(response.snapshot.collections.tasks.own.deleted,true);
  console.log('PASS: restoration gated by pairing; explicit user deletion still works');
})().catch(error => { console.error(error); process.exitCode = 1; });
