(() => {
  const $ = id => document.getElementById(id);
  const icon = window.letsTodoIcons.render;
  const api = window.letsTodo?.sync;
  const isClient = Boolean(api?.isClient);
  let state = { available: false, devices: [], pending: [] };
  let countdown = null;
  let actionError = '';
  let pairingBusy = false;
  let transferTimer = null;
  let transferError = '';
  let lastTransfer = 0;
  let devicesMarkup = '';
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const dateTime = value => value ? new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';

  const tabs = [...document.querySelectorAll('.settings-tabs [role="tab"]')];
  function selectTab(selected, focus = false) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      $(tab.getAttribute('aria-controls')).hidden = !active;
    }
    $('workspace-dialog').scrollTop = 0;
    if (focus) selected.focus({ preventScroll: true });
  }
  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const index = tabs.indexOf(tab);
      const target = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      selectTab(tabs[target], true);
    });
  }
  window.addEventListener('lets-todo:settings-section', event => selectTab($(`settings-tab-${event.detail}`) || tabs[0]));
  $('sync-host').hidden = isClient;
  $('sync-client').hidden = !isClient;

  function renderTransfer() {
    const hasDevices = Boolean(state.devices?.length);
    if (!hasDevices && transferTimer) {
      clearTimeout(transferTimer);
      transferTimer = null;
    }
    const button = $('sync-now');
    button.hidden = !hasDevices;
    button.disabled = !state.available || Boolean(transferTimer) || pairingBusy || Boolean(state.pairing);
    const status = $('sync-transfer-status');
    const timestamp = isClient ? lastTransfer : Math.max(lastTransfer, Number(state.lastSync) || 0);
    const message = !hasDevices ? '' : transferTimer ? (isClient ? 'Синхронизация…' : 'Ждём обмена с телефоном…')
      : transferError || (timestamp ? `Последний обмен: ${dateTime(timestamp)}` : 'Обмен начнётся, когда Lets Todo открыт на обоих устройствах.');
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle('is-error', Boolean(transferError));
  }

  function render() {
    const available = Boolean(state.available);
    const status = $('sync-service-status');
    status.textContent = actionError || (pairingBusy ? 'Ищем компьютер…' : state.error || (available ? '' : 'Локальный сервис недоступен.'));
    status.classList.toggle('is-error', !available || Boolean(actionError || state.error));
    $('sync-create-offer').hidden = Boolean(state.offer);
    $('sync-create-offer').disabled = !available;
    $('sync-connect').disabled = !available || pairingBusy || Boolean(state.pairing);
    $('sync-scan').disabled = !available || pairingBusy || Boolean(state.pairing);
    $('sync-offer').hidden = !state.offer;
    if (state.offer) {
      if ($('sync-qr').getAttribute('src') !== state.offer.qrDataUrl) $('sync-qr').src = state.offer.qrDataUrl;
      $('sync-code').textContent = `${state.offer.code.slice(0, 3)} ${state.offer.code.slice(3)}`;
      $('sync-network-address').textContent = state.offer.addresses?.length ? `${state.offer.addresses.join(', ')}:${state.offer.port}` : `Порт ${state.offer.port}`;
      updateCountdown(); clearInterval(countdown); countdown = setInterval(updateCountdown, 1000);
    } else { clearInterval(countdown); countdown = null; $('sync-qr').removeAttribute('src'); }
    const devices = state.devices || [];
    const markup = devices.length ? devices.map(device => `<article class="sync-device"><span class="sync-device-icon">${icon(/android|ios/i.test(device.platform) ? 'smartphone' : 'monitor')}</span><div><strong>${escape(device.name)}</strong><small>${device.status === 'online' ? 'В сети' : 'Не в сети'}</small></div><button class="ui-button ui-button--secondary" type="button" data-unpair="${escape(device.id)}" aria-label="Отвязать ${escape(device.name)}">Отвязать</button></article>`).join('') : '<p class="settings-empty">Подключённых устройств пока нет.</p>';
    if (markup !== devicesMarkup) {
      const focusedDevice = document.activeElement?.dataset.unpair;
      $('sync-device-list').innerHTML = markup;
      if (focusedDevice) $('sync-device-list').querySelector(`[data-unpair="${CSS.escape(focusedDevice)}"]`)?.focus({ preventScroll: true });
      devicesMarkup = markup;
    }
    renderTransfer();
    const pending = state.pending?.[0];
    if (pending) showPairingRequest(pending);
  }

  function updateCountdown() {
    if (!state.offer) return;
    const seconds = Math.max(0, Math.ceil((state.offer.expiresAt - Date.now()) / 1000));
    $('sync-offer-expiry').textContent = seconds ? `Код действует ещё ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'Срок действия кода истёк';
    if (!seconds) refresh();
  }

  function showPairingRequest(request) {
    $('pair-device-name').textContent = request.device.name;
    $('pair-verification-code').textContent = `${request.verificationCode.slice(0, 3)} ${request.verificationCode.slice(3)}`;
    if (isClient) $('pair-request-dialog').querySelector('.pair-verification span').textContent = 'Сверьте этот код с кодом подтверждения на компьютере';
    const dialog = $('pair-request-dialog');
    if (!dialog.open) dialog.showModal();
    dialog.dataset.requestId = request.requestId;
  }

  async function refresh() { if (!api) return render(); try { state = await api.getState(); render(); } catch (_) { state = { available: false, devices: [], pending: [] }; render(); } }
  $('sync-create-offer').addEventListener('click', async () => {
    actionError = ''; $('sync-create-offer').disabled = true;
    try { state = await api.createOffer(); render(); $('sync-cancel-offer').focus({ preventScroll: true }); }
    catch (error) { await refresh(); actionError = error?.message || 'Не удалось создать код подключения'; render(); }
  });
  $('sync-cancel-offer').addEventListener('click', async () => {
    try { await api.cancelOffer(); await refresh(); $('sync-create-offer').focus({ preventScroll: true }); }
    catch (error) { actionError = error.message || 'Не удалось отменить подключение'; render(); }
  });
  $('sync-device-list').addEventListener('click', async event => {
    const id = event.target.closest('[data-unpair]')?.dataset.unpair;
    if (!id || !confirm('Отвязать это устройство? Для повторной синхронизации потребуется новое сопряжение.')) return;
    try { await api.unpairDevice(id); actionError = ''; await refresh(); }
    catch (error) { actionError = error.message || 'Не удалось отвязать устройство'; render(); }
  });
  async function finishPairing(accepted) {
    const dialog = $('pair-request-dialog');
    $('pair-accept').disabled = true; $('pair-reject').disabled = true;
    try {
      if (isClient && accepted) { $('pair-accept').textContent = 'Подтвердите на компьютере…'; }
      await api.confirmPairing(dialog.dataset.requestId, accepted); dialog.close();
      window.letsTodo?.haptics?.feedback(accepted ? 'success' : 'light');
      actionError = '';
      if (isClient && accepted) window.dispatchEvent(new CustomEvent('lets-todo:sync-request'));
    } catch (error) { window.letsTodo?.haptics?.feedback('error'); actionError = error.message || 'Не удалось завершить подключение'; dialog.close(); }
    finally { $('pair-accept').disabled = false; $('pair-reject').disabled = false; $('pair-accept').textContent = 'Коды совпадают'; await refresh(); }
  }
  $('pair-reject').addEventListener('click', () => finishPairing(false));
  $('pair-accept').addEventListener('click', () => finishPairing(true));
  $('pair-request-dialog').addEventListener('cancel', event => { if (isClient) { event.preventDefault(); if (!$('pair-reject').disabled) finishPairing(false); } });
  if (isClient) {
    async function connect(options) {
      pairingBusy = true; actionError = ''; render();
      try {
        const request = await api.pair(options);
        $('sync-connect-code').value = '';
        $('sync-code-options').open = false;
        showPairingRequest({ requestId: 'android', device: { name: request.name }, verificationCode: request.verificationCode });
      } catch (error) { actionError = error.message || 'Не удалось подключиться'; }
      finally { pairingBusy = false; await refresh(); }
    }
    $('sync-connect-form').addEventListener('submit', event => { event.preventDefault(); connect({ code: $('sync-connect-code').value, host: $('sync-connect-host').value.trim() }); });
    $('sync-scan').addEventListener('click', async () => {
      try { const result = await api.scan(); if (!result.cancelled) await connect({ qr: result.value }); }
      catch (error) { actionError = error.message || 'Не удалось открыть камеру. Используйте код подключения.'; await refresh(); }
    });
  }
  let syncNoticeTimer;
  function showSyncNotice(message) {
    const notice = $('sync-notice');
    const surface = document.querySelector('#workspace-dialog[open]') || document.body;
    if (notice.parentElement !== surface) surface.append(notice);
    notice.hidden = false;
    if (notice.textContent !== message) notice.textContent = message;
    window.letsTodoSubtasks?.positionNotice(notice);
    clearTimeout(syncNoticeTimer);
    syncNoticeTimer = setTimeout(() => { notice.hidden = true; }, 3500);
  }
  function finishTransfer(error = '', changesSent = false) {
    const requested = Boolean(transferTimer);
    clearTimeout(transferTimer);
    transferTimer = null;
    transferError = error;
    if (!error) lastTransfer = Date.now();
    renderTransfer();
    if (requested || changesSent) showSyncNotice(error || 'Синхронизация завершена');
    if (isClient) refresh();
  }
  $('sync-now').addEventListener('click', () => {
    if (!api || transferTimer || !state.devices?.length) return;
    transferError = '';
    transferTimer = setTimeout(() => finishTransfer('Устройство не ответило. Откройте Lets Todo на обоих устройствах и проверьте Wi-Fi.'), 15000);
    renderTransfer();
    showSyncNotice('Синхронизация…');
    window.dispatchEvent(new CustomEvent('lets-todo:sync-request'));
  });
  window.addEventListener('lets-todo:sync-finished', event => finishTransfer('', event.detail?.changesSent));
  window.addEventListener('lets-todo:sync-error', event => finishTransfer(event.detail));
  window.addEventListener('lets-todo:data-changed', event => {
    if (event.detail?.source === 'sync') showSyncNotice('Синхронизация завершена');
  });
  api?.onStateChanged(next => { state = next; render(); });
  api?.onPairingRequest(showPairingRequest);
  const updater = window.letsTodo?.updater;
  const updateDialog = $('update-dialog');
  const androidApp = document.documentElement.classList.contains('platform-android');
  const installLabel = androidApp ? 'Установить обновление' : 'Перезапустить и установить';
  let updateState = { status: 'idle' };
  const updateMessages = {
    idle: '', checking: 'Ищем новую версию…', 'up-to-date': 'У вас установлена последняя версия.',
    downloading: 'Скачиваем обновление…', downloaded: 'Обновление готово к установке.',
    'install-permission': 'Разрешите установку обновлений и повторите установку.',
    installing: 'Подтвердите установку в системном окне Android.',
    unavailable: 'В этой версии приложения проверка обновлений недоступна.',
  };
  function readableReleaseNotes(value) {
    const source = String(value || '').trim();
    if (!source) return 'Описание изменений не добавлено.';
    if (!/<[a-z][\s\S]*>/i.test(source)) return source;
    const withBreaks = source.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, '• ');
    const document = new DOMParser().parseFromString(withBreaks, 'text/html');
    return (document.body.textContent || '').replace(/\n\s*\n\s*\n/g, '\n\n').trim() || 'Описание изменений не добавлено.';
  }
  function showUpdateDialog() {
    if (!updateState.info || updateDialog.open) return;
    $('update-dialog-title').textContent = `Версия ${updateState.info.version} готова`;
    $('update-dialog-summary').textContent = 'В этой версии появится:';
    $('update-release-notes').textContent = readableReleaseNotes(updateState.info.releaseNotes);
    if (['downloaded', 'install-permission', 'installing'].includes(updateState.status)) $('update-primary-action').textContent = installLabel;
    else if (updateState.status === 'downloading') $('update-primary-action').textContent = `Скачивается: ${updateState.progress || 0}%`;
    else $('update-primary-action').textContent = 'Скачать обновление';
    $('update-primary-action').disabled = ['downloading', 'installing'].includes(updateState.status);
    updateDialog.showModal();
  }
  function renderUpdate(next) {
    updateState = next || updateState;
    const status = $('update-status');
    const info = updateState.info;
    let message = updateState.error || updateState.reason || updateMessages[updateState.status] || '';
    if (updateState.status === 'available' && info) message = `Доступна версия ${info.version}. Посмотрите, что нового.`;
    if (updateState.status === 'downloading') message = `Скачиваем версию ${info?.version || ''}: ${updateState.progress || 0}%.`;
    status.textContent = message;
    status.classList.toggle('is-error', updateState.status === 'error');
    status.classList.toggle('is-available', ['available', 'downloaded'].includes(updateState.status));
    $('check-for-update').hidden = updateState.status === 'unavailable';
    $('check-for-update').disabled = updateState.status === 'checking' || updateState.status === 'downloading';
    $('check-for-update').textContent = updateState.status === 'checking' ? 'Проверяем…' : 'Проверить обновления';
    if (['available', 'downloaded', 'install-permission'].includes(updateState.status)) showUpdateDialog();
    if (updateDialog.open && ['downloading', 'downloaded', 'install-permission', 'installing'].includes(updateState.status)) {
      $('update-primary-action').textContent = updateState.status === 'downloading' ? `Скачивается: ${updateState.progress || 0}%` : installLabel;
      $('update-primary-action').disabled = ['downloading', 'installing'].includes(updateState.status);
    }
  }
  async function refreshUpdateInfo() {
    try {
      const info = await window.letsTodo?.getAppInfo?.();
      if (info?.version) $('update-current-version').textContent = `Текущая версия: ${info.version}`;
      const supported = updater && info?.isPackaged && ['win32', 'android'].includes(info.platform);
      renderUpdate(supported ? await updater.getState() : { status: 'unavailable' });
    } catch (error) { renderUpdate({ status: 'error', error: error.message }); }
  }
  async function runUpdate(action) {
    try { renderUpdate(await updater?.[action]()); }
    catch (error) { renderUpdate({ status: 'error', error: error.message }); }
  }
  $('check-for-update').addEventListener('click', () => runUpdate('check'));
  $('update-primary-action').addEventListener('click', async () => {
    if (!updater) return;
    if (['downloaded', 'install-permission'].includes(updateState.status)) await runUpdate('install');
    else if (updateState.status === 'available') await runUpdate('download');
  });
  $('update-dialog-close').addEventListener('click', () => updateDialog.close());
  $('update-later').addEventListener('click', () => updateDialog.close());
  updater?.onStateChanged(renderUpdate);
  if (androidApp && updater) {
    let lastCheckAt = 0;
    const automaticCheck = async () => {
      if (document.hidden || Date.now() - lastCheckAt < 6 * 60 * 60 * 1000) return;
      lastCheckAt = Date.now();
      try { renderUpdate(await updater.check()); }
      catch (error) { renderUpdate({ status: 'error', error: error.message }); }
    };
    setTimeout(automaticCheck, 5000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) automaticCheck(); });
  }
  const preferencesApi = window.letsTodo?.preferences;
  async function refreshPreferences() { if (!preferencesApi) return; const values = await preferencesApi.get(); $('notifications-setting').checked = values.notificationsEnabled !== false; $('sync-notifications-setting').checked = values.syncNotificationsEnabled !== false; $('tray-setting').checked = Boolean(values.minimizeToTray); if (window.letsTodo?.nativeTasks) { $('overdue-summary-setting').checked = values.overdueSummaryEnabled; $('android-exact-alarms').hidden = values.exactAlarms; $('android-notification-status').textContent = !values.notificationPermission ? 'Разрешите уведомления переключателем «Оповещения» или кнопкой проверки.' : values.exactAlarms ? 'Уведомления разрешены. Точные напоминания включены.' : 'Уведомления разрешены. Для напоминаний без задержки включите точные напоминания.'; } }
  async function savePreferences() { if (!preferencesApi) return; const values = await preferencesApi.set({ notificationsEnabled: $('notifications-setting').checked, minimizeToTray: $('tray-setting').checked }); $('notifications-setting').checked = values.notificationsEnabled; $('tray-setting').checked = values.minimizeToTray; }
  $('notifications-setting').addEventListener('change', savePreferences);
  $('tray-setting').addEventListener('change', savePreferences);
  $('sync-notifications-setting').addEventListener('change', async () => { if (!preferencesApi) return; try { await preferencesApi.set({ syncNotificationsEnabled: $('sync-notifications-setting').checked }); } catch (error) { console.error(error); } });
  $('desktop-window-settings').hidden = isClient || document.documentElement.classList.contains('platform-android');
  if (window.letsTodo?.nativeTasks) {
    const companion = window.letsTodo.companion;
    $('android-device-settings').hidden = false;
    $('android-widget-settings').hidden = false;
    $('android-haptics-settings').hidden = false;
    async function refreshAndroidOptions() {
      const values = await preferencesApi.get();
      $('in-progress-setting').checked = values.inProgressNotificationEnabled;
      $('reminder-sound-setting').checked = values.remindersSoundEnabled;
      $('daily-digest-setting').checked = values.dailyDigestEnabled;
      $('daily-digest-time').value = values.dailyDigestTime || '21:00';
      $('daily-digest-time-row').hidden = !values.dailyDigestEnabled;
      $('haptics-setting').checked = values.hapticsEnabled !== false;
      $('haptics-test').disabled = values.hapticsEnabled === false;
    }
    for (const [id, key] of [['in-progress-setting', 'inProgressNotificationEnabled'], ['reminder-sound-setting', 'remindersSoundEnabled'], ['daily-digest-setting', 'dailyDigestEnabled'], ['haptics-setting', 'hapticsEnabled']]) $(id).addEventListener('change', async () => {
      try { await preferencesApi.set({ [key]: $(id).checked }); await refreshAndroidOptions(); }
      catch (error) { $('android-notification-status').textContent = error.message; }
    });
    $('daily-digest-time').addEventListener('change', async () => { try { await preferencesApi.set({ dailyDigestTime: $('daily-digest-time').value }); } catch (error) { $('android-notification-status').textContent = error.message; } });
    window.addEventListener('lets-todo:page-shown', event => { if (event.detail === 'settings') refreshAndroidOptions(); });
    refreshAndroidOptions();
    $('overdue-summary-setting').addEventListener('change', async () => {
      try { await preferencesApi.set({ overdueSummaryEnabled: $('overdue-summary-setting').checked, notificationsEnabled: $('notifications-setting').checked || $('overdue-summary-setting').checked }); await refreshPreferences(); }
      catch (error) { $('android-notification-status').textContent = error.message; }
    });
    $('android-test-notification').addEventListener('click', async () => {
      try { const result = await companion.testNotification(); await refreshPreferences(); $('android-notification-status').textContent = result.shown ? 'Проверочное уведомление отправлено — откройте шторку.' : 'Уведомления запрещены. Разрешите их в системных настройках приложения.'; }
      catch (error) { $('android-notification-status').textContent = error.message; }
    });
    $('android-add-widget').addEventListener('click', async () => { const result = await companion.addWidget(); if (!result.supported) $('android-widget-status').textContent = 'Удерживайте свободное место на рабочем столе → Виджеты → Lets Todo.'; });
    $('android-add-habit-widget').addEventListener('click', async () => { const result = await companion.addWidget({ habits: true }); if (!result.supported) $('android-widget-status').textContent = 'Удерживайте свободное место на рабочем столе → Виджеты → Lets Todo — привычки.'; });
    $('android-exact-alarms').addEventListener('click', () => companion.requestExactAlarms());
    companion.addListener('resume', refreshPreferences);
  }
  const privacyApi = window.letsTodo?.privacy;
  const deviceProtection = window.letsTodo?.deviceProtection;
  if (deviceProtection) {
    const controls = {
      app: $('device-protection-app'),
      private: $('device-protection-private'),
    };
    const status = $('device-protection-status');
    async function refreshDeviceProtection(message = '') {
      try {
        const state = await deviceProtection.get();
        $('device-protection-settings').hidden = false;
        for (const [scope, control] of Object.entries(controls)) {
          control.checked = state[scope];
          control.disabled = !state.available;
        }
        status.textContent = message || (state.available ? '' : 'Установите код блокировки телефона в настройках Android.');
      } catch {
        status.textContent = 'Не удалось прочитать настройки защиты телефона.';
      }
    }
    for (const [scope, control] of Object.entries(controls)) {
      control.addEventListener('change', async () => {
        const enabled = control.checked;
        control.checked = !enabled;
        Object.values(controls).forEach(input => { input.disabled = true; });
        let message = '';
        try {
          const result = await deviceProtection.authenticate(scope, enabled);
          if (!result.ok) message = result.message || 'Настройка не изменена.';
        } catch { message = 'Не удалось подтвердить действие на телефоне.'; }
        await refreshDeviceProtection(message);
      });
    }
    window.addEventListener('lets-todo:page-shown', event => { if (event.detail === 'settings') refreshDeviceProtection(); });
  }
  async function refreshPrivacy() { if (!privacyApi) return; const status = await privacyApi.get(); const pinButton = $('privacy-pin-action'); const protectionButton = $('privacy-protection-action'); pinButton.textContent = status.hasPin ? 'Изменить PIN' : 'Установить PIN'; protectionButton.hidden = !status.hasPin; protectionButton.textContent = status.enabled ? 'Отключить защиту PIN' : 'Включить защиту PIN'; $('privacy-settings-status').textContent = status.hasPin ? (status.enabled ? 'Защита PIN включена.' : 'Личные записи открываются без PIN.') : 'PIN ещё не установлен.'; }
  $('privacy-open-action').addEventListener('click', () => window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: 'enter' })));
  $('privacy-pin-action').addEventListener('click', () => window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: $('privacy-pin-action').textContent.includes('Изменить') ? 'change' : 'setup' })));
  $('privacy-protection-action').addEventListener('click', async () => { const status = await privacyApi?.get?.(); if (!status) return; window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: status.enabled ? 'disable' : 'enable' })); });
  window.addEventListener('lets-todo:privacy-status-changed', refreshPrivacy);
  async function exportData(kind) {
    const source = window.letsTodoExports?.[kind]; if (!source || !window.letsTodo?.exportJson) return;
    const buttons = [$('export-tasks'), $('export-statistics')];
    buttons.forEach(button => { button.disabled = true; });
    $('export-status').textContent = 'Подготавливаем файл…';
    try { const result = await window.letsTodo.exportJson({ kind, data: source() }); $('export-status').textContent = result.saved ? 'Файл сохранён.' : ''; }
    catch (error) { $('export-status').textContent = `Не удалось сохранить файл: ${error.message || 'ошибка'}`; }
    finally { buttons.forEach(button => { button.disabled = false; }); }
  }
  if (!window.letsTodo?.exportJson) {
    $('export-tasks').hidden = true;
    $('export-statistics').hidden = true;
    $('export-status').textContent = 'В этой версии приложения экспорт недоступен.';
  }
  $('export-tasks').addEventListener('click', () => exportData('tasks'));
  $('export-statistics').addEventListener('click', () => exportData('statistics'));
  window.addEventListener('lets-todo:page-shown', event => { if (event.detail === 'settings') { refresh(); refreshPreferences(); refreshPrivacy(); } });
  refresh();
  refreshUpdateInfo();
  refreshPreferences();
  refreshPrivacy();
})();
