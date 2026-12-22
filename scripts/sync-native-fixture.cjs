// Real desktop service + renderer merge logic, isolated from the user's profile.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { SyncService } = require('../sync-service.cjs');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-native-sync-'));
const data = new Map([['lets-todo.tasks.v1', JSON.stringify([{ id: 'desktop-task', title: 'Задача с компьютера 📝', completed: false }])]]);
let handler;
const replies = new Map();
class TestEvent { constructor(type, options = {}) { this.type = type; Object.assign(this, options); } }
const context = vm.createContext({
  crypto: webcrypto, TextEncoder, setTimeout, clearTimeout, StorageEvent: TestEvent, CustomEvent: TestEvent,
  localStorage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) },
  window: { letsTodoUi: { t: (text, ...values) => typeof text === 'string' ? text : String.raw({ raw: text }, ...values) }, addEventListener() {}, dispatchEvent() {}, letsTodo: { sync: {
    onMessage: fn => { handler = fn; }, getState: async () => ({ deviceId: 'fixture-desktop' }),
    respond: (id, value) => { replies.get(id)(value); replies.delete(id); },
  } } },
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/device-sync.js'), 'utf8'), context);
const service = new SyncService({
  userDataPath: profile, deviceName: 'Test Windows', protectSecret: value => value, unprotectSecret: value => value,
  onPairingRequest: request => {
    process.stdout.write(JSON.stringify({ verificationCode: request.verificationCode }) + '\n');
    service.confirmPairing(request.requestId, true);
  },
  onSyncMessage: (_device, message, reply) => {
    const requestId = require('node:crypto').randomUUID(); replies.set(requestId, reply);
    handler({ requestId, message });
  },
});
(async () => {
  if (process.argv[2] === '--join') {
    try {
      const request = await service.pair({ host: '127.0.0.1', code: process.argv[3] });
      await service.confirmPairing('join', true);
      const snapshot = { version: 1, deviceId: service.state.deviceId, collections: { tasks: {} } };
      const response = await service.exchange(snapshot);
      process.stdout.write(JSON.stringify({ request, response, devices: service.publicState().devices }) + '\n');
    } finally { service.stop(); fs.rmSync(profile, { recursive: true, force: true }); }
    return;
  }
  await service.start(); await service.createOffer();
  process.stdout.write(JSON.stringify({ host: '127.0.0.1', port: service.port, offerId: service.offer.id, publicKey: service.offer.publicKey, deviceId: service.state.deviceId, name: service.deviceName, code: service.offer.code }) + '\n');
})().catch(error => { console.error(error); process.exit(1); });
process.on('SIGTERM', () => { service.stop(); fs.rmSync(profile, { recursive: true, force: true }); process.exit(); });
