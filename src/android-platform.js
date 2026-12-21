(() => {
  const t = window.letsTodoUi.t;
  if (window.Capacitor?.getPlatform?.() !== 'android') return;
  document.documentElement.classList.add('platform-android');
  const native = window.Capacitor.Plugins.DeviceSync;
  const privacy = window.Capacitor.Plugins.Privacy;
  const deviceProtection = typeof privacy?.getDeviceProtection === 'function' && {
    get: () => privacy.getDeviceProtection(),
    authenticate: (scope, enabled) => privacy.authenticateDevice(enabled === undefined ? { scope } : { scope, enabled }),
  };
  const companion = window.Capacitor.Plugins.TaskCompanion;
  const setSystemBars = () => window.Capacitor.Plugins.SystemBars?.setStyle({ style: document.documentElement.dataset.theme === 'light' ? 'LIGHT' : 'DARK' })?.catch(() => {});
  window.addEventListener('lets-todo:theme-changed', setSystemBars);
  setSystemBars();
  const updater = window.Capacitor.Plugins.AppUpdater;
  const dataExport = window.Capacitor.Plugins.DataExport;
  window.letsTodo = {
    ...window.letsTodo,
    getAppInfo: updater && (() => updater.getAppInfo()),
    updater: updater && {
      getState: () => updater.getState(),
      check: () => updater.check(),
      download: () => updater.download(),
      install: () => updater.install(),
      onStateChanged: callback => updater.addListener('stateChanged', callback),
    },
    exportJson: dataExport && (({ kind, data }) => dataExport.save({ kind, json: JSON.stringify(data, null, 2) })),
    nativeTasks: Boolean(companion),
    companion,
    showNotification: payload => companion?.notifyActivity(payload),
    preferences: companion && {
      get: () => companion.getPreferences(),
      set: values => companion.setPreferences(values),
    },
    privacy: privacy && {
      get: () => privacy.get(),
      setPin: pin => privacy.setPin({ pin }),
      verify: pin => privacy.verify({ pin }),
      setEnabled: enabled => privacy.setEnabled({ enabled }),
    },
    deviceProtection,
    sync: native && {
      groupSync: true,
      platform: 'Android',
      getState: () => native.getState(),
      createOffer: () => native.createOffer(),
      cancelOffer: () => native.cancelOffer(),
      pair: options => native.pair(options),
      scan: () => native.scan(),
      exchange: snapshot => native.exchange({ snapshot }),
      confirmPairing: (requestId, accepted) => native.confirm({ requestId, accepted }).then(result => result.ok ?? result),
      unpairDevice: deviceId => native.unpair({ deviceId }),
      respond: (requestId, response) => native.respond({ requestId, response }).then(result => result.ok),
      onStateChanged: callback => native.addListener('stateChanged', callback),
      onPairingRequest: () => {},
      onMessage: callback => native.addListener('syncMessage', callback),
    },
  };
  if (!deviceProtection) return;
  document.documentElement.classList.add('device-lock-required');
  document.addEventListener('DOMContentLoaded', async () => {
    const screen = document.getElementById('device-lock-screen');
    const button = document.getElementById('device-lock-open');
    const message = document.getElementById('device-lock-message');
    let busy = false;
    function unlock() {
      screen.hidden = true;
      document.documentElement.classList.remove('device-lock-required');
    }
    async function requestEntry() {
      if (busy) return;
      busy = true;
      button.disabled = true;
      try {
        const status = await deviceProtection.get();
        if (!status.app) { unlock(); return; }
        screen.hidden = false;
        const result = await deviceProtection.authenticate('app');
        if (result.ok) unlock();
        else message.textContent = result.message || t('Подтвердите вход, чтобы открыть Lets Todo.');
      } catch (error) {
        if (error.code === 'UNIMPLEMENTED') { unlock(); return; }
        screen.hidden = false;
        message.textContent = t('Не удалось проверить вход. Попробуйте ещё раз.');
      } finally {
        busy = false;
        button.disabled = false;
        if (!screen.hidden) button.focus();
      }
    }
    button.addEventListener('click', requestEntry);
    await requestEntry();
  });
})();
