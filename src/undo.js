(() => {
  const keys = ['tasks', 'habits', 'events', 'timers', 'habit-history', 'timer-sessions', 'profile'].map(name => `lets-todo.${name}.v1`);
  const duration = 10000;
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const read = () => Object.fromEntries(keys.map(key => {
    try { return [key, JSON.parse(localStorage.getItem(key) || (key.includes('habit-history') ? '{}' : '[]'))]; }
    catch (_) { return [key, key.includes('habit-history') ? {} : []]; }
  }));
  let baseline = read();
  let ready = false;
  let restoring = false;
  let entries = [];
  let pending = null;
  let pausedAt = null;
  const toast = document.createElement('section');
  toast.className = 'undo-notice'; toast.hidden = true;
  toast.setAttribute('popover', 'manual'); toast.setAttribute('aria-label', 'Отмена действия');
  toast.innerHTML = '<span class="undo-message" role="status" aria-live="polite"></span><button type="button" data-undo>Отменить</button><span class="undo-time" aria-hidden="true"></span><button type="button" data-dismiss-undo aria-label="Скрыть уведомление">×</button>';
  document.body.append(toast);
  const hide = () => { if (toast.matches(':popover-open')) toast.hidePopover(); toast.hidden = true; pausedAt = null; };
  const prune = () => { if (!pausedAt) entries = entries.filter(entry => entry.expires > Date.now()); };
  const display = () => {
    prune();
    const entry = entries.at(-1);
    if (!entry) return hide();
    const parent = document.querySelector('dialog[open]') || document.body;
    if (toast.parentElement !== parent) { hide(); parent.append(toast); }
    toast.querySelector('.undo-message').textContent = entry.label;
    toast.querySelector('.undo-time').textContent = `${Math.max(1, Math.ceil((entry.expires - (pausedAt || Date.now())) / 1000))} с`;
    const composer = document.getElementById('quick-add');
    const aboveComposer = composer && !document.getElementById('tasks-page').hidden && !document.querySelector('.quick-add-modal.is-open, dialog[open]');
    toast.style.bottom = `${aboveComposer ? Math.max(20, innerHeight - composer.getBoundingClientRect().top + 12) : 20}px`;
    toast.hidden = false;
    if (!toast.matches(':popover-open')) toast.showPopover();
  };
  // Revert only values still matching this action, preserving unrelated later edits.
  const revert = (current, before, after) => {
    if (same(before, after)) return current;
    if (same(current, after)) return structuredClone(before);
    if ([current, before, after].every(object)) {
      const result = { ...current };
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const value = revert(current[key], before[key], after[key]);
        if (value === undefined) delete result[key]; else result[key] = value;
      }
      return result;
    }
    const records = value => Array.isArray(value) && value.every(item => object(item) && typeof item.id === 'string') && new Set(value.map(item => item.id)).size === value.length;
    if ([current, before, after].every(records)) {
      const result = [...current];
      for (const id of new Set([...before, ...after].map(item => item.id))) {
        const index = result.findIndex(item => item.id === id);
        const value = revert(result[index], before.find(item => item.id === id), after.find(item => item.id === id));
        if (value === undefined) { if (index >= 0) result.splice(index, 1); }
        else if (index >= 0) result[index] = value;
        else { const place = before.findIndex(item => item.id === id); result.splice(Math.min(place, result.length), 0, value); }
      }
      return result;
    }
    return current;
  };
  const describe = (before, after) => {
    const oldTasks = before[keys[0]]; const newTasks = after[keys[0]];
    if (newTasks.length < oldTasks.length) return 'Задача удалена';
    if (newTasks.length > oldTasks.length) return 'Задача создана';
    for (const task of oldTasks) {
      const next = newTasks.find(item => item.id === task.id);
      if (next && (next.tags || []).length < (task.tags || []).length) return 'Тег снят с задачи';
      if (next && next.archiveClearedAt && !task.archiveClearedAt) return 'Архив очищен';
    }
    return 'Изменения сохранены';
  };
  const textChangeKey = (before, after) => {
    let result = null;
    for (const key of keys.filter(key => !same(before[key], after[key]))) {
      if (!Array.isArray(before[key]) || !Array.isArray(after[key]) || before[key].length !== after[key].length) return null;
      for (const item of before[key]) {
        const next = after[key].find(value => value.id === item.id);
        if (!next) return null;
        const fields = [...new Set([...Object.keys(item), ...Object.keys(next)])].filter(field => !same(item[field], next[field]));
        if (!fields.length) continue;
        if (result || fields.length !== 1 || !['title', 'name', 'description'].includes(fields[0])) return null;
        result = `${key}:${item.id}:${fields[0]}`;
      }
    }
    return result;
  };
  const undo = () => {
    prune(); const entry = entries.pop();
    if (!entry) return display();
    const current = read();
    const restored = revert(current, entry.before, entry.after);
    restoring = true;
    try {
      const changed = keys.filter(key => !same(current[key], restored[key]));
      for (const key of changed) localStorage.setItem(key, JSON.stringify(restored[key]));
      baseline = read();
      for (const task of current[keys[0]]) window.letsTodoCompletionEffects?.cancelTask(task.id);
      for (const [id, days] of Object.entries(current['lets-todo.habit-history.v1'])) {
        for (const date of Object.keys(days || {})) if (!same(days[date], restored['lets-todo.habit-history.v1'][id]?.[date])) window.letsTodoCompletionEffects?.cancelHabit(id, date);
      }
      for (const key of changed) window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) }));
      window.dispatchEvent(new CustomEvent('lets-todo:undo-restored'));
      window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
    } finally { restoring = false; pausedAt = null; display(); }
  };
  window.addEventListener('lets-todo:data-changed', () => {
    if (!ready || restoring) return;
    const after = read();
    if (same(baseline, after)) return;
    const withoutReminder = snapshot => ({ ...snapshot, [keys[0]]: snapshot[keys[0]].map(({ reminderSentFor, ...task }) => task) });
    if (same(withoutReminder(baseline), withoutReminder(after))) { baseline = after; return; }
    if (!pending) {
      pending = { before: baseline, after };
      queueMicrotask(() => {
        const change = pending; pending = null;
        if (!change || same(change.before, change.after)) return;
        entries = entries.filter(entry => entry.expires > Date.now()).slice(-19);
        const textKey = textChangeKey(change.before, change.after);
        const last = entries.at(-1);
        if (textKey && last?.textKey === textKey && Date.now() - last.touched < 1500) {
          last.after = change.after; last.expires = Date.now() + duration; last.touched = Date.now();
        } else entries.push({ ...change, textKey, touched: Date.now(), label: describe(change.before, change.after), expires: Date.now() + duration });
        pausedAt = null; display();
      });
    } else pending.after = after;
    baseline = after;
  });
  // Synced or externally edited data is a new baseline, never a local undo action.
  window.addEventListener('storage', event => { if (!restoring && keys.includes(event.key)) baseline = read(); });
  window.addEventListener('DOMContentLoaded', () => { baseline = read(); ready = true; }, { once: true });
  toast.querySelector('[data-undo]').addEventListener('click', undo);
  toast.querySelector('[data-dismiss-undo]').addEventListener('click', hide);
  toast.addEventListener('pointerenter', () => { pausedAt ||= Date.now(); });
  toast.addEventListener('pointerleave', () => {
    if (pausedAt && !toast.contains(document.activeElement)) { const elapsed = Date.now() - pausedAt; entries.forEach(entry => { entry.expires += elapsed; }); pausedAt = null; }
  });
  toast.addEventListener('focusin', () => { pausedAt ||= Date.now(); });
  toast.addEventListener('focusout', event => {
    if (pausedAt && !toast.contains(event.relatedTarget) && !toast.matches(':hover')) { const elapsed = Date.now() - pausedAt; entries.forEach(entry => { entry.expires += elapsed; }); pausedAt = null; }
  });
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'z' || event.target.closest?.('input, textarea, [contenteditable="true"]')) return;
    prune(); if (!entries.length) return;
    event.preventDefault(); undo();
  });
  setInterval(() => { if (!toast.hidden) display(); }, 250);
})();
