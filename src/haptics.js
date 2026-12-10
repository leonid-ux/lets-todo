(() => {
  const native = window.letsTodo?.companion;
  if (!native?.haptic) return;
  const keys = ['tasks', 'habits', 'events', 'timers', 'habit-history', 'timer-sessions', 'profile'].map(name => `lets-todo.${name}.v1`);
  const read = () => Object.fromEntries(keys.map(key => {
    try { return [key, JSON.parse(localStorage.getItem(key) || (key.includes('habit-history') ? '{}' : '[]'))]; }
    catch (_) { return [key, key.includes('habit-history') ? {} : []]; }
  }));
  let baseline = read(), gestureUntil = 0, pending = null, timer;
  const priority = { selection: 0, light: 1, success: 2, delete: 3, error: 4 };
  const inGesture = () => Date.now() <= gestureUntil;
  function feedback(type = 'light') {
    if (!inGesture() || document.hidden) return;
    if (!(type in priority)) type = 'light';
    if (pending === null || priority[type] > priority[pending]) pending = type;
    clearTimeout(timer);
    timer = setTimeout(() => { const type = pending; pending = null; native.haptic({ type }).catch(() => {}); }, 35);
  }
  function begin(event) {
    if (!event.isTrusted) return;
    baseline = read(); gestureUntil = Date.now() + 1500;
  }
  document.addEventListener('pointerdown', begin, true);
  document.addEventListener('keydown', event => { if (['Enter', ' ', 'Escape', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) begin(event); }, true);
  document.addEventListener('click', event => {
    if (!event.isTrusted) return;
    if (!inGesture()) begin(event);
    const overlay = event.target.matches('dialog[open], .quick-add-modal.is-open') ? event.target : null;
    if (overlay) queueMicrotask(() => { if (overlay.tagName === 'DIALOG' ? !overlay.open : !overlay.classList.contains('is-open')) feedback('light'); });
    const target = event.target.closest('button, a, summary, select, input[type="checkbox"], input[type="radio"], [role="button"], [data-running-date], [data-state-level]');
    if (!target || target.disabled || target.closest('[inert]')) return;
    if (event.target.closest('textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"])')) return;
    feedback(target.dataset.haptic || 'light');
  }, true);
  document.addEventListener('change', event => { if (event.isTrusted && event.target.matches('input, select')) feedback('selection'); }, true);
  document.addEventListener('invalid', () => feedback('error'), true);

  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  function classify(before, after) {
    let result = 'selection';
    const stronger = type => { if (priority[type] > priority[result]) result = type; };
    for (const key of keys.filter(key => !key.includes('habit-history'))) {
      const old = before[key] || [], next = after[key] || [];
      const map = new Map(old.map(item => [String(item.id), item]));
      const ids = new Set(next.map(item => String(item.id)));
      if (old.some(item => !ids.has(String(item.id)))) stronger('delete');
      for (const item of next) {
        const previous = map.get(String(item.id));
        if (!previous) { stronger('success'); continue; }
        if (item.archiveClearedAt && !previous.archiveClearedAt) stronger('delete');
        if ((!previous.completed && item.completed) || (item.completionHistory?.length || 0) > (previous.completionHistory?.length || 0) || (!previous.startedAt && item.startedAt)) stronger('success');
        if ((item.subtasks?.length || 0) < (previous.subtasks?.length || 0)) stronger('delete');
        if ((item.subtasks?.length || 0) > (previous.subtasks?.length || 0) || item.subtasks?.some(subtask => subtask.completed && !previous.subtasks?.find(old => old.id === subtask.id)?.completed)) stronger('success');
        const { reminderSentFor: ignoredOld, ...meaningfulOld } = previous;
        const { reminderSentFor: ignoredNext, ...meaningfulNext } = item;
        if (!same(meaningfulOld, meaningfulNext)) stronger('light');
      }
    }
    const oldHistory = before['lets-todo.habit-history.v1'] || {}, history = after['lets-todo.habit-history.v1'] || {};
    for (const [id, days] of Object.entries(history)) for (const [day, value] of Object.entries(days || {})) if (!same(value, oldHistory[id]?.[day]) && (typeof value === 'object' || Number(value) > Number(oldHistory[id]?.[day] || 0))) stronger('success');
    return result;
  }
  window.addEventListener('lets-todo:data-changed', event => {
    const next = read(), previous = baseline; baseline = next;
    if (event.detail?.source === 'sync' || !inGesture() || same(previous, next)) return;
    feedback(classify(previous, next));
  });
  window.addEventListener('storage', event => { if (keys.includes(event.key)) baseline = read(); });
  window.addEventListener('lets-todo:undo-restored', () => feedback('success'));
  window.addEventListener('lets-todo:haptic', event => feedback(event.detail));
  window.letsTodo.haptics = { feedback };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { baseline = read(); }, { once: true });
})();
