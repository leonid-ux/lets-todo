(() => {
  const $ = id => document.getElementById(id);
  const icon = window.letsTodoIcons.render;
  const api = window.letsTodo?.sync;
  const isClient = Boolean(api?.isClient);
  let state = { available: false, devices: [], pending: [] };
  let countdown = null;
  let actionError = '';
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const dateTime = value => value ? new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';

  function render() {
    const available = Boolean(state.available);
    $('sync-service-status').textContent = actionError || state.error || (isClient ? (state.devices?.length ? 'Компьютер подключён. Обмен данными выполняется, пока приложение открыто.' : 'Подключите телефон и компьютер к одной Wi-Fi-сети.') : (available ? `Доступен в локальной сети · порт ${state.port}` : 'Локальный сервис недоступен'));
    $('sync-service-status').classList.toggle('is-error', !available || Boolean(actionError));
    $('sync-create-offer').disabled = !available || Boolean(state.offer);
    $('sync-offer').hidden = !state.offer;
    if (state.offer) {
      $('sync-qr').src = state.offer.qrDataUrl;
      $('sync-code').textContent = `${state.offer.code.slice(0, 3)} ${state.offer.code.slice(3)}`;
      $('sync-network-address').textContent = state.offer.addresses?.length ? `${state.offer.addresses.join(', ')}:${state.offer.port}` : `Порт ${state.offer.port}`;
      updateCountdown(); clearInterval(countdown); countdown = setInterval(updateCountdown, 1000);
    } else { clearInterval(countdown); countdown = null; $('sync-qr').removeAttribute('src'); }
    const devices = state.devices || [];
    if (isClient) {
      $('sync-now').hidden = !devices.length;
      $('sync-client-status').textContent = actionError || state.error || (state.lastSync ? `Последняя синхронизация: ${dateTime(state.lastSync)}` : 'Создайте код подключения в настройках Lets Todo на Windows.');
    }
    $('sync-device-list').innerHTML = devices.length ? devices.map(device => `<article class="sync-device"><span class="sync-device-icon">${icon(/android|ios/i.test(device.platform) ? 'smartphone' : 'monitor')}</span><div><strong>${escape(device.name)}</strong><small>${escape(device.platform)} · ${device.status === 'online' ? 'В сети' : `Не в сети · ${escape(dateTime(device.lastSeen || device.pairedAt))}`}</small></div><span class="sync-status-dot ${device.status === 'online' ? 'online' : ''}" title="${device.status === 'online' ? 'В сети' : 'Не в сети'}"></span><button class="ui-button ui-button--secondary" type="button" data-unpair="${escape(device.id)}">Отвязать</button></article>`).join('') : '<div class="settings-empty">Подключённых устройств пока нет.</div>';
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
    try { state = await api.createOffer(); render(); }
    catch (error) { await refresh(); actionError = error?.message || 'Не удалось создать код подключения'; render(); }
  });
  $('sync-cancel-offer').addEventListener('click', async () => { await api.cancelOffer(); refresh(); });
  $('sync-device-list').addEventListener('click', async event => { const id = event.target.closest('[data-unpair]')?.dataset.unpair; if (!id || !confirm('Отвязать это устройство? Для повторной синхронизации потребуется новое сопряжение.')) return; await api.unpairDevice(id); refresh(); });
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
    $('sync-create-offer').hidden = true;
    $('sync-client').hidden = false;
    const intro = $('sync-service-status').parentElement;
    intro.querySelector('h2').textContent = 'Подключить компьютер';
    intro.querySelector('p').textContent = 'Введите код из Lets Todo на Windows или отсканируйте QR-код с экрана компьютера.';
    async function connect(options) {
      $('sync-connect').disabled = true; $('sync-scan').disabled = true; actionError = '';
      $('sync-client-status').textContent = 'Ищем компьютер…';
      try {
        const request = await api.pair(options);
        $('sync-connect-code').value = '';
        showPairingRequest({ requestId: 'android', device: { name: request.name }, verificationCode: request.verificationCode });
      } catch (error) { actionError = error.message || 'Не удалось подключиться'; }
      finally { $('sync-connect').disabled = false; $('sync-scan').disabled = false; await refresh(); }
    }
    $('sync-connect-form').addEventListener('submit', event => { event.preventDefault(); connect({ code: $('sync-connect-code').value, host: $('sync-connect-host').value.trim() }); });
    $('sync-scan').addEventListener('click', async () => {
      try { const result = await api.scan(); if (!result.cancelled) await connect({ qr: result.value }); }
      catch (error) { actionError = error.message || 'Не удалось открыть камеру. Используйте код подключения.'; await refresh(); }
    });
    $('sync-now').addEventListener('click', () => { actionError = ''; $('sync-client-status').textContent = 'Синхронизация…'; window.dispatchEvent(new CustomEvent('lets-todo:sync-request')); });
    window.addEventListener('lets-todo:sync-finished', () => { actionError = ''; refresh(); });
    window.addEventListener('lets-todo:sync-error', event => { actionError = event.detail; refresh(); });
  }
  api?.onStateChanged(next => { state = next; render(); });
  api?.onPairingRequest(showPairingRequest);
  const updater = window.letsTodo?.updater;
  const androidUpdater = window.Capacitor?.getPlatform?.() === 'android';
  const installLabel = androidUpdater ? 'Установить обновление' : 'Перезапустить и установить';
  const updateDialog = $('update-dialog');
  let updateState = { status: 'idle' };
  const updateMessages = {
    idle: '', checking: 'Ищем новую версию…', 'up-to-date': 'У вас установлена последняя версия.',
    downloading: 'Скачиваем обновление…', downloaded: 'Обновление готово к установке.',
    unavailable: 'Проверка обновлений доступна в установленной Windows-версии приложения.',
    'install-permission': 'Разрешите установку обновлений и повторите установку.',
    installing: 'Подтвердите установку в системном окне Android.',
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
    $('check-for-update').disabled = updateState.status === 'checking' || updateState.status === 'downloading';
    $('check-for-update').textContent = updateState.status === 'checking' ? 'Проверяем…' : 'Проверить обновления';
    if (['available', 'downloaded', 'install-permission'].includes(updateState.status)) showUpdateDialog();
    if (updateDialog.open && ['downloading', 'downloaded', 'install-permission', 'installing'].includes(updateState.status)) {
      $('update-primary-action').textContent = updateState.status === 'downloading' ? `Скачивается: ${updateState.progress || 0}%` : installLabel;
      $('update-primary-action').disabled = ['downloading', 'installing'].includes(updateState.status);
    }
  }
  async function refreshUpdateInfo() {
    if (!window.letsTodo?.getAppInfo) return;
    const info = await window.letsTodo.getAppInfo();
    $('update-current-version').textContent = `Текущая версия: ${info.version}`;
    if (!info.isPackaged || !['win32', 'android'].includes(info.platform)) renderUpdate({ status: 'unavailable' });
    else if (updater) renderUpdate(await updater.getState());
  }
  $('check-for-update').addEventListener('click', async () => { if (updater) renderUpdate(await updater.check()); });
  $('update-primary-action').addEventListener('click', async () => {
    if (!updater) return;
    if (['downloaded', 'install-permission'].includes(updateState.status)) renderUpdate(await updater.install());
    else if (updateState.status === 'available') renderUpdate(await updater.download());
  });
  $('update-dialog-close').addEventListener('click', () => updateDialog.close());
  $('update-later').addEventListener('click', () => updateDialog.close());
  updater?.onStateChanged(renderUpdate);
  if (androidUpdater && updater) {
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
  if (window.letsTodo?.nativeTasks) {
    const companion = window.letsTodo.companion;
    $('android-device-settings').hidden = false;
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
    $('tray-setting').closest('label').hidden = true;
    $('overdue-summary-setting').addEventListener('change', async () => {
      try { await preferencesApi.set({ overdueSummaryEnabled: $('overdue-summary-setting').checked, notificationsEnabled: $('notifications-setting').checked || $('overdue-summary-setting').checked }); await refreshPreferences(); }
      catch (error) { $('android-notification-status').textContent = error.message; }
    });
    $('android-test-notification').addEventListener('click', async () => {
      try { const result = await companion.testNotification(); await refreshPreferences(); $('android-notification-status').textContent = result.shown ? 'Проверочное уведомление отправлено — откройте шторку.' : 'Уведомления запрещены. Разрешите их в системных настройках приложения.'; }
      catch (error) { $('android-notification-status').textContent = error.message; }
    });
    $('android-add-widget').addEventListener('click', async () => { const result = await companion.addWidget(); if (!result.supported) $('android-notification-status').textContent = 'Удерживайте свободное место на рабочем столе → Виджеты → Lets Todo.'; });
    $('android-exact-alarms').addEventListener('click', () => companion.requestExactAlarms());
    companion.addListener('resume', refreshPreferences);
  }
  const privacyApi = window.letsTodo?.privacy;
  async function refreshPrivacy() { if (!privacyApi) return; const status = await privacyApi.get(); const pinButton = $('privacy-pin-action'); const protectionButton = $('privacy-protection-action'); pinButton.textContent = status.hasPin ? 'Изменить PIN' : 'Установить PIN'; protectionButton.hidden = !status.hasPin; protectionButton.textContent = status.enabled ? 'Отключить защиту PIN' : 'Включить защиту PIN'; $('privacy-settings-status').textContent = status.hasPin ? (status.enabled ? 'Защита PIN включена.' : 'Личные записи открываются без PIN.') : 'PIN ещё не установлен.'; }
  $('privacy-open-action').addEventListener('click', () => window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: 'enter' })));
  $('privacy-pin-action').addEventListener('click', () => window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: $('privacy-pin-action').textContent.includes('Изменить') ? 'change' : 'setup' })));
  $('privacy-protection-action').addEventListener('click', async () => { const status = await privacyApi?.get?.(); if (!status) return; window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: status.enabled ? 'disable' : 'enable' })); });
  window.addEventListener('lets-todo:privacy-status-changed', refreshPrivacy);
  async function exportData(kind) {
    const source = window.letsTodoExports?.[kind]; if (!source || !window.letsTodo?.exportJson) return;
    $('export-status').textContent = 'Подготавливаем файл…';
    try { const result = await window.letsTodo.exportJson({ kind, data: source() }); $('export-status').textContent = result.saved ? 'Файл сохранён.' : ''; }
    catch (error) { $('export-status').textContent = `Не удалось сохранить файл: ${error.message || 'ошибка'}`; }
  }
  $('export-tasks').addEventListener('click', () => exportData('tasks'));
  $('export-statistics').addEventListener('click', () => exportData('statistics'));
  window.addEventListener('lets-todo:page-shown', event => { if (event.detail === 'settings') { refresh(); refreshPreferences(); refreshPrivacy(); } });
  refresh();
  refreshUpdateInfo();
  refreshPreferences();
  refreshPrivacy();
})();
