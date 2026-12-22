(() => {
  const t = window.letsTodoUi.t;
  const $ = id => document.getElementById(id);
  const icon = window.letsTodoIcons.render;
  const workspaceScroller = $("workspace-dialog");
  if (workspaceScroller && typeof ResizeObserver === "function" && !document.documentElement.classList.contains("platform-android")) {
    const track = document.createElement("div");
    const thumb = document.createElement("span");
    track.className = "workspace-overlay-scrollbar";
    thumb.className = "workspace-overlay-thumb";
    track.hidden = true;
    track.tabIndex = 0;
    track.setAttribute("role", "scrollbar");
    track.setAttribute("aria-controls", workspaceScroller.id);
    track.setAttribute("aria-label", window.letsTodoUi.locale?.startsWith("ru") ? "\u041f\u0440\u043e\u043a\u0440\u0443\u0442\u043a\u0430" : "Scroll");
    track.setAttribute("aria-orientation", "vertical");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", "0");
    track.append(thumb);
    workspaceScroller.append(track);
    workspaceScroller.classList.add("has-overlay-scrollbar");
    let max = 0, travel = 0, size = 0, drag = null, frame = 0;
    const update = () => {
      frame = 0;
      max = Math.max(0, workspaceScroller.scrollHeight - workspaceScroller.clientHeight);
      track.hidden = !workspaceScroller.open || max <= 1;
      if (track.hidden || !track.clientHeight) return;
      const length = track.clientHeight;
      size = Math.min(length, Math.max(24, length * workspaceScroller.clientHeight / workspaceScroller.scrollHeight));
      travel = length - size;
      const ratio = Math.min(1, Math.max(0, workspaceScroller.scrollTop / max));
      thumb.style.height = size + "px";
      thumb.style.transform = "translateY(" + ratio * travel + "px)";
      track.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(update); };
    const move = event => {
      if (drag === null || !travel) return;
      workspaceScroller.scrollTop = Math.min(1, Math.max(0, (event.clientY - track.getBoundingClientRect().top - drag) / travel)) * max;
    };
    track.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !travel) return;
      drag = event.target === thumb ? event.clientY - thumb.getBoundingClientRect().top : size / 2;
      track.focus({ preventScroll: true });
      track.setPointerCapture(event.pointerId);
      move(event);
    });
    track.addEventListener("pointermove", move);
    track.addEventListener("lostpointercapture", () => { drag = null; });
    track.addEventListener("keydown", event => {
      const y = workspaceScroller.scrollTop, page = workspaceScroller.clientHeight;
      const next = { ArrowUp: y - 40, ArrowDown: y + 40, PageUp: y - page, PageDown: y + page, Home: 0, End: max }[event.key];
      if (typeof next !== "number") return;
      event.preventDefault();
      event.stopPropagation();
      workspaceScroller.scrollTop = next;
    });
    const observer = new ResizeObserver(queue);
    observer.observe(workspaceScroller);
    workspaceScroller.querySelectorAll(".app-page").forEach(page => observer.observe(page));
    workspaceScroller.addEventListener("scroll", queue, { passive: true });
    workspaceScroller.addEventListener("close", queue);
    window.addEventListener("lets-todo:page-shown", queue);
  }
  const api = window.letsTodo?.sync;
  const isMember = () => state.client ?? Boolean(api?.isClient);
  let state = { available: false, devices: [], pending: [] };
  let countdown = null;
  let actionError = '';
  let pairingBusy = false;
  let scanning = false;
  let pairingIssue = null;
  let pairingMethod = '';
  let showMemberInvite = false;
  let offerDeadline = 0;
  let transferTimer = null;
  let transferError = '';
  let deviceActionError = '';
  let lastTransfer = 0;
  let devicesMarkup = '';
  const unpairingDevices = new Set();
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const dateTime = value => value ? window.letsTodoUi.calendarFormat({ dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const deviceType = platform => {
    const name = String(platform || '');
    if (/android|ios|iphone|ipad/i.test(name)) return t`Телефон · ${name || 'Android'}`;
    if (/windows|linux|mac|desktop/i.test(name)) return t`Компьютер · ${name}`;
    return name || t('Устройство');
  };

  function setPairingIssue(error, options) {
    const message = String(error?.message || error || '');
    if (/отклонен|отклонён|не подтвердил|rejected|declined/iu.test(message)) pairingIssue = { kind: 'declined' };
    else if (/ист[её]к|устарел|expired|invalid code|неверный.*код/iu.test(message)) pairingIssue = { kind: 'expired' };
    else if (/компьютер не найден|компьютер недоступен|устройство не найдено|устройство недоступно|соединение.*закрыто|timeout|timed out|refused|unreachable|unknownhost| failed to connect|network/iu.test(message)) pairingIssue = { kind: 'network', options };
    else pairingIssue = { kind: 'other', message: message ? t(message) : t('Не удалось подключиться.') };
  }
  function renderPairingFeedback() {
    const feedback = $('sync-pair-feedback');
    feedback.hidden = !pairingIssue;
    const manual = $('sync-pair-manual');
    manual.hidden = !(pairingIssue && pairingMethod === 'scan');
    manual.disabled = !state.available || pairingBusy || scanning || Boolean(state.pairing);
    if (!pairingIssue) return;
    const { kind } = pairingIssue;
    const messages = {
      expired: pairingMethod ? t('Код недействителен. Откройте новый код на основном устройстве.') : t('Срок действия кода истёк. Создайте новый код.'),
      declined: t('Подключение отклонено. Для новой попытки откройте новый код на основном устройстве.'),
      network: t('Устройство не отвечает. Проверьте общую сеть и откройте на нём Lets Todo.'),
      camera: t('Не удалось открыть камеру. Введите код подключения.'),
      other: pairingIssue.message,
    };
    $('sync-pair-message').textContent = messages[kind];
    const retry = $('sync-pair-retry');
    retry.hidden = !state.available;
    retry.disabled = pairingBusy || scanning || Boolean(state.pairing);
    retry.textContent = !pairingMethod ? t('Получить новый код')
      : kind === 'network' && pairingIssue.options ? t('Повторить подключение')
        : kind === 'camera' || pairingMethod === 'code' ? t('Ввести код') : t('Сканировать снова');
  }

  function bindPageTabs(page) {
    const tabs = [...$(page).querySelectorAll('.settings-tabs [role="tab"]')];
    function selectTab(selected, focus = false) {
      for (const tab of tabs) {
        const active = tab === selected;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        $(tab.getAttribute('aria-controls')).hidden = !active;
      }
      $('workspace-dialog').scrollTop = 0;
      if (selected.id === 'sync-tab-data') refreshDataSummary();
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
    return selected => selectTab(tabs.find(tab => tab.id === selected) || tabs[0]);
  }
  const selectSettingsTab = bindPageTabs('settings-page');
  const selectSyncTab = bindPageTabs('sync-page');
  let backupPrivacyReturn = false;
  window.addEventListener('lets-todo:privacy-configure', event => { if (event.detail === 'backup' && !$('sync-panel-data').hidden) backupPrivacyReturn = true; });
  window.addEventListener('lets-todo:settings-section', event => selectSettingsTab('settings-tab-' + event.detail));
  $('sync-scan').closest('.settings-actions').hidden = !api?.scan;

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
    const timestamp = Math.max(lastTransfer, Number(state.lastSync) || 0);
    const waiting = isMember() ? t('Откройте Lets Todo на основном устройстве и проверьте общую сеть.')
      : t('Откройте Lets Todo на другом устройстве группы, чтобы начать обмен.');
    const message = deviceActionError || (hasDevices && !state.available ? t('Синхронизация недоступна.') : '') || (!hasDevices ? '' : transferTimer ? (isMember() ? t('Синхронизация…') : t('Ждём обмена с другим устройством…'))
      : transferError || (timestamp ? t`Последний обмен: ${dateTime(timestamp)}` : waiting));
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle('is-error', Boolean(deviceActionError || transferError || (hasDevices && !state.available)));
  }

  function render() {
    const available = Boolean(state.available);
    const status = $('sync-service-status');
    const unavailableMessage = api
      ? t('Не удалось запустить локальную синхронизацию. Повторите проверку или перезапустите Lets Todo на этом устройстве.')
      : t('Для синхронизации откройте приложение Lets Todo на компьютере или Android.');
    const serviceMessage = available ? (pairingIssue ? '' : state.error) : [state.error, unavailableMessage].filter(Boolean).join(' ');
    const message = actionError || serviceMessage || '';
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle('is-error', !available || Boolean(actionError || state.error));
    $('sync-retry').hidden = !api || available;
    const offer = state.offer?.expiresAt > Date.now() ? state.offer : null;
    if (offer) offerDeadline = offer.expiresAt;
    else if (offerDeadline && offerDeadline <= Date.now()) {
      offerDeadline = 0;
      pairingIssue ||= { kind: 'expired' };
    }
    const devices = state.devices || [];
    const full = devices.length >= 4;
    const invite = $('sync-create-offer');
    const hintVisible = Boolean(api?.groupSync && isMember() && showMemberInvite && !full);
    invite.hidden = !(api?.createOffer || (api?.groupSync && isMember())) || full;
    invite.setAttribute('aria-expanded', String(Boolean(offer) || hintVisible));
    $('sync-group-full').hidden = !api?.groupSync || !full;
    $('sync-member-invite').hidden = !hintVisible;
    $('sync-host').hidden = !api?.createOffer || isMember();
    $('sync-client').hidden = !api?.pair || (api.groupSync && (isMember() || devices.length > 0));
    const progress = $('sync-pair-progress-text');
    const progressMessage = pairingBusy && pairingMethod
      ? (pairingMethod === 'scan' ? t('QR-код считан. Подключаемся…') : t('Ищем устройство…'))
      : scanning ? t('Открываем камеру…') : '';
    progress.previousElementSibling.hidden = !progressMessage;
    if (progress.textContent !== progressMessage) progress.textContent = progressMessage;
    invite.disabled = pairingBusy || Boolean(state.pairing) || (!available && !isMember());
    $('sync-connect').disabled = !available || pairingBusy || scanning || Boolean(state.pairing);
    $('sync-scan').disabled = !available || pairingBusy || scanning || Boolean(state.pairing);
    $('sync-offer').hidden = !offer;
    if (offer) {
      if ($('sync-qr').getAttribute('src') !== state.offer.qrDataUrl) $('sync-qr').src = state.offer.qrDataUrl;
      $('sync-code').textContent = `${state.offer.code.slice(0, 3)} ${state.offer.code.slice(3)}`;
      $('sync-network-address').textContent = state.offer.addresses?.length ? `${state.offer.addresses.join(', ')}:${state.offer.port}` : t`Порт ${state.offer.port}`;
      updateCountdown(); clearInterval(countdown); countdown = setInterval(updateCountdown, 1000);
    } else { clearInterval(countdown); countdown = null; $('sync-qr').removeAttribute('src'); }
    const capacity = $('sync-device-capacity');
    if (capacity) {
      capacity.hidden = !available || (!api?.groupSync && isMember());
      capacity.textContent = api?.groupSync
        ? t`В группе ${devices.length + 1} из 5 устройств, включая это`
        : t`Сопряжено ${devices.length + 1} из 5 устройств · этот компьютер — главный`;
    }
    const markup = devices.length ? devices.map(device => {
      const lastConnectedAt = Number(device.lastConnectedAt || device.lastSeen || device.pairedAt) || 0;
      const status = device.status === 'online'
        ? (lastConnectedAt ? t`В сети · подключено ${dateTime(lastConnectedAt)}` : t('В сети'))
        : (lastConnectedAt ? t`Не в сети · последнее подключение ${dateTime(lastConnectedAt)}` : t('Не подключалось'));
      const pairedAt = Number(device.pairedAt) || 0;
      const paired = pairedAt ? '<small>' + escape(t`В группе с ${dateTime(pairedAt)}`) + '</small>' : '';
      const main = api?.groupSync && isMember() && device.canUnpair !== false;
      const action = device.canUnpair === false ? '' : t.html`<button class="ui-button ui-button--secondary" type="button" data-unpair="${escape(device.id)}" aria-label="Отвязать ${escape(device.name)}" ${unpairingDevices.has(device.id) ? 'disabled' : ''}>${main ? t('Выйти из группы') : t('Отвязать')}</button>`;
      return t.html`<article class="sync-device"><span class="sync-device-icon">${icon(/android|ios|iphone|ipad/i.test(device.platform) ? 'smartphone' : 'monitor')}</span><div><strong>${escape(device.name)}</strong><small>${escape(deviceType(device.platform))}${main ? t(' · основное устройство') : ''}</small><small>${escape(status)}</small>${paired}</div>${action}</article>`;
    }).join('') : t.markup('<p class="settings-empty">Подключённых устройств пока нет.</p>');
    if (markup !== devicesMarkup) {
      const focusedDevice = document.activeElement?.dataset.unpair;
      $('sync-device-list').innerHTML = markup;
      if (focusedDevice) $('sync-device-list').querySelector(`[data-unpair="${CSS.escape(focusedDevice)}"]`)?.focus({ preventScroll: true });
      devicesMarkup = markup;
    }
    renderPairingFeedback();
    renderTransfer();
    const pending = state.pending?.[0];
    const dialog = $('pair-request-dialog');
    if (dialog.open && dialog.dataset.requestId !== 'join' && !$('pair-accept').disabled &&
        !state.pending?.some(request => request.requestId === dialog.dataset.requestId)) dialog.close();
    if (pending) showPairingRequest(pending);
  }

  function updateCountdown() {
    if (!state.offer) return;
    const seconds = Math.max(0, Math.ceil((state.offer.expiresAt - Date.now()) / 1000));
    $('sync-offer-expiry').textContent = seconds ? t`Код действует ещё ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : t('Срок действия кода истёк');
    if (!seconds) render();
  }

  function showPairingRequest(request) {
    const dialog = $('pair-request-dialog');
    if (dialog.open && dialog.dataset.requestId !== request.requestId) return;
    $('pair-device-name').textContent = request.device.name;
    $('pair-verification-code').textContent = `${request.verificationCode.slice(0, 3)} ${request.verificationCode.slice(3)}`;
    $('pair-request-dialog').querySelector('.pair-verification span').textContent = t('Сверьте код на обоих устройствах');
    dialog.dataset.requestId = request.requestId;
    if (!dialog.open) dialog.showModal();
  }

  async function refresh() {
    if (api) {
      try { state = await api.getState(); }
      catch (error) { state = { available: false, devices: [], pending: [], error: error?.message }; }
    }
    render();
  }
  $('sync-retry').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    actionError = '';
    await refresh();
    button.disabled = false;
    const target = button.hidden ? (isMember() ? $('sync-devices-heading') : $('sync-create-offer')) : button;
    (target.hidden || target.disabled ? $('sync-connections-heading') : target).focus({ preventScroll: true });
  });
  async function createPairOffer() {
    if (pairingBusy || !state.available) return;
    actionError = ''; pairingIssue = null; pairingMethod = ''; offerDeadline = 0; pairingBusy = true;
    $('sync-create-offer').disabled = true;
    $('sync-pair-retry').disabled = true;
    try { state = await api.createOffer(); }
    catch (error) { setPairingIssue(error || t('Не удалось создать код подключения')); }
    finally { pairingBusy = false; render(); }
    if (!pairingIssue) $('sync-cancel-offer').focus({ preventScroll: true });
  }
  $('sync-create-offer').addEventListener('click', () => {
    if (isMember()) { showMemberInvite = !showMemberInvite; render(); return; }
    if (state.offer?.expiresAt > Date.now()) $('sync-cancel-offer').focus({ preventScroll: true });
    else createPairOffer();
  });
  $('sync-cancel-offer').addEventListener('click', async () => {
    try { offerDeadline = 0; pairingIssue = null; await api.cancelOffer(); await refresh(); $('sync-create-offer').focus({ preventScroll: true }); }
    catch (error) { actionError = error.message || t('Не удалось отменить подключение'); render(); }
  });
  $('sync-device-list').addEventListener('click', event => {
    const id = event.target.closest('[data-unpair]')?.dataset.unpair;
    const device = state.devices?.find(item => item.id === id);
    if (!api || !device || unpairingDevices.has(id)) return;
    const leaving = api.groupSync && isMember();
    const focusTarget = () => $('sync-device-list').querySelector(`[data-unpair="${CSS.escape(id)}"]:not(:disabled)`) || $('sync-devices-heading');
    window.letsTodoConfirmDestructiveAction({
      title: leaving ? t('Выйти из группы?') : t('Отвязать устройство?'),
      description: leaving ? t('Синхронизация с группой остановится. Записи на этом устройстве сохранятся.') : t`${device.name}. Для синхронизации с ним потребуется новое подключение.`,
      confirmLabel: leaving ? t('Выйти из группы') : t('Отвязать'),
      returnFocus: focusTarget,
      async onConfirm() {
        if (!state.devices?.some(item => item.id === id)) return focusTarget().focus({ preventScroll: true });
        unpairingDevices.add(id);
        deviceActionError = '';
        render();
        try { await api.unpairDevice(id); await refresh(); }
        catch (error) { deviceActionError = error.message || t('Не удалось отвязать устройство. Повторите попытку.'); }
        finally {
          unpairingDevices.delete(id);
          render();
          if (document.activeElement === document.body || !document.activeElement?.isConnected) focusTarget().focus({ preventScroll: true });
        }
      },
    });
  });
  async function finishPairing(accepted) {
    const dialog = $('pair-request-dialog');
    const joining = dialog.dataset.requestId === 'join';
    $('pair-accept').disabled = true; $('pair-reject').disabled = true;
    try {
      if (joining && accepted) { $('pair-accept').textContent = t('Подтвердите на основном устройстве…'); }
      const result = await api.confirmPairing(dialog.dataset.requestId, accepted);
      if (result === false) throw new Error(t('Срок действия кода истёк'));
      dialog.close();
      window.letsTodo?.haptics?.feedback(accepted ? 'success' : 'light');
      offerDeadline = 0;
      actionError = '';
      pairingIssue = accepted ? null : { kind: 'declined' };
      if (joining && accepted) window.dispatchEvent(new CustomEvent('lets-todo:sync-request'));
    } catch (error) { window.letsTodo?.haptics?.feedback('error'); setPairingIssue(error || t('Не удалось завершить подключение')); dialog.close(); }
    finally { $('pair-accept').disabled = false; $('pair-reject').disabled = false; $('pair-accept').textContent = t('Коды совпадают'); await refresh(); }
  }
  $('pair-reject').addEventListener('click', () => finishPairing(false));
  $('pair-accept').addEventListener('click', () => finishPairing(true));
  $('pair-request-dialog').addEventListener('cancel', event => {
    event.preventDefault();
    if (!$('pair-reject').disabled) finishPairing(false);
  });
  if (api?.pair) {
    async function connect(options) {
      if (pairingBusy || !state.available || state.pairing) return;
      pairingMethod = options.qr ? 'scan' : 'code';
      pairingBusy = true; actionError = ''; pairingIssue = null; render();
      try {
        const request = await api.pair(options);
        $('sync-connect-code').value = '';
        $('sync-code-options').open = false;
        showPairingRequest({ requestId: 'join', device: { name: request.name }, verificationCode: request.verificationCode });
      } catch (error) {
        setPairingIssue(error, options);
      }
      finally { pairingBusy = false; await refresh(); }
    }
    $('sync-connect-form').addEventListener('submit', event => { event.preventDefault(); connect({ code: $('sync-connect-code').value, host: $('sync-connect-host').value.trim() }); });
    async function scan() {
      if (scanning || pairingBusy || state.pairing) return;
      pairingMethod = 'scan';
      scanning = true; pairingIssue = null; render();
      try {
        const result = await api.scan();
        scanning = false;
        if (!result.cancelled) await connect({ qr: result.value });
      }
      catch { pairingIssue = { kind: 'camera' }; }
      finally { scanning = false; render(); }
    }
    if (api.scan) $('sync-scan').addEventListener('click', scan);
    const showManualCode = () => {
      $('sync-code-options').open = true;
      $('sync-connect-code').focus();
      $('sync-connect-code').select();
    };
    $('sync-pair-manual').addEventListener('click', showManualCode);
    $('sync-pair-retry').addEventListener('click', () => {
      if (!pairingIssue) return;
      if (!pairingMethod) return createPairOffer();
      if (pairingIssue.kind === 'network' && pairingIssue.options) return connect(pairingIssue.options);
      if (api.scan && pairingIssue.kind !== 'camera' && pairingMethod === 'scan') return scan();
      showManualCode();
    });
  } else $('sync-pair-retry').addEventListener('click', createPairOffer);
  let syncNoticeTimer;
  const syncNotice = $('sync-notice');
  function hideSyncNotice() {
    clearTimeout(syncNoticeTimer);
    syncNotice.hidden = true;
  }
  window.letsTodoNotices.enableSwipe(syncNotice, hideSyncNotice);
  function showSyncNotice(message) {
    const surface = document.querySelector('#workspace-dialog[open]') || document.body;
    if (syncNotice.parentElement !== surface) surface.append(syncNotice);
    syncNotice.hidden = false;
    if (syncNotice.textContent !== message) syncNotice.textContent = message;
    window.letsTodoSubtasks?.positionNotice(syncNotice);
    clearTimeout(syncNoticeTimer);
    syncNoticeTimer = setTimeout(hideSyncNotice, 3500);
  }
  function finishTransfer(error = '', changesSent = false) {
    const requested = Boolean(transferTimer);
    clearTimeout(transferTimer);
    transferTimer = null;
    transferError = error;
    if (!error) lastTransfer = Date.now();
    renderTransfer();
    if (requested || changesSent) showSyncNotice(error || t('Синхронизация завершена'));
    if (isMember()) refresh();
  }
  $('sync-now').addEventListener('click', () => {
    if (!api || transferTimer || !state.devices?.length) return;
    transferError = '';
    deviceActionError = '';
    transferTimer = setTimeout(() => finishTransfer(t('Устройство не ответило. Откройте Lets Todo на обоих устройствах и проверьте Wi-Fi.')), 15000);
    renderTransfer();
    showSyncNotice(t('Синхронизация…'));
    window.dispatchEvent(new CustomEvent('lets-todo:sync-request'));
  });
  window.addEventListener('lets-todo:sync-finished', event => finishTransfer('', event.detail?.changesSent));
  window.addEventListener('lets-todo:sync-error', event => finishTransfer(event.detail));
  window.addEventListener('lets-todo:data-changed', event => {
    if (event.detail?.source === 'sync') showSyncNotice(t('Синхронизация завершена'));
  });
  api?.onStateChanged(next => { state = next; render(); });
  api?.onPairingRequest(showPairingRequest);
  const updater = window.letsTodo?.updater;
  const updateDialog = $('update-dialog');
  const updateNotice = $('update-notice');
  const androidApp = document.documentElement.classList.contains('platform-android');
  const installLabel = androidApp ? t('Установить обновление') : t('Перезапустить и установить');
  let updateState = { status: 'idle' };
  let canCheckForUpdates = false;
  let updateCheckRequested = false;
  let dismissedUpdateVersion;
  let checkedAndroidOnLaunch = false;
  let updateAction = null;
  let updateRetryAction = null;
  let dialogReleaseInfo = null;
  const canRetryUpdate = () => updateState.status === 'error' && Boolean(updateRetryAction);
  const updateMessages = {
    idle: '', checking: t('Ищем новую версию…'), 'up-to-date': t('У вас установлена последняя версия.'),
    downloading: t('Скачиваем обновление…'), downloaded: t('Обновление готово к установке.'),
    unavailable: t('В этой версии приложения проверка обновлений недоступна.'),
  };
  function readableReleaseNotes(value) {
    const source = String(value || '').trim();
    if (!source) return t('Описание изменений не добавлено.');
    if (!/<[a-z][\s\S]*>/i.test(source)) return source;
    const withBreaks = source.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, '• ');
    const document = new DOMParser().parseFromString(withBreaks, 'text/html');
    return (document.body.textContent || '').replace(/\n\s*\n\s*\n/g, '\n\n').trim() || t('Описание изменений не добавлено.');
  }
  function showUpdateDialog() {
    if ((!updateState.info && !canRetryUpdate()) || updateDialog.open) return;
    renderUpdateDialog();
    updateDialog.showModal();
    renderUpdateNotice();
  }
  function renderUpdateDialog() {
    const status = updateState.status;
    const action = $('update-primary-action');
    const message = $('update-dialog-status');
    const release = dialogReleaseInfo;
    $('update-dialog-title').textContent = release ? t`Версия ${release.version}` : t('Обновление приложения');
    $('update-dialog-summary').hidden = !release;
    const notes = $('update-release-notes');
    notes.hidden = !release;
    const notesText = release ? readableReleaseNotes(release.releaseNotes) : '';
    if (notes.textContent !== notesText) notes.textContent = notesText;
    if (canRetryUpdate()) action.textContent = t('Повторить');
    else if (status === 'checking') action.textContent = t('Проверяем…');
    else if (status === 'downloaded' || status === 'installing' || status === 'install-permission') action.textContent = installLabel;
    else if (status === 'downloading') action.textContent = t`Скачивается: ${updateState.progress || 0}%`;
    else action.textContent = t('Скачать обновление');
    action.disabled = Boolean(updateAction) || (!canRetryUpdate() && !['available', 'downloaded'].includes(status));
    action.hidden = ['up-to-date', 'unavailable'].includes(status) || (status === 'error' && !canRetryUpdate());
    message.textContent = t(updateState.error || updateState.reason || (['checking', 'up-to-date', 'unavailable'].includes(status) ? updateMessages[status] : '') || '');
    message.hidden = !message.textContent;
    message.classList.toggle('is-error', status === 'error');
  }
  function renderUpdateNotice() {
    const surface = document.querySelector('#workspace-dialog[open]') || document.body;
    if (updateNotice.parentElement !== surface) surface.append(updateNotice);
    const version = updateState.info?.version;
    const available = ['available', 'downloaded'].includes(updateState.status);
    updateNotice.hidden = !available || !version || version === dismissedUpdateVersion || updateDialog.open;
    const title = $('update-notice-title');
    const message = updateState.status === 'downloaded' ? t`Версия ${version} готова к установке` : t`Доступна версия ${version}`;
    if (available && version && title.textContent !== message) title.textContent = message;
  }
  function renderUpdate(next) {
    if (next?.status) {
      const failedAction = updateAction || (updateState.status === 'checking' ? 'check' : updateState.status === 'downloading' ? 'download' : updateRetryAction);
      updateRetryAction = next.status === 'error' && ['check', 'download'].includes(failedAction) && typeof updater?.[failedAction] === 'function' ? failedAction : null;
      updateState = next;
      if (next.info?.version) {
        const earlier = dialogReleaseInfo?.version === next.info.version ? dialogReleaseInfo : null;
        dialogReleaseInfo = { ...next.info, releaseNotes: next.info.releaseNotes ?? earlier?.releaseNotes };
      } else if (['up-to-date', 'unavailable'].includes(next.status)) dialogReleaseInfo = null;
    }
    const status = $('update-status');
    const info = updateState.info;
    let message = t(updateState.error || updateState.reason || updateMessages[updateState.status] || '');
    if (updateState.status === 'available' && info) message = t`Доступна версия ${info.version}. Посмотрите, что нового.`;
    if (updateState.status === 'unavailable' && !updateCheckRequested) message = '';
    if (updateState.status === 'downloading') message = t`Скачиваем версию ${info?.version || ''}: ${updateState.progress || 0}%.`;
    status.textContent = message;
    status.classList.toggle('is-error', updateState.status === 'error');
    status.classList.toggle('is-available', ['available', 'downloaded'].includes(updateState.status));
    $('check-for-update').disabled = Boolean(updateAction) || ['checking', 'downloading', 'installing', 'install-permission'].includes(updateState.status);
    $('check-for-update').textContent = updateState.status === 'checking' ? t('Проверяем…') : t('Проверить обновления');
    renderUpdateNotice();
    if (updateDialog.open) renderUpdateDialog();
  }
  async function refreshUpdateInfo() {
    try {
      const info = await window.letsTodo?.getAppInfo?.();
      if (info?.version) $('update-current-version').textContent = t`Текущая версия: ${info.version}`;
      canCheckForUpdates = Boolean(updater && info?.isPackaged && ['win32', 'android'].includes(info.platform));
      renderUpdate(canCheckForUpdates ? await updater.getState() : { status: 'unavailable' });
      if (canCheckForUpdates && androidApp && !checkedAndroidOnLaunch && updateState.status === 'idle') {
        checkedAndroidOnLaunch = true;
        await runUpdate('check');
      }
    } catch (error) { renderUpdate({ status: 'error', error: error.message }); }
  }
  async function runUpdate(action) {
    if (updateAction || typeof updater?.[action] !== 'function') return;
    updateAction = action;
    if (action === 'check' || action === 'download') {
      renderUpdate({ status: action === 'check' ? 'checking' : 'downloading', info: updateState.info, progress: 0 });
    } else renderUpdate();
    try {
      const next = await updater[action]();
      // The Windows bridge returns true when the restart has been queued.
      renderUpdate(action === 'install' && next === true ? { ...updateState, status: 'installing' } : next);
    } catch (error) { renderUpdate({ status: 'error', error: error.message }); }
    finally { updateAction = null; renderUpdate(); }
  }
  $('check-for-update').addEventListener('click', async () => {
    updateCheckRequested = true;
    if (!canCheckForUpdates) { renderUpdate({ status: 'unavailable' }); return; }
    if (['available', 'downloaded'].includes(updateState.status) || canRetryUpdate()) showUpdateDialog();
    else {
      await runUpdate('check');
      if (updateState.status === 'available' || canRetryUpdate()) showUpdateDialog();
    }
  });
  $('open-update-details').addEventListener('click', showUpdateDialog);
  function hideUpdateNotice() {
    dismissedUpdateVersion = updateState.info?.version;
    renderUpdateNotice();
  }
  $('dismiss-update-notice').addEventListener('click', hideUpdateNotice);
  window.letsTodoNotices.enableSwipe(updateNotice, hideUpdateNotice);
  $('update-primary-action').addEventListener('click', async () => {
    if (!updater || updateAction) return;
    if (canRetryUpdate()) await runUpdate(updateRetryAction);
    else if (updateState.status === 'downloaded') await runUpdate('install');
    else if (updateState.status === 'available') await runUpdate('download');
  });
  $('update-dialog-close').addEventListener('click', () => updateDialog.close());
  $('update-later').addEventListener('click', () => {
    dismissedUpdateVersion = updateState.info?.version;
    updateDialog.close();
    renderUpdateNotice();
  });
  updateDialog.addEventListener('close', renderUpdateNotice);
  window.addEventListener('lets-todo:page-shown', renderUpdateNotice);
  updater?.onStateChanged(renderUpdate);
  const preferencesApi = window.letsTodo?.preferences;
  async function refreshPreferences() { if (!preferencesApi) return; const values = await preferencesApi.get(); $('notifications-setting').checked = values.notificationsEnabled !== false; $('sync-notifications-setting').checked = values.syncNotificationsEnabled !== false; $('tray-setting').checked = Boolean(values.minimizeToTray); $('windows-startup-row').hidden = values.platform !== 'win32'; $('windows-startup-setting').checked = Boolean(values.launchAtLogin); if (window.letsTodo?.nativeTasks) { $('overdue-summary-setting').checked = values.overdueSummaryEnabled; $('android-exact-alarms').hidden = values.exactAlarms; $('android-notification-status').textContent = !values.notificationPermission ? t('Разрешите уведомления переключателем «Оповещения» или кнопкой проверки.') : values.exactAlarms ? t('Уведомления разрешены. Точные напоминания включены.') : t('Уведомления разрешены. Для напоминаний без задержки включите точные напоминания.'); } }
  async function savePreferences() { if (!preferencesApi) return; const values = await preferencesApi.set({ notificationsEnabled: $('notifications-setting').checked, minimizeToTray: $('tray-setting').checked }); $('notifications-setting').checked = values.notificationsEnabled; $('tray-setting').checked = values.minimizeToTray; }
  $('notifications-setting').addEventListener('change', savePreferences);
  $('tray-setting').addEventListener('change', savePreferences);
  $('windows-startup-setting').addEventListener('change', async () => { try { const values = await preferencesApi.set({ launchAtLogin: $('windows-startup-setting').checked }); $('windows-startup-setting').checked = Boolean(values.launchAtLogin); } catch (error) { console.error(error); await refreshPreferences(); } });
  $('sync-notifications-setting').addEventListener('change', async () => { if (!preferencesApi) return; try { await preferencesApi.set({ syncNotificationsEnabled: $('sync-notifications-setting').checked }); } catch (error) { console.error(error); } });
  $('desktop-window-settings').hidden = document.documentElement.classList.contains('platform-android');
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
      try { const result = await companion.testNotification(); await refreshPreferences(); $('android-notification-status').textContent = result.shown ? t('Проверочное уведомление отправлено — откройте шторку.') : t('Уведомления запрещены. Разрешите их в системных настройках приложения.'); }
      catch (error) { $('android-notification-status').textContent = error.message; }
    });
    $('android-add-widget').addEventListener('click', async () => { const result = await companion.addWidget(); if (!result.supported) $('android-widget-status').textContent = t('Удерживайте свободное место на рабочем столе → Виджеты → Lets Todo.'); });
    $('android-add-habit-widget').addEventListener('click', async () => { const result = await companion.addWidget({ habits: true }); if (!result.supported) $('android-widget-status').textContent = t('Удерживайте свободное место на рабочем столе → Виджеты → Lets Todo — привычки.'); });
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
        status.textContent = message || (state.available ? '' : t('Установите код блокировки телефона в настройках Android.'));
      } catch {
        status.textContent = t('Не удалось прочитать настройки защиты телефона.');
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
          if (!result.ok) message = result.message || t('Настройка не изменена.');
        } catch { message = t('Не удалось подтвердить действие на телефоне.'); }
        await refreshDeviceProtection(message);
      });
    }
    window.addEventListener('lets-todo:page-shown', event => { if (event.detail === 'settings') refreshDeviceProtection(); });
  }
  $('app-privacy-settings').hidden = !privacyApi && !deviceProtection;
  $('settings-pin-controls').hidden = !privacyApi;
  async function refreshPrivacy() {
    if (!privacyApi) return;
    const status = await privacyApi.get();
    $('privacy-pin-title').textContent = status.hasPin ? t('Изменить PIN') : t('Установить PIN');
    $('privacy-pin-description').textContent = status.hasPin ? t('Заменить код для личных записей.') : t('Выбрать код для личных записей.');
    $('privacy-protection-action').hidden = !status.hasPin;
    $('privacy-protection-title').textContent = status.enabled ? t('Отключить защиту PIN') : t('Включить защиту PIN');
    $('privacy-protection-description').textContent = status.enabled ? t('Открывать личные записи без запроса PIN.') : t('Запрашивать PIN при входе в личные записи.');
    $('privacy-settings-status').textContent = status.hasPin ? (status.enabled ? t('Включена') : t('Выключена')) : t('PIN не установлен');
    $('privacy-settings-lock').hidden = !(status.hasPin && status.enabled);
  }
  $('privacy-pin-action').addEventListener('click', async () => {
    const status = await privacyApi?.get?.();
    if (status) window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: status.hasPin ? 'change' : 'setup' }));
  });
  $('privacy-protection-action').addEventListener('click', async () => { const status = await privacyApi?.get?.(); if (!status) return; window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: status.enabled ? 'disable' : 'enable' })); });
  window.addEventListener('lets-todo:privacy-status-changed', refreshPrivacy);
  async function exportData(kind) {
    const source = window.letsTodoExports?.[kind]; if (!source || !window.letsTodo?.exportJson) return;
    const buttons = [$('export-tasks'), $('export-statistics')];
    buttons.forEach(button => { button.disabled = true; });
    $('export-status').textContent = t('Подготавливаем файл…');
    try { const result = await window.letsTodo.exportJson({ kind, data: source() }); $('export-status').textContent = result.saved ? t('Файл сохранён.') : ''; }
    catch (error) { $('export-status').textContent = t`Не удалось сохранить файл: ${error.message || t('ошибка')}`; }
    finally { buttons.forEach(button => { button.disabled = false; }); }
  }
  if (!window.letsTodo?.exportJson) {
    $('export-tasks').hidden = true;
    $('export-statistics').hidden = true;
    $('export-status').textContent = t('В этой версии приложения экспорт недоступен.');
  }
  $('export-tasks').addEventListener('click', () => exportData('tasks'));
  $('export-statistics').addEventListener('click', () => exportData('statistics'));
  const deleteAllButton = $('delete-all-data');
  const deleteAllStatus = $('delete-all-data-status');
  const recordCollections = ['tasks', 'task-tags', 'habits', 'events', 'timers', 'habit-history', 'timer-sessions'];
  const collectionKey = name => 'lets-todo.' + name + '.v1';
  function refreshDataSummary() {
    const locale = document.documentElement.lang;
    const number = new Intl.NumberFormat(locale);
    const encoder = new TextEncoder();
    let bytes = 0;
    const counts = Object.fromEntries(recordCollections.map(name => {
      const raw = localStorage.getItem(collectionKey(name));
      let count = 0;
      try {
        const data = JSON.parse(raw);
        if (name === 'habit-history' && data && typeof data === 'object' && !Array.isArray(data)) {
          count = Object.values(data).reduce((total, dates) => total + Object.keys(dates || {}).length, 0);
        } else if (Array.isArray(data)) count = data.length;
      } catch { /* Invalid data is not a readable record. */ }
      if (count) bytes += encoder.encode(raw).byteLength;
      return [name, count];
    }));
    $('stored-tasks-count').textContent = number.format(counts.tasks);
    $('stored-habits-count').textContent = number.format(counts.habits + counts.events + counts.timers);
    $('stored-tags-count').textContent = number.format(counts['task-tags']);
    $('stored-history-count').textContent = number.format(counts['habit-history'] + counts['timer-sessions']);
    const [unit, scale] = bytes >= 1000000 ? ['megabyte', 1000000] : bytes >= 1000 ? ['kilobyte', 1000] : ['byte', 1];
    $('stored-data-size').textContent = new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: 1 }).format(bytes / scale);
  }
  const refreshVisibleDataSummary = () => {
    if (!$('sync-page').hidden && !$('sync-panel-data').hidden) refreshDataSummary();
  };
  window.addEventListener('lets-todo:data-changed', refreshVisibleDataSummary);
  window.addEventListener('storage', event => { if (!event.key || recordCollections.some(name => collectionKey(name) === event.key)) refreshVisibleDataSummary(); });
  // Clear record collections only. Keep the profile, preferences, PIN and pairings.
  const clearEntries = () => {
    const changes = recordCollections.map(name => ({ key: collectionKey(name), newValue: name === 'habit-history' ? '{}' : '[]' }));
    for (const { key, newValue } of changes) localStorage.setItem(key, newValue);
    window.dispatchEvent(new CustomEvent('lets-todo:entries-cleared'));
    for (const { key, newValue } of changes) window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
    window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
  };
  deleteAllButton.addEventListener('click', () => {
    if (deleteAllButton.disabled) return;
    window.letsTodoConfirmDestructiveAction({
      title: t('Удалить все записи?'),
      description: t('Задачи, привычки, теги и история, включая личные записи, будут удалены без возможности отмены. Удаление общих записей передастся при синхронизации. Профиль, PIN и настройки сохранятся.'),
      confirmLabel: t('Удалить всё'),
      returnFocus: deleteAllButton,
      async onConfirm() {
        deleteAllButton.disabled = true;
        deleteAllStatus.textContent = '';
        try {
          if (window.letsTodoClearSyncedEntries) await window.letsTodoClearSyncedEntries(clearEntries);
          else clearEntries();
          deleteAllStatus.textContent = t('Все записи удалены.');
        } catch { deleteAllStatus.textContent = t('Не удалось удалить записи. Повторите попытку.'); }
        finally { deleteAllButton.disabled = false; deleteAllButton.focus({ preventScroll: true }); }
      },
    });
  });
  window.addEventListener('lets-todo:page-shown', event => {
    if (event.detail === 'settings') { refreshPreferences(); refreshPrivacy(); refreshVisibleDataSummary(); }
    if (event.detail === 'sync') { selectSyncTab(backupPrivacyReturn ? 'sync-tab-data' : 'sync-tab-connections'); backupPrivacyReturn = false; refresh(); }
  });
  refresh();
  refreshUpdateInfo();
  refreshPreferences();
  refreshPrivacy();
  window.letsTodoUi.bindSettings();
  if (sessionStorage.getItem('lets-todo.ui.restore-settings')) {
    sessionStorage.removeItem('lets-todo.ui.restore-settings');
    window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'settings' }));
    $('app-language-trigger').focus({ preventScroll: true });
  }
})();
