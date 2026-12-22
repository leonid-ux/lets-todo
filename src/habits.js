(() => {
  const t = window.letsTodoUi.t;
  const $ = id => document.getElementById(id);
  const icon = window.letsTodoIcons.render;
  const habitSchedule = window.letsTodoHabitSchedule;
  const subtasks = window.letsTodoSubtasks;
  const habitsKey = 'lets-todo.habits.v1';
  const eventsKey = 'lets-todo.events.v1';
  const historyKey = 'lets-todo.habit-history.v1';
  const timersKey = 'lets-todo.timers.v1';
  const sessionsKey = 'lets-todo.timer-sessions.v1';
  const widgetActionsKey = 'lets-todo.habit-widget-actions.v1';
  const entryTypes = ['habit', 'event', 'timer', 'scale'];
  const entryTypeIcons = { habit: 'repeat', event: 'calendar', timer: 'clock', scale: 'sliders-horizontal' };
  const colors = [
    ['#ff4d55', t('Красный')], ['#ff718d', t('Розовый')], ['#ec77c2', t('Фуксия')],
    ['#ff9f43', t('Оранжевый')], ['#ffbc99', t('Персиковый')], ['#ffd43b', t('Жёлтый')],
    ['#a6d963', t('Лаймовый')], ['#35c78a', t('Зелёный')], ['#7ed9ad', t('Мятный')],
    ['#27c4b8', t('Бирюзовый')], ['#52d3ed', t('Циан')], ['#3aa8ff', t('Голубой')],
    ['#718dff', t('Синий')], ['#a879ff', t('Фиолетовый')], ['#c5a5f3', t('Сиреневый')],
    ['#b77858', t('Терракотовый')], ['#c5a77e', t('Песочный')], ['#89939d', t('Серо-голубой')],
  ];
  const defaultEntryColor = colors[0][0];
  const defaultEntryIcon = 'habit-dot';
  const entryIcons = [
    { name: defaultEntryIcon, label: t('Точка') },
    { name: 'habit-water', label: t('Вода') },
    { name: 'habit-book', label: t('Чтение') },
    { name: 'habit-gym', label: t('Тренировка') },
    { name: 'habit-walk', label: t('Прогулка') },
    { name: 'habit-sun', label: t('Утро и растяжка') },
    { name: 'habit-moon', label: t('Сон') },
    { name: 'habit-cup', label: t('Напиток') },
    { name: 'habit-leaf', label: t('Природа') },
    { name: 'repeat', label: t('Привычка') },
    { name: 'clock', label: t('Таймер') },
    { name: 'plus', label: t('Событие') },
    { name: 'list-checks', label: t('Состояние') },
  ];
  const entryIconNames = new Set(entryIcons.map(option => option.name));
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
  let timerView = 'week';
  let activityYear = new Date().getFullYear();
  let activityMonth = new Date().getMonth();
  let editingId = null;
  let editorType = 'habit';
  let editorAppearance;
  let editorLevels = [];
  let lastTimerActionAt = 0;
  let indicatorSessionId = null;
  let indicatorHideTimeout = null;
  const timerIndicatorPauseDelay = 5000;
  let privateUnlocked = false;
  let showHiddenInToday = false;
  const canShowPrivateEntries = () => showHiddenInToday && privateUnlocked;
  window.letsTodoPrivateEntries = { canShow: canShowPrivateEntries };
  let hiddenUnlockPending = false;
  const calendarState = { detail: { month: false, anchor: dateFromKey(selectedDate) } };
  const activityCompactLayout = window.matchMedia('(max-width: 980px)');
  const activityNarrowLayout = window.matchMedia('(max-width: 480px)');
  const weekdayDateFormat = window.letsTodoUi.calendarFormat({ weekday: 'long', day: 'numeric', month: 'long' });
  const dayMonthFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'long' });
  const calendarMonthFormat = window.letsTodoUi.calendarFormat({ month: 'long', year: 'numeric' });
  const calendarShortDateFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'short' });
  const calendarShortDateWithYearFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'short', year: 'numeric' });
  const statisticsDateFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shortStatisticsDateFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'short', timeZone: 'UTC' });
  const statisticsNumberFormat = new Intl.NumberFormat(window.letsTodoUi.locale);
  const statisticsDayCountFormat = new Intl.NumberFormat(window.letsTodoUi.locale, { style: 'unit', unit: 'day', unitDisplay: 'long' });
  const timerAxisNumberFormat = new Intl.NumberFormat(window.letsTodoUi.locale, { maximumFractionDigits: 1 });
  const timerSessionTimeFormat = window.letsTodoUi.calendarFormat({ hour: '2-digit', minute: '2-digit' });

  function localDateKey(date) { const value = new Date(date); return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
  function dateFromKey(key) { return new Date(`${key}T12:00:00`); }
  function escape(value) { return String(value).replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[character])); }
  function uid() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  function allEntries() { return [...habits, ...events, ...timers]; }
  function visibleEntries() { return allEntries().filter(entry => privateUnlocked ? entry.private : !entry.private); }
  function findEntry(id) { return allEntries().find(entry => entry.id === id); }
  const hasChecklist = type => type === 'habit' || type === 'timer';
  const entrySubtasks = entry => Array.isArray(entry.subtasks) ? entry.subtasks : [];
  const checklistItems = entry => entrySubtasks(entry).filter(subtask => !subtask.archivedAt).map(subtask => ({
    ...subtask,
    completed: subtask.completed ?? Boolean(subtask.completedOn?.length),
  }));
  const remainingChecklist = entry => checklistItems(entry).filter(subtask => !subtask.completed).length;
  function habitCardChecklist(entry, date) {
    const items = checklistItems(entry);
    const visible = items.filter(item => !item.completed || item.completedOn?.includes(date));
    return subtasks.inlineList(visible, { readOnly: date > localDateKey(new Date()) });
  }
  function habitCardCaption(caption) {
    return `<div class="habit-card-caption"><span class="habit-status">${escape(caption)}</span></div>`;
  }
  function updateSubtaskStatistic(entry) {
    const count = $('habit-stats-subtask-count');
    if (!count) return;
    const active = remainingChecklist(entry);
    count.parentElement.hidden = !active;
    count.textContent = statisticsNumberFormat.format(active);
  }
  function entryIconName(entry) { return entryIconNames.has(entry?.icon) ? entry.icon : defaultEntryIcon; }
  function entrySymbol(entry) { return `<span class="habit-entry-icon" aria-hidden="true">${icon(entryIconName(entry))}</span>`; }
  function entryAppearanceControl(entry) {
    return t.html`<button class="habit-icon-edit" type="button" data-edit-habit-part="icon" aria-haspopup="dialog" aria-controls="habit-property-popover" aria-expanded="false" aria-label="Изменить цвет и иконку" ${entry.archivedAt ? 'disabled' : ''}>${entrySymbol(entry)}</button>`;
  }
  function goalFor(entry) { return entry.goalMode === 'single' ? 1 : Math.min(99, Math.max(1, Math.floor(Number(entry.goal) || 1))); }
  function isSingleHabit(entry) { return entry.type === 'habit' && (entry.goalMode === 'single' || (!entry.goalMode && goalFor(entry) === 1)); }
  function weeklyGoal(entry, date) {
    if (entry.type !== 'habit' || habitSchedule.scheduleOn(entry, date).mode !== 'weekly') return null;
    return habitSchedule.weeklyProgress(entry, date, key => countFor(entry.id, key) >= goalFor(entry));
  }
  function scheduledToday(entry, date) {
    if (!habitSchedule.isPlanned(entry, date)) return false;
    const weekly = weeklyGoal(entry, date);
    return !weekly || weekly.done < weekly.goal || countFor(entry.id, date) >= goalFor(entry);
  }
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
  function changeCount(id, delta, date = selectedDate, { early = false } = {}) {
    const entry = findEntry(id); if (!entry || entry.archivedAt) return;
    const earlyToday = early && date === localDateKey(new Date()) && !habitSchedule.breakOn(entry, date);
    if (entry.type === 'scale' || (entry.type === 'habit' && delta > 0 && !scheduledToday(entry, date) && !earlyToday)) return;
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
    const selected = stateFor(id, date)?.levelId === levelId;
    const level = entry.levels?.find(item => item.id === levelId);
    if (!selected && !level) return;
    history[id] ||= {};
    // One value per local date. Keep a snapshot so edits never rewrite past states.
    if (selected) delete history[id][date];
    else history[id][date] = { levelId: level.id, name: level.name, color: level.color };
    saveHistory(); renderAll(); notifyChange();
  }
  function stateLevels(entry, value) {
    const levels = entry.levels || [];
    return value && !levels.some(level => level.id === value.levelId)
      ? [...levels, { id: value.levelId, name: value.name, color: value.color }]
      : levels;
  }
  function stateOptions(entry, date) {
    const value = stateFor(entry.id, date);
    const disabled = entry.archivedAt || date > localDateKey(new Date());
    const label = t`${entry.name}: состояние за ${dateLabel(date)}`;
    const options = stateLevels(entry, value).map(level => {
      const label = escape(level.name);
      return `<button type="button" class="scale-option" data-state-level="${escape(level.id)}" aria-pressed="${value?.levelId === level.id}" title="${label}" style="--level-color:${escape(level.color)}" ${disabled ? 'disabled' : ''}><i aria-hidden="true"></i><span class="scale-option-label">${label}</span></button>`;
    }).join('');
    return `<div class="scale-picker"><div class="scale-options" role="group" aria-label="${escape(label)}">${options}</div></div>`;
  }
  function stateRow(entry, date, taskCard) {
    const value = stateFor(entry.id, date);
    return `<div class="habit-row habit-card scale-row" style="--entry-color:${escape(value?.color || entry.color)}" data-entry-id="${escape(entry.id)}" data-entry-date="${date}" ${taskCard ? 'data-today-habit' : ''}>${entrySymbol(entry)}<div class="habit-card-identity"><button class="habit-name" type="button" data-open-entry title="${escape(entry.name)}">${escape(entry.name)}</button><span class="habit-status">${value ? escape(value.name) : t('Состояние не указано')}</span></div><div class="habit-card-actions">${stateOptions(entry, date)}</div></div>`;
  }
  function activeSession() {
    updateSessionIndex();
    return firstActiveSession;
  }
  function timerActive(id) { return activeSession()?.timerId === id; }
  function dayBounds(key) { const start = new Date(`${key}T00:00:00`); const end = new Date(start); end.setDate(end.getDate() + 1); return { start: start.getTime(), end: end.getTime() }; }
  let indexedSessions;
  let indexedSessionCount = 0;
  let firstActiveSession = null;
  let openSessionCount = 0;
  const sessionsByTimer = new Map();
  const openSessionsByTimer = new Map();
  const closedDayTotals = new Map();
  const closedTimerStatistics = new Map();
  let indexedTimezoneOffset;
  function updateSessionIndex() {
    const timezoneOffset = new Date().getTimezoneOffset();
    if (indexedSessions === sessions && indexedSessionCount === sessions.length && indexedTimezoneOffset === timezoneOffset) return;
    sessionsByTimer.clear();
    openSessionsByTimer.clear();
    closedDayTotals.clear();
    closedTimerStatistics.clear();
    indexedTimezoneOffset = timezoneOffset;
    firstActiveSession = null;
    openSessionCount = 0;
    for (const session of sessions) {
      let group = sessionsByTimer.get(session.timerId);
      if (!group) {
        group = [];
        sessionsByTimer.set(session.timerId, group);
      }
      group.push(session);
      if (!firstActiveSession && !session.endedAt) firstActiveSession = session;
      if (session.endedAt == null) {
        openSessionCount++;
        if (!openSessionsByTimer.has(session.timerId)) openSessionsByTimer.set(session.timerId, []);
        openSessionsByTimer.get(session.timerId).push(session);
      }
    }
    indexedSessions = sessions;
    indexedSessionCount = sessions.length;
  }
  function timerSessions(id) {
    updateSessionIndex();
    return sessionsByTimer.get(id) || [];
  }
  function sessionOverlap(session, bounds, now) {
    const start = Number(session.startedAt);
    const end = session.endedAt == null ? now : Number(session.endedAt);
    if (session.startedAt == null || !Number.isFinite(start) || !Number.isFinite(end)) return 0;
    return Math.max(0, Math.min(end, bounds.end) - Math.max(start, bounds.start));
  }
  function timerTotal(id, key, now = Date.now()) {
    const bounds = dayBounds(key);
    const group = timerSessions(id);
    const cacheKey = JSON.stringify([id, bounds.start, bounds.end]);
    if (!closedDayTotals.has(cacheKey)) {
      if (closedDayTotals.size >= 2048) closedDayTotals.clear();
      closedDayTotals.set(cacheKey, group.reduce((total, session) => total + (session.endedAt == null ? 0 : sessionOverlap(session, bounds, now)), 0));
    }
    return (openSessionsByTimer.get(id) || []).reduce((total, session) => total + sessionOverlap(session, bounds, now), closedDayTotals.get(cacheKey));
  }
  function timerGoal(entry) { return Math.max(0, Number(entry.goalMinutes) || 0) * 60000; }
  function formatClock(duration) { const seconds = Math.max(0, Math.floor(duration / 1000)); const hours = Math.floor(seconds / 3600); const minutes = Math.floor(seconds % 3600 / 60); return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; }
  function formatDuration(duration) { const minutes = Math.max(0, Math.floor(duration / 60000)); const hours = Math.floor(minutes / 60); const rest = minutes % 60; return hours ? t`${hours} ч${rest ? t` ${rest} мин` : ''}` : t`${rest} мин`; }
  function stopActive(at = Date.now()) {
    const session = activeSession();
    if (!session) return;
    session.endedAt = at;
    session.duration = Math.max(0, at - Number(session.startedAt));
    indexedSessions = null;
  }
  function deleteEntry(id) {
    const entry = findEntry(id);
    if (!entry) return;
    if (entry.type === 'timer' && timerActive(id)) stopActive();
    habits = habits.filter(item => item.id !== id);
    events = events.filter(item => item.id !== id);
    timers = timers.filter(item => item.id !== id);
    sessions = sessions.filter(session => session.timerId !== id);
    delete history[id];
    saveDefinitions();
    saveHistory();
    saveSessions();
    const wasOpen = detailId === id && !$('habit-detail-page').hidden;
    if (detailId === id) detailId = null;
    renderAll();
    notifyChange();
    if (wasOpen) window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habits' }));
  }
  function toggleTimer(id) {
    const entry = timers.find(timer => timer.id === id); if (!entry || entry.archivedAt) return;
    const now = Date.now(); if (now - lastTimerActionAt < 300) return; lastTimerActionAt = now;
    const active = activeSession();
    if (active?.timerId === id) stopActive(now);
    else { if (active) stopActive(now); sessions.push({ id: uid(), timerId: id, startedAt: now, endedAt: null, duration: null }); }
    saveSessions(); renderAll(); notifyChange();
  }
  function startOfWeek(date) { const result = new Date(date); const day = result.getDay() || 7; result.setDate(result.getDate() - day + 1); return result; }
  function dateLabel(key) { return weekdayDateFormat.format(dateFromKey(key)); }
  function breakLabel(period) {
    if (period.kind === 'skip') return t('Пропущено');
    const date = dayMonthFormat.format(dateFromKey(period.until));
    return t`Пауза до ${date}`;
  }
  function dotsForDate(key, entries, now) {
    const dots = [];
    for (const entry of entries) {
      const state = entry.type === 'scale' ? stateFor(entry.id, key) : null;
      const hasActivity = entry.type === 'scale' ? state : entry.type === 'timer'
        ? timerTotal(entry.id, key, now) > 0 : countFor(entry.id, key) > 0;
      if (!hasActivity) continue;
      dots.push(`<i style="--dot-color:${escape(state ? state.color : entry.color)}"></i>`);
      if (dots.length === 4) break;
    }
    return dots.join('');
  }
  function renderCalendar(name) {
    const root = document.querySelector(`[data-calendar="${name}"]`); if (!root) return;
    const state = calendarState[name];
    const anchor = new Date(state.anchor);
    let start; let length; let label;
    if (state.month) {
      const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
      start = startOfWeek(monthStart); length = 42;
      label = calendarMonthFormat.format(monthStart);
    } else {
      start = startOfWeek(anchor); length = 7;
      const end = new Date(start); end.setDate(end.getDate() + 6);
      label = start.getMonth() === end.getMonth() ? calendarMonthFormat.format(start) : `${calendarShortDateFormat.format(start)} — ${calendarShortDateWithYearFormat.format(end)}`;
    }
    root.querySelector('[data-calendar-label]').textContent = label;
    root.querySelector('[data-calendar-mode]').innerHTML = icon(state.month ? 'chevron-up' : 'chevron-down');
    root.querySelector('[data-calendar-mode]').setAttribute('aria-expanded', String(state.month));
    root.querySelector('[data-calendar-mode]').setAttribute('aria-label', state.month ? t('Свернуть календарь') : t('Развернуть календарь'));
    root.querySelector('.calendar-weekdays').hidden = !state.month;
    root.classList.toggle('calendar-month', state.month);
    root.querySelector('[data-calendar-today]').disabled = selectedDate === localDateKey(new Date()) && localDateKey(startOfWeek(anchor)) === localDateKey(startOfWeek(new Date()));
    root.querySelector('[data-calendar-nav="prev"]').setAttribute('aria-label', state.month ? t('Предыдущий месяц') : t('Предыдущая неделя'));
    root.querySelector('[data-calendar-nav="next"]').setAttribute('aria-label', state.month ? t('Следующий месяц') : t('Следующая неделя'));
    const now = Date.now();
    const today = localDateKey(now);
    const entries = name === 'detail' ? [findEntry(detailId)].filter(Boolean) : visibleEntries();
    const grid = root.querySelector('[data-calendar-grid]');
    const calendarHadFocus = grid.contains(document.activeElement);
    const lastDate = new Date(start);
    lastDate.setDate(lastDate.getDate() + length - 1);
    const focusDate = selectedDate >= localDateKey(start) && selectedDate <= localDateKey(lastDate)
      ? selectedDate : localDateKey(state.month ? new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12) : start);
    grid.innerHTML = Array.from({ length }, (_, index) => {
      const date = new Date(start); date.setDate(date.getDate() + index); const key = localDateKey(date);
      const outside = state.month && date.getMonth() !== anchor.getMonth();
      const weekday = [t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Вс')][index % 7];
      const dots = dotsForDate(key, entries, now);
      return `<button type="button" data-calendar-date="${key}" tabindex="${key === focusDate ? 0 : -1}" class="week-day ${key === selectedDate ? 'selected ' : ''}${key === today ? 'is-today ' : ''}${dots ? 'has-tasks ' : ''}${outside ? 'outside' : ''}" aria-label="${escape(dateLabel(key))}" aria-pressed="${key === selectedDate}" ${key === today ? 'aria-current="date"' : ''} style="--day-progress:0%">${state.month ? '' : `<span class="week-weekday">${weekday}</span>`}<span class="week-number">${date.getDate()}</span><em class="calendar-dots">${dots}</em></button>`;
    }).join('');
    if (calendarHadFocus) grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  }
  function rowProgress(entry, count, goal) {
    const value = Math.min(count, goal);
    return t.html`<div class="habit-card-progress" role="progressbar" aria-label="Прогресс: ${escape(entry.name)}" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${value}"><span style="width:${value / goal * 100}%"></span></div>`;
  }
  function row(entry, date = selectedDate, taskCard = false, upcoming = false) {
    if (entry.type === 'scale') return stateRow(entry, date, taskCard);
    const count = countFor(entry.id, date);
    const single = isSingleHabit(entry);
    const goal = goalFor(entry);
    const completed = entry.type === 'habit' && count >= goal;
    const weekly = weeklyGoal(entry, date);
    const dayBreak = habitSchedule.breakOn(entry, date);
    const unavailable = entry.type === 'habit' && !scheduledToday(entry, date) && (!upcoming || Boolean(dayBreak));
    const rhythm = habitSchedule.scheduleOn(entry, date);
    let caption = entry.type === 'habit' ? entry.habitTime || (rhythm.mode === 'days' ? (rhythm.days || []).map(day => [t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Вс')][day]).join(' · ') : '') : '';
    if (entry.type === 'event' && rhythm.mode !== 'none') caption = rhythm.mode === 'once' ? calendarShortDateWithYearFormat.format(dateFromKey(rhythm.date)) : scheduleLabel(rhythm);
    if (completed) caption = t('Цель достигнута');
    if (weekly && !single) caption = t`${weekly.done}/${weekly.goal} за неделю`;
    if (unavailable) caption = weekly?.done >= weekly?.goal ? t('Цель недели достигнута') : t('Вне расписания');
    if (dayBreak) caption = breakLabel(dayBreak);
    const earlyMark = upcoming && !completed;
    const action = earlyMark ? t('Отметить сегодня') : single ? completed ? t('отменить выполнение') : t('выполнить') : completed ? t('цель достигнута') : t('увеличить прогресс');
    const countLabel = single ? weekly ? t`${weekly.done}/${weekly.goal} за неделю` : '' : entry.type === 'habit' ? `${count}/${goal}` : String(count);
    const progress = single && weekly ? rowProgress(entry, weekly.done, weekly.goal) : entry.type === 'habit' && !single ? rowProgress(entry, count, goal) : '';
    const minus = single ? '' : t.html`<button class="habit-minus" type="button" data-count-change="-1" ${count ? '' : 'disabled'} aria-label="${escape(entry.name)}: уменьшить прогресс">${icon('minus')}</button>`;
    const content = countLabel ? `<div class="habit-card-content">${progress}<span class="habit-count">${countLabel}</span></div>` : '';
    const checklist = habitCardChecklist(entry, date);
    return `<div class="habit-row habit-card ${single ? 'habit-single' : ''} ${completed ? 'completed' : ''} ${entry.type === 'event' && count > 0 ? 'marked' : ''}" style="--entry-color:${escape(entry.color)}" data-entry-id="${escape(entry.id)}" data-entry-date="${date}" ${upcoming ? 'data-upcoming-habit' : taskCard ? 'data-today-habit' : ''}>${entrySymbol(entry)}<div class="habit-card-identity"><button class="habit-name" type="button" data-open-entry title="${escape(entry.name)}">${escape(entry.name)}</button>${habitCardCaption(caption)}</div><div class="habit-card-actions">${content}${minus}<button class="habit-check" type="button" data-count-change="${single && completed ? -1 : 1}" ${(completed && !single) || (unavailable && !completed) || (upcoming && dayBreak) ? 'disabled' : ''} ${single ? `aria-pressed="${completed}"` : ''} aria-label="${escape(entry.name)}: ${action}" ${earlyMark ? `title="${action}"` : ''} ${entry.type === 'habit' ? `aria-description="Прогресс: ${count} из ${goal}"` : ''}>${icon(single || completed ? 'check' : 'plus')}</button></div>${checklist}</div>`;
  }
  function archivedEntries() { return allEntries().filter(entry => entry.archivedAt && !entry.archiveClearedAt && (!entry.private || (showHiddenInToday && privateUnlocked))); }
  function archiveRow(entry) { return t.html`<article class="task archived-habit" style="--entry-color:${escape(entry.color)}" data-entry-id="${escape(entry.id)}">${entrySymbol(entry)}<div class="task-body"><div class="task-heading"><button class="habit-name" type="button" data-open-entry>${escape(entry.name)}</button></div><div class="task-meta">${entryTypeName(entry.type)}</div></div><button class="habit-restore" type="button" data-restore-entry aria-label="Восстановить запись ${escape(entry.name)}" title="Вернуть из архива">${icon('rotate-ccw')}</button></article>`; }
  const timerPerimeter = '<svg class="timer-perimeter" aria-hidden="true" focusable="false"><rect pathLength="100"/></svg>';
  const timerCircle = '<svg class="timer-perimeter timer-circle" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" pathLength="100"/></svg>';
  function timerRowLabel(total, goal) {
    return goal ? t`${Math.floor(total / 60000)}/${Math.round(goal / 60000)} мин` : formatDuration(total);
  }
  function timerRow(entry, { active, total, goal, upcoming = false, date = localDateKey(new Date()) }) {
    const caption = goal && total >= goal ? t('Цель достигнута') : '';
    const label = timerRowLabel(total, goal);
    const progress = goal ? rowProgress(entry, Math.floor(total / 1000), Math.round(goal / 1000)) : '';
    const checklist = habitCardChecklist(entry, date);
    return t.html`<div class="habit-row habit-card timer-row ${active ? 'timer-active' : ''}" style="--entry-color:${escape(entry.color)}" data-entry-id="${escape(entry.id)}" data-entry-date="${date}" ${upcoming ? 'data-upcoming-timer' : 'data-today-timer'}>${entrySymbol(entry)}<div class="habit-card-identity"><button class="habit-name" type="button" data-open-entry title="${escape(entry.name)}">${escape(entry.name)}</button>${habitCardCaption(caption)}</div><div class="habit-card-actions"><div class="habit-card-content">${progress}<span class="habit-count">${label}</span></div><button class="habit-check timer-play timer-control ${active ? 'is-running' : ''}" type="button" data-timer-toggle aria-pressed="${active}" aria-label="${upcoming ? t('Запустить сегодня') : active ? t('Приостановить') : t('Запустить')} таймер ${escape(entry.name)}" ${upcoming ? `title="${t('Запустить сегодня')}"` : ''}>${icon(active ? 'square' : 'play')}${timerPerimeter}</button></div>${checklist}</div>`;
  }
  function updateTimerButton(button, active, name) {
    button.classList.toggle('is-running', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', t`${active ? t('Приостановить') : t('Запустить')} таймер ${name}`);
    const symbol = active ? 'square' : 'play';
    if (!button.querySelector(`.icon--${symbol}`)) button.innerHTML = icon(symbol) + (button.id === 'active-timer-toggle' ? timerCircle : timerPerimeter);
  }
  // Keep compatible cards mounted for progress transitions and uninterrupted keyboard focus.
  function renderTodayRows(list, html) {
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
        for (const selector of ['.habit-name', '.habit-count', '.scale-row .habit-status']) {
          const target = node.querySelector(selector);
          const source = next.querySelector(selector);
          if (target && source && target.textContent !== source.textContent) target.textContent = source.textContent;
        }
        const caption = node.querySelector('.habit-card-caption');
        const nextCaption = next.querySelector('.habit-card-caption');
        if (caption && nextCaption && caption.innerHTML !== nextCaption.innerHTML) caption.innerHTML = nextCaption.innerHTML;
        const checklist = node.querySelector(':scope > .inline-subtasks');
        const nextChecklist = next.querySelector(':scope > .inline-subtasks');
        if (checklist && !nextChecklist) checklist.remove();
        else if (!checklist && nextChecklist) node.append(nextChecklist);
        else if (checklist && nextChecklist && checklist.outerHTML !== nextChecklist.outerHTML) checklist.replaceWith(nextChecklist);
        const symbol = node.querySelector('.habit-entry-icon');
        const nextSymbol = next.querySelector('.habit-entry-icon');
        if (symbol.innerHTML !== nextSymbol.innerHTML) symbol.innerHTML = nextSymbol.innerHTML;
        node.querySelector('.habit-name').title = next.querySelector('.habit-name').title;
        const buttons = node.querySelectorAll('.habit-card-actions button');
        next.querySelectorAll('.habit-card-actions button').forEach((source, index) => {
          const button = buttons[index];
          for (const name of button.getAttributeNames()) if (!source.hasAttribute(name)) button.removeAttribute(name);
          for (const { name, value } of source.attributes) if (button.getAttribute(name) !== value) button.setAttribute(name, value);
          if (button === propertyAnchor) button.setAttribute('aria-expanded', 'true');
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
  function nextPlannedHabitDay(entry, key) {
    for (let day = habitSchedule.dayNumber(key) + 1, limit = day + 366; day < limit; day++) {
      const date = habitSchedule.dateKey(day);
      const pause = habitSchedule.breakOn(entry, date);
      if (pause) {
        const resume = habitSchedule.dayNumber(pause.until);
        if (resume >= limit) limit = resume + 366;
        day = resume - 1;
        continue;
      }
      if (scheduledToday(entry, date)) return date;
    }
    return null;
  }
  window.letsTodoUpcomingHabitRows = today => {
    const canShowPrivate = canShowPrivateEntries();
    const activeId = activeSession()?.timerId;
    return allEntries().flatMap(entry => {
      if (entry.type === 'scale' || entry.archivedAt || (entry.private && !canShowPrivate) || entry.id === activeId || scheduledToday(entry, today)) return [];
      if (entry.type === 'event' && countFor(entry.id, today)) return [];
      const date = nextPlannedHabitDay(entry, today);
      if (!date) return [];
      const html = entry.type === 'timer'
        ? timerRow(entry, { active: false, total: timerTotal(entry.id, today), goal: timerGoal(entry), upcoming: true })
        : row(entry, today, false, true);
      return [{ date, html }];
    });
  };
  function renderToday() {
    const today = taskDate;
    const canShowPrivate = canShowPrivateEntries();
    const activeHabits = [];
    const done = [];
    for (const entry of habits) {
      if (entry.archivedAt || (entry.private && !canShowPrivate)) continue;
      if (!scheduledToday(entry, today)) continue;
      if (countFor(entry.id, today) >= goalFor(entry)) done.push(entry);
      else activeHabits.push(entry);
    }
    const visibleEvents = events.filter(entry => !entry.archivedAt && (!entry.private || canShowPrivate) && (habitSchedule.isPlanned(entry, today) || countFor(entry.id, today) > 0));
    const visibleTimers = timers.filter(entry => !entry.archivedAt && (!entry.private || canShowPrivate));
    const activeTimerId = activeSession()?.timerId;
    const now = Date.now();
    const timerRows = [];
    const doneTimerRows = [];
    let reachedTimers = 0;
    let timersWithGoals = 0;
    for (const entry of visibleTimers) {
      const active = entry.id === activeTimerId;
      const total = timerTotal(entry.id, today, now);
      const goal = timerGoal(entry);
      const planned = habitSchedule.isPlanned(entry, today);
      const reached = goal > 0 && total >= goal;
      if (goal && planned) timersWithGoals++;
      if (reached && planned) reachedTimers++;
      if (!planned && !active) continue;
      const bucket = reached && !active ? doneTimerRows : timerRows;
      bucket.push(timerRow(entry, { active, total, goal, date: today }));
    }
    const completed = $('today-habits-completed');
    const groupHasFocus = $('today-habit-list').contains(document.activeElement);
    completed.hidden = !done.length && !doneTimerRows.length;
    const plannedHabits = activeHabits.length + done.length + timersWithGoals;
    $('today-habits-summary').textContent = `${done.length + reachedTimers}/${plannedHabits}`;
    $('today-habits-completed-count').textContent = done.length + doneTimerRows.length;
    $('today-habits-label').textContent = t('Привычки');
    const todayRows = [...activeHabits, ...visibleEvents]
      .sort((left, right) => (left.habitTime || '99:99').localeCompare(right.habitTime || '99:99'))
      .map(entry => row(entry, taskDate, true));
    renderTodayRows($('today-habit-list'), todayRows.join('') + timerRows.join('') || t.markup('<div class="stats-empty">На этот день больше ничего нет</div>'));
    renderTodayRows($('today-habit-completed-list'), done.map(entry => row(entry, today, true)).join('') + doneTimerRows.join(''));
    if (groupHasFocus && document.activeElement === document.body && !completed.hidden) completed.querySelector('summary').focus({ preventScroll: true });
    renderActiveTimer();
  }
  function tickTodayTimer(session) {
    const card = $('today-habit-list').querySelector('.timer-active[data-today-timer]');
    if (!card || card.dataset.entryId !== String(session.timerId)) {
      renderActiveTimer();
      return;
    }
    const entry = timers.find(timer => timer.id === session.timerId);
    if (!entry || entry.archivedAt) {
      renderToday();
      return;
    }
    const goal = timerGoal(entry);
    const total = timerTotal(entry.id, taskDate);
    const reached = goal > 0 && total >= goal;
    if (reached !== Boolean(card.querySelector('.habit-status').textContent)) {
      renderToday();
      return;
    }
    const count = card.querySelector('.habit-count');
    const label = timerRowLabel(total, goal);
    if (count.textContent !== label) count.textContent = label;
    const progress = card.querySelector('.habit-card-progress');
    if (progress) {
      const max = Math.round(goal / 1000);
      const value = Math.min(Math.floor(total / 1000), max);
      if (progress.getAttribute('aria-valuenow') !== String(value)) {
        progress.setAttribute('aria-valuenow', String(value));
        progress.firstElementChild.style.width = `${value / max * 100}%`;
      }
    }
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
    const now = Date.now();
    const remaining = timerIndicatorPauseDelay - (now - Number(session.endedAt));
    if (!running && remaining <= 0) return hideActiveTimerIndicator();
    indicatorSessionId = session.id;
    const locked = timer.private && !privateUnlocked;
    const indicator = $('active-timer-indicator');
    indicator.hidden = false;
    indicator.dataset.timerId = locked ? '' : timer.id;
    indicator.dataset.state = running ? 'running' : 'paused';
    indicator.style.setProperty('--entry-color', locked ? 'var(--color-accent)' : timer.color);
    const toggle = $('active-timer-toggle');
    updateTimerButton(toggle, running, locked ? t('Личный таймер') : timer.name);
    toggle.disabled = locked;
    toggle.title = running ? t('Поставить на паузу') : t('Продолжить таймер');
    const open = $('active-timer-open');
    open.disabled = locked;
    open.title = locked ? t('Личный таймер') : t('Открыть таймер · длительность текущей сессии');
    const name = locked ? t`Личный таймер ${running ? t('активен') : t('на паузе')}` : timer.name;
    if ($('active-timer-name').textContent !== name) $('active-timer-name').textContent = name;
    $('active-timer-clock').hidden = locked;
    $('active-timer-clock').textContent = locked ? '' : formatClock(sessionOverlap(session, { start: Number(session.startedAt), end: now }, now));
    if (!running) indicatorHideTimeout = setTimeout(renderActiveTimer, remaining);
  }
  function renderDetail({ timerTick = false, fromDeviceSync = false } = {}) {
    const entry = findEntry(detailId); if (!entry) return;
    const page = $('habit-detail-page');
    page.dataset.entryType = entry.type;
    page.classList.toggle('habit-color-transition', page.dataset.goalEntry === entry.id);
    page.style.setProperty('--habit-theme-color', entry.color || defaultEntryColor);
    page.dataset.goalEntry = entry.id;
    page.dataset.goalDate = selectedDate;
    window.letsTodoCompletionEffects?.refresh();
    const count = countFor(entry.id);
    const isTimer = entry.type === 'timer';
    const now = Date.now();
    const today = localDateKey(now);
    if (!timerTick) renderHabitChecklist(entry, fromDeviceSync);
    let timer = null;
    const timeGoal = isTimer ? timerGoal(entry) : 0;
    $('habit-timer-controls').hidden = !timeGoal;
    $('timer-add-time').hidden = !isTimer || Boolean(entry.archivedAt) || selectedDate > today;
    const title = $('habit-detail-title');
    const headerSignature = JSON.stringify([entry.id, entry.name, entryIconName(entry), Boolean(entry.archivedAt)]);
    if (!timerTick && title.dataset.signature !== headerSignature && !title.querySelector('.inline-record-editor')) {
      const readOnly = entry.archivedAt ? 'disabled' : '';
      title.innerHTML = t.html`${entryAppearanceControl(entry)}<button type="button" class="habit-inline-name" data-edit-habit-name aria-label="Редактировать название: ${escape(entry.name)}" ${readOnly}>${escape(entry.name)}<span class="habit-title-dot" aria-hidden="true">.</span></button>`;
      title.dataset.signature = headerSignature;
    }
    if (!timerTick) renderEntryProperties(entry);
    $('habit-detail-date-label').textContent = dateLabel(selectedDate);
    const content = $('habit-detail-content');
    const menu = $('habit-detail-menu');
    const completion = $('habit-detail-completion');
    const isHabit = entry.type === 'habit';
    const completionGroup = $(entry.type === 'scale' ? 'habit-detail-state-slot' : 'habit-detail-header-actions');
    if (completion.parentElement !== completionGroup) {
      completionGroup.prepend(completion);
    }
    completion.hidden = false;
    content.hidden = !isTimer;
    document.querySelector('[data-calendar="detail"]').hidden = true;
    completion.classList.toggle('scale-completion', entry.type === 'scale');
    if (entry.type === 'scale') {
      const markup = `<span class="scale-detail-value" aria-live="polite">${escape(stateFor(entry.id)?.name || t('Состояние не указано'))}</span>${stateOptions(entry, selectedDate)}`;
      if (completion.innerHTML !== markup) completion.innerHTML = markup;
      content.innerHTML = '';
    } else if (!isTimer) {
      const goal = isHabit ? goalFor(entry) : 0;
      const completed = isHabit && count >= goal;
      const unavailable = isHabit && !scheduledToday(entry, selectedDate);
      const single = isSingleHabit(entry);
      const undo = single && completed;
      const showsProgress = isHabit && !single;
      const removeLabel = isHabit ? t('Отменить одно выполнение') : t('Убрать одно событие');
      const markLabel = undo ? t('Отменить выполнение') : completed ? t('Цель достигнута') : single ? t('Выполнить привычку') : isHabit ? t('Добавить выполнение') : t('Добавить событие');
      const minus = single ? '' : `<button id="habit-detail-minus" class="ui-button ui-button--secondary habit-detail-undo" type="button" aria-label="${removeLabel}" title="${removeLabel}" ${entry.archivedAt || !count ? 'disabled' : ''}>${icon('minus')}</button>`;
      const progress = showsProgress ? t.html`<output class="habit-detail-progress${completed ? ' completed' : ''}" aria-label="Выполнено ${count} из ${goal}">${count}/${goal}</output>` : '';
      const controlStyle = showsProgress ? 'ui-button--secondary habit-detail-increment' : `ui-button--${completed ? 'secondary' : 'primary'} habit-detail-mark${completed ? ' completed' : ''}`;
      const markText = showsProgress ? '' : `<span class="habit-detail-mark-label">${completed ? t('Выполнено') : single ? t('Выполнить') : t('Отметить')}</span>`;
      const disabled = entry.archivedAt || (completed && !single) || (unavailable && !undo);
      completion.innerHTML = `${minus}${progress}<button id="habit-detail-${undo ? 'minus' : 'plus'}" class="ui-button ${controlStyle}" type="button" ${single ? `aria-pressed="${completed}"` : ''} aria-label="${markLabel}: ${escape(dateLabel(selectedDate))}" title="${markLabel}" ${disabled ? 'disabled' : ''}>${icon(showsProgress ? 'plus' : 'check')}${markText}</button>`;
      content.innerHTML = '';
    } else {
      if (!completion.querySelector('#habit-detail-timer-toggle')) completion.innerHTML = '<button id="habit-detail-timer-toggle" class="ui-button ui-button--secondary timer-detail-toggle record-timer-button" type="button"><span class="timer-detail-icon timer-control"></span><span class="timer-detail-label"></span><time id="habit-timer-elapsed" class="timer-detail-elapsed" hidden></time>' + timerPerimeter + '</button>';
      if (!$('timer-week')) content.innerHTML = t.html`
        <section class="habit-section timer-views" aria-labelledby="timer-views-heading">
          <header class="timer-views-header">
            <h2 id="timer-views-heading">Расписание</h2>
            <div class="timer-views-controls">
              <nav class="timer-week-nav" aria-label="Переключение недель"><button type="button" data-timer-week-shift="-1" aria-label="Предыдущая неделя">${icon('chevron-left')}</button><button type="button" data-timer-week-shift="1" aria-label="Следующая неделя">${icon('chevron-right')}</button></nav>
              <div class="task-view-switcher" role="group" aria-label="Вид расписания">
                <button type="button" data-timer-view="week" aria-controls="timer-week">Неделя</button>
                <button type="button" data-timer-view="period" aria-controls="timer-period">Время за период</button>
              </div>
            </div>
          </header>
          <div id="timer-week" class="timer-week" role="region" aria-label="Календарь на неделю"></div>
          <div id="timer-period" role="region" aria-label="Время за период"></div>
        </section>`;
      if (!timerTick) showTimerView();
      const week = $('timer-week');
      const todayColumn = week.querySelector(`[data-timer-week-day="${today}"]`);
      const refreshWeek = !timerTick || week.dataset.today !== today || (todayColumn && !todayColumn.querySelector('[data-timer-week-live-start]'));
      const weekStart = refreshWeek ? statisticsDay(localDateKey(startOfWeek(dateFromKey(selectedDate)))) : null;
      timer = timerStatistics(entry.id, now, weekStart);
      const active = timerActive(entry.id);
      const button = $('habit-detail-timer-toggle');
      button.disabled = Boolean(entry.archivedAt);
      button.classList.toggle('is-running', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', active ? t('Остановить таймер') : t('Запустить таймер'));
      const timerIcon = button.querySelector('.timer-detail-icon');
      const symbol = active ? 'square' : 'play';
      if (!timerIcon.querySelector(`.icon--${symbol}`)) timerIcon.innerHTML = icon(symbol);
      const label = button.querySelector('.timer-detail-label');
      label.textContent = active ? t('Стоп') : t('Запустить');
      const elapsed = button.querySelector('.timer-detail-elapsed');
      elapsed.hidden = !active;
      if (active) {
        elapsed.textContent = formatClock(now - Number(activeSession().startedAt));
        button.setAttribute('aria-describedby', elapsed.id);
      } else button.removeAttribute('aria-describedby');
      $('habit-timer-daily-goal').hidden = !timeGoal;
      if (timeGoal) {
        const total = timer.records.find(record => record.day === statisticsDay(selectedDate))?.count || 0;
        $('habit-timer-goal-progress-label').textContent = `${formatDuration(total)} / ${formatDuration(timeGoal)}`;
        $('habit-timer-goal-progress').max = timeGoal;
        $('habit-timer-goal-progress').value = Math.min(total, timeGoal);
      }
      if (refreshWeek) renderTimerWeek(week, entry, timer.records, today, weekStart);
      else if (todayColumn) updateTimerWeekClock(todayColumn, timer.records, today, now);
    }
    if (menu.dataset.recordId !== entry.id) { menu.hidePopover(); menu.dataset.recordId = entry.id; }
    const dayBreak = isHabit && habitSchedule.breakOn(entry, today);
    if (dayBreak) $('habit-detail-date-label').textContent += ` · ${dayBreak.kind === 'skip' ? t('Сегодня пропущено') : breakLabel(dayBreak)}`;
    const menuItems = habitMenuActions(entry).map(action => `<button id="${action.id}" class="menu-option${action.danger ? ' habit-detail-menu-danger' : ''}" type="button" role="menuitem">${icon(action.icon)}<span>${action.label}</span></button>`).join('');
    if (menu.innerHTML !== menuItems) menu.innerHTML = menuItems;
    if (timerTick && timer && $('habit-stats-total')) {
      const currentDay = statisticsDay(today);
      const first = Math.min(statisticsDay(entry.createdAt) ?? currentDay, timer.records[0]?.day ?? currentDay, currentDay);
      const start = statisticsStart(first, currentDay);
      const periodRecords = timer.records.filter(record => record.day >= start && record.day <= currentDay);
      const total = formatClock(periodRecords.reduce((sum, record) => sum + record.count, 0));
      if ($('habit-stats-total').textContent !== total) $('habit-stats-total').textContent = total;
      $('habit-stats-active-days').textContent = statisticsNumberFormat.format(periodRecords.length);
      $('timer-stats-sessions').textContent = statisticsNumberFormat.format(countTimerSessions(timer, start, currentDay));
      const live = $('timer-session-table')?.querySelector('[data-timer-session-live]');
      if (live) live.textContent = formatClock(now - Number(live.dataset.timerSessionLive));
      const todayCell = $('habit-statistics').querySelector('[data-activity-date][aria-current="date"]');
      if (todayCell) {
        const label = timerActivityDescription(currentDay, timer.records.find(record => record.day === currentDay)?.count || 0);
        todayCell.setAttribute('aria-label', label);
        todayCell.title = label;
        if (selectedDate === today) $('habit-activity-selection').textContent = label;
      }
      if (timerView === 'period') {
        updateTimerPeriodChart($('timer-period'), entry, timer.records, currentDay, first);
      }
    } else renderEntryStatistics(entry, timer);
  }
  // Use UTC day numbers for chart buckets so daylight-saving changes do not skip days.
  function statisticsDay(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const time = Date.parse(`${key}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === key ? time / 86400000 : null;
  }
  function statisticsDate(day) { return new Date(day * 86400000).toISOString().slice(0, 10); }
  function formatDate(day, short = false) {
    return (short ? shortStatisticsDateFormat : statisticsDateFormat).format(day * 86400000);
  }
  function accumulateTimerStatistics(group, now, weekStart, daily, sessionRanges) {
    group.forEach(session => {
      const start = Number(session.startedAt);
      const end = session.endedAt == null ? now : Number(session.endedAt);
      if (session.startedAt == null || !Number.isFinite(start) || !Number.isFinite(end) || end < start || (end === start && session.endedAt != null) || !Number.isFinite(new Date(start).getTime()) || !Number.isFinite(new Date(end).getTime())) return;
      sessionRanges.push([
        statisticsDay(localDateKey(new Date(start))),
        statisticsDay(localDateKey(new Date(Math.max(start, end - 1)))),
      ]);
      let cursor = start;
      while (cursor < end) {
        const key = localDateKey(new Date(cursor));
        const dayEnd = dayBounds(key).end;
        const boundary = Math.min(end, dayEnd);
        if (!(boundary > cursor)) break;
        const day = statisticsDay(key);
        if (day !== null) {
          if (!daily.has(day)) daily.set(day, { day, count: 0 });
          const record = daily.get(day);
          record.count += boundary - cursor;
          if (weekStart !== null && day >= weekStart && day < weekStart + 7) {
            record.sessions ||= [];
            record.sessions.push({ id: String(session.id ?? start), start: cursor, end: boundary, manual: session.manual, live: session.endedAt == null && end < dayEnd });
          }
        }
        cursor = boundary;
      }
    });
  }
  function timerStatistics(timerId, now, weekStart = null) {
    const group = timerSessions(timerId);
    let cached = closedTimerStatistics.get(timerId);
    if (!cached) { cached = new Map(); closedTimerStatistics.set(timerId, cached); }
    if (!cached.has(weekStart)) {
      // Cache the closed history separately from the live session, which changes every second.
      if (cached.size >= 2) cached.delete([...cached.keys()].find(key => key !== null) ?? null);
      const daily = new Map(), sessionRanges = [];
      accumulateTimerStatistics(group.filter(session => session.endedAt != null), now, weekStart, daily, sessionRanges);
      cached.set(weekStart, { daily, sessionRanges, records: [...daily.values()].sort((a, b) => a.day - b.day) });
    }
    const base = cached.get(weekStart);
    const open = openSessionsByTimer.get(timerId) || [];
    if (!open.length) return { records: base.records, sessionRanges: base.sessionRanges };
    const daily = new Map([...base.daily].map(([day, record]) => [day, { ...record, ...(record.sessions ? { sessions: [...record.sessions] } : {}) }]));
    const sessionRanges = [...base.sessionRanges];
    accumulateTimerStatistics(open, now, weekStart, daily, sessionRanges);
    return { records: [...daily.values()].sort((a, b) => a.day - b.day), sessionRanges };
  }
  window.letsTodoTimerActivity = () => {
    const now = Date.now();
    return timers.filter(timer => !timer.private).map(timer => {
      const { records, sessionRanges } = timerStatistics(timer.id, now);
      return {
        name: timer.name || t('Таймер'),
        records: records.map(record => [statisticsDate(record.day), record.count]),
        sessionRanges: sessionRanges.filter(([from, to]) => from !== null && to !== null)
          .map(([from, to]) => [statisticsDate(from), statisticsDate(to)]),
      };
    });
  };
  const countTimerSessions = (timer, start, end) => timer.sessionRanges.filter(([from, to]) => from <= end && to >= start).length;
  const timerActivityDescription = (day, count) => `${formatDate(day)}: ${formatClock(count)} · ${count ? t('Время за день') : t('Нет сессий')}`;
  const activityMonthsPerPage = entry => entry.type !== 'timer' && activityNarrowLayout.matches ? 2 : 3;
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
    const compact = activityCompactLayout.matches;
    const monthsPerPage = activityMonthsPerPage(entry);
    const firstMonth = compact ? Math.floor(activityMonth / monthsPerPage) * monthsPerPage : 0;
    const endMonth = compact ? firstMonth + monthsPerPage : 12;
    const monthStart = month => month === 12 ? last + 1 : statisticsDay(`${year}-${String(month + 1).padStart(2, '0')}-01`);
    const firstVisible = monthStart(firstMonth);
    const lastVisible = monthStart(endMonth) - 1;
    const maximum = isTimer ? Math.max(0, ...records.filter(record => record.day >= first && record.day <= Math.min(last, today)).map(record => record.count)) : goalFor(entry);
    const scale = maximum || 1;
    const selected = statisticsDay(selectedDate);
    const focusDay = selected >= firstVisible && selected <= Math.min(lastVisible, today) ? selected : firstVisible;
    const description = day => {
      const count = counts.get(day) || 0;
      const date = formatDate(day);
      if (isState) return `${date}: ${states.get(day)?.name || t('Состояние не указано')}`;
      if (isTimer) return timerActivityDescription(day, count);
      const interruption = habitSchedule.breakOn(entry, statisticsDate(day));
      if (interruption && !count) return `${date}: ${interruption.kind === 'skip' ? t('Пропущено') : t('Пауза')}`;
      return t`${date}: ${count} из ${scale} · ${Math.round(count / scale * 100)}%${count >= scale ? t(' · Цель достигнута') : ''}`;
    };
    const monthNames = [t('Январь'), t('Февраль'), t('Март'), t('Апрель'), t('Май'), t('Июнь'), t('Июль'), t('Август'), t('Сентябрь'), t('Октябрь'), t('Ноябрь'), t('Декабрь')];
    const shortMonthNames = [t('Янв'), t('Фев'), t('Мар'), t('Апр'), t('Май'), t('Июн'), t('Июл'), t('Авг'), t('Сен'), t('Окт'), t('Ноя'), t('Дек')];
    const months = shortMonthNames.map((name, month) => {
      const day = monthStart(month);
      return `<span style="grid-column:${Math.floor((day - first + offset) / 7) + 1} / span 3">${name}</span>`;
    }).join('');
    const cell = day => {
      if (day < first || day > last) return '<span class="habit-activity-padding" aria-hidden="true"></span>';
      const date = statisticsDate(day);
      const count = counts.get(day) || 0;
      const future = day > today;
      const label = future ? t`${dateLabel(date)}: будущий день` : description(day);
      const level = future ? 0 : Math.ceil(Math.min(1, count / scale) * 4);
      const state = !future && states.get(day);
      const onBreak = entry.type === 'habit' && !future && !count && habitSchedule.breakOn(entry, date);
      return window.letsTodoStatistics.activityCell({
        date, label, level, future, today: day === today, onBreak,
        picked: date === selectedDate, focusable: day === focusDay, color: isState && state ? state.color : null,
      });
    };
    const activityWeekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => t(day));
    const calendar = compact ? `<div class="habit-activity-calendar habit-activity-calendar--months" style="--visible-months:${monthsPerPage}">${monthNames.slice(firstMonth, endMonth).map((name, index) => {
      const month = firstMonth + index;
      const start = monthStart(month);
      const end = monthStart(month + 1);
      const padding = (new Date(start * 86400000).getUTCDay() + 6) % 7;
      return window.letsTodoStatistics.activityMonthGrid({
        weekday: activityWeekdays, first: start - padding, length: end - start + padding,
        title: escape(name), label: escape(name + ' ' + activityYear),
        cell: day => day < start ? '<span aria-hidden="true"></span>' : cell(day),
      });
    }).join('')}</div>` : t.html`<div class="habit-activity-calendar"><div class="habit-activity-months" aria-hidden="true">${months}</div><div class="habit-activity-weekdays" aria-hidden="true">${[t('Пн'), '', t('Ср'), '', t('Пт'), '', ''].map(day => `<span>${day}</span>`).join('')}</div><div class="habit-activity-days" role="group" aria-label="Активность по дням за ${activityYear} год">${Array.from({ length: weeks * 7 }, (_, index) => cell(first - offset + index)).join('')}</div></div>`;
    const now = new Date();
    const currentPeriod = compact ? activityYear * 12 + firstMonth : activityYear;
    const earliestPeriod = compact ? 12 : 1;
    const latestPeriod = compact ? now.getFullYear() * 12 + Math.floor(now.getMonth() / monthsPerPage) * monthsPerPage : now.getFullYear();
    const quarter = compact && monthsPerPage === 3;
    const activityNavigation = compact ? (quarter ? 'data-activity-quarter-change' : 'data-activity-month-change') : 'data-activity-year-change';
    const periodLabel = compact ? `${shortMonthNames[firstMonth]}–${shortMonthNames[endMonth - 1]} ${activityYear}` : activityYear;
    const periodId = compact ? (quarter ? 'habit-activity-quarter' : 'habit-activity-months') : 'habit-activity-year';
    const navigationLabel = compact ? t('период') : t('год');
    return t.html`<section class="habit-activity" data-activity-type="${entry.type}" aria-labelledby="habit-activity-heading" style="--activity-weeks:${weeks}">
      <header class="habit-activity-header"><h3 id="habit-activity-heading">${isState ? t('Календарь состояний') : isTimer ? t('Карта времени') : t('Календарь выполнений')}</h3><div class="habit-activity-year${isTimer ? ' task-day-navigation' : ''}" role="group" aria-label="${compact ? t('Переключение месяцев') : t('Год календаря')}"><button type="button" ${activityNavigation}="-1" aria-label="Предыдущий ${navigationLabel}" ${currentPeriod <= earliestPeriod ? 'disabled' : ''}>${icon('chevron-left')}</button><strong id="${periodId}">${periodLabel}</strong><button type="button" ${activityNavigation}="1" aria-label="Следующий ${navigationLabel}" ${currentPeriod >= latestPeriod ? 'disabled' : ''}>${icon('chevron-right')}</button></div></header>
      <div class="habit-activity-scroll">${calendar}</div>
      <footer class="habit-activity-footer"><p id="habit-activity-selection" aria-live="${isTimer ? 'off' : 'polite'}">${escape(description(focusDay))}</p>${isState ? t.markup('<span class="scale-calendar-empty"><i class="habit-activity-cell" aria-hidden="true"></i>Нет отметки</span>') : `<div class="habit-activity-legend" aria-label="${isTimer ? t('Яркость клетки: от нуля до максимального времени за день в этом году') : t('Яркость клетки: от нуля до ста процентов дневной цели')}"><span>${isTimer ? '0' : '0%'}</span>${[0, 1, 2, 3, 4].map(level => `<span class="habit-activity-cell" data-level="${level}" aria-hidden="true"></span>`).join('')}<span>${isTimer ? formatClock(maximum) : '100%'}</span></div>`}</footer>
      <p class="habit-activity-note">${isState ? t`Цвет клетки — выбранное состояние. ${entry.archivedAt ? t('Выберите день для просмотра.') : t('Выберите день, чтобы посмотреть или изменить отметку.')}` : isTimer ? t('Яркость — время за день относительно максимума в этом году. Выберите день, чтобы посмотреть сессии.') : t`Яркость — доля дневной цели. ${entry.archivedAt ? t('Выберите день, чтобы посмотреть выполнение.') : t('Выберите день, чтобы посмотреть или изменить отметку.')}`}</p>
    </section>`;
  }
  function renderCreationDate(created) {
    return t.html`<p class="habit-created-at muted">${icon('calendar')}<span>Дата создания · ${created === null ? t('Не указана') : formatDate(created)}</span></p>`;
  }
  function statisticsStart(first, today) {
    return statisticsPeriod === 'all' ? first : Math.max(first, today - (statisticsPeriod === 'week' ? 6 : 29));
  }
  function renderStatisticsHeader(start, today, archivedAt) {
    return t.html`<header class="habit-statistics-header">
      <h2 id="habit-statistics-heading">Статистика</h2>
      <div class="habit-chart-periods" role="group" aria-label="Период статистики">
        ${[['week', t('7 дней')], ['month', t('30 дней')], ['all', t('Всё время')]].map(([value, label]) => `<button type="button" data-habit-period="${value}" aria-pressed="${statisticsPeriod === value}">${label}</button>`).join('')}
      </div>
    </header><p class="habit-statistics-range muted">${escape(formatDate(start))}${start === today ? '' : ` — ${escape(formatDate(today))}`}${archivedAt ? ' · ' + t('В архиве') : ''}</p>`;
  }
  function habitGoalPeriods(entry, first, today, records) {
    const goal = goalFor(entry);
    const achieved = new Set(records.filter(record => record.count >= goal).map(record => record.day));
    const weeks = new Map();
    const periods = [];
    for (let day = first; day <= today; day++) {
      const key = statisticsDate(day);
      if (!habitSchedule.isPlanned(entry, key)) continue;
      const schedule = habitSchedule.scheduleOn(entry, key);
      if (schedule.mode !== 'weekly') {
        periods.push({ end: day, weekly: false, done: Number(achieved.has(day)), goal: 1 });
        continue;
      }
      const weekday = (new Date(day * 86400000).getUTCDay() + 6) % 7;
      const monday = day - weekday;
      const id = `${monday}:${schedule.from || ''}`;
      if (!weeks.has(id)) {
        const end = (entry.scheduleHistory || []).reduce((value, change) => {
          const changeDay = statisticsDay(change.from);
          return changeDay !== null && changeDay > day ? Math.min(value, changeDay - 1) : value;
        }, monday + 6);
        weeks.set(id, { end, weekly: true, done: 0, target: schedule.target, planned: 0 });
      }
      const week = weeks.get(id);
      week.planned++;
      if (achieved.has(day)) week.done++;
    }
    for (const week of weeks.values()) {
      week.goal = week.end < today ? Math.min(week.planned, week.target) : week.target;
      periods.push(week);
    }
    return periods.sort((a, b) => a.end - b.end);
  }
  function habitRegularitySummary(entry, first, start, today, records, achievedDays) {
    const periods = habitGoalPeriods(entry, first, today, records);
    const closed = periods.filter(period => period.end >= start && period.end < today);
    const reached = closed.filter(period => period.done >= period.goal).length;
    const schedule = habitSchedule.scheduleOn(entry, statisticsDate(today));
    const weekly = schedule.mode === 'weekly';
    const latest = periods.at(-1);
    let streak = 0;
    for (const period of [...periods].reverse()) {
      if (period.weekly !== weekly) break;
      if (period.done >= period.goal) streak++;
      else if (period.end < today) break;
    }
    const percent = closed.length ? Math.round(reached / closed.length * 100) : null;
    let note = t('Пока нет завершённых плановых периодов');
    if (closed.length) {
      if (closed.every(period => !period.weekly)) note = t`Дневная цель · ${reached} из ${closed.length} завершённых дней по плану`;
      else if (closed.every(period => period.weekly)) note = t`Недельная цель · ${reached} из ${closed.length} завершённых недель по плану`;
      else note = t`${reached} из ${closed.length} плановых целей`;
    }
    const series = new Intl.NumberFormat(window.letsTodoUi.locale, { style: 'unit', unit: weekly ? 'week' : 'day', unitDisplay: 'long' });
    const currentWeek = latest?.weekly && latest.end >= today ? latest : { done: 0, goal: schedule.target };
    const weekProgress = weekly ? t.html`<p class="habit-current-week">Текущая неделя · ${currentWeek.done} из ${currentWeek.goal}</p>` : '';
    const markup = t.html`<div class="habit-regularity-summary"><strong>${percent === null ? '—' : percent + '%'}</strong><div><b>Регулярность</b><span>${note}</span></div></div>
      ${percent === null ? '' : `<progress class="habit-regularity-track" aria-label="${t('Регулярность')}" max="100" value="${percent}"></progress>`}
      ${streak ? t.html`<p class="habit-current-week">Серия · ${series.format(streak)} подряд</p>` : ''}${weekProgress}`;
    return { markup, includesGoalDays: closed.length > 0 && closed.every(period => !period.weekly) && reached === achievedDays };
  }
  function renderRecentCalendar(entry, records, start, today) {
    const first = Math.max(start, today - 29);
    const picked = statisticsDay(selectedDate);
    const focus = picked >= first && picked <= today ? picked : today;
    const byDay = new Map(records.map(record => [record.day, record]));
    const isState = entry.type === 'scale';
    const goal = goalFor(entry);
    const weekday = (new Date(first * 86400000).getUTCDay() + 6) % 7;
    const detail = day => {
      const key = statisticsDate(day);
      const record = byDay.get(day);
      const count = record?.count || 0;
      const pause = habitSchedule.breakOn(entry, key);
      if (isState) return record?.state.name || t('Нет отметки');
      if (count) return count >= goal ? t`Цель достигнута · ${count} из ${goal}` : t`${count} из ${goal}`;
      if (pause) return pause.kind === 'skip' ? t('Пропущено') : t('Пауза');
      if (!habitSchedule.isPlanned(entry, key)) return t('Вне расписания');
      return day === today ? t('Запланировано') : t('Цель не достигнута');
    };
    const cells = Array.from({ length: today - first + 1 }, (_, index) => {
      const day = first + index;
      const key = statisticsDate(day);
      const record = byDay.get(day);
      const count = record?.count || 0;
      const color = isState && record?.state.color;
      const state = isState ? (color ? 'reached' : 'empty') : count >= goal ? 'reached' : count ? 'partial' : habitSchedule.isPlanned(entry, key) ? 'empty' : 'off';
      const label = `${formatDate(day)}. ${detail(day)}`;
      return `<button type="button" data-recent-date="${key}" data-day-state="${state}" aria-label="${escape(label)}" aria-pressed="${day === picked}" tabindex="${day === focus ? 0 : -1}" ${day === today ? 'aria-current="date"' : ''} ${color ? `style="--day-accent:${escape(color)}"` : ''}>${Number(key.slice(-2))}${state === 'reached' && !isState ? ' ✓' : state === 'partial' ? ' ◐' : ''}</button>`;
    });
    return t.html`<section class="habit-recent"><h3>${first > start ? t('Последние 30 дней') : t('Календарь отметок')}</h3>
      <div class="habit-recent-grid" role="group" aria-label="Выбрать день">${[t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Вс')].map(label => `<span aria-hidden="true">${label}</span>`).join('')}${'<span aria-hidden="true"></span>'.repeat(weekday)}${cells.join('')}</div>
      <p class="habit-recent-selection muted" aria-live="polite">${escape(formatDate(focus))} · ${escape(detail(focus))}</p>
    </section>`;
  }
  function renderActivityHistory(entry, records, today, open) {
    return t.html`<details class="habit-activity-history"${open ? ' open' : ''}><summary class="section-toggle">История по годам ${icon('chevron-down')}</summary>${entryActivity(entry, records, today)}</details>`;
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
    const start = statisticsStart(first, today);
    const period = records.filter(record => record.day >= start);
    const groups = new Map();
    const addGroup = state => {
      const key = JSON.stringify([state.levelId, state.name, state.color]);
      if (!groups.has(key)) groups.set(key, { ...state, days: 0 });
      return groups.get(key);
    };
    (entry.levels || []).forEach(level => addGroup({ levelId: level.id, name: level.name, color: level.color }));
    period.forEach(record => addGroup(record.state).days++);
    const focused = document.activeElement;
    const focusAttribute = root.contains(focused) ? ['data-habit-period', 'data-recent-date', 'data-activity-date', 'data-activity-year-change', 'data-activity-quarter-change', 'data-activity-month-change'].find(name => focused.hasAttribute(name)) : null;
    const focusValue = focusAttribute && focused.getAttribute(focusAttribute);
    const historyOpen = root.querySelector('.habit-activity-history')?.open;
    root.hidden = false; root.dataset.entryType = 'scale';
    root.innerHTML = t.html`${renderStatisticsHeader(start, today, entry.archivedAt)}
      <dl class="habit-statistics-metrics"><div><dt>Дней с отметкой</dt><dd id="state-stats-days">${period.length}</dd></div><div><dt>Последняя отметка</dt><dd id="state-stats-latest">${period.length ? escape(period.at(-1).state.name) : t('Нет отметок')}</dd></div></dl>
      ${renderRecentCalendar(entry, records, start, today)}
      <h3>Распределение состояний</h3>
      <p class="habit-chart-summary">Дней без отметки · ${today - start + 1 - period.length}</p>
      <ul class="scale-distribution">${[...groups.values()].map(group => `<li data-state-days="${group.days}" style="--level-color:${escape(group.color)}"><span class="scale-distribution-label"><i aria-hidden="true"></i>${escape(group.name)}</span><strong>${statisticsDayCountFormat.format(group.days)} · ${period.length ? Math.round(group.days / period.length * 100) : 0}%</strong><span class="scale-distribution-track" aria-hidden="true"><span style="width:${period.length ? group.days / period.length * 100 : 0}%"></span></span></li>`).join('')}</ul>
      ${period.length ? '' : t.markup('<p class="habit-chart-empty" role="status">За этот период отметок пока нет. Выберите состояние в карточке или для нужного дня календаря.</p>')}
      ${renderActivityHistory(entry, records, today, historyOpen)}
      ${renderCreationDate(created)}`;
    if (focusAttribute) {
      const target = [...root.querySelectorAll(`[${focusAttribute}]`)].find(node => node.getAttribute(focusAttribute) === focusValue);
      (focusAttribute.endsWith('-change') && target?.disabled ? root.querySelector(`[${focusAttribute}]:not(:disabled)`) : target)?.focus({ preventScroll: true });
    }
  }
  function showTimerView() {
    $('timer-week').hidden = timerView !== 'week';
    $('timer-period').hidden = timerView !== 'period';
    $('habit-detail-content').querySelector('.timer-week-nav').hidden = timerView !== 'week';
    if (timerView === 'week') $('timer-period').replaceChildren();
    $('habit-detail-content').querySelectorAll('[data-timer-view]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.timerView === timerView));
    });
  }
  function renderEntryStatistics(entry, timerStatisticsSnapshot = null) {
    const overview = $('habit-statistics-overview');
    const useBadges = hasChecklist(entry.type);
    overview.hidden = !useBadges;
    if (!useBadges) overview.replaceChildren();
    const root = $('habit-statistics');
    if (useBadges) {
      root.removeAttribute('aria-labelledby');
      root.setAttribute('aria-label', t('История активности'));
    } else {
      root.removeAttribute('aria-label');
      root.setAttribute('aria-labelledby', 'habit-statistics-heading');
    }
    if (entry.type === 'scale') { renderStateStatistics(entry); return; }
    root.hidden = false;
    root.dataset.entryType = entry.type;
    const isHabit = entry.type === 'habit';
    const isTimer = entry.type === 'timer';
    const now = Date.now();
    const today = statisticsDay(localDateKey(new Date()));
    const created = statisticsDay(entry.createdAt);
    const goal = goalFor(entry);
    const timer = isTimer ? timerStatisticsSnapshot ?? timerStatistics(entry.id, now) : null;
    const records = timer ? timer.records : Object.entries(history[entry.id] || {}).flatMap(([date, value]) => {
      const day = statisticsDay(date);
      const count = Number(value);
      return day !== null && Number.isFinite(count) && count >= 1 ? [{ day, count: isHabit ? Math.min(goal, Math.floor(count)) : Math.floor(count) }] : [];
    }).sort((a, b) => a.day - b.day);
    const first = Math.min(created ?? today, records[0]?.day ?? today, today);
    const start = statisticsStart(first, today);
    const periodRecords = records.filter(record => record.day >= start && record.day <= today);
    const total = periodRecords.reduce((sum, record) => sum + record.count, 0);
    const achieved = periodRecords.filter(record => record.count >= goal).length;
    const number = statisticsNumberFormat.format;
    const amount = isTimer ? formatClock : number;
    const thirdMetric = isHabit ? [t('Дней с достигнутой целью'), 'habit-stats-goal-days', achieved]
      : isTimer ? [t('Сессий'), 'timer-stats-sessions', countTimerSessions(timer, start, today)]
        : [t('Максимум за день'), 'event-stats-max-day', periodRecords.reduce((max, record) => Math.max(max, record.count), 0)];
    const totalLabel = isTimer ? t('Общее время') : isHabit ? t('Выполнений') : t('Всего событий');
    const focused = document.activeElement;
    const timerPeriod = isTimer && timerView === 'period' ? $('timer-period') : null;
    const focusRoot = timerPeriod?.contains(focused) ? timerPeriod : overview.contains(focused) ? overview : root;
    const focusAttribute = focusRoot.contains(focused) ? ['data-habit-period', 'data-chart-start', 'data-recent-date', 'data-activity-date', 'data-activity-year-change', 'data-activity-quarter-change', 'data-activity-month-change'].find(name => focused.hasAttribute(name)) : null;
    const focusSelector = focusAttribute ? `[${focusAttribute}="${focused.getAttribute(focusAttribute)}"]` : null;
    const regularity = isHabit && habitRegularitySummary(entry, first, start, today, records, achieved);
    const metrics = [
      [totalLabel, 'habit-stats-total', amount(total)],
      [isHabit ? t('Дней с отметкой') : t('Дней с активностью'), 'habit-stats-active-days', number(periodRecords.length)],
      [thirdMetric[0], thirdMetric[1], number(thirdMetric[2])],
    ].map(([label, id, value]) => `<div${id === 'habit-stats-goal-days' && regularity.includesGoalDays ? ' hidden' : ''}><dt>${label}</dt><dd id="${id}">${value}</dd></div>`).join('');
    const summary = `${renderStatisticsHeader(start, today, entry.archivedAt)}
      ${isHabit ? regularity.markup : ''}
      <dl class="habit-statistics-metrics" aria-live="${isTimer ? 'off' : 'polite'}">${metrics}${useBadges ? t.markup('<div hidden><dt>Активных подзадач</dt><dd id="habit-stats-subtask-count"></dd></div>') : ''}</dl>`;
    const historyOpen = root.querySelector('.habit-activity-history')?.open;
    if (useBadges) overview.innerHTML = summary;
    root.innerHTML = `${useBadges ? '' : summary}
      ${isHabit ? `<div class="habit-progress-layout">${renderRecentCalendar(entry, records, start, today)}<section class="habit-progress-chart">${renderPeriodChart(entry, records, today, first)}</section></div>`
        : isTimer ? renderTimerSessions(entry.id, selectedDate, now) : renderPeriodChart(entry, records, today, first)}
      ${isHabit || isTimer ? renderActivityHistory(entry, records, today, historyOpen) : ''}
      ${renderCreationDate(created)}`;
    updateSubtaskStatistic(entry);
    if (timerPeriod) timerPeriod.innerHTML = renderPeriodChart(entry, records, today, first);
    if (focusSelector) {
      const target = focusRoot.querySelector(focusSelector);
      const fallback = focusAttribute.endsWith('-change') && target?.disabled ? focusRoot.querySelector(`[${focusAttribute}]:not(:disabled)`) : target;
      fallback?.focus({ preventScroll: true });
    }
  }
  function periodChartModel(entry, records, today, first) {
    const isTimer = entry.type === 'timer';
    const isHabit = entry.type === 'habit';
    const end = today;
    const start = statisticsStart(first, today);
    const days = end - start + 1;
    const bucketDays = Math.max(1, Math.ceil(days / 30));
    const buckets = Array.from({ length: Math.ceil(days / bucketDays) }, (_, index) => ({ start: start + index * bucketDays, end: Math.min(end, start + (index + 1) * bucketDays - 1), count: 0 }));
    records.forEach(record => { if (record.day >= start && record.day <= end) buckets[Math.floor((record.day - start) / bucketDays)].count += record.count; });
    const periodTotal = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
    const maximum = Math.max(isHabit && bucketDays === 1 ? goalFor(entry) : isTimer ? 1000 : 1, ...buckets.map(bucket => bucket.count));
    const number = statisticsNumberFormat.format;
    const amount = value => isTimer ? formatClock(value) : number(value);
    const axisUnit = isTimer ? maximum >= 3600000 ? 3600000 : maximum >= 60000 ? 60000 : 1000 : 1;
    const axisMaximum = isTimer ? `${timerAxisNumberFormat.format(maximum / axisUnit)} ${axisUnit === 3600000 ? t('ч') : axisUnit === 60000 ? t('мин') : t('с')}` : number(maximum);
    const tooltip = bucket => {
      const label = bucket.start === bucket.end ? formatDate(bucket.start) : `${formatDate(bucket.start)} — ${formatDate(bucket.end)}`;
      return `${label}: ${amount(bucket.count)}`;
    };
    return { isTimer, isHabit, start, end, bucketDays, buckets, periodTotal, maximum, amount, axisMaximum, tooltip };
  }
  function renderPeriodChart(entry, records, today, first) {
    const { isTimer, isHabit, start, end, bucketDays, buckets, periodTotal, maximum, amount, axisMaximum, tooltip: tooltipFor } = periodChartModel(entry, records, today, first);
    const chartTitle = isHabit ? t('Выполнения за период') : t('События за период');
    const bars = buckets.map((bucket, index) => {
      const tooltip = tooltipFor(bucket);
      return `<div class="habit-chart-column" tabindex="${index === 0 ? 0 : -1}" role="img" aria-label="${escape(tooltip)}" data-chart-start="${statisticsDate(bucket.start)}" data-chart-end="${statisticsDate(bucket.end)}" data-chart-count="${bucket.count}"><span class="habit-chart-bar" style="height:${bucket.count / maximum * 100}%"></span><span class="habit-chart-tooltip ${index < buckets.length / 3 ? 'align-start' : index >= buckets.length * 2 / 3 ? 'align-end' : ''}" aria-hidden="true">${escape(tooltip)}</span></div>`;
    }).join('');
    return t.html`${isTimer ? '' : `<div class="habit-chart-header"><h3>${chartTitle}</h3></div>`}
      <p id="habit-chart-summary" class="${isHabit ? 'visually-hidden' : 'habit-chart-summary'}">${formatDate(start)} — ${formatDate(end)} · ${isTimer ? t('Время') : isHabit ? t('Выполнений') : t('Событий')}: <strong>${amount(periodTotal)}</strong></p>
      <figure class="habit-chart" aria-label="${isTimer ? t('График времени по дням') : isHabit ? t('График количества выполнений') : t('График количества событий')}" aria-describedby="habit-chart-summary"><div class="habit-chart-axis" aria-hidden="true"><span>${axisMaximum}</span><span>0</span></div><div class="habit-chart-plot">${bars}</div><figcaption class="habit-chart-labels"><span>${formatDate(start, true)}</span><span>${formatDate(end, true)}</span></figcaption></figure>
      <p class="habit-chart-note">${bucketDays === 1 ? t('Каждый столбец — один день.') : t`Каждый столбец — сумма за ${statisticsDayCountFormat.format(bucketDays)}.`} <span class="habit-chart-instructions">Нажмите на столбец или перейдите к графику клавишей Tab и используйте стрелки.</span></p>
      ${periodTotal ? '' : `<p class="habit-chart-empty" role="status">${isTimer ? t('За этот период сессий пока нет. Запустите таймер, чтобы начать учёт времени.') : isHabit ? t('За этот период выполнений пока нет. Отметьте привычку, чтобы увидеть прогресс.') : t('За этот период событий пока нет. Отметьте событие, чтобы увидеть статистику.')}</p>`}`;
  }
  function updateTimerPeriodChart(period, entry, records, today, first) {
    const model = periodChartModel(entry, records, today, first);
    const columns = [...period.querySelectorAll('.habit-chart-column')];
    const sameBuckets = columns.length === model.buckets.length && columns.every((column, index) => column.dataset.chartStart === statisticsDate(model.buckets[index].start) && column.dataset.chartEnd === statisticsDate(model.buckets[index].end));
    if (!sameBuckets || (!model.periodTotal && !period.querySelector('.habit-chart-empty'))) {
      const focused = period.contains(document.activeElement) ? document.activeElement.dataset.chartStart : null;
      period.innerHTML = renderPeriodChart(entry, records, today, first);
      if (focused) period.querySelector(`[data-chart-start="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
      return;
    }
    const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
    setText(period.querySelector('#habit-chart-summary strong'), model.amount(model.periodTotal));
    setText(period.querySelector('.habit-chart-axis span'), model.axisMaximum);
    for (let index = 0; index < columns.length; index++) {
      const column = columns[index], bucket = model.buckets[index];
      const height = `${bucket.count / model.maximum * 100}%`;
      const bar = column.querySelector('.habit-chart-bar');
      if (parseFloat(bar.style.height) !== parseFloat(height)) bar.style.height = height;
      if (column.dataset.chartCount !== String(bucket.count)) {
        column.dataset.chartCount = String(bucket.count);
        const tooltip = model.tooltip(bucket);
        if (column.getAttribute('aria-label') !== tooltip) column.setAttribute('aria-label', tooltip);
        setText(column.querySelector('.habit-chart-tooltip'), tooltip);
      }
    }
    if (model.periodTotal) period.querySelector('.habit-chart-empty')?.remove();
  }
  function minutesOfDay(timestamp) {
    const time = new Date(timestamp);
    return time.getHours() * 60 + time.getMinutes() + time.getSeconds() / 60 + time.getMilliseconds() / 60000;
  }
  function timerBlockPosition(start, end, dayEnd) {
    const dayMinutes = 24 * 60;
    const startMinute = minutesOfDay(start);
    const endMinute = end === dayEnd ? dayMinutes : minutesOfDay(end);
    // A repeated hour can give the end an earlier clock time than the start.
    const length = endMinute > startMinute ? endMinute - startMinute : (end - start) / 60000;
    return { top: startMinute / dayMinutes * 100, height: Math.min(length, dayMinutes - startMinute) / dayMinutes * 100 };
  }
  function timerSessionRange(session) {
    const time = timerSessionTimeFormat.format;
    return `${time(session.start)}–${session.live ? t('сейчас') : time(session.end)}`;
  }
  function renderTimerSessions(id, date, now) {
    const day = statisticsDay(date);
    const daily = timerStatistics(id, now, day).records.find(record => record.day === day);
    const items = (daily?.sessions || []).sort((a, b) => a.start - b.start);
    return t.html`<section class="timer-session-section" aria-labelledby="timer-sessions-heading" tabindex="-1"><header><h3 id="timer-sessions-heading">Сессии</h3><span class="muted">${formatDate(day, true)}</span></header>
      ${items.length ? t.html`<table id="timer-session-table"><thead><tr><th scope="col">Интервал</th><th scope="col">Длительность</th></tr></thead><tbody>${items.map(session => `<tr data-timer-session="${escape(session.id)}" tabindex="0" aria-label="${escape(t('Редактировать сессию'))}: ${escape(timerSessionRange(session))}"><td>${session.manual ? t('Вручную') : timerSessionRange(session)}</td><td ${session.live ? `data-timer-session-live="${session.start}"` : ''}>${formatClock(session.end - session.start)}</td></tr>`).join('')}</tbody></table>` : t.markup('<p class="muted">За этот день сессий нет.</p>')}
    </section>`;
  }
  function updateTimerWeekSubtasks(entry) {
    const items = entrySubtasks(entry).filter(item => !item.archivedAt);
    $('timer-week')?.querySelectorAll('[data-timer-week-day]').forEach(button => {
      const date = button.dataset.timerWeekDay;
      const count = items.filter(item => item.completedOn?.includes(date)).length;
      const progress = button.querySelector('.timer-week-subtasks');
      progress.hidden = !items.length || button.disabled;
      const value = `${count}/${items.length}`;
      progress.querySelector('span').textContent = value;
      progress.setAttribute('aria-label', t`Выполнено подзадач: ${value}`);
      progress.title = progress.getAttribute('aria-label');
      const time = button.querySelector('.timer-week-total');
      const descriptions = [time.title ? time.id : '', progress.hidden ? '' : progress.id].filter(Boolean);
      if (descriptions.length) button.setAttribute('aria-describedby', descriptions.join(' '));
      else button.removeAttribute('aria-describedby');
    });
  }
  function renderTimerWeek(week, entry, records, today, first) {
    week.dataset.today = today;
    week.dataset.firstDay = first;
    const todayDay = statisticsDay(today);
    const last = first + 6;
    const firstDate = statisticsDate(first);
    const lastDate = statisticsDate(last);
    const firstYear = firstDate.slice(0, 4);
    const lastYear = lastDate.slice(0, 4);
    const range = firstDate.slice(0, 7) === lastDate.slice(0, 7)
      ? `${Number(firstDate.slice(-2))}–${formatDate(last, true)} ${lastYear}`
      : firstYear === lastYear ? `${formatDate(first, true)} – ${formatDate(last, true)} ${lastYear}`
      : `${formatDate(first)} – ${formatDate(last)}`;
    const days = new Map(records.filter(record => record.day >= first && record.day <= last).map(record => [record.day, record]));
    const nav = $('habit-detail-content').querySelector('.timer-week-nav');
    nav.querySelector('[data-timer-week-shift="-1"]').disabled = first <= statisticsDay('0001-01-01');
    nav.querySelector('[data-timer-week-shift="1"]').disabled = last >= todayDay;
    week.innerHTML = t.html`
      <p class="timer-week-range muted" aria-live="polite">${range}</p>
      <div class="timer-week-grid">
        <div class="timer-week-axis" aria-hidden="true">${['00', '03', '06', '09', '12', '15', '18', '21', '24'].map((hour, index) => `<span style="top:${index * 12.5}%">${hour}:00</span>`).join('')}</div>
        ${[t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Вс')].map((weekday, index) => {
          const day = first + index;
          const date = statisticsDate(day);
          const record = days.get(day);
          const dayEnd = dayBounds(date).end;
          const blocks = (record?.sessions || []).filter(session => !session.manual).map(session => {
            const { top, height } = timerBlockPosition(session.start, session.end, dayEnd);
            const label = timerSessionRange(session);
            return `<span class="timer-week-block" data-timer-week-session="${escape(session.id)}" style="top:${top}%;height:${height}%" title="${label}" ${session.live ? `data-timer-week-live-start="${session.start}"` : ''}></span>`;
          }).join('');
          return `<button type="button" class="timer-week-day" data-timer-week-day="${date}" aria-label="${escape(dateLabel(date))}" aria-keyshortcuts="ArrowDown" ${record ? `aria-describedby="timer-week-total-${index}"` : ''} aria-pressed="${date === selectedDate}" ${date === today ? 'aria-current="date"' : ''} ${day > todayDay ? 'disabled' : ''}>
            <span class="timer-week-date"><span>${weekday}</span><time datetime="${date}">${date.slice(-2)}</time></span>
            <span class="timer-week-track" aria-hidden="true">${blocks}</span>
            <span id="timer-week-total-${index}" class="timer-week-total" title="${record ? formatClock(record.count) : ''}">${record ? formatClock(record.count).slice(0, -3) : '—'}</span>
            <span id="timer-week-subtask-count-${index}" class="timer-week-subtasks" hidden>${icon('list-checks')}<span></span></span>
          </button>`;
        }).join('')}
      </div>
      <p class="timer-week-help muted">Нажмите на отрезок или сессию, чтобы изменить время. С клавиатуры выберите день и нажмите ↓.</p>
    `;
    updateTimerWeekSubtasks(entry);
  }
  function updateTimerWeekClock(column, records, today, now) {
    const dayEnd = dayBounds(today).end;
    for (const block of column.querySelectorAll('[data-timer-week-live-start]')) {
      const { height } = timerBlockPosition(Number(block.dataset.timerWeekLiveStart), now, dayEnd);
      block.style.height = `${height}%`;
    }
    const day = statisticsDay(today);
    const record = records.find(item => item.day === day);
    if (!record) return;
    const total = formatClock(record.count);
    const totalLabel = column.querySelector('.timer-week-total');
    totalLabel.textContent = total.slice(0, -3);
    totalLabel.title = total;
  }
  function renderAll(fromDeviceSync = false) {
    renderToday();
    if (detailId && !$('habit-detail-page').hidden) {
      const entry = findEntry(detailId);
      if (fromDeviceSync && (!entry || entry.archiveClearedAt || (entry.private && !privateUnlocked))) {
        detailId = null;
        window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habits' }));
      } else renderDetail({ fromDeviceSync });
    }
    window.dispatchEvent(new CustomEvent('lets-todo:archive-changed'));
    window.letsTodoCompletionEffects?.refresh();
  }
  function navigateDetail(id, origin = 'tasks') {
    const entry = findEntry(id);
    if (!entry || entry.archiveClearedAt || (entry.private && !privateUnlocked)) return;
    const historyPanel = $('habit-statistics').querySelector('.habit-activity-history');
    if (historyPanel) historyPanel.open = false;
    detailId = id;
    $('habit-detail-page').dataset.entryId = id;
    addingFirstHabitSubtask = false;
    habitChecklist.reset();
    setHabitSubtasksExpanded(true);
    checklistDate = null;
    completedChecklistPage = 0;
    completedChecklist.open = false;
    timerView = 'week';
    const selected = dateFromKey(selectedDate);
    const now = new Date();
    setActivityPeriod(selected <= now ? selected : now);
    const back = $('habit-detail-page').querySelector('.back-link');
    back.dataset.page = origin;
    back.innerHTML = t.html`${icon('arrow-left')}<span>Назад</span>`;
    back.setAttribute('aria-label', origin === 'archive' ? t('Назад в архив') : t('Назад к привычкам'));
    calendarState.detail.anchor = dateFromKey(selectedDate);
    window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habit-detail' }));
  }
  window.letsTodoOpenHabitDetail = navigateDetail;
  function setHabitBreak(entry, current, today, tomorrow) {
    if (!current) entry.breaks = [...(entry.breaks || []), { from: today, until: tomorrow, kind: 'skip' }];
    else entry.breaks = entry.breaks.flatMap(period => period !== current ? [period] : period.from < today ? [{ ...period, until: today }] : []);
    saveDefinitions(); renderAll(); notifyChange();
  }
  function habitMenuActions(entry, { fromList = false, origin = 'tasks', focusTarget = () => $('habit-detail-menu-toggle') } = {}) {
    const open = () => {
      if (origin === 'tasks') selectedDate = taskDate;
      navigateDetail(entry.id, origin);
      $('habit-detail-page').querySelector('.record-back')?.focus({ preventScroll: true });
    };
    const restore = () => focusTarget()?.focus({ preventScroll: true });
    const actions = [];
    if (fromList) actions.push({ label: entry.type === 'habit' ? t('Открыть привычку') : t('Открыть запись'), icon: 'arrow-up-right', run: open });
    if (fromList && entry.type === 'timer' && !entry.archivedAt) {
      const active = timerActive(entry.id);
      actions.push({ label: active ? t('Остановить таймер') : t('Запустить таймер'), icon: active ? 'square' : 'play', run() { toggleTimer(entry.id); restore(); } });
    }
    actions.push({ id: 'edit-habit-entry', label: t('Изменить'), icon: 'pencil', run() { if (fromList) open(); openEditor(entry); } });
    if (!fromList && !entry.private && !entry.archivedAt) {
      actions.push({
        id: 'habit-entry-access', label: t('Доступ'), icon: 'lock-keyhole-open',
        run() { openHabitProperty(entry, detailMenuToggle, 'access'); },
      });
    }
    if (['habit', 'timer'].includes(entry.type) && !entry.archivedAt) {
      const today = localDateKey(new Date());
      const tomorrow = habitSchedule.dateKey(habitSchedule.dayNumber(today) + 1);
      const current = habitSchedule.breakOn(entry, today);
      actions.push({
        id: current ? 'resume-habit' : 'skip-habit-today',
        label: !current ? t('Пропустить сегодня') : current.kind === 'skip' ? t('Отменить пропуск') : t('Возобновить'),
        icon: !current ? 'skip-forward' : current.kind === 'skip' ? 'rotate-ccw' : 'play',
        run() { setHabitBreak(entry, current, today, tomorrow); restore(); },
      });
    }
    if (!fromList && entry.type === 'habit' && !entry.archivedAt) {
      actions.push({ id: 'add-habit-subtask', label: t('Добавить подзадачу'), icon: 'plus', run() {
        addingFirstHabitSubtask = true;
        setHabitSubtasksExpanded(true);
        renderHabitChecklist(entry);
        checklistForm.elements.title.focus();
      } });
    }
    actions.push({
      id: 'archive-habit-entry', label: entry.archivedAt ? t('Вернуть из архива') : t('В архив'),
      icon: entry.archivedAt ? 'archive-restore' : 'archive',
      run() {
        if (!entry.archivedAt && entry.type === 'timer' && timerActive(entry.id)) { stopActive(); saveSessions(); }
        entry.archivedAt = entry.archivedAt ? null : Date.now();
        saveDefinitions(); renderAll(); notifyChange();
        if (fromList) restore();
        else window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: entry.archivedAt ? 'archive' : 'habits' }));
      },
    }, {
      id: 'delete-habit-entry', label: fromList ? t('Удалить…') : t('Удалить'), icon: 'trash-2', danger: true,
      run() {
        window.letsTodoConfirmDestructiveAction({
          title: entry.type === 'habit' ? t('Удалить привычку?') : t('Удалить запись?'),
          description: t`Запись «${entry.name}» и вся её история будут удалены.`,
          returnFocus: focusTarget,
          onConfirm() { deleteEntry(entry.id); if (fromList) restore(); },
        });
      },
    });
    return actions;
  }
  window.letsTodoHabitContext = {
    actions(id, origin, focusTarget) {
      const entry = findEntry(id);
      if (!entry || entry.archiveClearedAt || (entry.private && !privateUnlocked)) return [];
      return habitMenuActions(entry, { fromList: true, origin, focusTarget });
    },
  };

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
      if (!button) return;
      const date = dateFromKey(button.dataset.calendarDate);
      const offset = window.letsTodoTaskProperties.calendarDayOffset(date, event.key, calendarState[name].month);
      if (offset === undefined) return;
      event.preventDefault();
      date.setDate(date.getDate() + offset);
      selectedDate = localDateKey(date); calendarState[name].anchor = date; renderAll();
      calendar.querySelector(`[data-calendar-date="${selectedDate}"]`)?.focus({ preventScroll: true });
    });
  });
  function listClick(event) {
    const row = event.target.closest('[data-entry-id]'); if (!row) return;
    if (event.target.closest('[data-subtask-id], a')) return;
    const state = event.target.closest('[data-state-level]');
    if (state) {
      const focused = state === document.activeElement;
      setState(row.dataset.entryId, state.dataset.stateLevel, row.dataset.entryDate);
      if (focused && !state.isConnected) $('today-habits-content').querySelector(`[data-entry-id="${CSS.escape(row.dataset.entryId)}"] [data-state-level]:not(:disabled)`)?.focus({ preventScroll: true });
      return;
    }
    const timerToggle = event.target.closest('[data-timer-toggle]');
    if (timerToggle) {
      const focused = document.activeElement === timerToggle;
      toggleTimer(row.dataset.entryId);
      if (focused && !timerToggle.isConnected) $('task-list').querySelector(`[data-entry-id="${CSS.escape(row.dataset.entryId)}"] [data-timer-toggle]`)?.focus({ preventScroll: true });
      return;
    }
    const change = event.target.closest('[data-count-change]');
    if (change) {
      const early = row.hasAttribute('data-upcoming-habit');
      const focused = early && document.activeElement === change;
      changeCount(row.dataset.entryId, Number(change.dataset.countChange), early ? localDateKey(new Date()) : row.hasAttribute('data-today-habit') ? taskDate : selectedDate, { early });
      if (focused && !change.isConnected) $('task-list').querySelector(`[data-entry-id="${CSS.escape(row.dataset.entryId)}"] [data-count-change="${change.dataset.countChange}"]:not(:disabled)`)?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest('[data-open-entry]') || !event.target.closest('button')) {
      const clickedName = event.target.closest('[data-open-entry]');
      if (event.detail > 0 && clickedName) {
        clickedName.classList.add('silent-focus-return');
        clickedName.addEventListener('blur', () => clickedName.classList.remove('silent-focus-return'), { once: true });
      }
      if (row.hasAttribute('data-today-habit') || row.hasAttribute('data-today-timer') || row.hasAttribute('data-upcoming-timer') || row.hasAttribute('data-upcoming-habit')) selectedDate = taskDate;
      navigateDetail(row.dataset.entryId);
    }
  }
  $('archive-list').addEventListener('click', event => { const row = event.target.closest('[data-entry-id]'); if (!row) return; const entry = archivedEntries().find(item => item.id === row.dataset.entryId); if (!entry) return; if (event.target.closest('[data-restore-entry]')) { entry.archivedAt = null; saveDefinitions(); renderAll(); notifyChange(); return; } if (event.target.closest('[data-open-entry]')) navigateDetail(entry.id, 'archive'); });
  $('today-habits-content').addEventListener('click', listClick);
  $('task-list').addEventListener('click', event => { if (event.target.closest('[data-upcoming-timer], [data-upcoming-habit]')) listClick(event); });
  $('today-habits-toggle').addEventListener('click', event => { const collapsed = document.querySelector('.today-habits').classList.toggle('collapsed'); event.currentTarget.setAttribute('aria-expanded', String(!collapsed)); });
  window.addEventListener('lets-todo:task-date-changed', event => { taskDate = event.detail; selectedDate = taskDate; renderToday(); });
  $('active-timer-toggle').addEventListener('click', () => { const id = $('active-timer-indicator').dataset.timerId; if (id) toggleTimer(id); });
  $('active-timer-open').addEventListener('click', () => { const id = $('active-timer-indicator').dataset.timerId; if (id) navigateDetail(id); });

  const modal = $('habit-editor-modal');
  const editorContent = $('habit-editor-content');
  function entryTypeName(type) { return ({ habit: t('Отметка'), event: t('Событие'), timer: t('Таймер'), scale: t('Состояние') })[type] || t('Запись'); }
  function entryTypeBadge(type, id = '') {
    const name = entryTypeName(type);
    return t.html`<span ${id ? `id="${id}"` : ''} class="task-detail-chip has-value habit-type-badge record-property-static" aria-label="Тип записи: ${name}" title="Тип записи закреплён после создания.">${icon(entryTypeIcons[type])}<span>${name}</span></span>`;
  }
  document.addEventListener('click', event => {
    const type = event.target.closest('[data-entry-type-info]')?.dataset.entryTypeInfo;
    if (!type) return;
    const description = {
      habit: t('Привычка учитывает выполнения.'),
      timer: t('Таймер учитывает время.'),
      event: t('Событие сохраняет отдельные отметки.'),
      scale: t('Состояние можно отмечать один раз в день.'),
    }[type];
    if (description) subtasks.announce(t`${description} Тип записи закреплён после создания.`);
  });
  function setEntryGoal(entry, mode, amount) {
    entry.goalMode = mode;
    entry.goal = mode === 'single' ? 1 : Math.min(99, Math.max(1, Math.floor(Number(amount) || 1)));
  }
  function setEntrySchedule(entry, mode, days, target, time, anchorDate) {
    if (entry.type === 'timer' && !['daily', 'days'].includes(mode)) mode = 'daily';
    const date = localDateKey(new Date());
    const previous = habitSchedule.scheduleOn(entry, date);
    const next = { mode };
    if (mode === 'days') next.days = days;
    if (mode === 'weekly') next.target = Number(target);
    if (['once', 'monthly', 'yearly'].includes(mode) || (entry.type === 'event' && mode !== 'none')) next.date = anchorDate ?? previous.date ?? date;
    if (mode !== previous.mode || next.target !== previous.target || next.date !== previous.date || String(next.days) !== String(previous.days)) {
      entry.scheduleHistory = [...(entry.scheduleHistory || []).filter(schedule => schedule.from !== date), { ...next, from: date }];
    }
    entry.habitTime = time;
  }
  function scheduleLabel(schedule) {
    if (schedule.mode === 'none' || schedule.mode === 'once') return t('Без повтора');
    if (schedule.mode === 'monthly') return t`Каждый месяц, ${Number(schedule.date?.slice(8) || 1)}-го`;
    if (schedule.mode === 'yearly') return t`Каждый год, ${dayMonthFormat.format(dateFromKey(schedule.date))}`;
    if (schedule.mode === 'weekly') return t`${schedule.target} в неделю`;
    if (schedule.mode === 'days') return String(schedule.days) === '0,1,2,3,4' ? t('По будням') : t('По дням недели');
    return t('Каждый день');
  }
  function schedulePresets(type) {
    if (type === 'timer') return [['daily', t('Каждый день'), 'repeat'], ['weekdays', t('По будням'), 'calendar'], ['days', t('Выбрать дни'), 'calendar']];
    return [['once', t('Без повтора'), 'minus'], ['daily', t('Каждый день'), 'repeat'], ['weekdays', t('По будням'), 'calendar'], ...(type === 'habit' ? [['weekly', t('Несколько раз в неделю'), 'repeat']] : []), ['monthly', t('Каждый месяц'), 'calendar'], ['yearly', t('Каждый год'), 'calendar']];
  }
  function goalModeChoices() { return [['single', t('Одно выполнение'), 'check'], ['count', t('Количество в день'), 'hash']]; }
  function schedulePresetMarkup(type, attribute) {
    return `<div class="habit-schedule-presets" role="group" aria-label="${t('Когда выполнять')}">${schedulePresets(type).map(([value, label, symbol]) => `<button type="button" class="task-property-option" ${attribute}="${value}" aria-pressed="false">${icon(symbol)}<span>${label}</span><span class="habit-schedule-check" hidden>${icon('check')}</span></button>`).join('')}</div>`;
  }
  function calendarScheduleDate(mode, day, month, date) {
    const calendarMonth = mode === 'yearly' ? Math.min(12, Math.max(1, Number(month) || 1)) : 1;
    const calendarDay = Math.min(new Date(2024, calendarMonth, 0).getDate(), Math.max(1, Number(day) || 1));
    return ['monthly', 'yearly'].includes(mode) ? `2024-${String(calendarMonth).padStart(2, '0')}-${String(calendarDay).padStart(2, '0')}` : date;
  }
  function scheduleMonthOptions(date) {
    const selected = date ? Number(date.slice(5, 7)) : new Date().getMonth() + 1;
    const format = window.letsTodoUi.calendarFormat({ month: 'long' });
    return Array.from({ length: 12 }, (_, month) => `<option value="${month + 1}" ${month + 1 === selected ? 'selected' : ''}>${format.format(new Date(2024, month, 1))}</option>`).join('');
  }
  function setEntryIcon(entry, name) {
    if (name !== defaultEntryIcon && entryIconNames.has(name)) entry.icon = name;
    else delete entry.icon;
  }
  function persistEntryChanges(entry) {
    saveDefinitions();
    if (entry.private && !privateUnlocked) {
      detailId = null;
      window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'habits' }));
    }
    renderAll(); notifyChange();
  }
  function defaultLevels() { return [[t('Низкое'), '#89939d'], [t('Среднее'), '#ffd43b'], [t('Высокое'), '#35c78a']].map(([name, color]) => ({ id: uid(), name, color })); }
  function renderLevelEditor() {
    $('scale-level-list').innerHTML = editorLevels.map((level, index) => t.html`<div class="scale-level-row" data-level-id="${escape(level.id)}"><label class="scale-level-color"><span class="sr-only">Цвет уровня ${index + 1}</span><input type="color" data-level-color value="${escape(level.color)}" ${editorType !== 'scale' ? 'disabled' : ''}></label><label class="scale-level-name"><span class="sr-only">Название уровня ${index + 1}</span><input class="ui-input" data-level-name value="${escape(level.name)}" maxlength="40" required ${editorType !== 'scale' ? 'disabled' : ''}></label><div class="scale-level-actions"><button type="button" data-level-move="-1" aria-label="Переместить уровень ${index + 1} вверх" ${index === 0 ? 'disabled' : ''}>${icon('chevron-up')}</button><button type="button" data-level-move="1" aria-label="Переместить уровень ${index + 1} вниз" ${index === editorLevels.length - 1 ? 'disabled' : ''}>${icon('chevron-down')}</button><button type="button" data-level-remove aria-label="Удалить уровень ${index + 1}" ${editorLevels.length <= 2 ? 'disabled' : ''}>${icon('x')}</button></div></div>`).join('');
    $('scale-add-level').disabled = editorLevels.length >= 5;
    window.letsTodoPropertyRows.refresh(editorContent);
  }
  function refreshEditorAppearance() {
    modal.style.setProperty('--habit-theme-color', editorAppearance.color);
    const preview = editorContent.querySelector('.habit-icon-edit');
    const symbol = entrySymbol(editorAppearance);
    if (preview.innerHTML !== symbol) preview.innerHTML = symbol;
  }
  function editorScheduleMode() { return $('habit-schedule-mode')?.value || 'daily'; }
  function updateGoalFields() {
    const isHabit = editorType === 'habit';
    const counted = editorContent.querySelector('[name="habit-goal-mode"]:checked')?.value === 'count';
    $('habit-goal-mode-field').hidden = !isHabit;
    $('habit-goal-field').hidden = !isHabit || !counted;
    $('habit-goal').disabled = !isHabit || !counted;
    $('scale-editor').hidden = editorType !== 'scale';
    $('scale-editor').querySelectorAll('input').forEach(input => { input.disabled = editorType !== 'scale'; });
    $('habit-schedule-section').hidden = !isHabit && !['event', 'timer'].includes(editorType);
    editorContent.querySelector('.habit-editor-time').hidden = editorType === 'timer';
    const mode = $('habit-schedule-mode');
    for (const option of mode.options) option.disabled = option.value === 'weekly' ? !isHabit : editorType === 'timer' && !['daily', 'days'].includes(option.value);
    if (mode.selectedOptions[0]?.disabled) mode.value = editorType === 'timer' ? 'daily' : 'once';
    const rhythm = editorScheduleMode();
    $('habit-schedule-days').hidden = false;
    const selectedDays = [...editorContent.querySelectorAll('[name="habit-schedule-day"]:checked')].map(input => Number(input.value));
    const activePreset = rhythm === 'days' && selectedDays.join(',') === '0,1,2,3,4' ? 'weekdays' : rhythm;
    editorContent.querySelectorAll('[data-editor-schedule-preset]').forEach(button => {
      button.hidden = button.dataset.editorSchedulePreset === 'weekly' && !isHabit;
      const selected = button.dataset.editorSchedulePreset === activePreset;
      button.setAttribute('aria-pressed', String(selected));
      button.querySelector('.habit-schedule-check').hidden = !selected;
    });
    $('habit-schedule-week').hidden = rhythm !== 'weekly';
    const dated = rhythm === 'once';
    $('habit-schedule-date-field').hidden = !dated;
    $('habit-schedule-date').disabled = !dated;
    $('habit-schedule-date').required = dated && isHabit;
    const dayInput = editorContent.querySelector('[name="habit-schedule-day"]');
    dayInput.setCustomValidity(rhythm === 'days' && !selectedDays.length ? t('Выберите хотя бы один день.') : '');
    $('habit-schedule-calendar').hidden = !['monthly', 'yearly'].includes(rhythm);
    $('habit-schedule-month-field').hidden = rhythm !== 'yearly';
    $('habit-schedule-day-of-month').disabled = !['monthly', 'yearly'].includes(rhythm);
    $('habit-schedule-month').disabled = rhythm !== 'yearly';
    $('habit-schedule-day-of-month').max = rhythm === 'yearly' ? new Date(2024, Number($('habit-schedule-month').value), 0).getDate() : 31;
    $('habit-timer-goal-field').hidden = editorType !== 'timer';
    $('habit-widget-field').hidden = !(isHabit || editorType === 'timer') || $('habit-private').checked;
    $('habit-editor-details').hidden = false;
    window.letsTodoPropertyRows.refresh(editorContent);
  }
  function setEditorType(type) {
    if (!editingId && editorType !== type && ['event', 'habit', 'timer'].includes(type)) {
      $('habit-schedule-mode').value = type === 'event' ? 'once' : 'daily';
      $('habit-schedule-date').value = type === 'event' ? '' : localDateKey(new Date());
    }
    if (editorType !== type) editorContent.querySelector('#habit-schedule-fields .habit-schedule-presets').outerHTML = schedulePresetMarkup(type, 'data-editor-schedule-preset');
    editorType = type;
    editorContent.querySelectorAll('[data-entry-type]').forEach(button => { const selected = button.dataset.entryType === type; button.classList.toggle('active', selected); button.setAttribute('aria-pressed', String(selected)); button.querySelector('[data-type-check]').hidden = !selected; });
    updateGoalFields();
    const typeSymbol = $('habit-editor-type')?.closest('details')?.querySelector('summary > svg');
    if (typeSymbol) typeSymbol.outerHTML = icon(entryTypeIcons[type]);
  }
  function renderEditorForm(entry = null) {
    const type = entry?.type || editorType;
    const typeOptions = t.html`
      <fieldset id="habit-editor-type" class="ui-setting-row ui-setting-row--stacked habit-type-field">
        <legend id="habit-editor-type-label">Тип записи</legend>
        <div class="habit-entry-types" role="group" aria-labelledby="habit-editor-type-label">
          ${entryTypes.map(value => `<button class="menu-option task-property-option" type="button" data-entry-type="${value}">${icon(entryTypeIcons[value])}<span>${entryTypeName(value)}</span><span class="entry-type-check" data-type-check aria-hidden="true">${icon('check')}</span></button>`).join('')}
        </div>
      </fieldset>`;
    const goalMode = entry && !isSingleHabit(entry) && entry.type === 'habit' ? 'count' : 'single';
    const goalModes = goalModeChoices().map(([value, label, symbol]) => `<label class="task-property-option habit-goal-option"><input type="radio" name="habit-goal-mode" value="${value}" ${goalMode === value ? 'checked' : ''}>${icon(symbol)}<span>${label}</span><span class="habit-schedule-check">${icon('check')}</span></label>`).join('');
    const rhythm = habitSchedule.scheduleOn(entry || { type }, localDateKey(new Date()));
    const singleDate = ['monthly', 'yearly'].includes(rhythm.mode) ? localDateKey(new Date()) : rhythm.date || (type === 'event' ? '' : localDateKey(new Date()));
    const scheduleModes = [['once', t('Без повтора')], ['daily', t('Каждый день')], ['days', t('По дням недели')], ['weekly', t('Цель на неделю')], ['monthly', t('Каждый месяц')], ['yearly', t('Каждый год')]].map(([value, label]) => `<option value="${value}" ${(rhythm.mode === 'none' ? 'once' : rhythm.mode) === value ? 'selected' : ''}>${label}</option>`).join('');
    const weekdays = [t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Вс')].map((label, index) => `<label><input type="checkbox" name="habit-schedule-day" value="${index}" ${rhythm.mode === 'days' && rhythm.days?.includes(index) ? 'checked' : ''}><span>${label}</span></label>`).join('');
    editorContent.innerHTML = t.html`
      <form id="habit-editor-form" class="quick-add-sheet habit-editor-sheet record-panel" role="dialog" aria-modal="true" aria-labelledby="habit-editor-heading">
        <header class="record-header">
          <button class="dialog-close record-back" data-editor-close type="button" aria-label="Назад">${icon('arrow-left')}<span>Назад</span></button>
          <div class="habit-editor-heading">
            <h2 id="habit-editor-heading" class="visually-hidden">${entry ? t('Изменение записи') : t('Новая запись')}</h2>
            <div class="habit-record-title habit-editor-title">
              ${entryAppearanceControl(editorAppearance)}
              <input id="habit-name" class="habit-editor-name" maxlength="80" placeholder="Название" aria-label="Название" value="${escape(entry?.name || '')}" required>
            </div>
            <label id="habit-editor-details" class="task-description-field" for="habit-editor-description"><textarea id="habit-editor-description" rows="1" aria-label="Подпись записи" placeholder="Добавьте подпись…">${escape(entry?.description || '')}</textarea></label>
          </div>
        </header>
        <div class="habit-editor-fields record-properties">
          ${entry ? entryTypeBadge(entry.type) : typeOptions}
          <fieldset id="habit-goal-mode-field" class="ui-setting-row ui-setting-row--stacked habit-type-field">
            <legend id="habit-goal-mode-label">Дневная цель</legend>
            <div class="habit-schedule-presets habit-goal-options" role="radiogroup" aria-labelledby="habit-goal-mode-label">${goalModes}</div>
          </fieldset>
          <label id="habit-goal-field" class="ui-setting-row habit-form-field">
            <span>Количество в день</span>
            <input id="habit-goal" class="ui-input" type="number" min="1" max="99" step="1" value="${entry ? goalFor(entry) : 2}" required>
          </label>
          <div id="habit-schedule-section">
          <fieldset id="habit-schedule-fields" class="ui-setting-row ui-setting-row--stacked habit-type-field">
            <legend>Расписание</legend>
            <div class="habit-form-field">
              <span id="habit-schedule-mode-label" class="visually-hidden">Когда выполнять</span>
              <select id="habit-schedule-mode" name="habit-schedule-mode" class="task-property-select" aria-labelledby="habit-schedule-mode-label" hidden>${scheduleModes}</select>
              ${schedulePresetMarkup(type, 'data-editor-schedule-preset')}
            </div>
            <fieldset id="habit-schedule-days" class="habit-property-fieldset habit-schedule-weekdays"><legend>По дням недели</legend><div class="habit-schedule-day-options">${weekdays}</div></fieldset>
          </fieldset>
            <label id="habit-schedule-date-field" class="ui-setting-row habit-form-field"><span>Дата</span><input id="habit-schedule-date" class="ui-input" type="date" min="0001-01-01" max="9999-12-31" value="${escape(singleDate)}"></label>
            <div id="habit-schedule-calendar" class="schedule-calendar-fields"><label>Число<input id="habit-schedule-day-of-month" class="ui-input" type="number" min="1" max="31" value="${Number(rhythm.date?.slice(8) || new Date().getDate())}" required></label><label id="habit-schedule-month-field">Месяц<select id="habit-schedule-month" class="ui-input">${scheduleMonthOptions(rhythm.date)}</select></label></div>
            <label id="habit-schedule-week" class="ui-setting-row habit-form-field"><span>Раз в неделю</span><select id="habit-schedule-target" class="ui-input">${[1, 2, 3, 4, 5, 6, 7].map(value => `<option value="${value}" ${value === (rhythm.target || 3) ? 'selected' : ''}>${value}</option>`).join('')}</select></label>
            <div class="ui-setting-row settings-time-row habit-editor-time">
              <span><strong id="habit-time-label">Время в списке</strong><small id="habit-time-description">Определяет порядок в списке. Без напоминания.</small></span>
              <div class="habit-time-controls">
                <input id="habit-schedule-time" class="task-property-input" type="time" aria-labelledby="habit-time-label" aria-describedby="habit-time-description" value="${escape(entry?.habitTime || '')}">
                <button class="text-link" type="button" data-clear-habit-time aria-label="Удалить время" title="Удалить время" ${entry?.habitTime ? '' : 'hidden'}>${icon('x')}</button>
              </div>
            </div>
          </div>
          <label id="habit-timer-goal-field" class="ui-setting-row habit-form-field"><span>Дневная цель, мин</span><input id="habit-timer-goal" class="ui-input" type="number" min="1" max="720" step="1" value="${escape(entry?.goalMinutes || '')}" placeholder="Без цели"></label>
          <div class="habit-editor-options">
          <label id="habit-widget-field" class="ui-setting-row settings-toggle-row"><span>Показывать в виджете Android</span><input id="habit-widget" type="checkbox" role="switch" ${entry?.showInHabitWidget ? 'checked' : ''}><i aria-hidden="true"></i></label>
          <label class="ui-setting-row settings-toggle-row">
            <span><strong id="habit-private-label">Личная запись</strong><small id="habit-private-description">Скрыть из общего списка и календаря</small></span>
            <input id="habit-private" type="checkbox" role="switch" aria-labelledby="habit-private-label" aria-describedby="habit-private-description" ${entry?.private || (!entry && privateUnlocked) ? 'checked' : ''}>
            <i aria-hidden="true"></i>
          </label>
          </div>
        </div>
        <footer><button class="ui-button ui-button--primary habit-editor-save" type="submit">${icon('check')}<span>Сохранить</span></button></footer>
      </form>`;
    $('habit-goal-mode-field').insertAdjacentHTML('beforebegin', t.markup('<fieldset id="scale-editor" class="ui-setting-row ui-setting-row--stacked habit-type-field scale-editor"><legend>Шкала состояний</legend><p class="muted">От 2 до 5 уровней. Одна отметка в день — её можно изменить или очистить.</p><div id="scale-level-list"></div><button id="scale-add-level" class="ui-button ui-button--secondary" type="button">Добавить уровень</button><p class="muted">Изменения шкалы применяются к новым отметкам. История сохраняет названия и цвета.</p></fieldset>'));
    renderLevelEditor(); refreshEditorAppearance(); setEditorType(type);
    const rows = window.letsTodoPropertyRows;
    if ($('habit-editor-type')) rows.inline($('habit-editor-type'), { label: t('Тип записи'), symbol: entryTypeIcons[editorType], dropdown: true, value: () => entryTypeName(editorType) });
    else rows.decorate(editorContent.querySelector('.habit-type-badge'), t('Тип записи'));
    rows.inline($('habit-goal-mode-field'), { label: t('Дневная цель'), symbol: 'flag', extra: [$('habit-goal-field')], value: () => editorContent.querySelector('[name="habit-goal-mode"]:checked')?.value === 'count' ? t`${$('habit-goal').value || 2} в день` : t('1 раз в день') });
    rows.inline($('habit-schedule-fields'), { label: t('Расписание'), symbol: 'calendar', extra: [$('habit-schedule-week'), $('habit-schedule-date-field'), $('habit-schedule-calendar')], value: () => scheduleLabel({ mode: editorScheduleMode(), days: [...editorContent.querySelectorAll('[name="habit-schedule-day"]:checked')].map(input => Number(input.value)), target: $('habit-schedule-target').value, date: calendarScheduleDate(editorScheduleMode(), $('habit-schedule-day-of-month').value, $('habit-schedule-month').value, $('habit-schedule-date').value || localDateKey(new Date())) }) });
    for (const field of [$('habit-schedule-fields'), $('habit-goal-mode-field')]) {
      const propertyEditor = field.closest('.record-property-editor');
      propertyEditor.classList.add('composer-token-menu', 'property-surface');
      const done = propertyEditor.querySelector('[data-property-done]');
      done.classList.add('menu-option');
      done.innerHTML = `${icon('check')}<span>${t('Готово')}</span>`;
    }
    updateGoalFields();
    editorContent.querySelector('.habit-editor-fields').after($('scale-editor'), $('habit-timer-goal-field'));
    const timeLabel = $('habit-time-label').parentElement;
    timeLabel.insertAdjacentHTML('beforebegin', icon('clock'));
    editorContent.querySelector('.habit-editor-time').classList.add('record-property-row', 'record-property-native');
    for (const [selector, symbol] of [['#habit-widget-field', 'smartphone'], ['.habit-editor-options > label:last-child', 'lock-keyhole']]) {
      const row = editorContent.querySelector(selector);
      row.classList.add('record-property-switch');
      row.insertAdjacentHTML('afterbegin', icon(symbol));
    }
    rows.refresh(editorContent);
    const nameInput = $('habit-name');
    if (entry) subtasks.watchEdit(nameInput);
    setTimeout(() => {
      if (!modal.classList.contains('is-open') || modal.classList.contains('creation-kind-embedded') || !nameInput.isConnected) return;
      nameInput.focus({ preventScroll: true });
    }, 40);
  }
  let creationOrigin = null;
  function openEditor(entry = null, origin = null) {
    creationOrigin = origin;
    $('habit-detail-menu').hidePopover();
    document.querySelector('.today-habits').classList.remove('collapsed');
    $('today-habits-toggle').setAttribute('aria-expanded', 'true');
    editingId = entry?.id || null;
    editorAppearance = { color: entry?.color || defaultEntryColor, icon: entryIconName(entry) };
    editorType = entry?.type || 'habit';
    editorLevels = entry?.type === 'scale' ? entry.levels.map(level => ({ ...level })) : defaultLevels();
    modal.classList.add('is-open'); modal.setAttribute('aria-hidden', 'false');
    if (!origin) {
      window.letsTodoNavigation.revealScreen(modal);
      modal.scrollTop = 0;
    }
    renderEditorForm(entry);
    if (origin && !entry) {
      const header = editorContent.querySelector('.record-header');
      header.append(header.querySelector('.habit-icon-edit'));
      $('habit-name').value = origin.name;
      $('habit-editor-description').value = origin.description;
      editorContent.querySelector('.habit-editor-fields').prepend(window.letsTodoPropertyRows.creationType('habit', () => closeEditor({ switched: true })));
      editorContent.querySelector('.habit-editor-save span').textContent = t('Создать привычку');
      editorContent.querySelector('.creation-kind summary')?.focus({ preventScroll: true });
    }
    window.dispatchEvent(new Event('lets-todo:chrome-changed'));
  }
  function closeEditor({ saved = false, switched = false } = {}) {
    const origin = creationOrigin;
    const wasOpen = modal.classList.contains('is-open');
    creationOrigin = null;
    const name = $('habit-name')?.value || '';
    const description = $('habit-editor-description')?.value || '';
    window.letsTodoPropertyRows.closeWithin(modal);
    if (modal.contains(propertyAnchor)) closeHabitProperty(false);
    const wasEditing = Boolean(editingId);
    modal.classList.remove('is-open', 'screen-entering'); modal.setAttribute('aria-hidden', 'true'); editingId = null;
    window.dispatchEvent(new Event('lets-todo:chrome-changed'));
    if (origin && wasOpen) window.dispatchEvent(new CustomEvent('lets-todo:habit-creation-closed', { detail: { saved, switched, name, description, originalName: origin.name } }));
    if (wasEditing && !$('habit-detail-page').hidden) $('habit-detail-menu-toggle').focus({ preventScroll: true });
  }
  const privacyModal = $('privacy-modal');
  const privacyContent = $('privacy-modal-content');
  let privacyMode = 'open';
  let backupAuthorization = null;
  window.letsTodoPrivateEntries.authorizeBackup = async () => {
    if (backupAuthorization) return false;
    try {
      const status = await window.letsTodo?.privacy?.get?.();
      const deviceProtection = window.letsTodo?.deviceProtection;
      const protectedByPhone = (await deviceProtection?.get())?.private;
      const protectedByPin = status?.hasPin && status.enabled !== false;
      if (protectedByPhone) { const result = await deviceProtection.authenticate('private'); if (result?.ok) return true; if (!protectedByPin) return false; }
      if (!protectedByPin) return true;
      return await new Promise(resolve => { backupAuthorization = resolve; window.dispatchEvent(new CustomEvent('lets-todo:privacy-configure', { detail: 'backup' })); });
    } catch (_) { return false; }
  };
  const closePrivacyModal = () => { const wasOpen = privacyModal.classList.contains('is-open'); privacyModal.classList.remove('is-open'); privacyModal.setAttribute('aria-hidden', 'true'); if (hiddenUnlockPending && !privateUnlocked) { hiddenUnlockPending = false; showHiddenInToday = false; renderToday(); } if (wasOpen) { if (backupAuthorization && privacyMode === 'backup') { const complete = backupAuthorization; backupAuthorization = null; complete(false); } window.dispatchEvent(new CustomEvent('lets-todo:privacy-closed')); } };
  function openPrivacyModal(mode) {
    privacyMode = mode; const labels = { backup: [t('Защита резервной копии'), t('Подтвердите PIN для доступа к резервным копиям.'), t('Подтвердить')], open: [t('Личные записи'), t('Введите PIN для просмотра личных записей.'), t('Открыть')], setup: [t('Установить PIN'), t('PIN состоит из 4–6 цифр.'), t('Сохранить')], change: [t('Изменить PIN'), t('Сначала подтвердите текущий PIN, затем введите новый.'), t('Сохранить')], disable: [t('Отключить защиту'), t('Подтвердите текущий PIN. Личные записи останутся личными.'), t('Отключить')], enable: [t('Включить защиту'), t('Подтвердите текущий PIN.'), t('Включить')] };
    const [title, text, submit] = labels[mode]; const current = mode === 'change' || mode === 'disable' || mode === 'enable'; const confirmation = mode === 'setup' || mode === 'change';
    privacyContent.innerHTML = t.html`<form id="privacy-form" class="quick-add-sheet habit-editor-sheet"><header><div><p class="eyebrow">ПРИВАТНОСТЬ</p><h2>${title}</h2></div><button class="dialog-close" data-privacy-close type="button" aria-label="Закрыть">${icon('x')}</button></header><div class="habit-editor-fields"><p class="muted">${text}</p>${current ? t.markup('<label class="ui-setting-row habit-form-field"><span>Текущий PIN</span><input id="privacy-current-pin" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required></label>') : ''}${mode !== 'disable' ? `<label class="ui-setting-row habit-form-field"><span>${confirmation ? t('Новый PIN') : 'PIN'}</span><input id="privacy-pin" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required></label>` : ''}${confirmation ? t.markup('<label class="ui-setting-row habit-form-field"><span>Повторите PIN</span><input id="privacy-pin-confirm" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required></label>') : ''}<p id="privacy-error" class="privacy-error"></p></div><footer><button class="ui-button ui-button--primary" type="submit">${submit}</button></footer></form>`;
    if (mode === 'change') privacyContent.innerHTML = t.html`<form id="privacy-form" class="quick-add-sheet habit-editor-sheet privacy-change-card privacy-compact-card" role="dialog" aria-modal="true" aria-labelledby="privacy-change-heading" autocomplete="off"><header><h2 id="privacy-change-heading">${title}</h2><button class="dialog-close" data-privacy-close type="button" aria-label="Закрыть">${icon('x')}</button></header><p class="muted">Подтвердите текущий PIN. Новый должен содержать 4–6 цифр.</p><div class="privacy-compact-fields"><label class="privacy-compact-field"><span>Текущий PIN</span><input id="privacy-current-pin" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required aria-describedby="privacy-current-error"></label><p class="privacy-error" id="privacy-current-error" role="alert"></p><label class="privacy-compact-field"><span>Новый PIN</span><input id="privacy-pin" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required></label><label class="privacy-compact-field"><span>Повторите PIN</span><input id="privacy-pin-confirm" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required aria-describedby="privacy-error"></label><p id="privacy-error" class="privacy-error" role="alert"></p></div><footer><button class="ui-button ui-button--secondary" type="button" data-privacy-close>Отмена</button><button class="ui-button ui-button--primary" type="submit">${submit}</button></footer></form>`;
    if (mode === 'open' || mode === 'backup') privacyContent.innerHTML = t.html`<form id="privacy-form" class="quick-add-sheet habit-editor-sheet privacy-compact-card" role="dialog" aria-modal="true" aria-labelledby="privacy-open-heading" autocomplete="off"><header><h2 id="privacy-open-heading">${title}</h2><button class="dialog-close" data-privacy-close type="button" aria-label="Закрыть">${icon('x')}</button></header><p class="muted">${text}</p><div class="privacy-compact-fields"><label class="privacy-compact-field"><span>PIN</span><input id="privacy-pin" class="ui-input" inputmode="numeric" pattern="[0-9]*" type="password" maxlength="6" required aria-describedby="privacy-error"></label><p id="privacy-error" class="privacy-error" role="alert"></p></div><footer><button class="ui-button ui-button--primary" type="submit">${submit}</button></footer></form>`;
    if (mode === 'enable') $('privacy-pin')?.closest('label')?.remove();
    window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: privacyModal }));
    privacyModal.classList.add('is-open'); privacyModal.setAttribute('aria-hidden', 'false'); setTimeout(() => ($('privacy-current-pin') || $('privacy-pin'))?.focus(), 30);
  }
  async function verifyCurrent() { const result = await window.letsTodo?.privacy?.verify?.($('privacy-current-pin')?.value || $('privacy-pin').value); if (result?.ok) return true; window.letsTodo?.haptics?.feedback('error'); ($('privacy-current-error') || $('privacy-error')).textContent = result?.retryAfter ? t`Слишком много попыток. Повторите через ${result.retryAfter} с.` : t`Неверный PIN${result?.attemptsLeft ? t`. Осталось попыток: ${result.attemptsLeft}` : ''}`; return false; }
  privacyModal.addEventListener('click', event => { if (event.target === privacyModal || event.target.closest('[data-privacy-close]')) closePrivacyModal(); });
  privacyModal.addEventListener('submit', async event => {
    if (event.target.id !== 'privacy-form') return; event.preventDefault(); const pin = $('privacy-pin')?.value || '';
    if (privacyMode === 'change') { $('privacy-current-error').textContent = ''; $('privacy-error').textContent = ''; }
    if (privacyMode === 'backup') { if (await verifyCurrent() && backupAuthorization && privacyMode === 'backup') { const complete = backupAuthorization; backupAuthorization = null; closePrivacyModal(); complete(true); } return; }
    if (privacyMode === 'open') { if (await verifyCurrent()) { window.letsTodo?.haptics?.feedback('success'); privateUnlocked = true; hiddenUnlockPending = false; closePrivacyModal(); renderAll(); } return; }
    if ((privacyMode === 'change' || privacyMode === 'disable' || privacyMode === 'enable') && !(await verifyCurrent())) return;
    if (privacyMode === 'disable' || privacyMode === 'enable') { await window.letsTodo?.privacy?.setEnabled?.(privacyMode === 'enable'); window.letsTodo?.haptics?.feedback('success'); closePrivacyModal(); window.dispatchEvent(new CustomEvent('lets-todo:privacy-status-changed')); return; }
    if (!/^\d{4,6}$/.test(pin) || pin !== $('privacy-pin-confirm').value) { window.letsTodo?.haptics?.feedback('error'); $('privacy-error').textContent = t('Введите одинаковый PIN из 4–6 цифр.'); return; }
    const result = await window.letsTodo?.privacy?.setPin?.(pin); if (!result?.ok) { window.letsTodo?.haptics?.feedback('error'); $('privacy-error').textContent = result?.error || t('Не удалось сохранить PIN.'); return; }
    window.letsTodo?.haptics?.feedback('success');
    closePrivacyModal(); privateUnlocked = true; renderAll(); window.dispatchEvent(new CustomEvent('lets-todo:privacy-status-changed'));
  });
  const showPrivateEntries = async () => {
    if (hiddenUnlockPending || canShowPrivateEntries()) return;
    privateUnlocked = false;
    showHiddenInToday = true;
    hiddenUnlockPending = true;
    try {
      const status = await window.letsTodo?.privacy?.get?.();
      const deviceProtection = window.letsTodo?.deviceProtection;
      const protectedByPhone = (await deviceProtection?.get())?.private;
      if (!hiddenUnlockPending || !showHiddenInToday) return;
      const protectedByPin = status?.hasPin && status.enabled !== false;
      if (protectedByPhone) {
        const result = await deviceProtection.authenticate('private');
        if (!hiddenUnlockPending || !showHiddenInToday) return;
        if (!result.ok && !protectedByPin) { hidePrivateEntries(); return; }
        if (result.ok) {
          privateUnlocked = true;
          hiddenUnlockPending = false;
          renderAll();
          return;
        }
      }
      if (protectedByPin) {
        openPrivacyModal('open');
        return;
      }
      privateUnlocked = true;
    } catch {
      showHiddenInToday = false;
    }
    hiddenUnlockPending = false;
    renderAll();
  };
  function hidePrivateEntries() {
    privateUnlocked = false; showHiddenInToday = false; hiddenUnlockPending = false; detailId = null;
    renderAll();
  }
  $('open-private-entries').addEventListener('click', showPrivateEntries);
  $('close-private-entries').addEventListener('click', () => {
    if (canShowPrivateEntries()) hidePrivateEntries();
  });
  $('task-private-indicator').addEventListener('click', () => {
    hidePrivateEntries();
    $('task-filter-button').focus({ preventScroll: true });
  });
  window.addEventListener('lets-todo:privacy-lock', () => { if (!privateUnlocked && !showHiddenInToday) return; privateUnlocked = false; showHiddenInToday = false; hiddenUnlockPending = false; detailId = null; closeEditor(); closePrivacyModal(); renderAll(); });
  window.addEventListener('lets-todo:privacy-configure', event => event.detail === 'enter' ? showPrivateEntries() : openPrivacyModal(event.detail));
  $('add-habit-entry').addEventListener('click', () => openEditor());
  window.addEventListener('lets-todo:open-habit-creation', event => openEditor(null, event.detail));
  modal.addEventListener('click', event => {
    const preset = event.target.closest('[data-editor-schedule-preset]')?.dataset.editorSchedulePreset;
    if (preset) {
      $('habit-schedule-mode').value = preset === 'weekdays' ? 'days' : preset;
      if (preset !== 'days') editorContent.querySelectorAll('[name="habit-schedule-day"]').forEach(input => { input.checked = preset === 'weekdays' && Number(input.value) < 5; });
      updateGoalFields();
      return;
    }
    if (event.target.closest('[data-clear-habit-time]')) {
      $('habit-schedule-time').value = '';
      $('habit-schedule-time').dispatchEvent(new Event('input', { bubbles: true }));
      $('habit-schedule-time').focus();
      return;
    }
    if (event.target === modal || event.target.closest('[data-editor-close]')) {
      if (creationOrigin) closeEditor();
      else window.letsTodoNavigation.transitionBack(closeEditor, event.isTrusted);
      return;
    }
    const type = event.target.closest('[data-entry-type]'); if (type && !type.disabled) { setEditorType(type.dataset.entryType); return; }
    const appearance = event.target.closest('[data-edit-habit-part="icon"]');
    if (appearance) { openHabitProperty(editorAppearance, appearance); return; }
    if (event.target.closest('#scale-add-level') && editorLevels.length < 5) {
      editorLevels.push({ id: uid(), name: t`Уровень ${editorLevels.length + 1}`, color: colors[editorLevels.length % colors.length][0] });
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
    if (event.target.id === 'habit-schedule-time') {
      editorContent.querySelector('[data-clear-habit-time]').hidden = !event.target.value;
      return;
    }
    const row = event.target.closest('[data-level-id]'); if (!row) return;
    const level = editorLevels.find(item => item.id === row.dataset.levelId); if (!level) return;
    if (event.target.matches('[data-level-name]')) { level.name = event.target.value; event.target.setCustomValidity(level.name.trim() ? '' : t('Введите название уровня.')); }
    if (event.target.matches('[data-level-color]')) level.color = event.target.value;
  });
  modal.addEventListener('change', event => {
    if (['habit-goal-mode', 'habit-schedule-mode'].includes(event.target.name) || ['habit-private', 'habit-schedule-month'].includes(event.target.id)) updateGoalFields();
    if (event.target.name === 'habit-schedule-day') {
      $('habit-schedule-mode').value = 'days';
      const days = [...editorContent.querySelectorAll('[name="habit-schedule-day"]')];
      if (!days.some(input => input.checked)) event.target.checked = true;
      updateGoalFields();
    }
  });
  modal.addEventListener('submit', event => {
    if (event.target.id !== 'habit-editor-form') return;
    event.preventDefault(); const name = $('habit-name').value.trim(); if (!name) return;
    if (editorType === 'scale') {
      // Read fields again to include autofill and programmatic form updates.
      editorContent.querySelectorAll('[data-level-id]').forEach(row => {
        const level = editorLevels.find(item => item.id === row.dataset.levelId);
        level.name = row.querySelector('[data-level-name]').value.trim(); level.color = row.querySelector('[data-level-color]').value;
        row.querySelector('[data-level-name]').setCustomValidity(level.name ? '' : t('Введите название уровня.'));
      });
      if (editorLevels.length < 2 || editorLevels.length > 5 || !$('habit-editor-form').reportValidity()) return;
    }
    const existing = findEntry(editingId);
    if (editingId && !existing) { closeEditor(); return; }
    const entry = existing || { id: uid(), type: editorType, createdAt: localDateKey(new Date()) };
    entry.name = name; entry.color = editorAppearance.color; entry.private = $('habit-private').checked;
    entry.description = $('habit-editor-description').value;
    setEntryIcon(entry, editorAppearance.icon);
    if (entry.type === 'habit') {
      setEntryGoal(entry, editorContent.querySelector('[name="habit-goal-mode"]:checked').value, $('habit-goal').value);
      entry.showInHabitWidget = !entry.private && $('habit-widget').checked;
    }
    if (['habit', 'event', 'timer'].includes(entry.type)) {
      const days = [...editorContent.querySelectorAll('[name="habit-schedule-day"]:checked')].map(input => Number(input.value));
      const mode = editorScheduleMode() === 'once' && !$('habit-schedule-date').value ? 'none' : editorScheduleMode();
      setEntrySchedule(entry, mode, days, $('habit-schedule-target').value, $('habit-schedule-time').value, calendarScheduleDate(mode, $('habit-schedule-day-of-month').value, $('habit-schedule-month').value, $('habit-schedule-date').value) || undefined);
    }
    if (entry.type === 'timer') { entry.goalMinutes = Number($('habit-timer-goal').value) || 0; entry.showInHabitWidget = !entry.private && $('habit-widget').checked; }
    if (entry.type === 'scale') entry.levels = editorLevels.map(level => ({ ...level }));
    if (!existing) (entry.type === 'habit' ? habits : entry.type === 'timer' ? timers : events).push(entry);
    closeEditor({ saved: true }); persistEntryChanges(entry);
  });
  const checklistSection = $('habit-detail-checklist');
  const checklistDescription = $('habit-detail-description');
  const checklistList = $('habit-subtask-list');
  const checklistForm = $('habit-subtask-form');
  const checklistToggle = $('habit-subtasks-toggle');
  const checklistBody = $('habit-subtasks-body');
  const completedChecklist = $('habit-subtasks-completed');
  const completedChecklistCount = $('habit-subtasks-completed-count');
  const completedChecklistList = $('habit-subtasks-completed-list');
  const completedChecklistPagination = $('habit-subtasks-pagination');
  const olderChecklistPage = $('habit-subtasks-older');
  const newerChecklistPage = $('habit-subtasks-newer');
  const deferredChecklistCompletions = new Set();
  const completedChecklistPageSize = 10;
  let checklistDate = null;
  let addingFirstHabitSubtask = false;
  let completedChecklistPage = 0;
  const habitChecklist = subtasks.composer(checklistSection, ({ id, title }) => {
    const entry = findEntry(detailId);
    if (!entry || !hasChecklist(entry.type) || entry.archivedAt) return;
    entry.subtasks = [...entrySubtasks(entry), { id, title }];
    saveDefinitions();
    const checksDisabled = selectedDate > localDateKey(new Date());
    checklistList.insertAdjacentHTML('beforeend', subtasks.row({ id, title }, { checksDisabled }));
    habitChecklist.setProgress(checklistItems(entry), true);
    updateSubtaskStatistic(entry);
    if (entry.type === 'timer') updateTimerWeekSubtasks(entry);
    renderToday();
    notifyChange();
  });
  function setHabitSubtasksExpanded(expanded) {
    checklistToggle.setAttribute('aria-expanded', String(expanded));
    checklistBody.hidden = !expanded;
  }
  checklistToggle.addEventListener('click', () => setHabitSubtasksExpanded(checklistBody.hidden));
  checklistForm.elements.title.addEventListener('blur', () => {
    if (!addingFirstHabitSubtask) return;
    addingFirstHabitSubtask = false;
    const entry = findEntry(detailId);
    if (entry?.type === 'habit' && !entrySubtasks(entry).length) renderHabitChecklist(entry);
  });

  function renderHabitChecklist(entry, fromDeviceSync = false) {
    const readOnly = Boolean(entry.archivedAt);
    const description = typeof entry.description === 'string' ? entry.description : '';
    if (checklistDescription !== document.activeElement && checklistDescription.value !== description) checklistDescription.value = description;
    checklistDescription.readOnly = readOnly;
    checklistDescription.closest('label').hidden = readOnly && !description;
    checklistSection.hidden = !hasChecklist(entry.type);
    const properties = $('habit-detail-properties');
    if (checklistSection.hidden) {
      if (properties.nextElementSibling !== checklistSection) checklistSection.before(properties);
    } else if (properties.parentElement !== checklistSection) {
      checklistSection.querySelector('.subtask-section-header').before(properties);
    }
    if (checklistSection.hidden) return;
    checklistForm.hidden = readOnly;
    if (readOnly) habitChecklist.reset();
    const items = checklistItems(entry);
    const hideEmpty = entry.type === 'habit' && !items.length && (readOnly || !addingFirstHabitSubtask);
    checklistToggle.closest('header').hidden = hideEmpty;
    checklistBody.hidden = hideEmpty || checklistToggle.getAttribute('aria-expanded') !== 'true';
    habitChecklist.setProgress(items, true);
    const checksDisabled = selectedDate > localDateKey(new Date());
    // Keep newly checked rows in place while the same day is open.
    if (checklistDate !== selectedDate) {
      checklistDate = selectedDate;
      deferredChecklistCompletions.clear();
    }
    const pending = [];
    const completed = [];
    for (const item of items) {
      (item.completed && !deferredChecklistCompletions.has(item.id) ? completed : pending).push(item);
    }
    completed.reverse();
    const renderRow = item => subtasks.row(item, { readOnly, checksDisabled });
    const pages = Math.ceil(completed.length / completedChecklistPageSize);
    completedChecklistPage = Math.max(0, Math.min(completedChecklistPage, pages - 1));
    const pageStart = completedChecklistPage * completedChecklistPageSize;
    subtasks.renderRows([
      [checklistList, pending.map(renderRow).join('')],
      [completedChecklistList, completed.slice(pageStart, pageStart + completedChecklistPageSize).map(renderRow).join('')],
    ], fromDeviceSync);
    completedChecklistCount.textContent = completed.length;
    completedChecklist.hidden = completed.length === 0;
    if (completedChecklist.hidden) completedChecklist.open = false;
    completedChecklistPagination.hidden = pages <= 1;
    olderChecklistPage.disabled = completedChecklistPage >= pages - 1;
    newerChecklistPage.disabled = completedChecklistPage === 0;
    $('habit-subtasks-page').textContent = pages > 1 ? `${completedChecklistPage + 1} / ${pages}` : '';
  }
  for (const [button, direction, otherButton] of [[olderChecklistPage, 1, newerChecklistPage], [newerChecklistPage, -1, olderChecklistPage]]) {
    button.addEventListener('click', () => {
      const entry = findEntry(detailId);
      if (!entry || button.disabled) return;
      const focused = document.activeElement === button;
      completedChecklistPage += direction;
      renderHabitChecklist(entry);
      if (focused && button.disabled) otherButton.focus({ preventScroll: true });
    });
  }
  function saveChecklist(entry) {
    saveDefinitions();
    if (detailId === entry.id && !$('habit-detail-page').hidden) {
      renderHabitChecklist(entry);
      updateSubtaskStatistic(entry);
      if (entry.type === 'timer') updateTimerWeekSubtasks(entry);
    }
    renderToday();
    notifyChange();
  }
  subtasks.watchEdit(checklistDescription);
  checklistDescription.addEventListener('blur', () => {
    const entry = findEntry(detailId);
    if (!entry || entry.archivedAt || (entry.description || '') === checklistDescription.value) return;
    entry.description = checklistDescription.value;
    saveDefinitions();
    notifyChange();
  });
  const findHabitSubtask = row => entrySubtasks(findEntry(detailId) || {}).find(item => item.id === row.dataset.subtaskId);
  subtasks.editRows(checklistSection, findHabitSubtask, (row, value) => {
    const entry = findEntry(detailId);
    const item = findHabitSubtask(row);
    if (entry && item && !entry.archivedAt) { item.title = value; saveChecklist(entry); }
  });
  function setChecklistCompletion(entry, id, checked, date) {
    if (!entry || !hasChecklist(entry.type) || entry.archivedAt || !date || date > localDateKey(new Date()) || (entry.private && !privateUnlocked)) return false;
    const item = entrySubtasks(entry).find(subtask => subtask.id === id && !subtask.archivedAt);
    if (!item) return false;
    const dates = new Set(item.completedOn || []);
    item.completed = checked;
    if (checked) {
      dates.delete(date);
      dates.add(date);
      if (detailId === entry.id) deferredChecklistCompletions.add(id);
    } else {
      dates.delete(item.completedOn?.at(-1));
      if (detailId === entry.id) deferredChecklistCompletions.delete(id);
    }
    item.completedOn = [...dates];
    saveChecklist(entry);
    return true;
  }
  checklistSection.addEventListener('change', event => {
    const id = event.target.matches('.subtask-check') && event.target.closest('[data-subtask-id]')?.dataset.subtaskId;
    if (!id) return;
    const focused = document.activeElement === event.target;
    if (setChecklistCompletion(findEntry(detailId), id, event.target.checked, selectedDate) && focused) {
      checklistSection.querySelector(`[data-subtask-id="${CSS.escape(id)}"] input`)?.focus({ preventScroll: true });
    }
  });
  $('task-list').addEventListener('change', event => {
    const input = event.target;
    if (!input.matches('.inline-subtasks .subtask-check')) return;
    const row = input.closest('.habit-card[data-entry-id]');
    const id = input.closest('[data-subtask-id]')?.dataset.subtaskId;
    if (!row || !id) return;
    const focused = document.activeElement === input;
    if (setChecklistCompletion(findEntry(row.dataset.entryId), id, input.checked, row.dataset.entryDate) && focused) {
      $('task-list').querySelector(`[data-entry-id="${CSS.escape(row.dataset.entryId)}"] [data-subtask-id="${CSS.escape(id)}"] .subtask-check`)?.focus({ preventScroll: true });
    }
  });
  checklistSection.addEventListener('click', event => {
    const button = event.target.closest('[data-subtask-action="delete"]');
    const entry = findEntry(detailId);
    if (!button || !entry || !hasChecklist(entry.type) || entry.archivedAt) return;
    const focused = document.activeElement === button;
    const id = button.closest('[data-subtask-id]').dataset.subtaskId;
    entry.subtasks = entrySubtasks(entry).filter(item => item.id !== id);
    saveChecklist(entry);
    if (focused) {
      const target = completedChecklist.open ? completedChecklist.querySelector('summary') : checklistForm.elements.title;
      target.focus({ preventScroll: true });
    }
  });
  const detailMenu = $('habit-detail-menu');
  const detailMenuToggle = $('habit-detail-menu-toggle');
  const habitPropertyPopover = $('habit-property-popover');
  const propertyTitles = { icon: t('Оформление'), goal: t('Дневная цель'), date: t('Дата'), schedule: t('Повтор'), time: t('Время в списке'), access: t('Доступ') };
  let propertyAnchor = null;
  let propertyPart = '';

  function renderEntryProperties(entry) {
    const rhythm = habitSchedule.scheduleOn(entry, localDateKey(new Date()));
    const chips = [];
    if (entry.type === 'habit' || entry.type === 'timer') {
      const goal = entry.type === 'timer' ? (entry.goalMinutes ? t`${entry.goalMinutes} мин в день` : '')
        : (isSingleHabit(entry) ? t('1 раз в день') : t`${goalFor(entry)} в день`);
      chips.push(['goal', 'flag', goal || t('Без цели'), Boolean(goal)]);
    }
    if (entry.type === 'event') chips.push(['date', 'calendar', rhythm.date ? rhythm.mode === 'monthly' ? t`${Number(rhythm.date.slice(8))}-го числа` : rhythm.mode === 'yearly' ? dayMonthFormat.format(dateFromKey(rhythm.date)) : calendarShortDateWithYearFormat.format(dateFromKey(rhythm.date)) : t('Без даты'), Boolean(rhythm.date)]);
    if (['habit', 'event', 'timer'].includes(entry.type)) {
      chips.push(['schedule', 'repeat', scheduleLabel(rhythm), !['none', 'once'].includes(rhythm.mode)]);
    }
    if (entry.type === 'habit' || entry.type === 'event') chips.push(['time', 'clock', entry.habitTime || t('Без времени'), Boolean(entry.habitTime)]);
    chips.push(['access', 'lock-keyhole', entry.private ? t('Личная') : t('Общая'), Boolean(entry.private)]);
    const root = $('habit-detail-properties');
    root.classList.add('record-properties');
    const signature = JSON.stringify([entry.id, entry.type, entry.archivedAt, chips]);
    if (root.dataset.signature === signature) return;
    root.dataset.signature = signature;
    root.innerHTML = entryTypeBadge(entry.type, 'habit-detail-kind') + chips.map(([part, symbol, label, active]) => {
      const title = propertyTitles[part];
      return `<button class="task-detail-chip${active ? ' has-value' : ''}" data-edit-habit-part="${part}" type="button" aria-haspopup="dialog" aria-controls="habit-property-popover" aria-expanded="false" aria-label="${escape(title === label ? title : `${title}: ${label}`)}" ${entry.archivedAt ? 'disabled' : ''}>${icon(symbol)}<span>${escape(label)}</span></button>`;
    }).join('');
    window.letsTodoPropertyRows.decorate(root.querySelector('.habit-type-badge'), t('Тип записи'));
    root.querySelectorAll('button').forEach(button => window.letsTodoPropertyRows.decorate(button, button.hasAttribute('data-entry-type-info') ? t('Тип записи') : propertyTitles[button.dataset.editHabitPart]));
  }

  function positionHabitProperty() {
    if (!propertyAnchor?.isConnected) {
      closeHabitProperty(false);
      return;
    }
    const bounds = propertyAnchor.getBoundingClientRect();
    const menu = habitPropertyPopover;
    const top = bounds.bottom + 8;
    menu.style.left = `${Math.max(8, Math.min(bounds.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(top + menu.offsetHeight <= innerHeight - 8 ? top : bounds.top - menu.offsetHeight - 8, innerHeight - menu.offsetHeight - 8))}px`;
  }

  function renderHabitProperty(entry) {
    if (propertyPart === 'time') {
      habitPropertyPopover.setAttribute('aria-label', t('Время в списке'));
      window.letsTodoTaskProperties.mountTimePicker(habitPropertyPopover, entry.habitTime, value => {
        entry.habitTime = value || '';
        closeHabitProperty(false);
        persistEntryChanges(entry);
        $('habit-detail-properties').querySelector('[data-edit-habit-part="time"]')?.focus({ preventScroll: true });
      });
      return;
    }
    let content = '';
    if (propertyPart === 'icon') {
      const colorButtons = colors.map(([value, name]) => `<button type="button" data-habit-color="${value}" style="--swatch:${value}" aria-label="${name}" title="${name}" aria-pressed="${entry.color === value}"></button>`).join('');
      const iconButtons = entryIcons.map(({ name, label }) => `<button type="button" data-habit-icon="${name}" aria-label="${label}" title="${label}" aria-pressed="${entryIconName(entry) === name}">${icon(name)}</button>`).join('');
      content = t.html`<fieldset class="habit-property-fieldset"><legend>Цвет</legend><div class="habit-property-palette">${colorButtons}</div></fieldset><fieldset class="habit-property-fieldset"><legend>Иконка</legend><div class="habit-property-icons" style="--entry-color:${escape(entry.color || defaultEntryColor)}">${iconButtons}</div></fieldset>`;
    } else {
      const checkbox = (name, label, symbol, checked) => `<label class="ui-setting-row settings-toggle-row"><span class="menu-option-label">${icon(symbol)}<span>${label}</span></span><input type="checkbox" name="${name}" role="switch" ${checked ? 'checked' : ''}><i aria-hidden="true"></i></label>`;
      if (propertyPart === 'goal') {
        content = entry.type === 'timer'
          ? t.html`<label>Минуты в день<input class="task-property-input" name="minutes" type="number" min="1" max="720" value="${entry.goalMinutes || ''}" placeholder="Без цели"></label>`
          : t.html`<input type="hidden" name="mode" value="${isSingleHabit(entry) ? 'single' : 'count'}"><div class="habit-schedule-presets" role="group" aria-label="Способ учёта">${goalModeChoices().map(([value, label, symbol]) => `<button type="button" class="task-property-option" data-habit-goal-mode="${value}" aria-pressed="false">${icon(symbol)}<span>${label}</span><span class="habit-schedule-check" hidden>${icon('check')}</span></button>`).join('')}</div><label data-habit-goal-amount>Выполнений в день<input class="task-property-input" name="amount" type="number" min="1" max="99" value="${isSingleHabit(entry) ? 2 : goalFor(entry)}" required></label>`;
      } else if (propertyPart === 'schedule') {
        const rhythm = habitSchedule.scheduleOn(entry, localDateKey(new Date()));
        const singleDate = ['monthly', 'yearly'].includes(rhythm.mode) ? localDateKey(new Date()) : rhythm.date || (entry.type === 'event' ? '' : localDateKey(new Date()));
        const days = [t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Вс')].map((day, index) => `<label><input type="checkbox" name="day" value="${index}" ${rhythm.mode === 'days' && rhythm.days?.includes(index) ? 'checked' : ''}><span>${day}</span></label>`).join('');
        content = t.html`<input type="hidden" name="mode" value="${rhythm.mode}">${schedulePresetMarkup(entry.type, 'data-habit-schedule-preset')}
          <fieldset class="habit-property-fieldset habit-schedule-weekdays" data-habit-schedule-days><legend>По дням недели</legend><div class="habit-schedule-day-options">${days}</div></fieldset>
          <label data-habit-schedule-date>Дата<input class="task-property-input" type="date" name="date" min="0001-01-01" max="9999-12-31" value="${escape(singleDate)}"></label>
          <div class="schedule-calendar-fields" data-habit-calendar-fields><label>Число<input class="task-property-input" type="number" name="calendarDay" min="1" max="31" value="${Number(rhythm.date?.slice(8) || new Date().getDate())}" required></label><label data-habit-month-field>Месяц<select class="task-property-select" name="calendarMonth">${scheduleMonthOptions(rhythm.date)}</select></label></div>
          <p class="habit-property-note" data-habit-calendar-note>Если даты нет в месяце, выполнение приходится на его последний день.</p>
          <label data-habit-schedule-target>Раз в неделю<input class="task-property-input" name="target" type="number" min="1" max="7" value="${rhythm.target || 3}" required></label>
          `;
      } else {
        content = checkbox('private', t('Личная запись'), 'lock-keyhole', entry.private) + (['habit', 'timer'].includes(entry.type) ? checkbox('widget', t('Виджет Android'), 'smartphone', entry.showInHabitWidget) : '');
      }
      content = t.html`<form class="habit-property-form">${content}<button class="ui-button ui-button--secondary menu-option" type="submit">${icon('check')}<span>Готово</span></button></form>`;
    }
    habitPropertyPopover.innerHTML = content;
    habitPropertyPopover.setAttribute('aria-label', propertyTitles[propertyPart]);
    const form = habitPropertyPopover.querySelector('form');
    if (form) {
      form.querySelectorAll(':scope > label').forEach(label => label.classList.add('ui-setting-row', ...(label.classList.contains('settings-toggle-row') ? [] : ['ui-setting-row--stacked'])));
      updateHabitPropertyForm(form);
    }
  }

  function updateHabitPropertyForm(form) {
    const setVisible = (selector, visible) => {
      const section = form.querySelector(selector);
      if (!section) return;
      section.hidden = !visible;
      section.querySelectorAll('input').forEach(input => { input.disabled = !visible; });
    };
    const mode = form.elements.mode?.value;
    form.querySelectorAll('[data-habit-goal-mode]').forEach(button => {
      const selected = button.dataset.habitGoalMode === mode;
      button.setAttribute('aria-pressed', String(selected));
      button.querySelector('.habit-schedule-check').hidden = !selected;
    });
    setVisible('[data-habit-goal-amount]', mode === 'count');
    setVisible('[data-habit-schedule-days]', true);
    setVisible('[data-habit-schedule-target]', mode === 'weekly');
    setVisible('[data-habit-schedule-date]', mode === 'once');
    setVisible('[data-habit-calendar-fields]', ['monthly', 'yearly'].includes(mode));
    setVisible('[data-habit-month-field]', mode === 'yearly');
    if (form.elements.calendarMonth) form.elements.calendarMonth.disabled = mode !== 'yearly';
    if (form.elements.calendarDay) form.elements.calendarDay.max = mode === 'yearly' ? new Date(2024, Number(form.elements.calendarMonth.value), 0).getDate() : 31;
    const calendarNote = form.querySelector('[data-habit-calendar-note]');
    if (calendarNote) calendarNote.hidden = !['monthly', 'yearly'].includes(mode);
    if (form.elements.date) form.elements.date.required = ['monthly', 'yearly'].includes(mode) || (mode === 'once' && findEntry(detailId)?.type === 'habit');
    const selectedDays = [...form.querySelectorAll('[name="day"]:checked')].map(input => Number(input.value));
    const preset = mode === 'days' && selectedDays.join(',') === '0,1,2,3,4' ? 'weekdays' : mode === 'none' ? 'once' : mode;
    form.querySelectorAll('[data-habit-schedule-preset]').forEach(button => {
      const selected = button.dataset.habitSchedulePreset === preset;
      button.setAttribute('aria-pressed', String(selected));
      button.querySelector('.habit-schedule-check').hidden = !selected;
    });
    if (form.elements.widget) form.elements.widget.disabled = form.elements.private.checked;
    const day = form.querySelector('[name="day"]');
    if (day) day.setCustomValidity(mode === 'days' && !form.querySelector('[name="day"]:checked') ? t('Выберите хотя бы один день.') : '');
  }

  function openHabitProperty(entry, anchor, part = anchor.dataset.editHabitPart) {
    if (part === 'date') {
      const rhythm = habitSchedule.scheduleOn(entry, localDateKey(new Date()));
      if (['monthly', 'yearly'].includes(rhythm.mode)) return openHabitProperty(entry, anchor, 'schedule');
      window.letsTodoTaskProperties.picker.openDatePicker(rhythm.date, anchor, value => {
        setEntrySchedule(entry, value ? rhythm.mode === 'none' ? 'once' : rhythm.mode : 'none', rhythm.days, rhythm.target, entry.habitTime || '', value || undefined);
        persistEntryChanges(entry);
      }, { manual: true });
      return;
    }
    if (habitPropertyPopover.matches(':popover-open') && anchor === propertyAnchor) return closeHabitProperty();
    if (habitPropertyPopover.matches(':popover-open')) closeHabitProperty(false);
    window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: habitPropertyPopover }));
    propertyAnchor = anchor;
    propertyPart = part;
    renderHabitProperty(entry);
    habitPropertyPopover.showPopover();
    if (anchor.dataset.editHabitPart) anchor.setAttribute('aria-expanded', 'true');
    positionHabitProperty();
    if (part === 'time') { window.letsTodoTaskProperties.focusTimePicker(habitPropertyPopover); return; }
    const first = habitPropertyPopover.querySelector('[aria-pressed="true"]') || habitPropertyPopover.querySelector('input:not([type="hidden"]):not(:disabled), select:not(:disabled), button:not(:disabled)');
    first?.focus({ preventScroll: true });
  }

  function closeHabitProperty(focus = true) {
    const anchor = propertyAnchor;
    if (habitPropertyPopover.matches(':popover-open')) habitPropertyPopover.hidePopover();
    if (focus) anchor?.focus({ preventScroll: true });
  }

  habitPropertyPopover.addEventListener('beforetoggle', event => {
    if (event.newState === 'closed') {
      if (propertyAnchor?.dataset.editHabitPart) propertyAnchor.setAttribute('aria-expanded', 'false');
      propertyAnchor = null;
      propertyPart = '';
    }
  });
  habitPropertyPopover.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeHabitProperty();
  });
  habitPropertyPopover.addEventListener('click', event => {
    const goalMode = event.target.closest('[data-habit-goal-mode]')?.dataset.habitGoalMode;
    if (goalMode) {
      const form = event.target.closest('form');
      form.elements.mode.value = goalMode;
      updateHabitPropertyForm(form);
      positionHabitProperty();
      return;
    }
    const preset = event.target.closest('[data-habit-schedule-preset]')?.dataset.habitSchedulePreset;
    if (preset) {
      const form = event.target.closest('form');
      form.elements.mode.value = preset === 'weekdays' ? 'days' : preset;
      if (['monthly', 'yearly'].includes(preset) && !form.elements.date.value) form.elements.date.value = localDateKey(new Date());
      if (preset !== 'days') form.querySelectorAll('[name="day"]').forEach(input => { input.checked = preset === 'weekdays' && Number(input.value) < 5; });
      updateHabitPropertyForm(form);
      positionHabitProperty();
      return;
    }
    const fromEditor = modal.contains(propertyAnchor);
    const entry = fromEditor ? editorAppearance : findEntry(detailId);
    if (!entry || entry.archivedAt) return;
    const color = event.target.closest('[data-habit-color]')?.dataset.habitColor;
    const symbol = event.target.closest('[data-habit-icon]')?.dataset.habitIcon;
    if (!color && !symbol) return;
    if (color) entry.color = color;
    if (symbol) setEntryIcon(entry, symbol);
    if (fromEditor) refreshEditorAppearance();
    else {
      persistEntryChanges(entry);
      propertyAnchor = $('habit-detail-title').querySelector('[data-edit-habit-part="icon"]');
      propertyAnchor?.setAttribute('aria-expanded', 'true');
    }
    renderHabitProperty(entry);
    positionHabitProperty();
    habitPropertyPopover.querySelector(`[${color ? 'data-habit-color' : 'data-habit-icon'}="${CSS.escape(color || symbol)}"]`)?.focus({ preventScroll: true });
  });
  habitPropertyPopover.addEventListener('change', event => {
    const form = event.target.closest('form');
    if (form && event.target.name === 'day') form.elements.mode.value = 'days';
    if (form) updateHabitPropertyForm(form);
    if (form) positionHabitProperty();
  });
  habitPropertyPopover.addEventListener('submit', event => {
    event.preventDefault();
    const entry = findEntry(detailId);
    if (!entry || entry.archivedAt) return;
    const part = propertyPart;
    const data = new FormData(event.target);
    if (part === 'goal') {
      if (entry.type === 'timer') entry.goalMinutes = Number(data.get('minutes')) || 0;
      else setEntryGoal(entry, data.get('mode'), data.get('amount'));
    }
    if (part === 'schedule') setEntrySchedule(entry, data.get('mode') === 'once' && !data.get('date') ? 'none' : data.get('mode'), data.getAll('day').map(Number), data.get('target'), entry.habitTime || '', calendarScheduleDate(data.get('mode'), data.get('calendarDay'), data.get('calendarMonth'), data.get('date')) || undefined);
    if (part === 'time') entry.habitTime = data.get('time') || '';
    if (part === 'access') {
      entry.private = data.has('private');
      if (['habit', 'timer'].includes(entry.type)) entry.showInHabitWidget = !entry.private && data.has('widget');
    }
    closeHabitProperty(false);
    persistEntryChanges(entry);
    if (detailId) {
      const chip = $('habit-detail-properties').querySelector(`[data-edit-habit-part="${part}"]`);
      (chip || (part === 'access' ? detailMenuToggle : null))?.focus({ preventScroll: true });
    }
  });
  window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== habitPropertyPopover) closeHabitProperty(false); });
  window.addEventListener('lets-todo:page-shown', () => closeHabitProperty(false));
  window.addEventListener('resize', positionHabitProperty);
  document.querySelector('.app-shell').addEventListener('scroll', positionHabitProperty, { passive: true });
  $('habit-detail-page').addEventListener('scroll', positionHabitProperty, { passive: true });
  modal.addEventListener('scroll', positionHabitProperty, { passive: true });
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
  function setActivityPeriod(date) {
    activityYear = date.getFullYear();
    activityMonth = date.getMonth();
  }
  function setDetailDate(date) {
    selectedDate = date;
    const anchor = dateFromKey(date);
    setActivityPeriod(anchor);
    calendarState.detail.anchor = anchor;
    renderDetail();
  }
  function selectActivityDate(date, reveal = false) {
    if (findEntry(detailId)?.type === 'timer') timerView = 'week';
    setDetailDate(date);
    const cell = $('habit-statistics').querySelector(`[data-activity-date="${date}"]`);
    cell?.focus({ preventScroll: true });
    if (reveal) cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function selectRecentDate(date) {
    setDetailDate(date);
    $('habit-statistics').querySelector(`[data-recent-date="${date}"]`)?.focus({ preventScroll: true });
  }
  function focusTimerSession(id) {
    const list = $('habit-statistics').querySelector('.timer-session-section');
    const session = id !== undefined && list?.querySelector(`[data-timer-session="${CSS.escape(id)}"]`);
    const target = session || list;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }
  const sessionDialog = $('timer-session-dialog');
  const sessionStartField = $('timer-session-start');
  const sessionEndField = $('timer-session-end');
  const sessionError = $('timer-session-error');
  let sessionEdit = null;
  function localDateTimeValue(value) {
    const date = new Date(Number(value));
    const pad = number => String(number).padStart(2, '0');
    return localDateKey(date) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }
  function inputSessionTime(field, original) {
    // Preserve the exact timestamp (including milliseconds and ambiguous DST hours) when unchanged.
    if (original != null && field.value === localDateTimeValue(original).replace(/:00$/, '')) return Number(original);
    if (original != null && field.value === localDateTimeValue(original)) return Number(original);
    const value = new Date(field.value);
    return value.getTime();
  }
  function sessionEditTimes() {
    return {
      start: inputSessionTime(sessionStartField, sessionEdit?.startedAt),
      end: sessionEdit?.endedAt == null ? Date.now() : inputSessionTime(sessionEndField, sessionEdit.endedAt),
    };
  }
  function refreshSessionDuration() {
    if (!sessionEdit) return;
    const { start, end } = sessionEditTimes();
    $('timer-session-duration').textContent = Number.isFinite(start) && Number.isFinite(end) && end > start ? formatClock(end - start) : '—';
    sessionError.hidden = true;
  }
  function openTimerSessionEditor(id) {
    const entry = findEntry(detailId);
    const session = sessions.find(item => String(item.id ?? item.startedAt) === id && item.timerId === detailId);
    if (!session || entry?.type !== 'timer' || entry.archiveClearedAt || (entry.private && !privateUnlocked)) return;
    if (!Number.isFinite(new Date(Number(session.startedAt)).getTime()) || (session.endedAt != null && !Number.isFinite(new Date(Number(session.endedAt)).getTime()))) return;
    sessionEdit = { ...session };
    sessionStartField.value = localDateTimeValue(session.startedAt);
    sessionEndField.disabled = session.endedAt == null;
    sessionEndField.value = session.endedAt == null ? '' : localDateTimeValue(session.endedAt);
    refreshSessionDuration();
    if (!sessionDialog.open) sessionDialog.showModal();
  }
  sessionStartField.addEventListener('input', refreshSessionDuration);
  sessionEndField.addEventListener('input', refreshSessionDuration);
  $('timer-session-cancel').addEventListener('click', () => sessionDialog.close());
  sessionDialog.addEventListener('click', event => { if (event.target === sessionDialog) sessionDialog.close(); });
  sessionDialog.addEventListener('close', () => {
    if (sessionDialog.open) return;
    sessionEdit = null;
    sessionStartField.value = '';
    sessionEndField.value = '';
    $('timer-session-duration').textContent = '';
    sessionError.hidden = true;
  });
  window.addEventListener('lets-todo:privacy-lock', () => { if (sessionDialog.open) sessionDialog.close(); });
  window.addEventListener('lets-todo:page-shown', event => { if (event.detail !== 'habit-detail' && sessionDialog.open) sessionDialog.close(); });
  $('timer-session-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!sessionEdit) return;
    const fail = message => { sessionError.textContent = t(message); sessionError.hidden = false; };
    const entry = findEntry(sessionEdit.timerId);
    const index = sessions.findIndex(item => String(item.id ?? item.startedAt) === String(sessionEdit.id ?? sessionEdit.startedAt) && item.timerId === sessionEdit.timerId);
    const current = sessions[index];
    if (!current || !entry || entry.archiveClearedAt || (entry.private && !privateUnlocked) || current.startedAt !== sessionEdit.startedAt || current.endedAt !== sessionEdit.endedAt) {
      fail('Сессия изменилась. Закройте окно и откройте её снова.');
      return;
    }
    const { start, end } = sessionEditTimes();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) { fail('Конец должен быть позже начала.'); return; }
    if (end > Date.now() || start > Date.now()) { fail('Время не может быть в будущем.'); return; }
    const isActive = current.endedAt == null;
    const id = String(current.id ?? current.startedAt);
    sessions[index] = { ...current, startedAt: start, endedAt: isActive ? null : end, duration: isActive ? null : end - start };
    indexedSessions = null;
    saveSessions();
    sessionDialog.close();
    if (detailId === current.timerId) {
      const bounds = dayBounds(selectedDate);
      if (end <= bounds.start || start >= bounds.end) setDetailDate(localDateKey(new Date(start)));
    }
    renderAll(); notifyChange();
    if (detailId === current.timerId) focusTimerSession(id);
  });
  $('habit-detail-page').addEventListener('focusin', event => {
    const column = event.target.closest('.habit-chart-column');
    if (!column || column.tabIndex === 0) return;
    column.parentElement.querySelector('[tabindex="0"]').tabIndex = -1;
    column.tabIndex = 0;
  });
  $('habit-detail-page').addEventListener('keydown', event => {
    const sessionRow = event.target.closest('[data-timer-session]');
    if (sessionRow && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      openTimerSessionEditor(sessionRow.dataset.timerSession);
      return;
    }
    const timerDay = event.target.closest('[data-timer-week-day]:not(:disabled)');
    if (timerDay && event.key === 'ArrowDown') {
      event.preventDefault();
      setDetailDate(timerDay.dataset.timerWeekDay);
      focusTimerSession();
      return;
    }
    const recent = event.target.closest('[data-recent-date]');
    if (recent) {
      const current = dateFromKey(recent.dataset.recentDate);
      const offset = window.letsTodoTaskProperties.calendarDayOffset(current, event.key, true);
      if (offset === undefined) return;
      event.preventDefault();
      const next = statisticsDate(statisticsDay(recent.dataset.recentDate) + offset);
      if (recent.parentElement.querySelector(`[data-recent-date="${next}"]`)) selectRecentDate(next);
      return;
    }
    const column = event.target.closest('.habit-chart-column');
    if (column && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const plot = column.parentElement;
      const target = {
        ArrowLeft: column.previousElementSibling, ArrowRight: column.nextElementSibling,
        Home: plot.firstElementChild, End: plot.lastElementChild,
      }[event.key];
      target?.focus({ preventScroll: true });
      return;
    }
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
    event.target.closest('.habit-chart-column')?.focus({ preventScroll: true });
    const editor = event.target.closest('[data-edit-habit-part]');
    const name = event.target.closest('[data-edit-habit-name]');
    if (editor || name) {
      const entry = findEntry(detailId);
      if (!entry || entry.archivedAt) return;
      if (editor) openHabitProperty(entry, editor);
      else subtasks.editText(name, entry.name, value => {
        entry.name = value; saveDefinitions(); renderAll(); notifyChange();
      }, 80);
      return;
    }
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
    const recentDate = event.target.closest('[data-recent-date]');
    if (recentDate) { selectRecentDate(recentDate.dataset.recentDate); return; }
    const sessionRow = event.target.closest('[data-timer-session]');
    if (sessionRow) { openTimerSessionEditor(sessionRow.dataset.timerSession); return; }
    const timerWeekDay = event.target.closest('[data-timer-week-day]');
    if (timerWeekDay && !timerWeekDay.disabled) {
      const date = timerWeekDay.dataset.timerWeekDay;
      const session = event.target.closest('[data-timer-week-session]')?.dataset.timerWeekSession;
      setDetailDate(date);
      if (session !== undefined) { focusTimerSession(session); openTimerSessionEditor(session); }
      else $('timer-week').querySelector(`[data-timer-week-day="${date}"]`)?.focus({ preventScroll: true });
      return;
    }
    const weekShift = event.target.closest('[data-timer-week-shift]');
    if (weekShift && !weekShift.disabled) {
      const offset = Number(weekShift.dataset.timerWeekShift);
      const todayDay = statisticsDay(localDateKey(new Date()));
      const day = statisticsDay(selectedDate) + 7 * offset;
      setDetailDate(statisticsDate(Math.max(statisticsDay('0001-01-01'), Math.min(day, todayDay))));
      const nav = $('habit-detail-content').querySelector('.timer-week-nav');
      (nav.querySelector(`[data-timer-week-shift="${offset}"]:not(:disabled)`) || nav.querySelector('[data-timer-week-shift]:not(:disabled)'))?.focus({ preventScroll: true });
      return;
    }
    const activityPeriodButton = event.target.closest('[data-activity-year-change], [data-activity-quarter-change], [data-activity-month-change]');
    if (activityPeriodButton && !activityPeriodButton.disabled) {
      const entry = findEntry(detailId);
      if (!entry || !['habit', 'timer', 'scale'].includes(entry.type)) return;
      const now = new Date();
      const monthChange = activityPeriodButton.dataset.activityQuarterChange || activityPeriodButton.dataset.activityMonthChange;
      if (monthChange) {
        const group = activityMonthsPerPage(entry);
        const latest = now.getFullYear() * 12 + Math.floor(now.getMonth() / group) * group;
        const month = activityYear * 12 + Math.floor(activityMonth / group) * group;
        const next = Math.min(latest, Math.max(12, month + Number(monthChange) * group));
        activityYear = Math.floor(next / 12);
        activityMonth = next % 12;
      } else {
        activityYear = Math.max(1, Math.min(now.getFullYear(), activityYear + Number(activityPeriodButton.dataset.activityYearChange)));
        if (activityYear === now.getFullYear()) activityMonth = Math.min(activityMonth, now.getMonth());
      }
      renderEntryStatistics(entry);
      return;
    }
    const view = event.target.closest('[data-timer-view]');
    if (view && view.dataset.timerView !== timerView) {
      const entry = findEntry(detailId);
      if (entry?.type !== 'timer') return;
      timerView = view.dataset.timerView;
      showTimerView();
      if (timerView === 'period') renderEntryStatistics(entry);
      return;
    }
    const period = event.target.closest('[data-habit-period]');
    if (period) {
      statisticsPeriod = period.dataset.habitPeriod;
      const entry = findEntry(detailId);
      if (entry) {
        const root = period.closest('#habit-statistics-overview, #habit-statistics');
        renderEntryStatistics(entry);
        root.querySelector(`[data-habit-period="${statisticsPeriod}"]`)?.focus({ preventScroll: true });
      }
      return;
    }
    const step = event.target.closest('#habit-detail-minus, #habit-detail-plus');
    if (step) {
      const focused = step === document.activeElement;
      changeCount(detailId, step.id === 'habit-detail-minus' ? -1 : 1);
      if (focused && !step.isConnected) {
        const same = $(step.id);
        const next = same && !same.disabled ? same : $('habit-detail-completion').querySelector('button:not(:disabled)');
        next?.focus({ preventScroll: true });
      }
      return;
    }
    if (event.target.closest('#habit-detail-timer-toggle')) { toggleTimer(detailId); return; }
    const menuButton = event.target.closest('#habit-detail-menu button');
    const menuEntry = menuButton && findEntry(detailId);
    if (menuEntry) {
      detailMenu.hidePopover();
      habitMenuActions(menuEntry).find(action => action.id === menuButton.id)?.run();
    }
  });
  $('habit-detail-page').addEventListener('submit', event => {
    const entry = findEntry(detailId);
    if (event.target.id === 'timer-add-time') {
      event.preventDefault();
      const minutes = Number(event.target.elements.minutes.value);
      if (entry?.type !== 'timer' || entry.archivedAt || selectedDate > localDateKey(new Date()) || !Number.isInteger(minutes) || minutes < 1 || minutes > 720) return;
      const startedAt = dayBounds(selectedDate).start;
      const duration = minutes * 60000;
      sessions.push({ id: uid(), timerId: entry.id, startedAt, endedAt: startedAt + duration, duration, manual: true });
      saveSessions(); renderAll(); notifyChange();
    }
  });
  window.addEventListener('lets-todo:page-shown', event => { detailMenu.hidePopover(); if (event.detail === 'tasks') renderAll(); if (event.detail === 'habit-detail') renderDetail(); });
  window.addEventListener('storage', event => { if (![habitsKey, eventsKey, historyKey, timersKey, sessionsKey].includes(event.key)) return; habits = read(habitsKey, []); events = read(eventsKey, []); history = read(historyKey, {}); timers = read(timersKey, []); sessions = read(sessionsKey, []); renderAll(event.fromDeviceSync); });
  document.addEventListener('keydown', event => {
    if (!modal.classList.contains('is-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (modal.contains(propertyAnchor)) closeHabitProperty();
      else closeEditor();
      return;
    }
    if (event.key !== 'Tab') return;
    const fields = [...modal.querySelectorAll(':is(button, input, textarea, select):not(:disabled)')].filter(field => field.getClientRects().length);
    const first = fields[0]; const last = fields.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  window.letsTodoHabitWidget = {
    open(id) {
      const entry = [...habits, ...timers].find(item => String(item.id) === id && !item.private && !item.archivedAt && item.showInHabitWidget);
      if (entry) {
        selectedDate = localDateKey(new Date());
        navigateDetail(entry.id);
        return;
      }
      window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'tasks' }));
      if (document.querySelector('.today-habits').classList.contains('collapsed')) $('today-habits-toggle').click();
      ($('today-habits-toggle').offsetParent ? $('today-habits-toggle') : $('today-habits-content')).scrollIntoView({ block: 'nearest' });
    },
    toggleTimer(id, running) {
      const entry = timers.find(item => String(item.id) === id && !item.private && !item.archivedAt && item.showInHabitWidget);
      if (entry && timerActive(entry.id) !== running) toggleTimer(entry.id);
      this.open(id);
    },
    snapshot() {
      const start = habitSchedule.dayNumber(localDateKey(new Date()));
      const dates = Array.from({ length: 31 }, (_, index) => habitSchedule.dateKey(start + index));
      return [...habits, ...timers].filter(entry => entry.showInHabitWidget && !entry.private && !entry.archivedAt)
        .map(entry => {
          if (entry.type === 'timer') {
            const active = timerActive(entry.id) ? activeSession() : null;
            const now = Date.now();
            return { id: String(entry.id), title: entry.name, type: 'timer', startedAt: active ? Number(active.startedAt) : 0,
              days: Object.fromEntries(dates.filter(date => active || scheduledToday(entry, date)).map(date => [date, timerTotal(entry.id, date, now) - (active ? sessionOverlap(active, dayBounds(date), now) : 0)])) };
          }
          return { id: String(entry.id), title: entry.name, goal: goalFor(entry), days: Object.fromEntries(dates.filter(date => scheduledToday(entry, date)).map(date => [date, countFor(entry.id, date)])) };
        });
    },
    apply(actions) {
      const today = localDateKey(new Date());
      const journal = read(widgetActionsKey, { applied: [], staged: [] });
      const applied = new Set(journal.applied);
      const staged = new Map((journal.staged || []).map(update => [`${update.habitId}|${update.date}`, update]));
      const ids = [];
      for (const action of actions) {
        if (!action?.id) continue;
        ids.push(action.id);
        if (applied.has(action.id)) continue;
        applied.add(action.id);
        const entry = habits.find(item => String(item.id) === action.habitId);
        if (!entry || entry.private || entry.archivedAt || !entry.showInHabitWidget || statisticsDay(action.date) === null || action.date > today || !scheduledToday(entry, action.date)) continue;
        const key = `${action.habitId}|${action.date}`;
        const current = Math.max(countFor(entry.id, action.date), staged.get(key)?.count || 0);
        if (current < goalFor(entry)) staged.set(key, { habitId: action.habitId, date: action.date, count: current + 1 });
      }
      if (!ids.length && !staged.size) return ids;
      // Prepare absolute counts before committing history so a resumed WebView can replay a batch safely.
      const recent = [...applied].slice(-2000);
      localStorage.setItem(widgetActionsKey, JSON.stringify({ applied: recent, staged: [...staged.values()] }));
      let changed = false;
      for (const { habitId, date, count } of staged.values()) {
        const entry = habits.find(item => String(item.id) === habitId);
        if (!entry || entry.private || entry.archivedAt || !entry.showInHabitWidget || !scheduledToday(entry, date) || count <= countFor(entry.id, date)) continue;
        history[entry.id] ||= {};
        history[entry.id][date] = Math.min(goalFor(entry), count);
        changed = true;
      }
      if (staged.size) saveHistory();
      localStorage.setItem(widgetActionsKey, JSON.stringify({ applied: recent, staged: [] }));
      if (changed) { renderAll(); notifyChange(); }
      return ids;
    },
  };
  window.letsTodoHabitArchive = {
    entries: archivedEntries,
    row: archiveRow,
    clear: (ids, clearedAt = Date.now()) => {
      const entries = archivedEntries().filter(entry => !ids || ids.has(entry.id));
      entries.forEach(entry => { entry.archiveClearedAt = clearedAt; });
      if (entries.some(entry => entry.id === detailId)) detailId = null;
      saveDefinitions(); renderAll(); notifyChange();
    },
  };
  for (const layout of [activityCompactLayout, activityNarrowLayout]) {
    layout.addEventListener('change', () => { const entry = findEntry(detailId); if (entry && !$('habit-detail-page').hidden) renderEntryStatistics(entry); });
  }
  renderAll();
  setInterval(() => {
    const session = activeSession();
    if (!session) return;
    if (openSessionCount > 1) renderToday();
    else tickTodayTimer(session);
    if (detailId === session.timerId && !$('habit-detail-page').hidden) renderDetail({ timerTick: true });
  }, 1000);
})();
