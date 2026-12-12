(() => {
  if (window.Capacitor?.getPlatform?.() !== 'android') return;
  document.documentElement.classList.add('platform-android');
  const native = window.Capacitor.Plugins.DeviceSync;
  const privacy = window.Capacitor.Plugins.Privacy;
  const companion = window.Capacitor.Plugins.TaskCompanion;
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
    sync: native && {
      isClient: true,
      getState: () => native.getState(),
      pair: options => native.pair(options),
      scan: () => native.scan(),
      exchange: snapshot => native.exchange({ snapshot }),
      confirmPairing: (_id, accepted) => native.confirm({ accepted }),
      unpairDevice: () => native.unpair(),
      onStateChanged: callback => native.addListener('stateChanged', callback),
      onPairingRequest: () => {},
      onMessage: () => {},
    },
  };
})();
