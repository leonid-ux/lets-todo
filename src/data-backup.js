(() => {
  'use strict';
  const names = ['tasks', 'task-tags', 'habits', 'events', 'timers', 'habit-history', 'timer-sessions', 'profile'];
  const key = name => `lets-todo.${name}.v1`;
  const syncKeys = ['lets-todo.sync-meta.v1', 'lets-todo.sync-write-pending.v1'];
  const storageKeys = [...names.map(key), ...syncKeys];
  const format = 'lets-todo-backup', recoveryFormat = 'lets-todo-recovery', version = 1;
  const maxBytes = 10 * 1024 * 1024;
  const plain = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const safeId = id => (typeof id === 'string' || typeof id === 'number') && String(id).length > 0 && !['__proto__', 'constructor', 'prototype'].includes(String(id));
  const invalid = () => { throw new Error('invalid-backup'); };
  const syncName = name => ({'task-tags':'taskTags','habit-history':'habitHistory','timer-sessions':'timerSessions'})[name] || name;
  const identity = (name, item) => name === 'timer-sessions' && item.id == null ? `legacy:${item.timerId}:${Number(item.startedAt)}` : String(item.id);
  function safeTree(value, depth = 0) {
    if (depth > 64) invalid();
    if (Array.isArray(value)) { value.forEach(item => safeTree(item, depth + 1)); return; }
    if (plain(value)) for (const [field, child] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(field)) invalid();
      safeTree(child, depth + 1);
    }
  }
  function validateCollection(name, value) {
    safeTree(value);
    if (name === 'habit-history') {
      if (!plain(value)) invalid();
      for (const [id, dates] of Object.entries(value)) {
        if (!safeId(id) || !plain(dates)) invalid();
        for (const [date, count] of Object.entries(dates)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(Number.isFinite(count) && count >= 0 || plain(count) && safeId(count.levelId) && typeof count.name === 'string' && typeof count.color === 'string')) invalid();
        }
      }
      return value;
    }
    if (!Array.isArray(value) || (name === 'profile' && value.length > 1)) invalid();
    const ids = new Set();
    for (const item of value) {
      if (!plain(item) || (!safeId(item.id) && !(name === 'timer-sessions' && item.id == null && safeId(item.timerId))) || ids.has(identity(name, item))) invalid();
      ids.add(identity(name, item));
      if (name === 'tasks' && (typeof item.title !== 'string' || (item.tags != null && !Array.isArray(item.tags)) || (item.subtasks != null && !Array.isArray(item.subtasks)) || (item.completionHistory != null && !Array.isArray(item.completionHistory)))) invalid();
      if (['habits', 'events', 'timers', 'task-tags', 'profile'].includes(name) && typeof item.name !== 'string') invalid();
      if (name === 'profile' && (item.id !== 'profile' || typeof item.emoji !== 'string')) invalid();
      if (name === 'timer-sessions') {
        const start = Number(item.startedAt), end = Number(item.endedAt);
        if (!safeId(item.timerId) || item.startedAt == null || item.startedAt === '' || !Number.isFinite(start) || !Number.isFinite(new Date(start).getTime()) || (item.endedAt != null && (item.endedAt === '' || !Number.isFinite(end) || end < start || !Number.isFinite(new Date(end).getTime())))) invalid();
      }
    }
    return value;
  }
  function capture(storage) { return Object.fromEntries(storageKeys.map(name => [name, storage.getItem(name)])); }
  function readCollection(raw, name) { return validateCollection(name, raw[key(name)] == null ? (name === 'habit-history' ? {} : []) : JSON.parse(raw[key(name)])); }
  function makeBackup(raw, now = Date.now()) {
    const meta = readMeta(raw[syncKeys[0]]);
    if (meta && names.some(name => raw[key(name)] == null && Object.values(meta.collections[syncName(name)] || {}).some(record => !record.deleted))) invalid();
    const collections = Object.fromEntries(names.map(name => [name, readCollection(raw, name)]));
    return { format, version, createdAt: new Date(now).toISOString(), collections };
  }
  function makeRecovery(raw, now = Date.now()) { return { format: recoveryFormat, version, createdAt: new Date(now).toISOString(), raw: Object.fromEntries(storageKeys.map(name => [name, raw[name] ?? null])) }; }
  function validateBackup(input) {
    if (!plain(input) || input.version !== version || typeof input.createdAt !== 'string' || !Number.isFinite(Date.parse(input.createdAt))) invalid();
    if (input.format === recoveryFormat) {
      if (!plain(input.raw) || names.some(name => !Object.hasOwn(input.raw, key(name)) || !(input.raw[key(name)] == null || typeof input.raw[key(name)] === 'string'))) invalid();
      return makeBackup(input.raw, Date.parse(input.createdAt));
    }
    if (input.format !== format || !plain(input.collections)) invalid();
    const collections = Object.fromEntries(names.map(name => [name, validateCollection(name, input.collections[name])]));
    return { format, version, createdAt: input.createdAt, collections };
  }
  function parseFile(text) {
    if (typeof text !== 'string' || new TextEncoder().encode(text).byteLength > maxBytes) invalid();
    return validateBackup(JSON.parse(text.replace(/^\uFEFF/, '')));
  }
  function summary(collections) {
    return { tasks: collections.tasks.length, habits: collections.habits.length + collections.events.length + collections.timers.length, tags: collections['task-tags'].length, history: Object.values(collections['habit-history']).reduce((total, dates) => total + Object.keys(dates).length, 0) + collections['timer-sessions'].length };
  }
  function readMeta(raw) {
    if (raw == null) return { clock: 0, collections: {} };
    try {
      const data = JSON.parse(raw);
      if (!plain(data) || !Number.isSafeInteger(data.clock) || data.clock < 0 || !plain(data.collections)) return null;
      for (const name of names.map(syncName)) {
        if (!Object.hasOwn(data.collections, name)) continue;
        const records = data.collections[name];
        if (!plain(records) || Object.values(records).some(record => !plain(record) || !record.revision?.deviceId || !Number.isSafeInteger(record.revision.counter) || record.revision.counter < 0 || (!record.deleted && !plain(record.value)))) return null;
      }
      return data;
    } catch (_) { return null; }
  }
  function salvage(name, records) {
    if (name === 'habit-history') {
      const result = Object.create(null);
      for (const record of records) {
        const { habitId, date, count } = record.value;
        try { validateCollection(name, { [habitId]: { [date]: count } }); (result[habitId] ||= {})[date] = count; } catch (_) { /* Invalid metadata is kept in the saved recovery file. */ }
      }
      return result;
    }
    const result = [];
    for (const record of records) { try { validateCollection(name, [record.value]); if (!result.some(item => identity(name,item) === identity(name,record.value)) && (name !== 'profile' || !result.length)) result.push(record.value); } catch (_) {} }
    return result;
  }
  function prepare(raw, backup) {
    const input = validateBackup(backup);
    const output = {}, damaged = [];
    const meta = readMeta(raw[syncKeys[0]]);
    const entryIds = new Set(['habits','events','timers'].flatMap(name => { try { return readCollection(raw,name).map(item=>String(item.id)); } catch (_) { return []; } }));
    const backupEntryIds = new Set(['habits','events','timers'].flatMap(name => input.collections[name].map(item=>String(item.id))));
    let added = 0, preserved = 0;
    for (const name of names) {
      let local;
      const incoming = input.collections[name];
      const previous = Object.values(meta?.collections[syncName(name)] || {}).filter(record => !record.deleted);
      try { if (raw[key(name)] == null && previous.length) invalid(); local = readCollection(raw, name); }
      catch (_) {
        damaged.push(name);
        local = salvage(name, previous);
        // A confirmed backup wins over stale sync metadata for damaged collections,
        // including a record that became private after its last shared revision.
        if (name === 'habit-history') {
          for (const [id, dates] of Object.entries(incoming)) for (const date of Object.keys(dates)) if (local[id]) delete local[id][date];
        } else {
          const incomingIds = new Set(incoming.map(item => identity(name,item)));
          local = local.filter(item => !incomingIds.has(identity(name,item)));
          if (['habits','events','timers'].includes(name)) { local = local.filter(item => !entryIds.has(String(item.id)) && !backupEntryIds.has(String(item.id))); local.forEach(item=>entryIds.add(String(item.id))); }
        }
      }
      if (name === 'habit-history') {
        for (const [id, dates] of Object.entries(incoming)) {
          if (!Object.hasOwn(local, id)) local[id] = {};
          for (const [date, value] of Object.entries(dates)) {
            if (!Object.hasOwn(local[id], date)) { local[id][date] = value; added++; } else preserved++;
          }
        }
      } else {
        const ids = new Set(local.map(item => identity(name, item)));
        const isEntry = ['habits','events','timers'].includes(name);
        for (let item of incoming) {
          if (ids.has(identity(name,item)) || (isEntry && entryIds.has(String(item.id))) || (name === 'profile' && local.length)) { preserved++; continue; }
          if (name === 'timer-sessions' && item.endedAt == null) {
            const endedAt = Math.max(Number(item.startedAt), Date.parse(input.createdAt));
            item = { ...item, endedAt, duration: endedAt - item.startedAt };
          }
          local.push(item); ids.add(identity(name,item)); if (isEntry) entryIds.add(String(item.id)); added++;
        }
      }
      output[name] = local;
    }
    let metaPatch = null;
    if (meta && damaged.length && raw[syncKeys[0]] != null) {
      for (const name of damaged) {
        const records = meta.collections[syncName(name)]; if (!records) continue;
        const ids = new Set(name === 'habit-history' ? Object.entries(output[name]).flatMap(([id, dates]) => Object.keys(dates).map(date=>id+'|'+date)) : output[name].filter(item=>item.id != null).map(item=>String(item.id)));
        for (const [id, record] of Object.entries(records)) if (!record.deleted && !ids.has(id)) { delete records[id]; metaPatch = meta; }
      }
    }
    return { output, added, preserved, damaged, resetMeta: !meta, metaPatch, pending: raw[syncKeys[1]] != null };
  }
  // Keep the original raw strings and roll back every affected key if any write fails.
  // A separately saved recovery file also survives process death or storage failure.
  function apply(storage, original, plan) {
    if (storageKeys.some(name => storage.getItem(name) !== original[name])) throw new Error('backup-changed');
    const changes = names.map(name => [key(name), JSON.stringify(plan.output[name])]);
    if (plan.resetMeta) changes.push([syncKeys[0], null]);
    else if (plan.metaPatch) changes.push([syncKeys[0], JSON.stringify(plan.metaPatch)]);
    const actual = changes.filter(([name, value]) => original[name] !== value);
    const write = ([name, value]) => value === null ? storage.removeItem(name) : storage.setItem(name, value);
    const touched = [];
    const pendingKey = syncKeys[1], marker = JSON.stringify({kind:'backup-restore',startedAt:Date.now()});
    const checkedWrite = change => {
      if (storage.getItem(change[0]) !== original[change[0]]) throw new Error('backup-changed');
      write(change); touched.push(change);
    };
    try {
      if (actual.length || plan.pending) checkedWrite([pendingKey, marker]);
      for (const change of actual) checkedWrite(change);
      if (actual.length || plan.pending) {
        if (storage.getItem(pendingKey) !== marker || actual.some(([name, value]) => storage.getItem(name) !== value)) throw new Error('backup-changed');
        storage.removeItem(pendingKey);
      }
    } catch (error) {
      let failed = false;
      for (const [name, written] of touched.reverse()) {
        if (name === pendingKey && failed) continue;
        try {
          if (storage.getItem(name) !== written) { failed = true; continue; }
          write([name, original[name]]);
        } catch (_) { failed = true; }
      }
      if (failed) {
        try { if (storage.getItem(pendingKey) == null) storage.setItem(pendingKey, marker); } catch (_) {}
        throw new Error('backup-rollback-failed');
      }
      throw error;
    }
    return actual.filter(([name]) => !syncKeys.includes(name));
  }
  const api = { names, key, storageKeys, maxBytes, capture, makeBackup, makeRecovery, parseFile, summary, prepare, apply };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.letsTodoBackup = api;
})();
