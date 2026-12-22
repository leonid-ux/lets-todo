const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
    env, stdio: 'inherit', windowsHide: true,
  });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = require('electron');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-settings-sync-'));
app.setPath('userData', folder);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

function preload(isClient) {
  const { contextBridge } = require('electron');
  const peer = { id: 'peer', name: isClient ? 'Рабочий компьютер' : 'Рабочий телефон', platform: isClient ? 'Windows' : 'Android', status: 'online' };
  const state = { available: true, client: false, deviceId: 'local', devices: [], pending: [] };
  const remote = { id: 'remote-task', title: 'Полученная задача', completed: false, inputParsed: true };
  const remoteSnapshot = {
    version: 1, deviceId: 'peer', collections: {
      tasks: { [remote.id]: { value: remote, modifiedAt: Date.now(), revision: { counter: 1, deviceId: 'peer' } } },
    },
  };
  let onState, onMessage, reply, sent;
  contextBridge.exposeInMainWorld('letsTodo', {
    sync: {
      groupSync: true,
      platform: isClient ? 'Android' : 'Windows',
      getState: async () => state,
      onStateChanged: callback => { onState = callback; },
      onPairingRequest: () => {},
      onMessage: callback => { onMessage = callback; },
      createOffer: async () => {
        state.offer = { code: '123456', expiresAt: Date.now() + 60000, addresses: ['192.168.10.5'], port: 45455, qrDataUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' };
        return state;
      },
      cancelOffer: async () => { delete state.offer; },
      pair: async ({ code }) => {
        if (code !== '123456') throw new Error('Bad test code');
        return { name: peer.name, verificationCode: '987654' };
      },
      confirmPairing: async (id, accepted) => {
        if (accepted) {
          state.client = id === 'join';
          state.devices = state.client ? [peer, { id: 'sibling', name: 'Планшет', platform: 'Android', canUnpair: false }] : [peer];
        }
        delete state.offer;
        onState(state);
      },
      exchange: async snapshot => {
        sent = snapshot;
        return { snapshot: remoteSnapshot };
      },
      respond: async (_id, payload) => { reply = payload; return true; },
    },
  });
  contextBridge.exposeInMainWorld('syncFixture', {
    pairDesktop: () => { state.devices = [peer]; onState(state); },
    exchangeOnDesktop: async (known = remoteSnapshot) => {
      await onMessage({ requestId: 'push-1', message: { type: 'sync.push', snapshot: known } });
      return reply;
    },
    sentTasks: () => Object.keys(sent?.collections.tasks || {}),
  });
}

app.whenReady().then(async () => {
  try {
    for (const isClient of [false, true]) {
      const bridge = path.join(folder, isClient ? 'phone.cjs' : 'desktop.cjs');
      fs.writeFileSync(bridge, `(${preload})(${isClient});`);
      const win = new BrowserWindow({
        show: false, width: isClient ? 320 : 1000, height: 850,
        webPreferences: { preload: bridge, partition: isClient ? 'phone' : 'desktop', backgroundThrottling: false },
      });
      const run = (fn, ...args) => win.webContents.executeJavaScript(`(${fn})(${args.map(arg => JSON.stringify(arg)).join(',')})`);
      const click = id => run(key => document.getElementById(key).click(), id);
      const waitFor = async (fn, message) => {
        const expires = Date.now() + 2500;
        while (Date.now() < expires) {
          if (await run(fn)) return;
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        assert.fail(message);
      };
      await win.loadFile(path.join(__dirname, '../src/index.html'));
      await run(() => {
        localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([{ id: 'local-task', title: 'Локальная задача', inputParsed: true }]));
      });
      if (isClient) await run(() => document.documentElement.classList.add('platform-android'));
      await click('open-profile');
      await run(() => document.querySelector('[data-profile-page="profile"]').click());
      await click('open-settings');
      assert.ok(await run(() => !document.getElementById('settings-panel-app').hidden));
      await run(() => document.getElementById('settings-tab-app').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })));
      assert.ok(await run(() => { const panel=document.getElementById('settings-panel-smart-input'),rows=[...panel.querySelectorAll('.settings-toggle-row')],tabs=document.querySelector('#settings-page .settings-tabs'); return !panel.hidden && document.getElementById('settings-panel-app').hidden && rows.length===5 && rows.every(row=>row.querySelector('input[type="checkbox"]').checked && row.scrollWidth<=row.clientWidth+1) && tabs.scrollWidth<=tabs.clientWidth; }));
      await click('workspace-dialog-close');
      await click('open-sync-settings');
      assert.ok(await run(client => {
        const $ = id => document.getElementById(id);
        const tabs = $('sync-tabs');
        return !$('sync-page').hidden && $('settings-page').hidden && !$('sync-panel-connections').hidden && $('sync-panel-data').hidden && !$('sync-client').hidden && !$('sync-host').hidden
          && $('sync-panel-connections').contains($('sync-device-list')) && $('sync-now').hidden && tabs.scrollWidth <= tabs.clientWidth;
      }, isClient));
      if (isClient) {
        await run(() => {
          const $ = id => document.getElementById(id);
          $('sync-code-options').open = true;
          $('sync-connect-code').value = '123456';
          $('sync-connect-form').requestSubmit();
        });
        await waitFor(() => document.getElementById('pair-request-dialog').open, 'Phone shows verification');
        await click('pair-accept');
        await waitFor(() => !document.getElementById('sync-now').hidden, 'Paired phone can sync');
        assert.ok(await run(() => document.getElementById('sync-device-list').textContent.includes('Планшет') &&
          !document.querySelector('[data-unpair="sibling"]') &&
          document.getElementById('sync-device-capacity').textContent.includes('3 из 5')));
        await click('sync-now');
      } else {
        await click('sync-create-offer');
        await waitFor(() => document.getElementById('sync-code').textContent === '123 456', 'Desktop shows the one-time code');
        await click('sync-cancel-offer');
        await waitFor(() => document.getElementById('sync-offer').hidden, 'Desktop hides a cancelled offer');
        await run(() => window.syncFixture.pairDesktop());
        await click('sync-now');
        assert.match(await run(() => document.getElementById('sync-transfer-status').textContent), /Ждём обмена/);
        assert.equal(await run(() => document.getElementById('sync-notice').textContent), 'Синхронизация…');
        const reply = await run(() => window.syncFixture.exchangeOnDesktop());
        assert.equal(reply.ok, true);
        assert.equal(reply.snapshot.peerAppliedChanges, true);
        assert.deepEqual(Object.keys(reply.snapshot.collections.tasks).sort(), ['local-task', 'remote-task']);
      }
      await waitFor(() => document.getElementById('sync-transfer-status').textContent.startsWith('Последний обмен:'), 'Sync result is shown after merging');
      await waitFor(() => {
        const notice = document.getElementById('sync-notice');
        return !notice.hidden && notice.textContent === 'Синхронизация завершена';
      }, 'Sync notice is shown after merging');
      assert.equal(await run(() => {
        const notice = document.getElementById('sync-notice');
        notice.hidden = true;
        window.dispatchEvent(new CustomEvent('lets-todo:sync-finished'));
        return notice.hidden;
      }), true, 'An idle background check does not show a notice');
      assert.deepEqual(await run(() => JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).map(task => task.id).sort()), ['local-task', 'remote-task']);
      if (isClient) assert.ok((await run(() => window.syncFixture.sentTasks())).includes('local-task'));
      if (!isClient) {
        assert.deepEqual(await run(async () => {
          const notice = document.getElementById('sync-notice');
          const { snapshot } = await window.syncFixture.exchangeOnDesktop();
          notice.hidden = true;
          const unchanged = await window.syncFixture.exchangeOnDesktop({ ...snapshot, deviceId: 'peer' });
          const idle = notice.hidden;
          const key = 'lets-todo.tasks.v1';
          const tasks = JSON.parse(localStorage.getItem(key));
          tasks.find(task => task.id === 'local-task').title = 'Изменено на компьютере';
          localStorage.setItem(key, JSON.stringify(tasks));
          await window.syncFixture.exchangeOnDesktop({ ...snapshot, deviceId: 'peer' });
          return [idle, unchanged.snapshot.peerAppliedChanges, !notice.hidden, notice.textContent];
        }), [true, false, true, 'Синхронизация завершена'], 'Desktop stays quiet after an unchanged exchange and announces outgoing changes');
      }
      await click('workspace-dialog-close');
      assert.ok(await run(() => !document.getElementById('profile-page').hidden));
      await click('workspace-dialog-close');
      await click('open-profile');
      await run(() => document.querySelector('[data-profile-page=sync]').click());
      assert.ok(await run(() => !document.getElementById('sync-page').hidden && document.getElementById('settings-page').hidden && !document.getElementById('sync-panel-connections').hidden));
      await run(() => document.getElementById('sync-tab-connections').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })));
      assert.ok(await run(() => document.getElementById('sync-panel-connections').hidden && !document.getElementById('sync-panel-data').hidden && document.activeElement.id === 'sync-tab-data' && document.getElementById('sync-panel-data').contains(document.getElementById('backup-export')) && document.getElementById('sync-panel-data').contains(document.getElementById('delete-all-data'))));
      await click('workspace-dialog-close');
      assert.equal(await run(() => document.getElementById('workspace-dialog').open), false);
      console.log(`PASS: settings navigation, pairing controls and two-way exchange on ${isClient ? 'Android UI' : 'desktop UI'}`);
      win.destroy();
    }
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
