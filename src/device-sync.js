(() => {
  const t = window.letsTodoUi.t;
  const api = window.letsTodo?.sync;
  if (!api) return;
  const keys = {
    tasks: 'lets-todo.tasks.v1', habits: 'lets-todo.habits.v1', events: 'lets-todo.events.v1',
    timers: 'lets-todo.timers.v1', habitHistory: 'lets-todo.habit-history.v1', timerSessions: 'lets-todo.timer-sessions.v1', profile: 'lets-todo.profile.v1', taskTags: 'lets-todo.task-tags.v1',
  };
  const metaKey = 'lets-todo.sync-meta.v1';
  const collectionNames = Object.keys(keys);
  const storageKeys = [...Object.values(keys), metaKey];
  const parse = (raw, fallback) => {
    try { return JSON.parse(raw) ?? fallback; } catch (_) { return fallback; }
  };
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
    const meta = parse(raw[metaKey], { clock: 0, collections: {} });
    const data = Object.fromEntries(collectionNames.map(name => {
      const value = parse(raw[keys[name]], null);
      return [name, name === 'habitHistory' ? value || {} : Array.isArray(value) ? value : []];
    }));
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
        for (const [name, value] of collections) {
          const key = keys[name];
          if (writeIfChanged(key, value, raw[key])) changedKeys.push(key);
        }
        writeIfChanged(metaKey, meta, raw[metaKey]);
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

  function scheduleCapture() {
    if (applying) return; clearTimeout(captureTimer); captureTimer = setTimeout(() => captureSnapshot().catch(() => {}), 150);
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
    } catch (error) { api.respond(requestId, { type: 'sync.result', ok: false, error: error.message || t('Ошибка синхронизации') }); }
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
