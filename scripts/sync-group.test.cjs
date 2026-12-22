const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const dgram = require('node:dgram');
const { SyncService } = require('../sync-service.cjs');

test('Windows group shares changes, persists four participants, and reuses a freed place', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lets-todo-group-'));
  const reservation = dgram.createSocket('udp4');
  const discoveryPort = await new Promise((resolve, reject) => { reservation.once('error', reject); reservation.bind(0, '127.0.0.1', () => { const port = reservation.address().port; reservation.close(() => resolve(port)); }); });
  const services = [];
  const shared = {};
  let host;
  let displayedCode;

  function makeService(name, callbacks = {}) {
    const service = new SyncService({
      userDataPath: path.join(root, name),
      deviceName: name,
      discoveryPort, listenHost: '127.0.0.1', listenPort: 0,
      protectSecret: value => value,
      unprotectSecret: value => value,
      ...callbacks,
    });
    services.push(service);
    return service;
  }

  const createHost = () => makeService('Main', {
    onPairingRequest: request => { displayedCode = request.verificationCode; host.confirmPairing(request.requestId, true); },
    onSyncMessage: (_device, { snapshot }, reply) => {
      Object.assign(shared, snapshot.collections.tasks);
      reply({ type: 'sync.result', ok: true, snapshot: { ...snapshot, collections: { tasks: { ...shared } } } });
    },
  });
  const exchange = (service, tasks = {}) => service.exchange({
    version: 1, deviceId: service.state.deviceId, collections: { tasks },
  });
  const join = async service => {
    const { offer } = await host.createOffer();
    const { verificationCode } = await service.pair({ code: offer.code, host: '127.0.0.1' });
    assert.equal(verificationCode, displayedCode);
    assert.equal(await service.confirmPairing('join', true), true);
  };

  try {
    host = createHost();
    await host.start();
    const members = ['Laptop', 'Work', 'Study', 'Spare'].map(name => makeService(name));
    for (const service of members) await join(service);
    assert.equal(host.publicState().devices.length, 4);
    await assert.rejects(() => host.createOffer(), /пять устройств/);

    await exchange(members[0], { task: { value: { title: 'From Laptop' } } });
    const { snapshot } = await exchange(members[1]);
    assert.equal(snapshot.collections.tasks.task.value.title, 'From Laptop');
    let roster = members[1].publicState().devices;
    assert.equal(roster.length, 4);
    assert.deepEqual(roster.map(device => device.name).sort(), ['Laptop', 'Main', 'Spare', 'Study']);
    assert.equal(roster.find(device => device.name === 'Laptop').canUnpair, false);

    assert.equal(await members[0].unpair(host.state.deviceId), true);
    assert.equal(host.publicState().devices.length, 3);
    await join(makeService('Replacement'));
    await exchange(members[1]);
    roster = members[1].publicState().devices;
    assert.deepEqual(roster.map(device => device.name).sort(), ['Main', 'Replacement', 'Spare', 'Study']);

    const previous = host;
    const closed = new Promise(resolve => previous.server.once('close', resolve));
    previous.stop();
    await closed;
    host = createHost();
    assert.equal(host.state.deviceId, previous.state.deviceId);
    await host.start();
    assert.equal(host.publicState().devices.length, 4);
    const restored = makeService('Work');
    assert.equal(restored.publicState().client, true);
    assert.equal((await exchange(restored)).snapshot.collections.tasks.task.value.title, 'From Laptop');
  } finally {
    for (const service of services.reverse()) service.stop();
    await fs.rm(root, { recursive: true, force: true });
  }
});
