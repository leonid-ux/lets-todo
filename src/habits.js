(() => {
  const $ = id => document.getElementById(id);
  const icon = window.letsTodoIcons.render;
  const habitsKey = 'lets-todo.habits.v1';
  const eventsKey = 'lets-todo.events.v1';
  const historyKey = 'lets-todo.habit-history.v1';
  const timersKey = 'lets-todo.timers.v1';
  const sessionsKey = 'lets-todo.timer-sessions.v1';
  const colors = ['#ff4d55', '#ff9f43', '#ffd43b', '#35c78a', '#3aa8ff', '#a879ff'];
  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch (_) { return fallback; } };
  let habits = read(habitsKey, []);
  let events = read(eventsKey, []);
  let history = read(historyKey, {});
  let timers = read(timersKey, []);
  let sessions = read(sessionsKey, []);
  let selectedDate = localDateKey(new Date());
  let taskDate = localDateKey(new Date());
  let detailId = null;
  let statisticsPeriod = 'month';
  let activityYear = new Date().getFullYear();
  let editingId = null;
  let editorType = 'habit';
  let editorColor = colors[0];
  let editorLevels = [];
  let lastTimerActionAt = 0;
  let indicatorSessionId = null;
  let indicatorHideTimeout = null;
  const timerIndicatorPauseDelay = 5000;
  let privateUnlocked = false;
  let showHiddenInToday = false;
  let hiddenUnlockPending = false;
  const calendarState = { detail: { month: false, anchor: dateFromKey(selectedDate) } };
  const activityCompactLayout = window.matchMedia('(max-width: 980px)');

  function localDateKey(date) { const value = new Date(date); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
  function dateFromKey(key) { return new Date(`${key}T12:00:00`); }
  function escape(value) { return String(value).replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[character])); }
  function uid() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  function allEntries() { return [...habits, ...events, ...timers]; }
  function visibleEntries() { return allEntries().filter(entry => privateUnlocked ? entry.private : !entry.private); }
  function findEntry(id) { return allEntries().find(entry => entry.id === id); }
  function goalFor(entry) { return entry.goalMode === 'single' ? 1 : Math.min(99, Math.max(1, Math.floor(Number(entry.goal) || 1))); }
  function isSingleHabit(entry) { return entry.type === 'habit' && (entry.goalMode === 'single' || (!entry.goalMode && goalFor(entry) === 1)); }
  function countFor(id, date = selectedDate) {
    if (findEntry(id)?.type === 'scale') return 0;
    const count = Math.max(0, Math.floor(Number(history[id]?.[date]) || 0));
    const entry = findEntry(id);
    return entry?.type === 'habit' ? Math.min(goalFor(entry), count) : count;
  }
  function saveDefinitions() { localStorage.setItem(habitsKey, JSON.stringify(habits)); localStorage.setItem(eventsKey, JSON.stringify(events)); localStorage.setItem(timersKey, JSON.stringify(timers)); }
  function saveHistory() { localStorage.setItem(historyKey, JSON.stringify(history)); }
  function saveSessions() { localStorage.setItem(sessionsKey, JSON.stringify(sessions)); }
  function notifyChange() { window.dispatchEvent(new CustomEvent('lets-todo:data-changed')); }
  function changeCount(id, delta, date = selectedDate) {
    const entry = findEntry(id); if (!entry || entry.archivedAt) return;
    if (entry.type === 'scale') return;
    const current = countFor(id, date);
    const next = entry.type === 'habit' ? Math.min(goalFor(entry), Math.max(0, current + delta)) : Math.max(0, current + delta);
    if (entry.type === 'habit') {
      if (current < goalFor(entry) && next >= goalFor(entry)) window.letsTodoCompletionEffects?.habit(id, date, entry.color);
      else if (next < goalFor(entry)) window.letsTodoCompletionEffects?.cancelHabit(id, date);
    }
    history[id] ||= {};
    if (next) history[id][date] = next; else delete history[id][date];
    saveHistory(); renderAll(); notifyChange();
  }
  function stateFor(id, date = selectedDate) {
    const value = history[id]?.[date];
    return value && typeof value === 'object' && typeof value.levelId === 'string' && typeof value.name === 'string' && /^#[0-9a-f]{6}$/i.test(value.color) ? value : null;
  }
  function setState(id, levelId, date = selectedDate) {
    const entry = findEntry(id);
    if (entry?.type !== 'scale' || entry.archivedAt || statisticsDay(date) === null || date > localDateKey(new Date()) || (entry.private && !privateUnlocked)) return;
    const level = entry.levels?.find(item => item.id === levelId);
    if (levelId !== '' && !level) return;
    history[id] ||= {};
    // One value per local date. Keep a snapshot so edits never rewrite past states.
    if (level) history[id][date] = { levelId: level.id, name: level.name, color: level.color };
    else delete history[id][date];
    saveHistory(); renderAll(); notifyChange();
  }
  function stateOptions(entry, date) {
    const value = stateFor(entry.id, date);
    const disabled = entry.archivedAt || date > localDateKey(new Date());
    return `<div class="scale-options" role="group" aria-label="${escape(entry.name)}: состояние за ${escape(dateLabel(date))}">${(entry.levels || []).map(level => `<button type="button" class="scale-option" data-state-level="${escape(level.id)}" aria-pressed="${value?.levelId === level.id && value.name === level.name && value.color === level.color}" style="--level-color:${escape(level.color)}" ${disabled ? 'disabled' : ''}><i aria-hidden="true"></i><span>${escape(level.name)}</span></button>`).join('')}<button type="button" class="scale-clear" data-state-level="" aria-label="Очистить состояние за ${escape(dateLabel(date))}" title="Очистить отметку" ${disabled || !value ? 'disabled' : ''}>${icon('x')}</button></div>`;
  }
  function stateRow(entry, date, taskCard) {
    const value = stateFor(entry.id, date);
    return `<div class="habit-row habit-card scale-row" style="--entry-color:${escape(value?.color || entry.color)}" data-entry-id="${escape(entry.id)}" data-entry-date="${date}" ${taskCard ? 'data-today-habit' : ''}><div class="habit-card-identity"><button class="habit-name" type="button" data-open-entry title="${escape(entry.name)}">${escape(entry.name)}</button><span class="habit-status">${value ? escape(value.name) : 'Состояние не указано'}</span></div><div class="habit-card-actions">${stateOptions(entry, date)}</div></div>`;
  }
  function activeSession() { return sessions.find(session => !session.endedAt) || null; }
  function timerActive(id) { return activeSession()?.timerId === id; }
  function dayBounds(key) { const start = new Date(`${key}T00:00:00`); const end = new Date(start); end.setDate(end.getDate() + 1); return { start: start.getTime(), end: end.getTime() }; }
  function sessionOverlap(session, key, now = Date.now()) { const bounds = dayBounds(key); const start = Number(session.startedAt); const end = session.endedAt == null ? now : Number(session.endedAt); return session.startedAt == null || !Number.isFinite(start) || !Number.isFinite(end) ? 0 : Math.max(0, Math.min(end, bounds.end) - Math.max(start, bounds.start)); }
  function timerTotal(id, key, now = Date.now()) { return sessions.filter(session => session.timerId === id).reduce((total, session) => total + sessionOverlap(session, key, now), 0); }
  function formatClock(duration) { const seconds = Math.max(0, Math.floor(duration / 1000)); const hours = Math.floor(seconds / 3600); const minutes = Math.floor(seconds % 3600 / 60); return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
  function formatDuration(duration) { const minutes = Math.max(0, Math.floor(duration / 60000)); const hours = Math.floor(minutes / 60); const rest = minutes % 60; return hours ? `${hours} ч${rest ? ` ${rest} мин` : ''}` : `${rest} мин`; }
  function stopActive(at = Date.now()) { const session = activeSession(); if (!session) return; session.endedAt = at; session.duration = Math.max(0, at - Number(session.startedAt)); }
  function toggleTimer(id) {
    const entry = timers.find(timer => timer.id === id); if (!entry || entry.archivedAt) return;
    const now = Date.now(); if (now - lastTimerActionAt < 300) return; lastTimerActionAt = now;
    const active = activeSession();
    if (active?.timerId === id) stopActive(now);
    else { if (active) stopActive(now); sessions.push({ id: uid(), timerId: id, startedAt: now, endedAt: null, duration: null }); }
    saveSessions(); renderAll(); notifyChange();
  }
  function startOfWeek(date) { const result = new Date(date); const day = result.getDay() || 7; result.setDate(result.getDate() - day + 1); return result; }
  function dateLabel(key) { return new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(dateFromKey(key)); }
  function dotsForDate(key, detail) {
    const entries = detail ? [findEntry(detailId)].filter(Boolean) : visibleEntries();
    return entries.filter(entry => entry.type === 'scale' ? stateFor(entry.id, key) : entry.type === 'timer' ? timerTotal(entry.id, key) > 0 : countFor(entry.id, key) > 0).slice(0, 4).map(entry => `<i style="--dot-color:${escape(entry.type === 'scale' ? stateFor(entry.id, key).color : entry.color)}"></i>`).join('');
  }
  function renderCalendar(name) {
    const root = document.querySelector(`[data-calendar="${name}"]`); if (!root) return;
    const state = calendarState[name];
    const anchor = new Date(state.anchor);
    let start; let length; let label;
    if (state.month) {
      const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
      start = startOfWeek(monthStart); length = 42;
      label = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(monthStart);
    } else {
      start = startOfWeek(anchor); length = 7;
      const end = new Date(start); end.setDate(end.getDate() + 6);
      label = start.getMonth() === end.getMonth() ? new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(start) : `${new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(start)} — ${new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).format(end)}`;
    }
    root.querySelector('[data-calendar-label]').textContent = label;
    root.querySelector('[data-calendar-mode]').innerHTML = icon(state.month ? 'chevron-up' : 'chevron-down');
    root.querySelector('[data-calendar-mode]').setAttribute('aria-expanded', String(state.month));
    root.querySelector('[data-calendar-mode]').setAttribute('aria-label', state.month ? 'Свернуть календарь' : 'Развернуть календарь');
    root.querySelector('.calendar-weekdays').hidden = !state.month;
    root.classList.toggle('calendar-month', state.month);
    root.querySelector('[data-calendar-today]').disabled = selectedDate === localDateKey(new Date()) && localDateKey(startOfWeek(anchor)) === localDateKey(startOfWeek(new Date()));
    root.querySelector('[data-calendar-nav="prev"]').setAttribute('aria-label', state.month ? 'Предыдущий месяц' : 'Предыдущая неделя');
    root.querySelector('[data-calendar-nav="next"]').setAttribute('aria-label', state.month ? 'Следующий месяц' : 'Следующая неделя');
    const today = localDateKey(new Date());
    root.querySelector('[data-calendar-grid]').innerHTML = Array.from({ length }, (_, index) => {
      const date = new Date(start); date.setDate(date.getDate() + index); const key = localDateKey(date);
      const outside = state.month && date.getMonth() !== anchor.getMonth();
      const weekday = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][index % 7];
      const dots = dotsForDate(key, name === 'detail');
      return `<button type="button" data-calendar-date="${key}" class="week-day ${key === selectedDate ? 'selected ' : ''}${key === today ? 'is-today ' : ''}${dots ? 'has-tasks ' : ''}${outside ? 'outside' : ''}" aria-label="${escape(dateLabel(key))}" aria-pressed="${key === selectedDate}" ${key === today ? 'aria-current="date"' : ''} style="--day-progress:0%">${state.month ? '' : `<span class="week-weekday">${weekday}</span>`}<span class="week-number">${date.getDate()}</span><em class="calendar-dots">${dots}</em></button>`;
    }).join('');
  }
  function row(entry, date = selectedDate, taskCard = false) {
    if (entry.type === 'scale') return stateRow(entry, date, taskCard);
    const count = countFor(entry.id, date);
    const single = isSingleHabit(entry);
    const goal = goalFor(entry);
    const completed = entry.type === 'habit' && count >= goal;
    const value = entry.type === 'habit' ? `${count}/${goal}` : String(count);
    const caption = completed ? 'Цель достигнута' : entry.type === 'habit' ? 'Цель не достигнута' : 'События за день';
    const action = single ? completed ? 'отменить выполнение' : 'выполнить' : completed ? 'цель достигнута' : 'увеличить прогресс';
    const progress = entry.type === 'habit' && !single ? `<div class="habit-card-progress" role="progressbar" aria-label="Прогресс привычки ${escape(entry.name)}" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${count}"><span style="width:${count / goal * 100}%"></span></div>` : '';
    const minus = single ? '' : `<button class="habit-minus" type="button" data-count-change="-1" ${count ? '' : 'disabled'} aria-label="${escape(entry.name)}: уменьшить прогресс">${icon('minus')}</button>`;
    const content = single ? '' : `<div class="habit-card-content"><span class="habit-count">${value}</span>${progress}</div>`;
    return `<div class="habit-row habit-card ${single ? 'habit-single' : ''} ${completed ? 'completed' : ''} ${entry.type === 'event' && count > 0 ? 'marked' : ''}" style="--entry-color:${escape(entry.color)}" data-entry-id="${escape(entry.id)}" data-entry-date="${date}" ${taskCard ? 'data-today-habit' : ''}><div class="habit-card-identity"><button class="habit-name" type="button" data-open-entry title="${escape(entry.name)}">${escape(entry.name)}</button><span class="habit-status">${caption}</span></div>${content}<div class="habit-card-actions">${minus}<button class="habit-check" type="button" data-count-change="${single && completed ? -1 : 1}" ${completed && !single ? 'disabled' : ''} ${single ? `aria-pressed="${completed}"` : ''} aria-label="${escape(entry.name)}: ${action}" ${entry.type === 'habit' ? `aria-description="Прогресс: ${count} из ${goal}"` : ''}>${icon(single || completed ? 'check' : 'plus')}</button></div></div>`;
  }
  function archivedEntries() { return allEntries().filter(entry => entry.archivedAt && !entry.archiveClearedAt && (!entry.private || (showHiddenInToday && privateUnlocked))); }
  function archiveRow(entry) { return `<article class="task archived-habit" style="--entry-color:${escape(entry.color)}" data-entry-id="${escape(entry.id)}"><span class="archive-habit-icon" aria-hidden="true">${icon(entry.type === 'timer' ? 'clock' : entry.type === 'event' ? 'plus' : 'repeat')}</span><div class="task-body"><div class="task-heading"><button class="habit-name" type="button" data-open-entry>${escape(entry.name)}</button></div><div class="task-meta">${entryTypeName(entry.type)}</div></div><button class="habit-restore" type="button" data-restore-entry aria-label="Восстановить запись ${escape(entry.name)}" title="Вернуть из архива">${icon('rotate-ccw')}</button></article>`; }
  function timerRow(entry, date = selectedDate, todayCard = false) {
    const active = timerActive(entry.id);
    const total = timerTotal(entry.id, date);
    return `<div class="habit-row habit-card timer-row ${active ? 'timer-active' : ''}" style="--entry-color:${escape(entry.color)}" data-entry-id="${escape(entry.id)}" ${todayCard ? 'data-today-timer' : ''}><div class="habit-card-identity"><button class="habit-name" type="button" data-open-entry title="${escape(entry.name)}">${escape(entry.name)}</button><span class="habit-status">За день</span></div><div class="habit-card-content"><span class="habit-count">${formatDuration(total)}</span></div><div class="habit-card-actions"><button class="habit-check timer-play timer-control ${active ? 'is-running' : ''}" type="button" data-timer-toggle aria-pressed="${active}" aria-label="${active ? 'Приостановить' : 'Запустить'} таймер ${escape(entry.name)}">${icon(active ? 'pause' : 'play')}</button></div></div>`;
  }
  function updateTimerButton(button, active, name) {
    button.classList.toggle('is-running', active);
    button.setAttribute('aria-pressed', String(active));
    const card = Boolean(button.closest('.habit-card'));
    button.setAttribute('aria-label', `${active ? card ? 'Приостановить' : 'Остановить' : 'Запустить'} таймер ${name}`);
    const symbol = active ? card ? 'pause' : 'square' : 'play';
    if (!button.querySelector(`.icon--${symbol}`)) button.innerHTML = icon(symbol);
  }
  // Keep compatible cards mounted for progress transitions and uninterrupted keyboard focus.
  function renderTodayRows(html) {
    const list = $('today-habit-list');
    const template = document.createElement('template');
    template.innerHTML = html;
    const previous = new Map([...list.children].filter(node => node.dataset.entryId).map(node => [node.dataset.entryId, node]));
    const retained = new Set();
    const nodes = [...template.content.children].map(next => {
      let node = next;
      const current = previous.get(next.dataset.entryId);
      const compatible = current?.classList.contains('habit-card') && ['timer-row', 'habit-single', 'scale-row'].every(name => current.classList.contains(name) === next.classList.contains(name))
        && (!next.classList.contains('scale-row') || [...current.querySelectorAll('[data-state-level]')].map(button => button.dataset.stateLevel).join('|') === [...next.querySelectorAll('[data-state-level]')].map(button => button.dataset.stateLevel).join('|'))
        && Boolean(current.querySelector('.habit-card-progress')) === Boolean(next.querySelector('.habit-card-progress'));
      if (compatible) {
        node = current;
        node.className = next.className;
        node.style.cssText = next.style.cssText;
        if (next.dataset.entryDate) node.dataset.entryDate = next.dataset.entryDate;
        else delete node.dataset.entryDate;
        for (const selector of ['.habit-name', '.habit-count', '.habit-status']) {
          const target = node.querySelector(selector);
          const source = next.querySelector(selector);
          if (target && source && target.textContent !== source.textContent) target.textContent = source.textContent;
        }
        node.querySelector('.habit-name').title = next.querySelector('.habit-name').title;
        const buttons = node.querySelectorAll('.habit-card-actions button');
        next.querySelectorAll('.habit-card-actions button').forEach((source, index) => {
          const button = buttons[index];
          for (const name of button.getAttributeNames()) if (!source.hasAttribute(name)) button.removeAttribute(name);
          for (const { name, value } of source.attributes) if (button.getAttribute(name) !== value) button.setAttribute(name, value);
          if (button.innerHTML !== source.innerHTML) button.innerHTML = source.innerHTML;
        });
        const progress = node.querySelector('.habit-card-progress');
        const nextProgress = next.querySelector('.habit-card-progress');
        if (progress) {
          for (const { name, value } of nextProgress.attributes) if (progress.getAttribute(name) !== value) progress.setAttribute(name, value);
          progress.firstElementChild.style.width = nextProgress.firstElementChild.style.width;
        }
      }
      retained.add(node);
      return node;
    });
    [...list.children].forEach(node => { if (!retained.has(node)) node.remove(); });
    nodes.forEach((node, index) => { if (list.children[index] !== node) list.insertBefore(node, list.children[index] || null); });
  }
  function renderToday() {
    const today = taskDate;
    const canShowPrivate = showHiddenInToday && privateUnlocked;
    const activeHabits = habits.filter(entry => !entry.archivedAt && (!entry.private || canShowPrivate));
    const visibleEvents = events.filter(entry => !entry.archivedAt && (!entry.private || canShowPrivate));
    const visibleTimers = timers.filter(entry => !entry.archivedAt && (!entry.private || canShowPrivate));
    $('open-private-entries').hidden = canShowPrivate;
    $('close-private-entries').hidden = !canShowPrivate;
    const done = activeHabits.filter(entry => countFor(entry.id, today) >= goalFor(entry)).length;
    $('today-habits-summary').textContent = `${done}/${activeHabits.length}`;
    $('today-habits-label').textContent = 'Привычки';
    const todayRows = [...activeHabits, ...visibleEvents].map(entry => row(entry, taskDate, true));
    const timerRows = visibleTimers.map(entry => timerRow(entry, today, true));
    renderTodayRows([...todayRows, ...timerRows].length ? [...todayRows, ...timerRows].join('') : '<div class="stats-empty">Добавьте привычку, событие, таймер или состояние</div>');
    renderActiveTimer();
  }
  function hideActiveTimerIndicator() {
    clearTimeout(indicatorHideTimeout);
    indicatorHideTimeout = null;
    indicatorSessionId = null;
    const indicator = $('active-timer-indicator');
    if (indicator.contains(document.activeElement)) $('task-title').focus({ preventScroll: true });
    indicator.hidden = true;
    indicator.dataset.timerId = '';
  }
  function renderActiveTimer() {
    clearTimeout(indicatorHideTimeout);
    indicatorHideTimeout = null;
    const session = activeSession() || sessions.find(item => item.id === indicatorSessionId);
    if (!session) return hideActiveTimerIndicator();
    const timer = timers.find(entry => entry.id === session.timerId);
    if (!timer || timer.archivedAt) {
      if (!timer && !session.endedAt) { stopActive(); saveSessions(); }
      return hideActiveTimerIndicator();
    }
    const running = session.endedAt == null;
    const remaining = timerIndicatorPauseDelay - (Date.now() - Number(session.endedAt));
    if (!running && remaining <= 0) return hideActiveTimerIndicator();
    indicatorSessionId = session.id;
    const locked = timer.private && !privateUnlocked;
    const indicator = $('active-timer-indicator');
    indicator.hidden = false;
    indicator.dataset.timerId = locked ? '' : timer.id;
    indicator.dataset.state = running ? 'running' : 'paused';
    indicator.style.setProperty('--entry-color', locked ? 'var(--color-accent)' : timer.color);
    const toggle = $('active-timer-toggle');
    updateTimerButton(toggle, running, locked ? 'Личный таймер' : timer.name);
    toggle.disabled = locked;
    toggle.title = running ? 'Поставить на паузу' : 'Продолжить таймер';
    const open = $('active-timer-open');
    open.disabled = locked;
    open.title = locked ? 'Личный таймер' : 'Открыть таймер · время за сегодня';
    const name = locked ? `Личный таймер ${running ? 'активен' : 'на паузе'}` : timer.name;
    if ($('active-timer-name').textContent !== name) $('active-timer-name').textContent = name;
    $('active-timer-separator').hidden = locked;
    $('active-timer-clock').hidden = locked;
    $('active-timer-clock').textContent = locked ? '' : formatClock(timerTotal(timer.id, localDateKey(new Date())));
    if (!running) indicatorHideTimeout = setTimeout(renderActiveTimer, remaining);
  }
  function renderDetail() {
    const entry = findEntry(detailId); if (!entry) return;
    $('habit-detail-page').dataset.goalEntry = entry.id;
    $('habit-detail-page').dataset.goalDate = selectedDate;
    window.letsTodoCompletionEffects?.refresh();
    const count = countFor(entry.id);
    const isTimer = entry.type === 'timer';
    $('habit-detail-kind').textContent = entryTypeName(entry.type).toUpperCase();
    $('habit-detail-title').innerHTML = `<span class="detail-color" style="--entry-color:${escape(entry.color)}"></span>${escape(entry.name)}`;
    $('habit-detail-date-label').textContent = dateLabel(selectedDate);
    const content = $('habit-detail-content');
    content.style.setProperty('--entry-color', entry.color);
    const menu = $('habit-detail-menu');
    const completion = $('habit-detail-completion');
    const isHabit = entry.type === 'habit';
    completion.hidden = false;
    completion.style.setProperty('--entry-color', entry.color);
    content.hidden = !isTimer;
    document.querySelector('[data-calendar="detail"]').hidden = true;
    completion.classList.toggle('scale-completion', entry.type === 'scale');
    if (entry.type === 'scale') {
      const markup = `<span class="scale-detail-value" aria-live="polite">${escape(stateFor(entry.id)?.name || 'Состояние не указано')}</span>${stateOptions(entry, selectedDate)}`;
      if (completion.innerHTML !== markup) completion.innerHTML = markup;
      content.innerHTML = '';
    } else if (!isTimer) {
      const completed = isHabit && count >= goalFor(entry);
      const single = isSingleHabit(entry);
      const undo = single && completed;
      const removeLabel = isHabit ? 'Отменить одно выполнение' : 'Убрать одно событие';
      const markLabel = undo ? 'Отменить выполнение' : completed ? 'Цель достигнута' : single ? 'Выполнить привычку' : isHabit ? 'Добавить выполнение' : 'Добавить событие';
      completion.innerHTML = `${single ? '' : `<button id="habit-detail-minus" class="ui-button ui-button--secondary habit-detail-undo" type="button" aria-label="${removeLabel}" title="${removeLabel}" ${entry.archivedAt || !count ? 'disabled' : ''}>${icon('minus')}</button>`}<button id="habit-detail-${undo ? 'minus' : 'plus'}" class="ui-button ui-button--${completed ? 'secondary' : 'primary'} habit-detail-mark ${completed ? 'completed' : ''}" type="button" ${single ? `aria-pressed="${completed}"` : ''} aria-label="${markLabel}: ${escape(dateLabel(selectedDate))}" title="${markLabel}" ${entry.archivedAt || (completed && !single) ? 'disabled' : ''}>${icon('check')}${completed ? 'Выполнено' : single ? 'Выполнить' : 'Отметить'}</button>`;
      content.innerHTML = '';
    } else {
      if (!completion.querySelector('#habit-detail-timer-toggle')) completion.innerHTML = '<button id="habit-detail-timer-toggle" class="timer-detail-toggle timer-control" type="button"></button><span class="timer-detail-label"></span>';
      if (!$('timer-session-list')) content.innerHTML = '<section class="habit-section"><h2>Сессии за выбранный день</h2><div id="timer-session-list" class="timer-session-list"></div></section>';
      const active = timerActive(entry.id);
      updateTimerButton($('habit-detail-timer-toggle'), active, entry.name);
      $('habit-detail-timer-toggle').disabled = Boolean(entry.archivedAt);
      completion.querySelector('.timer-detail-label').textContent = active ? 'Остановить' : 'Запустить';
      renderTimerSessions(entry.id);
    }
    if (menu.dataset.recordId !== entry.id) { menu.hidePopover(); menu.dataset.recordId = entry.id; }
    const menuItems = `<button id="archive-habit-entry" type="button" role="menuitem">${entry.archivedAt ? 'Вернуть из архива' : 'В архив'}</button><button id="delete-habit-entry" class="habit-detail-menu-danger" type="button" role="menuitem">Удалить</button>`;
    if (menu.innerHTML !== menuItems) menu.innerHTML = menuItems;
    renderEntryStatistics(entry);
  }
  // Use UTC day numbers for chart buckets so daylight-saving changes do not skip days.
  function statisticsDay(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const time = Date.parse(`${key}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === key ? time / 86400000 : null;
  }
  function statisticsDate(day) { return new Date(day * 86400000).toISOString().slice(0, 10); }
  function timerStatistics(timerId, now) {
    const daily = new Map();
    let sessionCount = 0;
    sessions.filter(session => session.timerId === timerId).forEach(session => {
      const start = Number(session.startedAt);
      const end = session.endedAt == null ? now : Number(session.endedAt);
      if (session.startedAt == null || !Number.isFinite(start) || !Number.isFinite(end) || end < start || (end === start && session.endedAt != null) || !Number.isFinite(new Date(start).getTime()) || !Number.isFinite(new Date(end).getTime())) return;
      sessionCount++;
      let cursor = start;
      while (cursor < end) {
        const key = localDateKey(new Date(cursor));
        const boundary = Math.min(end, dayBounds(key).end);
        if (!(boundary > cursor)) break;
        const day = statisticsDay(key);
        if (day !== null) daily.set(day, (daily.get(day) || 0) + boundary - cursor);
        cursor = boundary;
      }
    });
    return { records: [...daily].map(([day, count]) => ({ day, count })).sort((a, b) => a.day - b.day), sessionCount };
  }
  function entryActivity(entry, records, today) {
    const year = String(activityYear).padStart(4, '0');
    const first = statisticsDay(`${year}-01-01`);
    const last = statisticsDay(`${year}-12-31`);
    const offset = (new Date(first * 86400000).getUTCDay() + 6) % 7;
    const weeks = Math.ceil((last - first + 1 + offset) / 7);
    const counts = new Map(records.map(record => [record.day, record.count]));
    const states = new Map(records.map(record => [record.day, record.state]));
    const isState = entry.type === 'scale';
    const isTimer = entry.type === 'timer';
    const maximum = isTimer ? Math.max(0, ...records.filter(record => record.day >= first && record.day <= Math.min(last, today)).map(record => record.count)) : goalFor(entry);
    const scale = maximum || 1;
    const selected = statisticsDay(selectedDate);
    const focusDay = selected >= first && selected <= Math.min(last, today) ? selected : first;
    const description = day => {
      const count = counts.get(day) || 0;
      const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(dateFromKey(statisticsDate(day)));
      if (isState) return `${date}: ${states.get(day)?.name || 'Состояние не указано'}`;
      return isTimer ? `${date}: ${formatClock(count)}${count ? ' · Время за день' : ' · Нет сессий'}` : `${date}: ${count} из ${scale} · ${Math.round(count / scale * 100)}%${count >= scale ? ' · Цель достигнута' : ''}`;
    };
    const monthNames = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    const months = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'].map((name, month) => {
      const day = statisticsDay(`${year}-${String(month + 1).padStart(2, '0')}-01`);
      return `<span style="grid-column:${Math.floor((day - first + offset) / 7) + 1} / span 3">${name}</span>`;
    }).join('');
    const cell = day => {
      if (day < first || day > last) return '<span class="habit-activity-padding" aria-hidden="true"></span>';
      const date = statisticsDate(day);
      const count = counts.get(day) || 0;
      const future = day > today;
      const label = future ? `${dateLabel(date)}: будущий день` : description(day);
      const level = future ? 0 : Math.ceil(Math.min(1, count / scale) * 4);
      const state = !future && states.get(day);
      return `<button type="button" class="habit-activity-cell ${future ? 'is-future' : ''} ${day === today ? 'is-today' : ''}" data-activity-date="${date}" data-level="${level}" ${isState && state ? `data-state-color="${escape(state.color)}" style="background:${escape(state.color)}"` : ''} aria-label="${escape(label)}" title="${escape(label)}" aria-pressed="${date === selectedDate}" ${day === today ? 'aria-current="date"' : ''} tabindex="${day === focusDay ? 0 : -1}" ${future ? 'disabled' : ''}></button>`;
    };
    const calendar = activityCompactLayout.matches ? `<div class="habit-activity-calendar habit-activity-calendar--months">${monthNames.map((name, month) => {
      const start = statisticsDay(`${year}-${String(month + 1).padStart(2, '0')}-01`);
      const end = month === 11 ? last + 1 : statisticsDay(`${year}-${String(month + 2).padStart(2, '0')}-01`);
      const padding = (new Date(start * 86400000).getUTCDay() + 6) % 7;
      return `<section class="habit-activity-month" aria-label="${name} ${activityYear}"><h4>${name}</h4><div class="habit-activity-month-weekdays" aria-hidden="true">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => `<span>${day}</span>`).join('')}</div><div class="habit-activity-month-days">${Array.from({ length: end - start + padding }, (_, index) => index < padding ? '<span aria-hidden="true"></span>' : cell(start + index - padding)).join('')}</div></section>`;
    }).join('')}</div>` : `<div class="habit-activity-calendar"><div class="habit-activity-months" aria-hidden="true">${months}</div><div class="habit-activity-weekdays" aria-hidden="true">${['Пн', '', 'Ср', '', 'Пт', '', ''].map(day => `<span>${day}</span>`).join('')}</div><div class="habit-activity-days" role="group" aria-label="Активность по дням за ${activityYear} год">${Array.from({ length: weeks * 7 }, (_, index) => cell(first - offset + index)).join('')}</div></div>`;
    return `<section class="habit-activity" data-activity-type="${entry.type}" aria-labelledby="habit-activity-heading" style="--activity-weeks:${weeks}">
      <header class="habit-activity-header"><h3 id="habit-activity-heading">${isState ? 'Календарь состояний' : isTimer ? 'Карта времени' : 'Календарь выполнений'}</h3><div class="habit-activity-year" role="group" aria-label="Год календаря"><button type="button" data-activity-year-change="-1" aria-label="Предыдущий год" ${activityYear <= 1 ? 'disabled' : ''}>${icon('chevron-left')}</button><strong id="habit-activity-year">${activityYear}</strong><button type="button" data-activity-year-change="1" aria-label="Следующий год" ${activityYear >= new Date().getFullYear() ? 'disabled' : ''}>${icon('chevron-right')}</button></div></header>
      <div class="habit-activity-scroll" data-activity-year="${activityYear}">${calendar}</div>
      <footer class="habit-activity-footer"><p id="habit-activity-selection" aria-live="${isTimer ? 'off' : 'polite'}">${escape(description(focusDay))}</p>${isState ? '<span class="scale-calendar-empty"><i class="habit-activity-cell" aria-hidden="true"></i>Нет отметки</span>' : `<div class="habit-activity-legend" aria-label="${isTimer ? 'Яркость клетки: от нуля до максимального времени за день в этом году' : 'Яркость клетки: от нуля до ста процентов дневной цели'}"><span>${isTimer ? '0' : '0%'}</span>${[0, 1, 2, 3, 4].map(level => `<span class="habit-activity-cell" data-level="${level}" aria-hidden="true"></span>`).join('')}<span>${isTimer ? formatClock(maximum) : '100%'}</span></div>`}</footer>
      <p class="habit-activity-note">${isState ? `Цвет клетки — выбранное состояние. ${entry.archivedAt ? 'Выберите день для просмотра.' : 'Выберите день, чтобы посмотреть или изменить отметку.'}` : isTimer ? 'Яркость — время за день относительно максимума в этом году. Выберите день, чтобы посмотреть сессии.' : `Яркость — доля дневной цели. ${entry.archivedAt ? 'Выберите день, чтобы посмотреть выполнение.' : 'Выберите день, чтобы посмотреть или изменить отметку.'}`}</p>
    </section>`;
  }
  function renderStateStatistics(entry) {
    const root = $('habit-statistics');
    const today = statisticsDay(localDateKey(new Date()));
    const records = Object.keys(history[entry.id] || {}).flatMap(date => {
      const day = statisticsDay(date); const state = stateFor(entry.id, date);
      return day !== null && day <= today && state ? [{ day, count: 1, state }] : [];
    }).sort((a, b) => a.day - b.day);
    const created = statisticsDay(entry.createdAt);
    const first = Math.min(created ?? today, records[0]?.day ?? today, today);
    const start = statisticsPeriod === 'all' ? first : Math.max(first, today - (statisticsPeriod === 'week' ? 6 : 29));
    const period = records.filter(record => record.day >= start);
    const groups = new Map();
    const addGroup = state => {
      const key = JSON.stringify([state.levelId, state.name, state.color]);
      if (!groups.has(key)) groups.set(key, { ...state, days: 0 });
      return groups.get(key);
    };
    (entry.levels || []).forEach(level => addGroup({ levelId: level.id, name: level.name, color: level.color }));
    period.forEach(record => addGroup(record.state).days++);
    const formatDate = day => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(dateFromKey(statisticsDate(day)));
    const focused = document.activeElement;
    const focusAttribute = root.contains(focused) ? ['data-habit-period', 'data-activity-date', 'data-activity-year-change'].find(name => focused.hasAttribute(name)) : null;
    const focusValue = focusAttribute && focused.getAttribute(focusAttribute);
    const previousCalendar = root.querySelector('.habit-activity-scroll');
    const scrollPosition = root.dataset.statisticsEntryId === entry.id && previousCalendar?.dataset.activityYear === String(activityYear) ? previousCalendar.scrollLeft : null;
    root.hidden = false; root.dataset.entryType = 'scale'; root.dataset.statisticsEntryId = entry.id;
    root.style.setProperty('--entry-color', entry.color);
    root.innerHTML = `<header class="habit-statistics-header"><h2 id="habit-statistics-heading">История состояний</h2><span class="muted">За всё время</span></header>
      <dl class="habit-statistics-info"><div><dt>Тип</dt><dd>Состояние</dd></div><div><dt>Частота</dt><dd>Одна отметка в день</dd></div><div><dt>Дата создания</dt><dd>${created === null ? 'Не указана' : formatDate(created)}</dd></div><div><dt>Статус</dt><dd>${entry.archivedAt ? 'В архиве' : 'Активно'}${entry.private ? ' · Личная запись' : ''}</dd></div></dl>
      <dl class="habit-statistics-metrics"><div><dt>Дней с отметкой</dt><dd id="state-stats-days">${records.length}</dd></div><div><dt>Последняя отметка</dt><dd id="state-stats-latest">${records.length ? escape(records.at(-1).state.name) : 'Нет отметок'}</dd></div></dl>
      ${entryActivity(entry, records, today)}
      <div class="habit-chart-header"><h3>Распределение состояний</h3><div class="habit-chart-periods" role="group" aria-label="Период статистики">${[['week', '7 дней'], ['month', '30 дней'], ['all', 'Всё время']].map(([value, label]) => `<button type="button" data-habit-period="${value}" aria-pressed="${statisticsPeriod === value}">${label}</button>`).join('')}</div></div>
      <p class="habit-chart-summary">${formatDate(start)} — ${formatDate(today)} · Дней с отметкой: <strong>${period.length}</strong> · Без отметки: ${today - start + 1 - period.length}</p>
      <ul class="scale-distribution">${[...groups.values()].map(group => `<li data-state-days="${group.days}" style="--level-color:${escape(group.color)}"><span class="scale-distribution-label"><i aria-hidden="true"></i>${escape(group.name)}</span><strong>${group.days} дн. · ${period.length ? Math.round(group.days / period.length * 100) : 0}%</strong><span class="scale-distribution-track" aria-hidden="true"><span style="width:${period.length ? group.days / period.length * 100 : 0}%"></span></span></li>`).join('')}</ul>
      <p class="habit-chart-note">Доля среди дней с отметкой. Пустой день отличается от любого уровня шкалы. Старые названия и цвета сохраняются в истории.</p>
      ${period.length ? '' : '<p class="habit-chart-empty" role="status">За этот период отметок пока нет. Выберите состояние в карточке или для нужного дня календаря.</p>'}`;
    if (focusAttribute) {
      const target = [...root.querySelectorAll(`[${focusAttribute}]`)].find(node => node.getAttribute(focusAttribute) === focusValue);
      (target?.disabled ? root.querySelector('[data-activity-year-change]:not(:disabled)') : target)?.focus({ preventScroll: true });
    }
    const calendar = root.querySelector('.habit-activity-scroll');
    if (scrollPosition !== null) calendar.scrollLeft = scrollPosition;
    else {
      const selectedCell = calendar.querySelector('[aria-pressed="true"]');
      if (selectedCell && !activityCompactLayout.matches) calendar.scrollLeft = selectedCell.getBoundingClientRect().left - calendar.getBoundingClientRect().left - calendar.clientWidth / 2;
    }
  }
  function renderEntryStatistics(entry) {
    if (entry.type === 'scale') { renderStateStatistics(entry); return; }
    const root = $('habit-statistics');
    root.hidden = false;
    root.dataset.entryType = entry.type;
    const isHabit = entry.type === 'habit';
    const isTimer = entry.type === 'timer';
    const now = Date.now();
    const today = statisticsDay(localDateKey(new Date()));
    const created = statisticsDay(entry.createdAt);
    const goal = goalFor(entry);
    const timer = isTimer ? timerStatistics(entry.id, now) : null;
    const records = timer ? timer.records : Object.entries(history[entry.id] || {}).flatMap(([date, value]) => {
      const day = statisticsDay(date);
      const count = Number(value);
      return day !== null && Number.isFinite(count) && count >= 1 ? [{ day, count: isHabit ? Math.min(goal, Math.floor(count)) : Math.floor(count) }] : [];
    }).sort((a, b) => a.day - b.day);
    const total = records.reduce((sum, record) => sum + record.count, 0);
    const achieved = records.filter(record => record.count >= goal).length;
    const first = Math.min(created ?? today, records[0]?.day ?? today, today);
    const end = statisticsPeriod === 'all' ? Math.max(today, records.at(-1)?.day ?? today) : today;
    const start = statisticsPeriod === 'all' ? first : end - (statisticsPeriod === 'week' ? 6 : 29);
    const days = end - start + 1;
    const bucketDays = Math.max(1, Math.ceil(days / 30));
    const buckets = Array.from({ length: Math.ceil(days / bucketDays) }, (_, index) => ({ start: start + index * bucketDays, end: Math.min(end, start + (index + 1) * bucketDays - 1), count: 0 }));
    records.forEach(record => { if (record.day >= start && record.day <= end) buckets[Math.floor((record.day - start) / bucketDays)].count += record.count; });
    const periodTotal = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    const maximum = Math.max(isTimer ? 1000 : 1, ...buckets.map(bucket => bucket.count));
    const number = value => new Intl.NumberFormat('ru-RU').format(value);
    const amount = value => isTimer ? formatClock(value) : number(value);
    const axisUnit = isTimer ? maximum >= 3600000 ? 3600000 : maximum >= 60000 ? 60000 : 1000 : 1;
    const axisMaximum = isTimer ? `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(maximum / axisUnit)} ${axisUnit === 3600000 ? 'ч' : axisUnit === 60000 ? 'мин' : 'с'}` : number(maximum);
    const typeName = isHabit ? 'Привычка' : isTimer ? 'Таймер' : 'Событие';
    const status = entry.archivedAt ? 'В архиве' : isTimer ? timerActive(entry.id) ? 'Запущен' : 'Остановлен' : isHabit ? 'Активна' : 'Активно';
    const thirdMetric = isHabit ? ['Дней с достигнутой целью', 'habit-stats-goal-days', achieved] : isTimer ? ['Сессий', 'timer-stats-sessions', timer.sessionCount] : ['Максимум за день', 'event-stats-max-day', records.reduce((max, record) => Math.max(max, record.count), 0)];
    const chartTitle = isTimer ? 'Время за период' : isHabit ? 'Выполнения за период' : 'События за период';
    const totalLabel = isTimer ? 'Общее время' : isHabit ? 'Всего выполнений' : 'Всего событий';
    const formatDate = (day, short = false) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: short ? 'short' : 'long', ...(short ? {} : { year: 'numeric' }) }).format(dateFromKey(statisticsDate(day)));
    const bars = buckets.map((bucket, index) => {
      const label = bucket.start === bucket.end ? formatDate(bucket.start) : `${formatDate(bucket.start)} — ${formatDate(bucket.end)}`;
      const tooltip = `${label}: ${amount(bucket.count)}`;
      return `<div class="habit-chart-column" tabindex="0" role="img" aria-label="${escape(tooltip)}" data-chart-start="${statisticsDate(bucket.start)}" data-chart-end="${statisticsDate(bucket.end)}" data-chart-count="${bucket.count}"><span class="habit-chart-bar" style="height:${bucket.count / maximum * 100}%"></span><span class="habit-chart-tooltip ${index < buckets.length / 3 ? 'align-start' : index >= buckets.length * 2 / 3 ? 'align-end' : ''}" aria-hidden="true">${escape(tooltip)}</span></div>`;
    }).join('');
    const focused = document.activeElement;
    const focusAttribute = root.contains(focused) ? ['data-habit-period', 'data-chart-start', 'data-activity-date', 'data-activity-year-change'].find(name => focused.hasAttribute(name)) : null;
    const focusSelector = focusAttribute ? `[${focusAttribute}="${focused.getAttribute(focusAttribute)}"]` : null;
    const previousCalendar = root.querySelector('.habit-activity-scroll');
    const scrollPosition = root.dataset.statisticsEntryId === entry.id && previousCalendar?.dataset.activityYear === String(activityYear) ? previousCalendar.scrollLeft : null;
    root.dataset.statisticsEntryId = entry.id;
    root.style.setProperty('--entry-color', entry.color);
    root.innerHTML = `<header class="habit-statistics-header"><h2 id="habit-statistics-heading">Статистика</h2><span class="muted">За всё время</span></header>
      <dl class="habit-statistics-info"><div><dt>Тип</dt><dd>${typeName}</dd></div>${isHabit ? `<div><dt>Дневная цель</dt><dd>${isSingleHabit(entry) ? 'Одно выполнение' : `${goal} в день`}</dd></div>` : ''}<div><dt>Дата создания</dt><dd>${created === null ? 'Не указана' : formatDate(created)}</dd></div><div><dt>Статус</dt><dd>${status}${entry.private ? ' · Личная запись' : ''}</dd></div></dl>
      <dl class="habit-statistics-metrics" aria-live="${isTimer ? 'off' : 'polite'}"><div><dt>${totalLabel}</dt><dd id="habit-stats-total">${amount(total)}</dd></div><div><dt>Дней с активностью</dt><dd id="habit-stats-active-days">${number(records.length)}</dd></div><div><dt>${thirdMetric[0]}</dt><dd id="${thirdMetric[1]}">${number(thirdMetric[2])}</dd></div></dl>
      ${isHabit || isTimer ? entryActivity(entry, records, today) : ''}
      <div class="habit-chart-header"><h3>${chartTitle}</h3><div class="habit-chart-periods" role="group" aria-label="Период графика">${[['week', '7 дней'], ['month', '30 дней'], ['all', 'Всё время']].map(([value, label]) => `<button type="button" data-habit-period="${value}" aria-pressed="${statisticsPeriod === value}">${label}</button>`).join('')}</div></div>
      <p id="habit-chart-summary" class="habit-chart-summary">${formatDate(start)} — ${formatDate(end)} · ${isTimer ? 'Время' : isHabit ? 'Выполнений' : 'Событий'}: <strong>${amount(periodTotal)}</strong></p>
      <figure class="habit-chart" aria-label="${isTimer ? 'График времени по дням' : isHabit ? 'График количества выполнений' : 'График количества событий'}" aria-describedby="habit-chart-summary"><div class="habit-chart-axis" aria-hidden="true"><span>${axisMaximum}</span><span>0</span></div><div class="habit-chart-plot">${bars}</div><figcaption class="habit-chart-labels"><span>${formatDate(start, true)}</span><span>${formatDate(end, true)}</span></figcaption></figure>
      <p class="habit-chart-note">${bucketDays === 1 ? 'Каждый столбец — один день.' : `Каждый столбец — сумма за ${bucketDays} дн.`} Наведите на столбец или выберите его клавишей Tab, чтобы увидеть ${isTimer ? 'время' : 'количество'}.</p>
      ${periodTotal ? '' : `<p class="habit-chart-empty" role="status">${isTimer ? 'За этот период сессий пока нет. Запустите таймер, чтобы начать учёт времени.' : isHabit ? 'За этот период выполнений пока нет. Отметьте привычку, чтобы увидеть прогресс.' : 'За этот период событий пока нет. Отметьте событие, чтобы увидеть статистику.'}</p>`}`;
    if (focusSelector) {
      const target = root.querySelector(focusSelector);
      const fallback = focusAttribute === 'data-activity-year-change' && target?.disabled ? root.querySelector('[data-activity-year-change]:not(:disabled)') : target;
      fallback?.focus({ preventScroll: true });
    }
    const calendar = root.querySelector('.habit-activity-scroll');
    if (calendar) {
      if (scrollPosition !== null) calendar.scrollLeft = scrollPosition;
      else {
        const selectedCell = calendar.querySelector('[aria-pressed="true"]');
        if (selectedCell && !activityCompactLayout.matches) calendar.scrollLeft = selectedCell.getBoundingClientRect().left - calendar.getBoundingClientRect().left - calendar.clientWidth / 2;
      }
    }
  }
  function renderTimerSessions(timerId) {
    const bounds = dayBounds(selectedDate); const now = Date.now();
    const daySessions = sessions.filter(session => session.timerId === timerId && sessionOverlap(session, selectedDate, now) > 0);
    const time = value => new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
    $('timer-session-list').innerHTML = daySessions.length ? daySessions.map(session => { const start = Math.max(session.startedAt, bounds.start); const end = Math.min(session.endedAt ?? now, bounds.end); return `<div class="timer-session-row"><span>${time(start)}–${session.endedAt != null ? time(end) : 'сейчас'}</span><strong>${formatClock(end - start)}</strong></div>`; }).join('') : '<div class="stats-empty">За этот день сессий нет</div>';
  }
  function renderAll() { renderToday(); if (detailId) renderDetail(); window.dispatchEvent(new CustomEvent('lets-todo:archive-changed')); window.letsTodoCompletionEffects?.refresh(); }
  function navigateDetail(id, origin = 'tasks') { const entry = findEntry(id); if (!entry || entry.archiveClearedAt || (entry.private && !privateUnlocked)) return; detailId = id; activityYear = Math.min(new Date().getFullYear(), dateFromKey(selectedDate).getFullYear()); const back = $('habit-detail-page').querySelector('.back-link'); back.dataset.page = origin; back.innerHTML = `${icon('arrow-left')}<span>Назад</span>`; back.setAttribute('aria-label', origin === 'archive' ? 'Назад в архив' : 'Назад к привычкам'); calendarState.detail.anchor = dateFromKey(selectedDate); window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habit-detail' })); renderDetail(); }

  document.querySelectorAll('.habit-calendar').forEach(calendar => {
    const name = calendar.dataset.calendar;
    calendar.addEventListener('click', event => {
      const dateButton = event.target.closest('[data-calendar-date]');
      if (dateButton) { selectedDate = dateButton.dataset.calendarDate; calendarState[name].anchor = dateFromKey(selectedDate); renderAll(); return; }
      if (event.target.closest('[data-calendar-today]')) { selectedDate = localDateKey(new Date()); calendarState[name].anchor = dateFromKey(selectedDate); renderAll(); return; }
      const navigation = event.target.closest('[data-calendar-nav]');
      if (navigation) { const state = calendarState[name]; const amount = navigation.dataset.calendarNav === 'prev' ? -1 : 1; if (state.month) { state.anchor = new Date(state.anchor.getFullYear(), state.anchor.getMonth() + amount, 1, 12); renderCalendar(name); } else { const date = dateFromKey(selectedDate); date.setDate(date.getDate() + 7 * amount); selectedDate = localDateKey(date); state.anchor = date; renderAll(); } return; }
      if (event.target.closest('[data-calendar-mode]')) { const state = calendarState[name]; state.month = !state.month; state.anchor = dateFromKey(selectedDate); renderCalendar(name); }
    });
    calendar.addEventListener('keydown', event => {
      const button = event.target.closest('[data-calendar-date]');
      if (!button || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const date = dateFromKey(button.dataset.calendarDate); const weekday = (date.getDay() + 6) % 7;
      date.setDate(date.getDate() + (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'Home' ? -weekday : 6 - weekday));
      selectedDate = localDateKey(date); calendarState[name].anchor = date; renderAll();
      calendar.querySelector(`[data-calendar-date="${selectedDate}"]`)?.focus({ preventScroll: true });
    });
  });
  function listClick(event) {
    const row = event.target.closest('[data-entry-id]'); if (!row) return;
    const state = event.target.closest('[data-state-level]');
    if (state) {
      setState(row.dataset.entryId, state.dataset.stateLevel, row.dataset.entryDate);
      if (!state.dataset.stateLevel) row.querySelector('[data-state-level]:not(:disabled)')?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest('[data-timer-toggle]')) { toggleTimer(row.dataset.entryId); return; }
    const change = event.target.closest('[data-count-change]'); if (change) { changeCount(row.dataset.entryId, Number(change.dataset.countChange), row.hasAttribute('data-today-habit') ? taskDate : selectedDate); return; }
    if (event.target.closest('[data-open-entry]') || !event.target.closest('button')) { if (row.hasAttribute('data-today-habit') || row.hasAttribute('data-today-timer')) selectedDate = taskDate; navigateDetail(row.dataset.entryId); }
  }
  $('archive-list').addEventListener('click', event => { const row = event.target.closest('[data-entry-id]'); if (!row) return; const entry = archivedEntries().find(item => item.id === row.dataset.entryId); if (!entry) return; if (event.target.closest('[data-restore-entry]')) { entry.archivedAt = null; saveDefinitions(); renderAll(); notifyChange(); return; } if (event.target.closest('[data-open-entry]')) navigateDetail(entry.id, 'archive'); });
  $('today-habit-list').addEventListener('click', listClick);
  $('today-habits-toggle').addEventListener('click', event => { const collapsed = document.querySelector('.today-habits').classList.toggle('collapsed'); event.currentTarget.setAttribute('aria-expanded', String(!collapsed)); });
  window.addEventListener('lets-todo:task-date-changed', event => { taskDate = event.detail; selectedDate = taskDate; renderToday(); });
  $('active-timer-toggle').addEventListener('click', () => { const id = $('active-timer-indicator').dataset.timerId; if (id) toggleTimer(id); });
  $('active-timer-open').addEventListener('click', () => { const id = $('active-timer-indicator').dataset.timerId; if (id) navigateDetail(id); });

  const modal = $('habit-editor-modal');
  const editorContent = $('habit-editor-content');
  function entryTypeName(type) { return ({ habit: 'Привычка', event: 'Событие', timer: 'Таймер', scale: 'Состояние' })[type] || 'Запись'; }
  function defaultLevels() { return [['Низкое', '#89939d'], ['Среднее', '#ffd43b'], ['Высокое', '#35c78a']].map(([name, color]) => ({ id: uid(), name, color })); }
  function renderLevelEditor() {
    $('scale-level-list').innerHTML = editorLevels.map((level, index) => `<div class="scale-level-row" data-level-id="${escape(level.id)}"><label class="scale-level-color"><span class="sr-only">Цвет уровня ${index + 1}</span><input type="color" data-level-color value="${escape(level.color)}" ${editorType !== 'scale' ? 'disabled' : ''}></label><label class="scale-level-name"><span class="sr-only">Название уровня ${index + 1}</span><input class="ui-input" data-level-name value="${escape(level.name)}" maxlength="40" required ${editorType !== 'scale' ? 'disabled' : ''}></label><div class="scale-level-actions"><button type="button" data-level-move="-1" aria-label="Переместить уровень ${index + 1} вверх" ${index === 0 ? 'disabled' : ''}>${icon('chevron-up')}</button><button type="button" data-level-move="1" aria-label="Переместить уровень ${index + 1} вниз" ${index === editorLevels.length - 1 ? 'disabled' : ''}>${icon('chevron-down')}</button><button type="button" data-level-remove aria-label="Удалить уровень ${index + 1}" ${editorLevels.length <= 2 ? 'disabled' : ''}>${icon('x')}</button></div></div>`).join('');
    $('scale-add-level').disabled = editorLevels.length >= 5;
  }
  function renderColors() { $('habit-color-options').innerHTML = colors.map(color => `<button type="button" data-color="${color}" class="${color === editorColor ? 'selected' : ''}" style="--entry-color:${color}" aria-label="Выбрать цвет"></button>`).join(''); }
  function updateGoalFields() {
    const isHabit = editorType === 'habit';
    const counted = editorContent.querySelector('[name="habit-goal-mode"]:checked')?.value === 'count';
    $('habit-goal-mode-field').hidden = !isHabit;
    $('habit-goal-field').hidden = !isHabit || !counted;
    $('habit-goal').disabled = !isHabit || !counted;
    $('scale-editor').hidden = editorType !== 'scale';
    $('scale-editor').querySelectorAll('input').forEach(input => { input.disabled = editorType !== 'scale'; });
  }
  function setEditorType(type) {
    editorType = type;
    const typeName = entryTypeName(type);
    editorContent.querySelectorAll('[data-entry-type]').forEach(button => { button.classList.toggle('active', button.dataset.entryType === type); button.setAttribute('aria-pressed', String(button.dataset.entryType === type)); });
    updateGoalFields();
    const heading = $('habit-editor-heading'); if (heading && !editingId) heading.textContent = typeName;
  }
  function renderEditorForm(entry = null) {
    const type = entry?.type || editorType;
    const typeName = entryTypeName(type);
    const typeTabs = entry ? '' : `<fieldset class="habit-type-field"><legend>Тип записи</legend><div class="habit-type-switch">${['habit', 'event', 'timer', 'scale'].map(value => `<button type="button" data-entry-type="${value}">${entryTypeName(value)}</button>`).join('')}</div></fieldset>`;
    const goalMode = entry && !isSingleHabit(entry) && entry.type === 'habit' ? 'count' : 'single';
    const goalModes = [['single', 'Одно выполнение'], ['count', 'Количество в день']].map(([value, label]) => `<label><input type="radio" name="habit-goal-mode" value="${value}" ${goalMode === value ? 'checked' : ''}><span>${label}</span></label>`).join('');
    editorContent.innerHTML = `<form id="habit-editor-form" class="quick-add-sheet habit-editor-sheet record-panel" role="dialog" aria-modal="true" aria-labelledby="habit-editor-heading"><header class="record-header"><button class="dialog-close record-back" data-editor-close type="button" aria-label="Назад">${icon('arrow-left')}<span>Назад</span></button><div><p class="eyebrow">${entry ? 'ИЗМЕНЕНИЕ ЗАПИСИ' : 'НОВАЯ ЗАПИСЬ'}</p><h2 id="habit-editor-heading">${entry ? `Изменить ${type === 'habit' ? 'привычку' : type === 'event' ? 'событие' : 'таймер'}` : typeName}</h2></div></header><div class="habit-editor-fields">${typeTabs}<label class="habit-form-field"><span>Название</span><input id="habit-name" class="ui-input" maxlength="80" value="${escape(entry?.name || '')}" required></label><fieldset class="habit-colors"><legend>Цвет</legend><div id="habit-color-options"></div></fieldset><fieldset id="habit-goal-mode-field" class="habit-type-field"><legend>Дневная цель</legend><div class="habit-goal-mode-switch">${goalModes}</div></fieldset><label id="habit-goal-field" class="habit-form-field"><span>Количество в день</span><input id="habit-goal" class="ui-input" type="number" min="1" max="99" step="1" value="${entry ? goalFor(entry) : 2}" required></label><label class="privacy-option"><span>Личная запись<br><small>Скрыть из общего списка и календаря</small></span><input id="habit-private" type="checkbox" ${entry?.private || (!entry && privateUnlocked) ? 'checked' : ''}></label></div><footer><button class="ui-button ui-button--primary" type="submit">Сохранить</button></footer></form>`;
    $('habit-goal-mode-field').insertAdjacentHTML('beforebegin', '<fieldset id="scale-editor" class="habit-type-field scale-editor"><legend>Шкала состояний</legend><p class="muted">От 2 до 5 уровней. Одна отметка в день — её можно изменить или очистить.</p><div id="scale-level-list"></div><button id="scale-add-level" class="ui-button ui-button--secondary" type="button">Добавить уровень</button><p class="muted">Изменения шкалы применяются к новым отметкам. История сохраняет названия и цвета.</p></fieldset>');
    if (entry?.type === 'scale') $('habit-editor-heading').textContent = 'Изменить состояние';
    renderLevelEditor(); renderColors(); setEditorType(type);
    const nameInput = $('habit-name');
    setTimeout(() => { if (modal.classList.contains('is-open') && nameInput.isConnected) nameInput.focus(); }, 40);
  }
  function openEditor(entry = null) {
    $('habit-detail-menu').hidePopover();
    document.querySelector('.today-habits').classList.remove('collapsed');
    $('today-habits-toggle').setAttribute('aria-expanded', 'true');
    editingId = entry?.id || null; editorColor = entry?.color || colors[0]; editorType = entry?.type || 'habit';
    editorLevels = entry?.type === 'scale' ? entry.levels.map(level => ({ ...level })) : defaultLevels();
    modal.classList.add('is-open'); modal.setAttribute('aria-hidden', 'false');
    renderEditorForm(entry);
  }
  function closeEditor() { const wasEditing = Boolean(editingId); modal.classList.remove('is-open'); modal.setAttribute('aria-hidden', 'true'); editingId = null; if (wasEditing && !$('habit-detail-page').hidden) $('edit-habit-entry').focus({ preventScroll: true }); }
  const privacyModal = $('privacy-modal');
  const privacyContent = $('privacy-modal-content');
  let privacyMode = 'open';
  const closePrivacyModal = () => { const wasOpen = privacyModal.classList.contains('is-open'); privacyModal.classList.remove('is-open'); privacyModal.setAttribute('aria-hidden', 'true'); if (hiddenUnlockPending && !privateUnlocked) { hiddenUnlockPending = false; showHiddenInToday = false; window.dispatchEvent(new CustomEvent('lets-todo:show-hidden-visibility', { detail: false })); renderToday(); } if (wasOpen) window.dispatchEvent(new CustomEvent('lets-todo:privacy-closed')); };
  async function openPrivateEntries(allowWithoutPin = false) {
    const status = await window.letsTodo?.privacy?.get?.();
    if (!status?.hasPin) { if (allowWithoutPin) { privateUnlocked = true; renderAll(); } else openPrivacyModal('setup'); return; }
    if (status.enabled === false) { privateUnlocked = true; renderAll(); return; }
    openPrivacyModal('open');
  }
  function openPrivacyModal(mode) {
    privacyMode = mode; const labels = { open: ['Личные записи', 'Введите PIN для просмотра личных записей.', 'Открыть'], setup: ['Установить PIN', 'PIN состоит из 4–6 цифр.', 'Сохранить'], change: ['Изменить PIN', 'Сначала подтвердите текущий PIN, затем введите новый.', 'Сохранить'], disable: ['Отключить защиту', 'Подтвердите текущий PIN. Личные записи останутся личными.', 'Отключить'], enable: ['Включить защиту', 'Подтвердите текущий PIN.', 'Включить'] };
    const [title, text, submit] = labels[mode]; const current = mode === 'change' || mode === 'disable' || mode === 'enable'; const confirmation = mode === 'setup' || mode === 'change';
    privacyContent.innerHTML = `<form id="privacy-form" class="quick-add-sheet habit-editor-sheet"><header><div><p class="eyebrow">ПРИВАТНОСТЬ</p><h2>${title}</h2></div><button class="dialog-close" data-privacy-close type="button" aria-label="Закрыть">${icon('x')}</button></header><div class="habit-editor-fields"><p class="muted">${text}</p>${current ? '<label class="habit-form-field"><span>Текущий PIN</span><input id="privacy-current-pin" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required></label>' : ''}${mode !== 'disable' ? `<label class="habit-form-field"><span>${confirmation ? 'Новый PIN' : 'PIN'}</span><input id="privacy-pin" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required></label>` : ''}${confirmation ? '<label class="habit-form-field"><span>Повторите PIN</span><input id="privacy-pin-confirm" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required></label>' : ''}<p id="privacy-error" class="privacy-error"></p></div><footer><button class="ui-button ui-button--primary" type="submit">${submit}</button></footer></form>`;
    if (mode === 'enable') $('privacy-pin')?.closest('label')?.remove();
    privacyModal.classList.add('is-open'); privacyModal.setAttribute('aria-hidden', 'false'); setTimeout(() => $('privacy-current-pin')?.focus() || $('privacy-pin')?.focus(), 30);
  }
  async function verifyCurrent() { const result = await window.letsTodo?.privacy?.verify?.($('privacy-current-pin')?.value || $('privacy-pin').value); if (result?.ok) return true; window.letsTodo?.haptics?.feedback('error'); $('privacy-error').textContent = result?.retryAfter ? `Слишком много попыток. Повторите через ${result.retryAfter} с.` : `Неверный PIN${result?.attemptsLeft ? `. Осталось попыток: ${result.attemptsLeft}` : ''}`; return false; }
  privacyModal.addEventListener('click', event => { if (event.target === privacyModal || event.target.closest('[data-privacy-close]')) closePrivacyModal(); });
  privacyModal.addEventListener('submit', async event => {
    if (event.target.id !== 'privacy-form') return; event.preventDefault(); const pin = $('privacy-pin')?.value || '';
    if (privacyMode === 'open') { if (await verifyCurrent()) { window.letsTodo?.haptics?.feedback('success'); privateUnlocked = true; hiddenUnlockPending = false; closePrivacyModal(); renderAll(); } return; }
    if ((privacyMode === 'change' || privacyMode === 'disable' || privacyMode === 'enable') && !(await verifyCurrent())) return;
    if (privacyMode === 'disable' || privacyMode === 'enable') { await window.letsTodo?.privacy?.setEnabled?.(privacyMode === 'enable'); window.letsTodo?.haptics?.feedback('success'); closePrivacyModal(); window.dispatchEvent(new CustomEvent('lets-todo:privacy-status-changed')); return; }
    if (!/^\d{4,6}$/.test(pin) || pin !== $('privacy-pin-confirm').value) { window.letsTodo?.haptics?.feedback('error'); $('privacy-error').textContent = 'Введите одинаковый PIN из 4–6 цифр.'; return; }
    const result = await window.letsTodo?.privacy?.setPin?.(pin); if (!result?.ok) { window.letsTodo?.haptics?.feedback('error'); $('privacy-error').textContent = result?.error || 'Не удалось сохранить PIN.'; return; }
    window.letsTodo?.haptics?.feedback('success');
    closePrivacyModal(); privateUnlocked = true; renderAll(); window.dispatchEvent(new CustomEvent('lets-todo:privacy-status-changed'));
  });
  const showPrivateEntries = async () => { showHiddenInToday = true; hiddenUnlockPending = true; await openPrivateEntries(true); if (privateUnlocked) hiddenUnlockPending = false; renderAll(); };
  $('open-private-entries').addEventListener('click', showPrivateEntries);
  $('close-private-entries').addEventListener('click', () => { privateUnlocked = false; showHiddenInToday = false; hiddenUnlockPending = false; detailId = null; renderAll(); window.dispatchEvent(new CustomEvent('lets-todo:show-hidden-visibility', { detail: false })); window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habits' })); });
  window.addEventListener('lets-todo:privacy-lock', () => { if (!privateUnlocked && !showHiddenInToday) return; privateUnlocked = false; showHiddenInToday = false; hiddenUnlockPending = false; detailId = null; closeEditor(); closePrivacyModal(); renderAll(); window.dispatchEvent(new CustomEvent('lets-todo:show-hidden-visibility', { detail: false })); });
  window.addEventListener('lets-todo:privacy-configure', event => event.detail === 'enter' ? showPrivateEntries() : openPrivacyModal(event.detail));
  window.addEventListener('lets-todo:show-hidden-changed', async event => { showHiddenInToday = Boolean(event.detail); if (!showHiddenInToday) { hiddenUnlockPending = false; renderAll(); return; } if (privateUnlocked) { renderAll(); return; } hiddenUnlockPending = true; await openPrivateEntries(true); if (privateUnlocked) hiddenUnlockPending = false; renderAll(); });
  $('add-habit-entry').addEventListener('click', () => openEditor());
  $('edit-habit-entry').addEventListener('click', () => { const entry = findEntry(detailId); if (entry) openEditor(entry); });
  modal.addEventListener('click', event => {
    if (event.target === modal || event.target.closest('[data-editor-close]')) { closeEditor(); return; }
    const type = event.target.closest('[data-entry-type]'); if (type && !type.disabled) { setEditorType(type.dataset.entryType); return; }
    const color = event.target.closest('[data-color]'); if (color) { editorColor = color.dataset.color; renderColors(); return; }
    if (event.target.closest('#scale-add-level') && editorLevels.length < 5) {
      editorLevels.push({ id: uid(), name: `Уровень ${editorLevels.length + 1}`, color: colors[editorLevels.length % colors.length] });
      renderLevelEditor(); $('scale-level-list').lastElementChild.querySelector('[data-level-name]').focus(); return;
    }
    const row = event.target.closest('[data-level-id]'); if (!row) return;
    const index = editorLevels.findIndex(level => level.id === row.dataset.levelId);
    if (event.target.closest('[data-level-remove]') && editorLevels.length > 2) { editorLevels.splice(index, 1); renderLevelEditor(); $('scale-add-level').focus(); return; }
    const move = event.target.closest('[data-level-move]');
    if (move && !move.disabled) {
      const next = index + Number(move.dataset.levelMove);
      if (next < 0 || next >= editorLevels.length) return;
      [editorLevels[index], editorLevels[next]] = [editorLevels[next], editorLevels[index]];
      renderLevelEditor(); $('scale-level-list').children[next].querySelector('[data-level-name]').focus();
    }
  });
  modal.addEventListener('input', event => {
    const row = event.target.closest('[data-level-id]'); if (!row) return;
    const level = editorLevels.find(item => item.id === row.dataset.levelId); if (!level) return;
    if (event.target.matches('[data-level-name]')) { level.name = event.target.value; event.target.setCustomValidity(level.name.trim() ? '' : 'Введите название уровня.'); }
    if (event.target.matches('[data-level-color]')) level.color = event.target.value;
  });
  modal.addEventListener('change', event => { if (event.target.name === 'habit-goal-mode') updateGoalFields(); });
  modal.addEventListener('submit', event => {
    if (event.target.id !== 'habit-editor-form') return;
    event.preventDefault(); const name = $('habit-name').value.trim(); if (!name) return;
    if (editorType === 'scale') {
      // Read fields again to include autofill and programmatic form updates.
      editorContent.querySelectorAll('[data-level-id]').forEach(row => {
        const level = editorLevels.find(item => item.id === row.dataset.levelId);
        level.name = row.querySelector('[data-level-name]').value.trim(); level.color = row.querySelector('[data-level-color]').value;
        row.querySelector('[data-level-name]').setCustomValidity(level.name ? '' : 'Введите название уровня.');
      });
      if (editorLevels.length < 2 || editorLevels.length > 5 || !$('habit-editor-form').reportValidity()) return;
    }
    const existing = findEntry(editingId); const entry = existing || { id: uid(), type: editorType, createdAt: localDateKey(new Date()) };
    entry.name = name; entry.color = editorColor; entry.private = $('habit-private').checked;
    if (entry.type === 'habit') {
      entry.goalMode = editorContent.querySelector('[name="habit-goal-mode"]:checked').value;
      entry.goal = entry.goalMode === 'single' ? 1 : Math.min(99, Math.max(1, Math.floor(Number($('habit-goal').value) || 1)));
    }
    if (entry.type === 'scale') entry.levels = editorLevels.map(level => ({ ...level }));
    if (!existing) { if (entry.type === 'habit') habits.push(entry); else if (entry.type === 'event' || entry.type === 'scale') events.push(entry); else timers.push(entry); }
    saveDefinitions(); closeEditor(); if (entry.private && !privateUnlocked) { detailId = null; window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habits' })); } renderAll(); notifyChange();
  });
  const detailMenu = $('habit-detail-menu');
  const detailMenuToggle = $('habit-detail-menu-toggle');
  function positionDetailMenu() {
    const anchor = detailMenuToggle.getBoundingClientRect();
    detailMenu.style.left = `${Math.max(12, Math.min(anchor.right - detailMenu.offsetWidth, innerWidth - detailMenu.offsetWidth - 12))}px`;
    detailMenu.style.top = `${Math.max(12, anchor.bottom + detailMenu.offsetHeight + 8 > innerHeight ? anchor.top - detailMenu.offsetHeight - 8 : anchor.bottom + 8)}px`;
  }
  detailMenu.addEventListener('beforetoggle', event => { detailMenuToggle.setAttribute('aria-expanded', String(event.newState === 'open')); });
  detailMenu.addEventListener('toggle', event => { if (event.newState === 'open') { positionDetailMenu(); if (!detailMenu.contains(document.activeElement)) detailMenu.querySelector('button')?.focus({ preventScroll: true }); } });
  detailMenuToggle.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault(); detailMenu.showPopover(); positionDetailMenu();
    detailMenu.querySelector(event.key === 'ArrowUp' ? 'button:last-child' : 'button')?.focus({ preventScroll: true });
  });
  detailMenu.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); detailMenu.hidePopover(); detailMenuToggle.focus({ preventScroll: true }); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...detailMenu.querySelectorAll('button')];
    const index = items.indexOf(document.activeElement);
    items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  });
  window.addEventListener('resize', () => { if (detailMenu.matches(':popover-open')) positionDetailMenu(); });
  document.querySelector('.app-shell').addEventListener('scroll', () => detailMenu.hidePopover(), { passive: true });
  function selectActivityDate(date, reveal = false) {
    selectedDate = date;
    activityYear = dateFromKey(date).getFullYear();
    calendarState.detail.anchor = dateFromKey(date);
    renderDetail();
    const cell = $('habit-statistics').querySelector(`[data-activity-date="${date}"]`);
    cell?.focus({ preventScroll: true });
    if (reveal) cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  $('habit-detail-page').addEventListener('keydown', event => {
    const cell = event.target.closest('[data-activity-date]');
    if (!cell || cell.disabled) return;
    const day = statisticsDay(cell.dataset.activityDate);
    const weekday = (new Date(day * 86400000).getUTCDay() + 6) % 7;
    const delta = { ArrowLeft: activityCompactLayout.matches ? -1 : -7, ArrowRight: activityCompactLayout.matches ? 1 : 7, ArrowUp: activityCompactLayout.matches ? -7 : -1, ArrowDown: activityCompactLayout.matches ? 7 : 1, Home: -weekday, End: 6 - weekday }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    const next = day + delta;
    if (next > statisticsDay(localDateKey(new Date())) || next < statisticsDay('0001-01-01')) return;
    selectActivityDate(statisticsDate(next), true);
  });
  $('habit-detail-page').addEventListener('click', event => {
    const state = event.target.closest('[data-state-level]');
    if (state) {
      const levelId = state.dataset.stateLevel;
      setState(detailId, levelId);
      const buttons = [...$('habit-detail-completion').querySelectorAll('[data-state-level]')];
      (buttons.find(button => button.dataset.stateLevel === levelId && !button.disabled) || buttons.find(button => !button.disabled))?.focus({ preventScroll: true });
      return;
    }
    const activityDate = event.target.closest('[data-activity-date]');
    if (activityDate && !activityDate.disabled) { selectActivityDate(activityDate.dataset.activityDate); return; }
    const activityYearButton = event.target.closest('[data-activity-year-change]');
    if (activityYearButton && !activityYearButton.disabled) {
      activityYear = Math.max(1, Math.min(new Date().getFullYear(), activityYear + Number(activityYearButton.dataset.activityYearChange)));
      const entry = findEntry(detailId); if (entry && ['habit', 'timer', 'scale'].includes(entry.type)) renderEntryStatistics(entry);
      return;
    }
    const period = event.target.closest('[data-habit-period]');
    if (period) { statisticsPeriod = period.dataset.habitPeriod; const entry = findEntry(detailId); if (entry) { renderEntryStatistics(entry); $('habit-statistics').querySelector(`[data-habit-period="${statisticsPeriod}"]`).focus({ preventScroll: true }); } return; }
    if (event.target.closest('#habit-detail-minus')) { changeCount(detailId, -1); return; }
    if (event.target.closest('#habit-detail-plus')) { changeCount(detailId, 1); return; }
    if (event.target.closest('#habit-detail-timer-toggle')) { toggleTimer(detailId); return; }
    if (event.target.closest('#delete-habit-entry')) {
      $('habit-detail-menu').hidePopover();
      const entry = findEntry(detailId); if (!entry || !confirm(`Удалить «${entry.name}» и всю историю?`)) return;
      if (entry.type === 'timer' && timerActive(entry.id)) stopActive();
      habits = habits.filter(item => item.id !== entry.id); events = events.filter(item => item.id !== entry.id); timers = timers.filter(item => item.id !== entry.id); sessions = sessions.filter(session => session.timerId !== entry.id); delete history[entry.id]; saveDefinitions(); saveHistory(); saveSessions(); detailId = null; renderAll(); notifyChange(); window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habits' })); return;
    }
    if (event.target.closest('#archive-habit-entry')) {
      $('habit-detail-menu').hidePopover();
      const entry = findEntry(detailId); if (!entry) return;
      if (!entry.archivedAt && entry.type === 'timer' && timerActive(entry.id)) { stopActive(); saveSessions(); }
      entry.archivedAt = entry.archivedAt ? null : Date.now(); saveDefinitions(); renderAll(); notifyChange(); window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: entry.archivedAt ? 'archive' : 'habits' }));
    }
  });
  window.addEventListener('lets-todo:page-shown', event => { detailMenu.hidePopover(); if (event.detail === 'tasks') renderAll(); if (event.detail === 'habit-detail') renderDetail(); });
  window.addEventListener('storage', event => { if (![habitsKey, eventsKey, historyKey, timersKey, sessionsKey].includes(event.key)) return; habits = read(habitsKey, []); events = read(eventsKey, []); history = read(historyKey, {}); timers = read(timersKey, []); sessions = read(sessionsKey, []); renderAll(); });
  document.addEventListener('keydown', event => {
    if (!modal.classList.contains('is-open')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeEditor(); return; }
    if (event.key !== 'Tab') return;
    const fields = [...modal.querySelectorAll('button:not(:disabled), input:not(:disabled)')].filter(field => field.getClientRects().length);
    const first = fields[0]; const last = fields.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  window.letsTodoHabitRunningList = {
    snapshot: dates => habits.filter(entry => !entry.archivedAt && (!entry.private || (showHiddenInToday && privateUnlocked))).map(entry => ({
      id: entry.id, name: entry.name, color: entry.color, goal: goalFor(entry), createdAt: entry.createdAt,
      counts: Object.fromEntries(dates.map(date => [date, countFor(entry.id, date)])),
    })),
    change: (id, date, decrease = false) => {
      const entry = habits.find(item => item.id === id);
      if (!entry || entry.archivedAt || (entry.private && !(showHiddenInToday && privateUnlocked)) || (entry.createdAt && date < localDateKey(entry.createdAt))) return;
      const count = countFor(id, date);
      changeCount(id, decrease ? -1 : count >= goalFor(entry) ? -count : 1, date);
    },
    open: id => navigateDetail(id),
    rename: (id, name) => {
      const entry = habits.find(item => item.id === id);
      if (!entry || entry.archivedAt || (entry.private && !(showHiddenInToday && privateUnlocked)) || !name.trim()) return;
      entry.name = name.trim(); saveDefinitions(); renderAll(); notifyChange();
    },
  };
  window.letsTodoHabitArchive = {
    entries: archivedEntries,
    row: archiveRow,
    clear: () => {
      const entries = archivedEntries();
      const clearedAt = Date.now();
      entries.forEach(entry => { entry.archiveClearedAt = clearedAt; });
      if (entries.some(entry => entry.id === detailId)) detailId = null;
      saveDefinitions(); renderAll(); notifyChange();
    },
  };
  activityCompactLayout.addEventListener('change', () => { const entry = findEntry(detailId); if (entry && !$('habit-detail-page').hidden) renderEntryStatistics(entry); });
  renderAll();
  setInterval(() => { if (activeSession()) { renderToday(); if (detailId) renderDetail(); } }, 1000);
})();
