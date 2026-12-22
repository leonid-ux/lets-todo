(() => {
  const t = window.letsTodoUi.t;
  const api = window.letsTodo?.sync;
  if (!api) return;
  const keys = {
    tasks: 'lets-todo.tasks.v1', habits: 'lets-todo.habits.v1', events: 'lets-todo.events.v1',
    timers: 'lets-todo.timers.v1', habitHistory: 'lets-todo.habit-history.v1', timerSessions: 'lets-todo.timer-sessions.v1', profile: 'lets-todo.profile.v1', taskTags: 'lets-todo.task-tags.v1',
  };
  const metaKey = 'lets-todo.sync-meta.v1';
  const writePendingKey = 'lets-todo.sync-write-pending.v1';
  const collectionNames = Object.keys(keys);
  const storageKeys = [...Object.values(keys), metaKey, writePendingKey];
  const objectRecord = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const invalidStorage = () => new Error(t('Синхронизация остановлена: локальные данные повреждены или отсутствуют. Восстановите резервную копию.'));
  const parseStored = (raw, fallback) => {
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch (_) { throw invalidStorage(); }
  };
  function readMeta(raw) {
    const meta = parseStored(raw, { clock: 0, collections: {} });
    if (!objectRecord(meta) || !objectRecord(meta.collections) || !Number.isSafeInteger(meta.clock) || meta.clock < 0) throw invalidStorage();
    for (const name of collectionNames) {
      if (!Object.hasOwn(meta.collections, name)) continue;
      const records = meta.collections[name];
      if (!objectRecord(records)) throw invalidStorage();
      for (const record of Object.values(records)) {
        if (!objectRecord(record) || !record.revision?.deviceId || !Number.isSafeInteger(record.revision.counter) || record.revision.counter < 0 || (!record.deleted && !objectRecord(record.value))) throw invalidStorage();
      }
    }
    return meta;
  }
  function readCollection(name, raw, previous) {
    if (raw == null && Object.values(previous || {}).some(record => !record.deleted)) throw invalidStorage();
    const value = parseStored(raw, name === 'habitHistory' ? {} : []);
    if (name === 'habitHistory') {
      if (!objectRecord(value) || Object.values(value).some(days => !objectRecord(days))) throw invalidStorage();
    } else {
      if (!Array.isArray(value)) throw invalidStorage();
      const ids = new Set();
      for (const item of value) {
        if (!objectRecord(item)) throw invalidStorage();
        // Pre-sync timer history may lack a session ID. Keep those local as before.
        if (name === 'timerSessions' && item.id == null && item.timerId != null && item.startedAt != null && Number.isFinite(Number(item.startedAt))) continue;
        if ((typeof item.id !== 'string' && typeof item.id !== 'number') || !String(item.id).trim() || ids.has(String(item.id))) throw invalidStorage();
        ids.add(String(item.id));
      }
    }
    return value;
  }
  const readStorage = () => Object.fromEntries(storageKeys.map(key => [key, localStorage.getItem(key)]));
  const storageMatches = raw => storageKeys.every(key => localStorage.getItem(key) === raw[key]);
  // Java and JavaScript serialize object keys in different orders.
  const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])])) : value;
  const stable = value => JSON.stringify(normalize(value));
  const hash = async serialized => {
    const bytes = new TextEncoder().encode(serialized);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  };
  let deviceId = 'local';
  let captureTimer = null;
  let applying = false;
  const privateEntryIds = data => new Set(['habits', 'events', 'timers'].flatMap(name => data[name]).filter(item => item?.private).map(item => String(item.id)));

  function collectionItems(name, value, privateIds) {
    if (name !== 'habitHistory') {
      return value.filter(item => item?.id != null && !item.private && (name !== 'timerSessions' || !privateIds.has(String(item.timerId))))
        .map(item => ({ id: String(item.id), value: item })).filter(item => item.id);
    }
    return Object.entries(value).filter(([habitId]) => !privateIds.has(String(habitId))).flatMap(([habitId, dates]) => Object.entries(dates || {}).map(([date, count]) => ({ id: `${habitId}|${date}`, value: { habitId, date, count } })));
  }

  async function captureState(raw) {
    // Validate every local collection before assigning revisions or creating tombstones.
    if (raw[writePendingKey] != null) throw new Error(t('Синхронизация остановлена после незавершённой записи. Проверьте данные и восстановите резервную копию.'));
    const meta = readMeta(raw[metaKey]);
    const data = Object.fromEntries(collectionNames.map(name => [name, readCollection(name, raw[keys[name]], meta.collections[name])]));
    const privateIds = privateEntryIds(data);
    for (const name of collectionNames) {
      const previous = Object.assign(Object.create(null), meta.collections[name]);
      const current = collectionItems(name, data[name], privateIds);
      const present = new Set();
      for (const item of current) {
        present.add(item.id);
        const old = previous[item.id];
        const serialized = stable(item.value);
        if (old?.hash && !old.deleted && serialized === stable(old.value)) continue;
        const itemHash = await hash(serialized);
        if (!old || old.hash !== itemHash || old.deleted) previous[item.id] = { hash: itemHash, deleted: false, revision: { counter: ++meta.clock, deviceId }, modifiedAt: Date.now() };
        previous[item.id].value = item.value;
      }
      for (const [id, old] of Object.entries(previous)) if (!present.has(id) && !old.deleted) previous[id] = { deleted: true, revision: { counter: ++meta.clock, deviceId }, modifiedAt: Date.now() };
      meta.collections[name] = previous;
    }
    return { meta, data, privateIds };
  }

  function writeIfChanged(key, value, previous) {
    const serialized = JSON.stringify(value);
    if (serialized === previous) return false;
    localStorage.setItem(key, serialized);
    return true;
  }

  function snapshotFrom(meta) {
    return { version: 1, deviceId, platform: api.platform || (api.isClient ? 'Android' : 'Windows'), generatedAt: Date.now(), collections: meta.collections };
  }

  async function captureSnapshotImpl() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = readStorage();
      const { meta } = await captureState(raw);
      if (!storageMatches(raw)) continue;
      writeIfChanged(metaKey, meta, raw[metaKey]);
      return snapshotFrom(meta);
    }
    throw new Error(t('Данные меняются во время синхронизации. Повторите попытку.'));
  }

  function remoteWins(local, remote) {
    if (!local) return true;
    const lc = Number(local.revision?.counter || 0); const rc = Number(remote.revision?.counter || 0);
    if (rc !== lc) return rc > lc;
    if (Number(remote.modifiedAt || 0) !== Number(local.modifiedAt || 0)) return Number(remote.modifiedAt || 0) > Number(local.modifiedAt || 0);
    return String(remote.revision?.deviceId || '') > String(local.revision?.deviceId || '');
  }

  function mergedCollection(name, records, existing, privateIds) {
    if (name === 'habitHistory') {
      const result = Object.create(null);
      for (const item of Object.values(records)) {
        if (item.deleted || !item.value) continue;
        const { habitId, date, count } = item.value;
        if (!privateIds.has(String(habitId))) (result[habitId] ||= Object.create(null))[date] = count;
      }
      for (const [id, dates] of Object.entries(existing)) if (privateIds.has(id)) result[id] = dates;
      return result;
    }
    const isPrivate = item => item?.private || (name === 'timerSessions' && privateIds.has(String(item?.timerId)));
    const privateItems = existing.filter(isPrivate);
    const localOnlyIds = new Set(privateItems.map(item => String(item.id)));
    const shared = Object.values(records).filter(item => !item.deleted && item.value && !isPrivate(item.value) && !localOnlyIds.has(String(item.value.id)));
    return [...shared.map(item => item.value), ...privateItems];
  }

  function taskChange(id, previous, record) {
    if (previous?.deleted === record.deleted && previous?.hash === record.hash) return null;
    const before = previous?.deleted ? null : previous?.value;
    const after = record.deleted ? null : record.value;
    const meaningful = value => {
      if (!value) return null;
      const { reminderSentFor, ...rest } = value;
      return rest;
    };
    if (before?.private || after?.private || stable(meaningful(before)) === stable(meaningful(after))) return null;
    const previousCompletions = new Set(before?.completionHistory || []);
    const completedOccurrence = after?.completionHistory?.some(at => !previousCompletions.has(at));
    let kind = t('изменена');
    if (!after || after.archiveClearedAt) kind = t('удалена');
    else if (!before || before.archiveClearedAt) kind = t('добавлена');
    else if ((!before.completed && after.completed) || completedOccurrence) kind = t('выполнена');
    else if (!before.startedAt && after.startedAt) kind = t('начата');
    return { kind, title: (after || before)?.title || t('Без названия'), taskId: id };
  }

  async function prepareMerge(snapshot, raw) {
    const { meta, data, privateIds } = await captureState(raw);
    const peers = new Set(meta.taskNotificationPeers || []);
    const notify = peers.has(snapshot.deviceId);
    const changes = [];
    const collections = new Map();
    for (const name of collectionNames) {
      const local = meta.collections[name];
      const remote = snapshot.collections[name] || {};
      let changed = false;
      const localPrivateTasks = name === 'tasks' ? new Set(data.tasks.filter(task => task?.private).map(task => String(task.id))) : null;
      for (const [id, record] of Object.entries(remote)) {
        const counter = Number(record?.revision?.counter);
        if (!record?.revision?.deviceId || !Number.isSafeInteger(counter) || counter < 0) continue;
        if (!record.deleted && (!record.value || typeof record.value !== 'object' || record.value.private)) continue;
        meta.clock = Math.max(meta.clock, counter);
        const previous = local[id];
        if (!remoteWins(previous, record)) continue;
        const itemHash = record.deleted ? undefined : await hash(stable(record.value));
        const next = { ...record, hash: itemHash };
        if (notify && localPrivateTasks && !localPrivateTasks.has(id) && next.revision.deviceId !== deviceId) {
          const change = taskChange(id, previous, next);
          if (change) changes.push(change);
        }
        local[id] = next;
        if (previous?.hash !== next.hash || Boolean(previous?.deleted) !== Boolean(next.deleted)) changed = true;
      }
      if (changed) collections.set(name, mergedCollection(name, local, data[name], privateIds));
    }
    peers.add(snapshot.deviceId);
    meta.taskNotificationPeers = [...peers].slice(-50);
    return { meta, collections, changes };
  }

  async function mergeSnapshotImpl(snapshot) {
    if (!snapshot || snapshot.version !== 1 || !snapshot.collections) throw new Error(t('Неподдерживаемый формат синхронизации'));
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = readStorage();
      const { meta, collections, changes } = await prepareMerge(snapshot, raw);
      // A local edit can land while Web Crypto is hashing a snapshot.
      if (!storageMatches(raw)) continue;
      applying = true;
      const changedKeys = [];
      try {
        const pending = [...collections].map(([name, value]) => [keys[name], JSON.stringify(value)]);
        pending.push([metaKey, JSON.stringify(meta)]);
        const written = [];
        // If the process is interrupted between writes, never infer deletions from that partial state.
        const marker = JSON.stringify({ deviceId, startedAt: Date.now(), collections: [...collections.keys()] });
        let marked = false;
        const clearMarker = () => {
          if (localStorage.getItem(writePendingKey) !== marker) throw invalidStorage();
          localStorage.removeItem(writePendingKey);
          marked = false;
        };
        try {
          if (pending.some(([key, serialized]) => key !== metaKey && serialized !== raw[key])) {
            localStorage.setItem(writePendingKey, marker);
            marked = true;
          }
          for (const [key, serialized] of pending) {
            if (serialized === raw[key]) continue;
            localStorage.setItem(key, serialized);
            written.push([key, serialized]);
            if (key !== metaKey) changedKeys.push(key);
          }
          if (marked) clearMarker();
        } catch (error) {
          // A failed write must not leave the data and its revisions out of step.
          let restored = true;
          for (const [key, serialized] of written.reverse()) {
            if (localStorage.getItem(key) !== serialized) { restored = false; continue; }
            try {
              if (raw[key] == null) localStorage.removeItem(key);
              else localStorage.setItem(key, raw[key]);
            } catch (_) { restored = false; }
          }
          if (restored && marked) { try { clearMarker(); } catch (_) { restored = false; } }
          throw new Error(restored ? t('Не удалось сохранить данные синхронизации. Предыдущие записи сохранены.') : t('Не удалось восстановить все данные после ошибки записи. Синхронизация остановлена.'));
        }
        for (const key of changedKeys) {
          const event = new StorageEvent('storage', { key, newValue: localStorage.getItem(key) });
          window.dispatchEvent(Object.assign(event, { fromDeviceSync: true }));
        }
        if (changedKeys.length) window.dispatchEvent(new CustomEvent('lets-todo:data-changed', { detail: { source: 'sync' } }));
      } finally { applying = false; }
      if (changes.length) {
        const source = snapshot.platform === 'Windows' ? t(' на компьютере') : snapshot.platform === 'Android' ? t(' на телефоне') : '';
        const payload = changes.length === 1 ? { title: t`Задача ${changes[0].kind}${source}`, body: changes[0].title } : { title: t`Изменения задач${source || t(' на другом устройстве')}: ${changes.length}`, body: changes.slice(0, 5).map(change => `${change.kind}: ${change.title}`).join('\n') };
        Promise.resolve(window.letsTodo?.showNotification?.({ ...payload, category: 'task-activity' })).catch(() => {});
      }
      return {
        snapshot: collections.size ? await captureSnapshotImpl() : snapshotFrom(meta),
        changed: changedKeys.length > 0,
      };
    }
    throw new Error(t('Данные меняются во время синхронизации. Повторите попытку.'));
  }

  let operation = Promise.resolve();
  const serialize = fn => { const result = operation.then(fn); operation = result.catch(() => {}); return result; };
  const captureSnapshot = () => serialize(captureSnapshotImpl);
  const mergeSnapshot = snapshot => serialize(() => mergeSnapshotImpl(snapshot));
  // Record existing IDs before clearing so normal sync emits deletion revisions for known shared entries.
  window.letsTodoClearSyncedEntries = commit => serialize(async () => {
    await captureSnapshotImpl();
    commit();
  });
  // Restoring while a device is paired can reintroduce old records or create unintended deletions.
  // The caller has already checked the backup and obtained confirmation; commit is synchronous.
  window.letsTodoRestoreBackup = commit => serialize(async () => {
    const state = await api.getState();
    if (!state || !Array.isArray(state.devices) || (state.client ?? Boolean(api.isClient)) || state.pairing || state.offer || state.devices.length || state.pending?.length) throw new Error(t('Перед восстановлением отключите синхронизацию на этом устройстве.'));
    return commit();
  });

  function reportSyncError(error) {
    const message = error.message || t('Ошибка синхронизации');
    window.dispatchEvent(new CustomEvent('lets-todo:sync-error', { detail: message }));
    return message;
  }
  function scheduleCapture() {
    if (applying) return; clearTimeout(captureTimer); captureTimer = setTimeout(() => captureSnapshot().catch(reportSyncError), 150);
  }

  window.addEventListener('lets-todo:data-changed', scheduleCapture);
  api?.onMessage(async ({ requestId, message }) => {
    try {
      if (message.type === 'sync.pull') return api.respond(requestId, { type: 'sync.result', ok: true, snapshot: await captureSnapshot() });
      if (message.type === 'sync.push') {
        const { snapshot, changed } = await mergeSnapshot(message.snapshot);
        const changesSent = collectionNames.some(name => Object.entries(snapshot.collections[name]).some(([id, record]) => {
          const known = message.snapshot.collections[name]?.[id];
          return (!known || known.hash !== record.hash || Boolean(known.deleted) !== Boolean(record.deleted)) &&
            remoteWins(known, record);
        }));
        const replied = await api.respond(requestId, { type: 'sync.result', ok: true, snapshot: { ...snapshot, peerAppliedChanges: changed } });
        if (replied !== false) window.dispatchEvent(new CustomEvent('lets-todo:sync-finished', { detail: { changesSent } }));
        return;
      }
      return api.respond(requestId, { type: 'sync.result', ok: false, error: t('Неизвестная команда синхронизации') });
    } catch (error) { api.respond(requestId, { type: 'sync.result', ok: false, error: reportSyncError(error) }); }
  });
  const isMember = state => state?.client ?? Boolean(api.isClient);
  const refreshIdentity = state => { deviceId = state?.deviceId || deviceId; };
  api.onStateChanged?.(refreshIdentity);
  api.getState().then(state => { refreshIdentity(state); scheduleCapture(); }).catch(() => {});

  if (!api.groupSync && !api.isClient) {
    window.addEventListener('lets-todo:sync-request', () => {
      captureSnapshot().catch(error => window.dispatchEvent(new CustomEvent('lets-todo:sync-error', { detail: error.message || t('Ошибка синхронизации') })));
    });
  }
  if (api.exchange) {
    let activeExchange;
    let lastSentRevision = 0;
    function latestLocalRevision(snapshot) {
      let revision = 0;
      for (const collection of Object.values(snapshot.collections)) {
        for (const record of Object.values(collection)) {
          if (record.revision?.deviceId === snapshot.deviceId) revision = Math.max(revision, record.revision.counter);
        }
      }
      return revision;
    }
    async function exchange(manual) {
      try {
        const state = await api.getState();
        refreshIdentity(state);
        if (!isMember(state)) {
          if (manual) await captureSnapshot();
          return;
        }
        if (!state.devices?.length || state.pairing) return;
        const snapshot = await captureSnapshot();
        const response = await api.exchange(snapshot);
        await mergeSnapshot(response.snapshot);
        const revision = latestLocalRevision(snapshot);
        const changesSent = response.snapshot.peerAppliedChanges ?? (revision > lastSentRevision);
        lastSentRevision = Math.max(lastSentRevision, revision);
        window.dispatchEvent(new CustomEvent('lets-todo:sync-finished', { detail: { changesSent } }));
      } catch (error) {
        const message = error.message || t('Ошибка синхронизации');
        window.dispatchEvent(new CustomEvent('lets-todo:sync-error', { detail: message }));
        return { error: message };
      }
    }
    function synchronize(manual = false) {
      if (document.hidden) return;
      if (!activeExchange) {
        activeExchange = exchange(manual).finally(() => { activeExchange = null; });
      }
      return activeExchange;
    }
    window.letsTodoDeviceSync = { synchronize };
    setInterval(synchronize, 5000);
    window.addEventListener('lets-todo:sync-request', () => synchronize(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) synchronize(); });
    window.addEventListener('online', () => synchronize());
    synchronize();
  }
})();
