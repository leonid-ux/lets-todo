(() => {
  const $ = id => document.getElementById(id);
  const icon = window.letsTodoIcons.render;
  const storageKey = 'lets-todo.tasks.v1';
  const profileKey = 'lets-todo.profile.v1';
  let tasks = JSON.parse(localStorage.getItem(storageKey) || '[]');
  const settledCompletedTaskIds = new Set(tasks.filter(task => task.completed).map(task => task.id));
  const pendingTaskStatusChanges = new Set();
  const pendingRecurringCompletions = new Map();
  let profile = (() => { try { const value = JSON.parse(localStorage.getItem(profileKey) || '[]'); return Array.isArray(value) && value[0] ? value[0] : { id: 'profile', name: 'Мой профиль', emoji: '🙂' }; } catch (_) { return { id: 'profile', name: 'Мой профиль', emoji: '🙂' }; } })();
  let openCreatedTask = false;
  let detailTaskId = null;
  let currentPage = 'tasks';
  let statsPeriod = 'month';
  const selectedTaskTags = new Set();
  let selectedTaskPriority = null;
  let showHiddenTasks = false;
  const upcomingTaskLimit = 5;
  const upcomingTaskPageSize = 10;
  let upcomingVisibleLimit = upcomingTaskLimit;
  let upcomingTaskState = { items: [], renderedCount: 0, dayTaskCount: 0, totalTaskCount: 0 };
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
  let selectedTaskDate = today();
  let taskCalendarMonth = false;
  let taskCalendarAnimation = null;
  let taskCalendarVisible = false;
  let taskCalendarVisibilityAnimation = null;
  const taskViewStorageKey = 'lets-todo.task-view.v1';
  let taskViewMode = localStorage.getItem(taskViewStorageKey) === 'running' ? 'running' : 'list';
  let runningDraft = '';
  const runningEdits = new Map();
  const runningEditKey = (type, id, subtaskId = '') => JSON.stringify([type, id, subtaskId]);
  const formatDate = value => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const siteTag = (rawUrl, label = '') => {
    const url = String(rawUrl).replace(/\\&/g, '&');
    let host = 'ссылка';
    try { host = new URL(url).hostname.replace(/^www\./i, '').split('.')[0] || host; } catch (_) {}
    return `<a class="task-link-tag" href="${escape(url)}" target="_blank" rel="noopener noreferrer" title="${escape(url)}"><img src="https://www.google.com/s2/favicons?domain=${escape(host)}.com&sz=32" alt=""><span>${escape(host || label || 'ссылка')}</span></a>`;
  };
  const renderTaskText = value => {
    const markdown = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
    let html = ''; let cursor = 0; let match;
    const renderPlain = text => escape(text).replace(/https?:\/\/[^\s<]+/g, url => siteTag(url));
    while ((match = markdown.exec(String(value)))) {
      html += renderPlain(String(value).slice(cursor, match.index));
      html += siteTag(match[2], match[1]);
      cursor = match.index + match[0].length;
    }
    return html + renderPlain(String(value).slice(cursor));
  };
  const save = () => { localStorage.setItem(storageKey, JSON.stringify(tasks)); window.dispatchEvent(new CustomEvent('lets-todo:data-changed')); };
  const overdue = task => task.dueDate && task.dueDate < today() && !task.completed;
  const renderTaskRecurrence = task => task.recurrence ? `<span class="task-repeat" role="img" aria-label="${escape(`Повтор: ${task.recurrence.label || 'Повторяющаяся задача'}`)}" title="${escape(task.recurrence.label || 'Повторяющаяся задача')}">${icon('repeat')}</span>` : '';
  const parseTagText = text => [...new Set(text.split(/[,;\s]+/u).map(tag => tag.replace(/^#+/, '').toLocaleLowerCase('ru-RU')).filter(Boolean))];
  const renderTagChoices = (id, selected = []) => {
    const choices = [...new Map([...tasks.filter(task => !task.archiveClearedAt).flatMap(task => task.tags || []), ...selected].map(tag => [tag.toLocaleLowerCase('ru-RU'), tag])).values()].sort((a, b) => a.localeCompare(b, 'ru'));
    $(id).innerHTML = choices.length ? choices.map(tag => `<label class="task-tag-choice"><input type="checkbox" data-pick-tag="${escape(tag)}" ${selected.some(value => value.toLocaleLowerCase('ru-RU') === tag.toLocaleLowerCase('ru-RU')) ? 'checked' : ''}><span>#${escape(tag)}</span></label>`).join('') : '<span class="task-tags-empty">Тегов пока нет</span>';
  };
  const toggleTag = (selected, value, checked) => checked ? [...new Set([...selected, value])] : selected.filter(tag => tag.toLocaleLowerCase('ru-RU') !== value.toLocaleLowerCase('ru-RU'));
  const taskDescription = task => typeof task.description === 'string' ? task.description : '';
  const renderTaskDescription = task => taskDescription(task).trim() ? `<p class="task-description">${escape(taskDescription(task))}</p>` : '';
  const completedToday = task => { if (!task.completed || !task.completedAt) return false; const date = new Date(task.completedAt); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` === today(); };
  const isCompletionPending = task => task.completed && pendingTaskStatusChanges.has(task.id);
  const completionOrder = task => settledCompletedTaskIds.has(task.id) ? 1 : 0;
  const compareCompletionOrder = (left, right) => completionOrder(left) - completionOrder(right);
  const taskListView = task => {
    const pending = pendingRecurringCompletions.get(task.id);
    return pending ? { ...task, dueDate: pending.dueDate, completed: true, completedAt: pending.completedAt } : task;
  };
  const syncCompletionPresentation = () => {
    for (const [id, pending] of pendingRecurringCompletions) {
      const task = tasks.find(item => item.id === id);
      if (!task || task.completed || task.dueDate !== pending.nextDueDate || !task.completionHistory?.includes(pending.completedAt)) pendingRecurringCompletions.delete(id);
    }
    const listTasks = tasks.map(taskListView).filter(task => !task.archiveClearedAt);
    const taskIds = new Set(listTasks.map(task => task.id));
    for (const id of settledCompletedTaskIds) if (!taskIds.has(id)) settledCompletedTaskIds.delete(id);
    for (const id of pendingTaskStatusChanges) if (!taskIds.has(id)) pendingTaskStatusChanges.delete(id);
    for (const task of listTasks) {
      if (Boolean(task.completed) === settledCompletedTaskIds.has(task.id)) { pendingTaskStatusChanges.delete(task.id); continue; }
      if (!task.completed || pendingTaskStatusChanges.has(task.id) || completedToday(task)) pendingTaskStatusChanges.add(task.id);
      else settledCompletedTaskIds.add(task.id);
    }
  };
  const completeTask = (task, completed, completionDate = null) => {
    if (!completed) window.letsTodoCompletionEffects?.cancelTask(task.id);
    const recurringCompletion = pendingRecurringCompletions.get(task.id);
    if (recurringCompletion) {
      if (completed && completionDate) {
        pendingRecurringCompletions.delete(task.id);
        pendingTaskStatusChanges.delete(task.id);
      } else {
        if (completed) return;
        task.dueDate = recurringCompletion.dueDate;
        task.reminderSentFor = recurringCompletion.reminderSentFor;
        const history = [...(task.completionHistory || [])];
        const index = history.lastIndexOf(recurringCompletion.completedAt);
        if (index >= 0) history.splice(index, 1);
        task.completionHistory = history;
        task.runningCompletions = (task.runningCompletions || []).filter(record => record.at !== recurringCompletion.completedAt);
        pendingRecurringCompletions.delete(task.id);
        pendingTaskStatusChanges.delete(task.id);
        save(); render(); return;
      }
    }
    if (completed) window.letsTodoCompletionEffects?.task(task.id);
    const completedAt = completionDate ? new Date(`${completionDate}T12:00:00`).getTime() : Date.now();
    if (completed && task.recurrence) {
      task.startedAt = null;
      const nextDueDate = toIsoDate(nextRepeatDate(completionDate ? { ...task, dueDate: completionDate } : task));
      if (completionDate) task.runningCompletions = [...(task.runningCompletions || []), { date: completionDate, at: completedAt, fromDate: task.dueDate, nextDueDate, reminderSentFor: task.reminderSentFor }];
      pendingRecurringCompletions.set(task.id, { dueDate: task.dueDate, nextDueDate, completedAt, reminderSentFor: task.reminderSentFor });
      pendingTaskStatusChanges.add(task.id);
      task.completionHistory = [...(task.completionHistory || []), completedAt]; task.dueDate = nextDueDate; task.completed = false; task.completedAt = null; task.reminderSentFor = null; save(); render(); return;
    }
    pendingTaskStatusChanges.add(task.id);
    task.runningCompletions = completed && completionDate ? [{ date: completionDate, at: completedAt, fromDate: task.dueDate }] : [];
    task.completed = completed; task.completedAt = completed ? completedAt : null; save(); render();
  };
  const toIsoDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const formatTaskDate = value => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(`${value}T12:00:00`));
  const nextWeekday = (from, weekdays) => { const result = new Date(from); for (let offset = 0; offset < 7; offset += 1) { const candidate = new Date(from); candidate.setDate(candidate.getDate() + offset); if (weekdays.includes(candidate.getDay())) return candidate; } return result; };
  function nextRepeatDate(task) { const current = new Date(`${task.dueDate || today()}T12:00:00`); const rule = task.recurrence; if (!rule) return current; if (rule.type === 'daily') current.setDate(current.getDate() + 1); else if (rule.type === 'weekly') { current.setDate(current.getDate() + 1); return nextWeekday(current, rule.weekdays); } else if (rule.type === 'monthly') current.setMonth(current.getMonth() + 1, rule.day || current.getDate()); else if (rule.type === 'intervalWeeks') current.setDate(current.getDate() + 7 * (rule.interval || 1)); else current.setDate(current.getDate() + (rule.interval || 1)); return current; }
  function parseNaturalDate(raw, fallbackDate = null) {
    return window.letsTodoTaskLanguage.parse(raw, { fallbackDate });
  }
  // Исправляет задачи, добавленные до поддержки русских дат в свободном тексте.
  let repaired = false;
  tasks.forEach(task => {
    if (!Array.isArray(task.subtasks)) { task.subtasks = []; repaired = true; }
    if (task.dueTime && task.reminderMinutes === undefined) { task.reminderMinutes = 10; repaired = true; }
    if (task.inputParsed) return;
    const parsed = parseNaturalDate(task.title || '');
    if (!task.dueDate && parsed.dueDate) { task.title = parsed.title || task.title; task.dueDate = parsed.dueDate; task.dueTime = parsed.dueTime; repaired = true; }
    if (task.priority === undefined && parsed.priority) { task.priority = parsed.priority; task.title = parsed.title || task.title; repaired = true; }
    if (!Array.isArray(task.tags)) { task.tags = parsed.tags; task.title = parsed.title || task.title; repaired = true; }
    task.inputParsed = true; repaired = true;
  });
  if (repaired) save();
  const updateTaskProperty = (taskId, field, value, tagIndex) => {
    const task = tasks.find(item => item.id === taskId);
    if (!task) return;
    if (field === 'date') {
      if (task.dueDate && task.dueDate !== (value || null)) task.runningMoves = [...(task.runningMoves || []), { from: task.dueDate, to: value || null, at: Date.now() }];
      pendingRecurringCompletions.delete(task.id); pendingTaskStatusChanges.delete(task.id); task.dueDate = value || null;
    }
    if (field === 'time') {
      task.dueTime = value || null;
      if (task.dueTime && !task.dueDate) task.dueDate = today();
      if (!task.dueTime) task.endTime = null;
    }
    if (field === 'date' || field === 'time') task.reminderSentFor = null;
    if (field === 'priority') task.priority = value || null;
    if (field === 'tag') {
      const tags = [...(task.tags || [])];
      tags.splice(tagIndex, 1, ...(value ? [value] : []));
      task.tags = [...new Set(tags)];
      for (const selected of selectedTaskTags) {
        if (!tasks.some(item => !item.archiveClearedAt && item.tags?.includes(selected))) selectedTaskTags.delete(selected);
      }
    }
    save(); render();
    if (detailTaskId) renderTaskDetail();
  };
  const taskPropertyPopover = window.letsTodoTaskProperties.create({
    getTags: () => tasks.filter(task => !task.archiveClearedAt).flatMap(task => task.tags || []),
    onSave: updateTaskProperty,
  });
  const composer = $('task-title');
  const quickComposer = $('quick-task-title');
  const composerValue = target => [...target.childNodes].map(node => node.nodeType === Node.ELEMENT_NODE && node.dataset.raw ? node.dataset.raw : node.textContent).join('');
  const composerSite = raw => { try { return new URL(raw.replace(/.*\]\(/, '').replace(/\)$/, '').replace(/\\&/g, '&')).hostname.replace(/^www\./i, '').split('.')[0]; } catch (_) { return 'ссылка'; } };
  const composerChip = raw => {
    const isLink = /https?:\/\//i.test(raw);
    const isTime = /утром|дн[её]м|вечером|в\s+\d|\d{1,2}:\d{2}/i.test(raw);
    const isTag = raw.startsWith('#');
    const isPriority = /^(?:важно|срочно|не\s+срочно)$/i.test(raw);
    const isRepeat = /кажд|ежедневно|еженедельно|ежемесячно|по будням/i.test(raw);
    const kind = isLink ? 'link' : isTag ? 'tag' : isPriority ? 'priority' : isRepeat ? 'repeat' : isTime ? 'time' : 'date';
    const label = isLink ? composerSite(raw) : isTag ? raw.slice(1) : raw;
    const chipIcon = isLink ? `<img src="https://www.google.com/s2/favicons?domain=${escape(label)}.com&sz=32" alt="">` : icon(isTag ? 'hash' : isPriority ? 'flag' : isRepeat ? 'repeat' : isTime ? 'clock' : 'calendar');
    return `<span class="composer-chip composer-chip--${kind}" contenteditable="false" data-raw="${escape(raw)}">${chipIcon}<span>${escape(label)}</span></span>`;
  };
  const renderTaskEditor = value => {
    const links = /\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<]+/g;
    let html = ''; let cursor = 0; let match;
    while ((match = links.exec(String(value)))) { html += escape(String(value).slice(cursor, match.index)); html += composerChip(match[0]); cursor = match.index + match[0].length; }
    return html + escape(String(value).slice(cursor));
  };
  const clipboardTextWithLinks = clipboard => {
    const plainText = clipboard?.getData('text/plain') || '';
    const html = clipboard?.getData('text/html');
    if (!html) return plainText;
    const fragment = new DOMParser().parseFromString(html, 'text/html').body;
    const read = node => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      if (node.tagName === 'A' && /^https?:\/\//i.test(node.href)) {
        return `[${node.textContent.trim() || node.href}](${node.href})`;
      }
      const text = [...node.childNodes].map(read).join('');
      return /^(DIV|P|BR|LI)$/i.test(node.tagName) ? `${text} ` : text;
    };
    return [...fragment.childNodes].map(read).join('').replace(/\s+/g, ' ').trim() || plainText;
  };
  const pastePlainTextOnly = target => target.addEventListener('paste', event => {
    const items = [...(event.clipboardData?.items || [])];
    if (items.some(item => item.type.startsWith('image/'))) { event.preventDefault(); return; }
    const text = clipboardTextWithLinks(event.clipboardData);
    event.preventDefault();
    document.execCommand('insertText', false, text);
  });
  const readStoredList = keys => {
    for (const key of keys) {
      try { const value = JSON.parse(localStorage.getItem(key) || 'null'); if (Array.isArray(value)) return value; if (Array.isArray(value?.items)) return value.items; } catch (_) {}
    }
    return [];
  };
  const asDate = value => { if (!value) return null; const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T12:00:00` : value); return Number.isNaN(date.getTime()) ? null : date; };
  const startOfDay = value => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date; };
  const periodBounds = period => {
    const end = startOfDay(new Date()); end.setDate(end.getDate() + 1);
    const start = new Date(end);
    if (period === 'week') start.setDate(start.getDate() - 7);
    else if (period === 'month') { start.setDate(1); start.setHours(0, 0, 0, 0); }
    else start.setTime(0);
    return { start, end };
  };
  const inBounds = (value, bounds) => { const date = asDate(value); return date && date >= bounds.start && date < bounds.end; };
  const taskCompletions = task => [...(task.completionHistory || []), ...(task.completedAt ? [task.completedAt] : [])];
  const habitEntries = habit => {
    const source = habit.completedDates || habit.completions || habit.history || habit.records || habit.entries || habit.logs || [];
    if (Array.isArray(source)) return source.map(entry => typeof entry === 'object' ? entry : { date: entry, completed: true });
    return Object.entries(source).map(([date, value]) => typeof value === 'object' ? { date, ...value } : { date, completed: Boolean(value), value });
  };
  const habitEntryReached = (habit, entry) => entry.completed === true || entry.reached === true || Number(entry.value ?? entry.count ?? entry.progress ?? 0) >= Number(habit.goal ?? habit.target ?? 1);
  const habitStatistics = bounds => {
    const habits = readStoredList(['lets-todo.habits.v1', 'lets-todo.habits', 'habits']).filter(habit => !habit.private);
    let storedHistory = {};
    try { storedHistory = JSON.parse(localStorage.getItem('lets-todo.habit-history.v1') || '{}'); } catch (_) {}
    const rows = habits.map((habit, index) => {
      const entries = Object.entries(storedHistory[habit.id] || {}).map(([date, value]) => ({ date, value, count: value, completed: Number(value) >= Number(habit.goal || 1) }));
      if (!entries.length) entries.push(...habitEntries(habit));
      const firstEntryDate = entries.map(entry => asDate(entry.date || entry.createdAt || entry.timestamp)).filter(Boolean).sort((a, b) => a - b)[0];
      const created = startOfDay(asDate(habit.createdAt || habit.createdDate || habit.created) || firstEntryDate || new Date());
      const eligibleStart = new Date(Math.max(bounds.start.getTime(), created.getTime()));
      const archived = asDate(habit.archivedAt);
      const eligibleEnd = new Date(Math.min(bounds.end.getTime(), archived ? startOfDay(archived).getTime() : bounds.end.getTime()));
      const eligibleDays = Math.max(0, Math.ceil((eligibleEnd - eligibleStart) / 86400000));
      const reachedDates = new Set(entries.filter(entry => { const date = asDate(entry.date || entry.createdAt || entry.timestamp); return habitEntryReached(habit, entry) && inBounds(date, bounds) && date >= eligibleStart && date < eligibleEnd; }).map(entry => toIsoDate(asDate(entry.date || entry.createdAt || entry.timestamp))));
      const reached = Math.min(reachedDates.size, eligibleDays);
      return { name: habit.name || habit.title || `Привычка ${index + 1}`, color: habit.color || 'var(--color-accent)', reached, eligibleDays, percent: eligibleDays ? Math.round(reached / eligibleDays * 100) : 0 };
    });
    const reached = rows.reduce((sum, row) => sum + row.reached, 0);
    const eligible = rows.reduce((sum, row) => sum + row.eligibleDays, 0);
    return { rows, reached, percent: eligible ? Math.round(reached / eligible * 100) : null };
  };
  const eventCount = bounds => {
    const events = readStoredList(['lets-todo.events.v1', 'lets-todo.events', 'events']).filter(event => !event.private && event.type !== 'scale');
    let history = {};
    try { history = JSON.parse(localStorage.getItem('lets-todo.habit-history.v1') || '{}'); } catch (_) {}
    return events.reduce((total, event) => total + Object.entries(history[event.id] || {}).filter(([date]) => inBounds(date, bounds)).reduce((sum, [, count]) => sum + Number(count || 0), 0), 0);
  };
  const completedTaskCount = bounds => tasks.reduce((total, task) => total + taskCompletions(task).filter(value => inBounds(value, bounds)).length, 0);
  function renderStatistics() {
    const bounds = periodBounds(statsPeriod);
    const habits = habitStatistics(bounds);
    $('stats-tasks-total').textContent = completedTaskCount(bounds);
    $('stats-habit-goals').textContent = habits.reached;
    $('stats-regularity').textContent = habits.percent === null ? '—' : `${habits.percent}%`;
    $('stats-regularity-progress').style.width = `${habits.percent || 0}%`;
    $('stats-events-total').textContent = eventCount(bounds);
    $('stats-habit-list').innerHTML = habits.rows.length ? habits.rows.map(row => `<div class="habit-stat-row"><div class="habit-stat-heading"><span class="habit-dot" style="--habit-color:${escape(row.color)}"></span><span>${escape(row.name)}</span><strong>${row.percent}%</strong></div><div class="habit-progress"><span style="width:${row.percent}%;--habit-color:${escape(row.color)}"></span></div></div>`).join('') : '<div class="stats-empty">Нет данных о привычках за выбранный период</div>';
  }
  function renderProfile() {
    const bounds = periodBounds('month');
    $('profile-name').textContent = profile.name || 'Мой профиль';
    $('profile-avatar').textContent = profile.emoji || '🙂';
    $('profile-completed-count').textContent = completedTaskCount(bounds);
    $('profile-habit-goals').textContent = habitStatistics(bounds).reached;
  }
  const workspaceDialog = $('workspace-dialog');
  const modalPages = ['settings', 'profile', 'statistics', 'archive'];
  const showPage = page => {
    if (page === 'habits') page = 'tasks';
    const isModal = modalPages.includes(page);
    if (isModal) window.dispatchEvent(new CustomEvent('lets-todo:privacy-lock'));
    if (isModal) {
      currentPage = 'tasks';
      $('tasks-page').hidden = false;
      $('habit-detail-page').hidden = true;
      modalPages.forEach(name => { $(`${name}-page`).hidden = name !== page; });
      workspaceDialog.setAttribute('aria-labelledby', `${page}-heading`);
      workspaceDialog.classList.add('record-workspace');
      const header = $(`${page}-page`).querySelector(':scope > header');
      header.classList.add('record-header');
      header.prepend($('workspace-dialog-close'));

      if (!workspaceDialog.open) workspaceDialog.showModal();
      workspaceDialog.scrollTop = 0;
    } else {
      workspaceDialog.close();
      currentPage = page;
      ['tasks', 'habit-detail'].forEach(name => { $(`${name}-page`).hidden = name !== page; });
    }
    if (page === 'profile') renderProfile();
    if (page === 'statistics') renderStatistics();
    if (page === 'archive') renderArchive();
    if (isModal) { const heading = $(`${page}-heading`); heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    window.dispatchEvent(new CustomEvent('lets-todo:page-shown', { detail: page }));
  };
  $('workspace-dialog-close').addEventListener('click', () => workspaceDialog.close());
  workspaceDialog.addEventListener('click', event => { if (event.target !== workspaceDialog) return; const bounds = workspaceDialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) workspaceDialog.close(); });
  let privacyReturnPage = null;
  window.addEventListener('lets-todo:privacy-configure', event => {
    privacyReturnPage = document.documentElement.classList.contains('platform-android') && event.detail !== 'enter' && workspaceDialog.open ? modalPages.find(name => !$(`${name}-page`).hidden) : null;
    showPage('tasks');
  });
  window.addEventListener('lets-todo:privacy-closed', () => {
    const page = privacyReturnPage; privacyReturnPage = null;
    if (page) showPage(page);
  });
  window.letsTodoExports = {
    tasks: () => ({ exportedAt: new Date().toISOString(), profile: { name: profile.name, emoji: profile.emoji }, tasks }),
    statistics: () => ({ exportedAt: new Date().toISOString(), periods: Object.fromEntries(['week', 'month', 'all'].map(period => { const bounds = periodBounds(period); const habits = habitStatistics(bounds); return [period, { completedTasks: completedTaskCount(bounds), achievedHabitGoals: habits.reached, habitRegularityPercent: habits.percent, habits: habits.rows.map(row => ({ name: row.name, achievedDays: row.reached, eligibleDays: row.eligibleDays, percent: row.percent })), eventsTotal: eventCount(bounds) }]; })) }),
  };
  function renderTaskFilters(sourceTasks, visibleCount) {
    const tags = [...new Set(tasks.filter(task => !task.archiveClearedAt).flatMap(task => task.tags || []))].sort((left, right) => left.localeCompare(right, 'ru'));
    $('task-filter-tags').innerHTML = tags.length ? tags.map(tag => `<button class="${selectedTaskTags.has(tag) ? 'active' : ''}" type="button" data-filter-tag="${escape(tag)}">#${escape(tag)}</button>`).join('') : '<span class="task-filter-empty">Меток пока нет</span>';
    document.querySelectorAll('[data-filter-priority]').forEach(button => button.classList.toggle('active', button.dataset.filterPriority === selectedTaskPriority));
    const hiddenFilterActive = showHiddenTasks;
    $('task-filter-show-hidden').checked = hiddenFilterActive;
    const activeFilters = selectedTaskTags.size + (selectedTaskPriority ? 1 : 0) + (hiddenFilterActive ? 1 : 0);
    renderTaskFilterSummary(sourceTasks.length, visibleCount);
    $('task-filter-button').classList.toggle('has-filters', Boolean(activeFilters) || taskViewMode === 'running');
  }
  function renderTaskFilterSummary(totalCount, visibleCount) {
    const activeFilters = selectedTaskTags.size || selectedTaskPriority || showHiddenTasks;
    $('task-filter-summary').textContent = activeFilters ? `Показано ${visibleCount} из ${totalCount}` : `Вид списка: ${taskViewMode === 'running' ? 'Running list' : 'Список'}`;
  }
  const taskNavigationPeriod = () => taskCalendarVisible ? (taskCalendarMonth ? 'month' : 'week') : 'day';
  function renderTaskWeek(animate = false) {
    const body = $('task-calendar-body');
    const grid = $('task-week-days');
    const shouldAnimate = taskCalendarVisible && (animate || Boolean(taskCalendarAnimation)) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const previousHeight = shouldAnimate ? body.getBoundingClientRect().height : 0;
    const outgoingDays = shouldAnimate && !taskCalendarMonth ? [...grid.children].slice(7) : [];
    taskCalendarAnimation?.cancel();
    taskCalendarAnimation = null;
    body.classList.remove('is-animating');
    const selected = new Date(`${selectedTaskDate}T12:00:00`);
    const start = new Date(selected);
    if (taskCalendarMonth) start.setDate(1);
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    const length = taskCalendarMonth ? Math.ceil(((new Date(selected.getFullYear(), selected.getMonth(), 1).getDay() + 6) % 7 + new Date(selected.getFullYear(), selected.getMonth() + 1, 0).getDate()) / 7) * 7 : 7;
    const end = new Date(start); end.setDate(end.getDate() + 6);
    const monthLabel = date => new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(date);
    $('current-date-heading').textContent = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' }).format(selected);
    $('date-label').textContent = formatDate(selectedTaskDate);
    const shortDate = date => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date);
    const sameYear = start.getFullYear() === end.getFullYear();
    const rangeStart = start.getMonth() === end.getMonth() && sameYear ? start.getDate() : `${shortDate(start)}${sameYear ? '' : ` ${start.getFullYear()}`}`;
    const weekRange = `${rangeStart} — ${shortDate(end)}`;
    const navigationPeriod = taskNavigationPeriod();
    $('task-week-label').innerHTML = navigationPeriod === 'day' ? escape(formatTaskDate(selectedTaskDate)) : navigationPeriod === 'month' ? escape(monthLabel(selected)) : `${escape(weekRange)}<span class="${sameYear ? 'task-week-year' : ''}"> ${end.getFullYear()}</span>`;
    $('task-week-label').title = navigationPeriod === 'day' ? formatDate(selectedTaskDate) : navigationPeriod === 'month' ? monthLabel(selected) : `${weekRange} ${end.getFullYear()}`;
    $('task-calendar-mode').setAttribute('aria-expanded', String(taskCalendarMonth));
    $('task-calendar-mode').setAttribute('aria-label', taskCalendarMonth ? 'Свернуть календарь до недели' : 'Развернуть календарь на месяц');
    $('task-calendar-mode').title = $('task-calendar-mode').getAttribute('aria-label');
    document.querySelector('.task-day-navigation').setAttribute('aria-label', { day: 'Переключение дней', week: 'Переключение недель', month: 'Переключение месяцев' }[navigationPeriod]);
    document.querySelectorAll('[data-task-period]').forEach(button => {
      const previous = Number(button.dataset.taskPeriod) < 0;
      button.title = { day: previous ? 'Предыдущий день' : 'Следующий день', week: previous ? 'Предыдущая неделя' : 'Следующая неделя', month: previous ? 'Предыдущий месяц' : 'Следующий месяц' }[navigationPeriod];
      button.setAttribute('aria-label', button.title);
    });
    $('task-week-days').closest('.task-week-calendar').classList.toggle('task-calendar-month', taskCalendarMonth);
    $('task-go-today').disabled = selectedTaskDate === today();
    $('task-week-days').innerHTML = Array.from({ length }, (_, index) => {
      const date = new Date(start); date.setDate(date.getDate() + index);
      const key = toIsoDate(date);
      const dayTasks = tasks.map(taskListView).filter(task => !task.archiveClearedAt && (task.dueDate === key || (!task.dueDate && key === today())));
      const done = dayTasks.filter(task => task.completed).length;
      const outside = taskCalendarMonth && date.getMonth() !== selected.getMonth();
      return `<button class="week-day ${key === selectedTaskDate ? 'selected' : ''} ${key === today() ? 'is-today' : ''} ${dayTasks.length ? 'has-tasks' : ''} ${outside ? 'outside' : ''}" type="button" data-task-date="${key}" aria-label="${escape(formatDate(key))}${key === today() ? ', сегодня' : ''}, выполнено задач: ${done} из ${dayTasks.length}" aria-pressed="${key === selectedTaskDate}" ${key === today() ? 'aria-current="date"' : ''}><span class="week-number">${date.getDate()}</span></button>`;
    }).join('');
    const currentDay = grid.querySelector('[aria-current="date"]');
    const todayWeekday = currentDay ? (new Date(`${today()}T12:00:00`).getDay() + 6) % 7 : -1;
    [...$('task-calendar-weekdays').children].forEach((label, index) => label.classList.toggle('is-today', index === todayWeekday));
    const targetHeight = body.getBoundingClientRect().height;
    if (!shouldAnimate || Math.abs(previousHeight - targetHeight) < 1) return;
    // Keep outgoing rows visible while the viewport closes, but remove them from interaction.
    outgoingDays.forEach(day => {
      day.inert = true;
      day.setAttribute('aria-hidden', 'true');
      day.removeAttribute('data-task-date');
      day.removeAttribute('aria-current');
      day.classList.remove('selected');
      grid.append(day);
    });
    body.classList.add('is-animating');
    const animation = body.animate([{ height: `${previousHeight}px` }, { height: `${targetHeight}px` }], {
      duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both',
    });
    taskCalendarAnimation = animation;
    animation.finished.then(() => {
      if (taskCalendarAnimation !== animation) return;
      outgoingDays.forEach(day => day.remove());
      taskCalendarAnimation = null;
      animation.cancel();
      body.classList.remove('is-animating');
    }, () => {});
  }
  function setTaskCalendarVisible(visible) {
    const panel = $('task-calendar-panel');
    const toggle = $('task-calendar-toggle');
    const previousHeight = panel.hidden ? 0 : panel.getBoundingClientRect().height;
    const previousMargin = panel.hidden ? 0 : parseFloat(getComputedStyle(panel).marginBottom);
    taskCalendarVisibilityAnimation?.cancel();
    taskCalendarVisibilityAnimation = null;
    taskCalendarVisible = visible;
    if (visible && panel.hidden) taskCalendarMonth = false;
    panel.hidden = false;
    panel.inert = !visible;
    toggle.setAttribute('aria-expanded', String(visible));
    toggle.setAttribute('aria-label', visible ? 'Скрыть календарь' : 'Показать календарь');
    toggle.title = toggle.getAttribute('aria-label');
    renderTaskWeek();
    const targetHeight = visible ? panel.getBoundingClientRect().height : 0;
    const targetMargin = visible ? parseFloat(getComputedStyle(panel).marginBottom) : 0;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(targetHeight - previousHeight) < 1) {
      panel.hidden = !visible;
      panel.classList.remove('is-animating');
      return;
    }
    panel.classList.add('is-animating');
    const animation = panel.animate([
      { height: `${previousHeight}px`, marginBottom: `${previousMargin}px` },
      { height: `${targetHeight}px`, marginBottom: `${targetMargin}px` },
    ], { duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both' });
    taskCalendarVisibilityAnimation = animation;
    animation.finished.then(() => {
      if (taskCalendarVisibilityAnimation !== animation) return;
      panel.hidden = !taskCalendarVisible;
      taskCalendarVisibilityAnimation = null;
      animation.cancel();
      panel.classList.remove('is-animating');
    }, () => {});
  }
  function selectTaskDate(key) {
    if (selectedTaskDate !== key) upcomingVisibleLimit = upcomingTaskLimit;
    selectedTaskDate = key;
    render();
    window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: key }));
  }
  function renderTaskCheck(task, className = 'task-check') {
    const subtasks = task.subtasks || [];
    const done = subtasks.filter(item => item.completed).length;
    const progress = subtasks.length ? done / subtasks.length * 100 : 0;
    const description = subtasks.length ? `Выполнено подзадач: ${done} из ${subtasks.length}` : '';
    return `<input class="${className} task-progress-check" type="checkbox" ${task.completed ? 'checked' : ''} style="--check-progress:${progress}%" aria-label="${task.completed ? 'Отменить выполнение задачи' : 'Выполнить задачу'}" ${description ? `aria-description="${description}" title="${description}"` : ''}>`;
  }
  function renderTaskRow(task, { compactDate = false } = {}) {
    const todayKey = today();
    const subtasks = task.subtasks || []; const completedSubtasks = subtasks.filter(item => item.completed).length;
    const subtaskMeta = subtasks.length ? `<span class="subtask-status">${icon('list-checks')} ${completedSubtasks}/${subtasks.length} подзадач</span>` : '';
    const editAttributes = field => `data-action="${field}" aria-label="Изменить ${field === 'date' ? 'дату' : field === 'time' ? 'время' : field === 'priority' ? 'срочность' : 'тег'}" aria-haspopup="dialog" aria-controls="task-property-popover" aria-expanded="false"`;
    const dateMeta = !task.dueDate
      ? ''
      : task.dueDate < todayKey
        ? `<button class="due-badge due-badge--date${overdue(task) ? ' overdue' : ''}" ${editAttributes('date')} type="button">${icon('calendar')} ${escape(formatDate(task.dueDate))}</button>`
        : compactDate ? `<button class="due-badge due-badge--date" ${editAttributes('date')} type="button" title="Изменить дату: ${escape(formatDate(task.dueDate))}" aria-description="${escape(formatDate(task.dueDate))}">${icon('calendar')} ${escape(formatTaskDate(task.dueDate))}</button>` : '';
    const dueMeta = task.dueTime ? `<button class="due-badge due-badge--time" ${editAttributes('time')} type="button">${icon('clock')} ${escape(task.dueTime)}${task.endTime ? `–${escape(task.endTime)}` : ''}</button>` : '';
    const priorityLabels = window.letsTodoTaskProperties.priorities;
    const priorityMeta = task.priority ? `<button type="button" class="priority-badge priority-badge--${escape(task.priority)}" ${editAttributes('priority')}>${icon('flag')} ${priorityLabels[task.priority]}</button>` : '';
    const tagMeta = (task.tags || []).map(tag => `<span class="task-tag">${icon('hash')}${escape(tag)}</span>`).join('');
    const taskMeta = `${task.startedAt && !task.completed ? '<span class="task-started-state">В работе</span>' : ''}${dateMeta}${dueMeta}${priorityMeta}${tagMeta}`;
    const inlineSubtasks = subtasks.length ? `<div class="inline-subtasks">${subtasks.map(subtask => `<label class="inline-subtask ${subtask.completed ? 'is-completed' : ''}" data-subtask-id="${escape(subtask.id)}"><input class="subtask-check" type="checkbox" ${subtask.completed ? 'checked' : ''} aria-label="Выполнить подзадачу"><span>${escape(subtask.title)}</span></label>`).join('')}</div>` : '';
    return `<article class="task ${task.completed ? 'completed' : ''}" data-id="${escape(task.id)}" role="button" tabindex="0" title="Нажмите, чтобы открыть карточку">${renderTaskCheck(task)}<div class="task-body"><div class="task-heading"><div class="task-title">${renderTaskText(task.title)}</div>${renderTaskRecurrence(task)}${subtaskMeta}</div>${renderTaskDescription(task)}${inlineSubtasks}${taskMeta ? `<div class="task-meta task-schedule">${taskMeta}</div>` : ''}</div></article>`;
  }
  const runningDate = value => value == null ? null : toIsoDate(new Date(value));
  function runningCompletions(task) {
    const records = task.runningCompletions || [];
    if (task.recurrence) return (task.completionHistory || []).map(at => ({ ...records.find(record => record.at === at), at, date: runningDate(at) }));
    return task.completed ? [{ ...records[0], at: task.completedAt, date: runningDate(task.completedAt) || task.dueDate || today() }] : [];
  }
  function toggleRunningCompletion(task, date) {
    const record = runningCompletions(task).find(item => item.date === date);
    if (!record) { completeTask(task, true, date); return; }
    if (!task.recurrence || pendingRecurringCompletions.get(task.id)?.completedAt === record.at) { completeTask(task, false); return; }
    const latest = (task.completionHistory || []).at(-1) === record.at;
    task.completionHistory = (task.completionHistory || []).filter(at => at !== record.at);
    task.runningCompletions = (task.runningCompletions || []).filter(item => item.at !== record.at);
    if (latest && record.nextDueDate === task.dueDate) { task.dueDate = record.fromDate; task.reminderSentFor = record.reminderSentFor; }
    save(); render();
  }
  function renderRunningList(sourceTasks, totalCount) {
    const active = document.activeElement;
    const activeRow = active?.closest('#running-list [data-id], #running-list [data-running-habit]');
    let activeSelector = null;
    if (activeRow) {
      const rowSelector = activeRow.dataset.runningHabit ? `[data-running-habit="${CSS.escape(activeRow.dataset.runningHabit)}"]` : activeRow.dataset.subtaskId ? `[data-id="${CSS.escape(activeRow.dataset.id)}"][data-subtask-id="${CSS.escape(activeRow.dataset.subtaskId)}"]` : `.running-task[data-id="${CSS.escape(activeRow.dataset.id)}"]`;
      if (active.matches('[data-running-edit]')) activeSelector = `${rowSelector} [data-running-edit="${active.dataset.runningEdit}"]`;
      else if (active.matches('[data-running-date]')) activeSelector = `${rowSelector} [data-running-date="${active.dataset.runningDate}"]`;
      else if (active.matches('[data-running-habit-date]')) activeSelector = `${rowSelector} [data-running-habit-date="${active.dataset.runningHabitDate}"]`;
    }
    const activeSelection = activeSelector && active.matches('textarea') ? [active.selectionStart, active.selectionEnd] : null;
    const start = new Date(`${selectedTaskDate}T12:00:00`);
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const days = weekdays.map((label, index) => {
      const date = new Date(start); date.setDate(date.getDate() + index);
      return { label, number: date.getDate(), key: toIsoDate(date) };
    });
    const first = days[0].key, last = days[6].key;
    const currentWeek = first <= today() && today() <= last;
    const inWeek = date => date >= first && date <= last;
    const rawTasks = new Map(tasks.map(task => [task.id, task]));
    const weekTasks = sourceTasks.filter(task => {
      const raw = rawTasks.get(task.id);
      return inWeek(raw.dueDate) || runningCompletions(raw).some(record => inWeek(record.date) || inWeek(record.fromDate)) ||
        (raw.runningMoves || []).some(move => inWeek(move.from)) ||
        (raw.subtasks || []).some(subtask => subtask.completed && inWeek(runningDate(subtask.completedAt))) ||
        (!raw.completed && (!raw.dueDate || (currentWeek && raw.dueDate < first)));
    })
      .sort((left, right) => {
        const leftTask = rawTasks.get(left.id), rightTask = rawTasks.get(right.id);
        const rank = task => !task.dueDate ? 2 : task.dueDate >= today() ? 0 : 1;
        const leftRank = rank(leftTask), rightRank = rank(rightTask);
        const dates = leftRank === 1 ? (rightTask.dueDate || '').localeCompare(leftTask.dueDate || '') : (leftTask.dueDate || '').localeCompare(rightTask.dueDate || '');
        return compareCompletionOrder(left, right) || leftRank - rightRank || dates || (leftTask.dueTime || '99:99').localeCompare(rightTask.dueTime || '99:99');
      });
    const done = weekTasks.filter(task => runningCompletions(rawTasks.get(task.id)).some(record => inWeek(record.date))).length;
    const heading = days.map(day => `<th scope="col" class="running-day-heading${day.key === today() ? ' is-today' : ''}"><button type="button" data-running-select="${day.key}" aria-label="${escape(formatDate(day.key))}" aria-pressed="${day.key === selectedTaskDate}"><span>${day.label}</span><strong>${day.number}</strong></button></th>`).join('');
    const editor = (type, id, title, subtaskId = '') => `<textarea class="running-title-editor${type === 'subtask' ? ' running-subtask-title' : ''}" data-running-edit="${type}" data-edit-key="${escape(runningEditKey(type, id, subtaskId))}" rows="1" aria-label="${escape(`${type === 'habit' ? 'Название привычки' : type === 'subtask' ? 'Текст подзадачи' : 'Текст задачи'}: ${title}`)}" spellcheck="false">${escape(runningEdits.get(runningEditKey(type, id, subtaskId)) ?? title)}</textarea>`;
    const cell = (day, state, label, attributes = '', value = '', disabled = false) => `<td class="running-day-cell${day.key === today() ? ' is-today' : ''}"><button type="button" ${attributes} class="running-day-button${state !== 'empty' ? ` is-${state}` : ''}" aria-label="${escape(label)}" title="${escape(label)}" aria-pressed="${state === 'completed'}" ${disabled ? 'disabled' : ''}>${value || (state === 'completed' ? icon('check') : state === 'moved' ? icon('arrow-right') : state === 'planned' ? '<span class="running-planned-dot" aria-hidden="true"></span>' : '<span class="running-empty-mark" aria-hidden="true">·</span>')}</button></td>`;
    const rows = weekTasks.map(task => {
      const raw = rawTasks.get(task.id);
      const completions = runningCompletions(raw);
      const moves = new Map((raw.runningMoves || []).map(move => [move.from, move.to]));
      completions.forEach(record => { const from = record.fromDate || raw.dueDate; if (from && from !== record.date) moves.set(from, record.date); });
      const meta = !task.dueDate ? '' : task.dueDate < first ? `Просрочено · ${formatTaskDate(task.dueDate)}` : task.dueTime || '';
      const cells = days.map(day => {
        const completed = completions.some(record => record.date === day.key);
        const planned = !raw.completed && raw.dueDate === day.key;
        const moved = moves.has(day.key);
        const state = completed ? 'completed' : planned ? 'planned' : moved ? 'moved' : 'empty';
        const transfer = moved ? `Перенесено ${moves.get(day.key) ? `на ${formatTaskDate(moves.get(day.key))}` : 'без даты'}. ` : '';
        return cell(day, state, `${transfer}${completed ? 'Отменить выполнение' : 'Выполнить'} ${formatDate(day.key)}: ${task.title}. Shift + нажатие: перенести`, `data-running-date="${day.key}"`);
      }).join('');
      const subtasks = (raw.subtasks || []).map(subtask => {
        const completedDate = subtask.completed ? runningDate(subtask.completedAt) || task.dueDate || today() : null;
        const subcells = days.map(day => {
          const completed = completedDate === day.key;
          const state = completed ? 'completed' : !subtask.completed && task.dueDate === day.key ? 'planned' : subtask.completed && task.dueDate === day.key && completedDate !== day.key ? 'moved' : 'empty';
          return cell(day, state, `${completed ? 'Отменить выполнение подзадачи' : 'Выполнить подзадачу'} ${formatDate(day.key)}: ${subtask.title}`, `data-running-date="${day.key}"`);
        }).join('');
        return `<tr class="running-subtask${subtask.completed ? ' completed' : ''}" data-id="${escape(task.id)}" data-subtask-id="${escape(subtask.id)}"><th scope="row" class="running-task-heading"><div class="running-task-content"><input class="subtask-check running-subtask-check" type="checkbox" ${subtask.completed ? 'checked' : ''} aria-label="${escape(`Выполнить подзадачу: ${subtask.title}`)}">${editor('subtask', task.id, subtask.title, subtask.id)}</div></th>${subcells}</tr>`;
      }).join('');
      return `<tr class="running-task${raw.completed && !raw.recurrence ? ' completed' : ''}" data-id="${escape(task.id)}"><th scope="row" class="running-task-heading"><div class="running-task-content">${renderTaskCheck(task)}<div class="running-task-title">${editor('task', task.id, task.title)}${renderTaskDescription(task)}${meta ? `<small>${escape(meta)}</small>` : ''}</div>${renderTaskRecurrence(task)}<button type="button" class="running-row-detail" data-running-open aria-label="Открыть карточку задачи" title="Открыть карточку">${icon('arrow-up-right')}</button></div></th>${cells}</tr>${subtasks}`;
    }).join('');
    const habitRows = (window.letsTodoHabitRunningList?.snapshot(days.map(day => day.key)) || []).map(habit => {
      const cells = days.map(day => {
        const count = habit.counts[day.key], completed = count >= habit.goal;
        const disabled = habit.createdAt && day.key < runningDate(habit.createdAt);
        const label = `${habit.name}, ${formatDate(day.key)}: ${count} из ${habit.goal}. ${completed ? 'Отменить выполнение' : 'Добавить отметку'}${habit.goal > 1 ? '. Shift + нажатие: уменьшить' : ''}`;
        return cell(day, completed ? 'completed' : count ? 'planned' : 'empty', label, `data-running-habit-date="${day.key}"`, habit.goal > 1 && !completed ? `<span class="running-habit-count">${count}/${habit.goal}</span>` : '', disabled);
      }).join('');
      return `<tr class="running-habit" data-running-habit="${escape(habit.id)}" style="--entry-color:${escape(habit.color)}"><th scope="row" class="running-task-heading"><div class="running-task-content"><span class="running-habit-dot" aria-hidden="true"></span><div class="running-task-title">${editor('habit', habit.id, habit.name)}<small>${habit.goal > 1 ? `Цель: ${habit.goal} за день` : 'Ежедневно'}</small></div><button type="button" class="running-row-detail" data-running-habit-open aria-label="Открыть привычку" title="Открыть привычку">${icon('arrow-up-right')}</button></div></th>${cells}</tr>`;
    }).join('');
    const draftRow = `<tr class="running-draft-row"><th scope="row" class="running-task-heading"><div class="running-task-content"><span class="running-draft-icon" aria-hidden="true">${icon('plus')}</span><input id="running-task-input" class="running-draft-input" type="text" placeholder="Добавить задачу…" aria-label="Новая задача" value="${escape(runningDraft)}" autocomplete="off"></div></th>${days.map(day => cell(day, 'empty', `Добавить задачу и выполнить ${formatDate(day.key)}`, `data-running-create="${day.key}"`)).join('')}</tr>`;
    const scrollLeft = $('running-list').querySelector('.running-list-scroll')?.scrollLeft || 0;
    const draftFocused = document.activeElement?.id === 'running-task-input';
    const draftSelection = draftFocused ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
    $('running-list').innerHTML = `<header class="running-list-heading"><h2>На неделю</h2><div class="running-list-tools"><span>${done}/${weekTasks.length} задач</span><button type="button" data-running-add-habit aria-label="Добавить привычку" title="Добавить привычку">${icon('repeat')}</button></div></header><p class="running-list-hint">Нажмите на день, чтобы выполнить. Shift + нажатие — перенести.<span class="running-legend">● Запланировано · → Перенесено · ✓ Выполнено</span></p><div class="running-list-scroll" role="region" aria-label="Таблица задач и привычек на неделю" tabindex="0"><table class="running-list-table"><caption class="visually-hidden">Задачи и дни недели: ${escape(formatTaskDate(first))} — ${escape(formatDate(last))}</caption><colgroup><col class="running-task-column">${days.map(() => '<col class="running-day-column">').join('')}</colgroup><thead><tr><th scope="col" class="running-task-heading">Задача / привычка</th>${heading}</tr></thead><tbody>${habitRows}${rows}${draftRow}</tbody></table></div>`;
    $('running-list').querySelector('.running-list-scroll').scrollLeft = scrollLeft;
    if (draftFocused) { $('running-task-input').focus({ preventScroll: true }); $('running-task-input').setSelectionRange(...draftSelection); }
    sizeRunningEditors();
    if (activeSelector) {
      const next = $('running-list').querySelector(activeSelector);
      next?.focus({ preventScroll: true });
      if (next && activeSelection) next.setSelectionRange(...activeSelection);
    }
    renderTaskFilterSummary(totalCount, weekTasks.length);
  }
  function sizeRunningEditors() {
    if ($('running-list').hidden) return;
    $('running-list').querySelectorAll('.running-title-editor').forEach(field => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; });
  }
  const archiveTasks = () => tasks.filter(task => task.completed && !task.archiveClearedAt);
  function renderArchive() {
    const archivedTasks = archiveTasks();
    const archivedHabits = window.letsTodoHabitArchive?.entries() || [];
    const entries = [
      ...archivedTasks.map(task => ({ at: task.completedAt || 0, html: renderTaskRow(task) })),
      ...archivedHabits.map(entry => ({ at: entry.archivedAt, html: window.letsTodoHabitArchive.row(entry) })),
    ].sort((left, right) => new Date(right.at).getTime() - new Date(left.at).getTime());
    $('archive-count').textContent = entries.length;
    $('clear-completed').disabled = !entries.length;
    $('archive-list').innerHTML = entries.length ? entries.map(entry => entry.html).join('') : '<div class="empty">Архив пуст</div>';
  }
  function renderUpcomingDay(key, dayTasks, todayKey) {
    const tomorrow = new Date(`${todayKey}T12:00:00`); tomorrow.setDate(tomorrow.getDate() + 1);
    const date = new Date(`${key}T12:00:00`);
    const label = key === toIsoDate(tomorrow) ? 'Завтра' : new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', ...(date.getFullYear() !== Number(todayKey.slice(0, 4)) ? { year: 'numeric' } : {}) }).format(date);
    return `<div class="upcoming-day" data-upcoming-date="${key}"><h3 class="upcoming-day-label">${escape(label)}</h3>${dayTasks.map(task => renderTaskRow(task, { compactDate: true })).join('')}</div>`;
  }
  function groupUpcomingTasks(items) {
    const days = new Map();
    items.forEach(task => {
      if (!days.has(task.dueDate)) days.set(task.dueDate, []);
      days.get(task.dueDate).push(task);
    });
    return days;
  }
  function renderUpcomingTasks(upcomingTasks, todayKey) {
    if (!upcomingTasks.length) return '';
    const groups = [...groupUpcomingTasks(upcomingTasks.slice(0, upcomingVisibleLimit))].map(([key, dayTasks]) => renderUpcomingDay(key, dayTasks, todayKey)).join('');
    const remaining = upcomingTasks.length - upcomingTaskState.renderedCount;
    const more = remaining > 0 ? `<button id="upcoming-tasks-more" class="upcoming-tasks-more" type="button" data-upcoming-more aria-controls="upcoming-task-groups">Показать ещё · ${remaining}${icon('chevron-down')}</button>` : '';
    return `<section class="upcoming-tasks" aria-label="Предстоящие задачи"><div id="upcoming-task-groups">${groups}</div>${more}</section>`;
  }
  const upcomingTaskObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting && entry.target === $('upcoming-tasks-more'))) loadMoreUpcomingTasks();
  }, { root: document.querySelector('.app-shell'), rootMargin: '0px 0px 180px 0px' });
  function loadMoreUpcomingTasks() {
    const container = $('upcoming-task-groups');
    const more = $('upcoming-tasks-more');
    if (!container || !more || selectedTaskDate !== today()) return;
    const state = upcomingTaskState;
    const nextCount = Math.min(state.items.length, state.renderedCount + upcomingTaskPageSize);
    const nextPage = state.items.slice(state.renderedCount, nextCount);
    if (!nextPage.length) return;
    // Append only the next page, keeping existing rows, keyboard focus and editors intact.
    for (const [key, dayTasks] of groupUpcomingTasks(nextPage)) {
      const lastDay = container.lastElementChild;
      if (lastDay?.dataset.upcomingDate === key) lastDay.insertAdjacentHTML('beforeend', dayTasks.map(task => renderTaskRow(task, { compactDate: true })).join(''));
      else container.insertAdjacentHTML('beforeend', renderUpcomingDay(key, dayTasks, today()));
    }
    upcomingVisibleLimit = nextCount;
    state.renderedCount = nextCount;
    renderTaskFilterSummary(state.totalTaskCount, state.dayTaskCount + nextCount);
    upcomingTaskObserver.unobserve(more);
    const remaining = state.items.length - nextCount;
    if (remaining > 0) {
      more.innerHTML = `Показать ещё · ${remaining}${icon('chevron-down')}`;
      upcomingTaskObserver.observe(more);
    } else {
      if (more === document.activeElement) {
        const nextRow = container.querySelector(`[data-id="${CSS.escape(nextPage[0].id)}"]`);
        nextRow?.focus({ preventScroll: true });
      }
      more.remove();
    }
  }
  function render() {
    syncCompletionPresentation();
    upcomingTaskObserver.disconnect();
    taskPropertyPopover.close();
    renderTaskWeek();
    const availableTasks = tasks.map(taskListView).filter(task => !task.archiveClearedAt);
    const active = availableTasks.filter(task => !task.completed || isCompletionPending(task) || completedToday(task));
    const archived = availableTasks.filter(task => task.completed && !isCompletionPending(task));
    const activeWithHidden = [...new Map([...active, ...archived].map(task => [task.id, task])).values()];
    const sourceTasks = showHiddenTasks ? activeWithHidden : active;
    const todayKey = today();
    const matchesTaskFilters = task => {
      const matchesTag = !selectedTaskTags.size || (task.tags || []).some(tag => selectedTaskTags.has(tag));
      const matchesPriority = !selectedTaskPriority || task.priority === selectedTaskPriority;
      return matchesTag && matchesPriority;
    };
    const filteredTasks = sourceTasks.filter(matchesTaskFilters);
    const visible = filteredTasks.filter(task => (task.dueDate || todayKey) === selectedTaskDate || (selectedTaskDate === todayKey && task.dueDate < todayKey && (!task.completed || isCompletionPending(task) || completedToday(task))));
    const upcomingTasks = selectedTaskDate === todayKey ? filteredTasks.filter(task => (!task.completed || isCompletionPending(task) || completedToday(task)) && task.dueDate > todayKey)
      .sort((left, right) => left.dueDate.localeCompare(right.dueDate) || compareCompletionOrder(left, right) || (left.dueTime || '99:99').localeCompare(right.dueTime || '99:99')) : [];
    if (!upcomingTasks.length) upcomingVisibleLimit = upcomingTaskLimit;
    upcomingTaskState = { items: upcomingTasks, renderedCount: Math.min(upcomingVisibleLimit, upcomingTasks.length), dayTaskCount: visible.length, totalTaskCount: sourceTasks.length };
    renderArchive();
    renderQuickTaskList([...active].sort(compareCompletionOrder));
    renderTaskFilters(sourceTasks, visible.length + upcomingTaskState.renderedCount);
    $('profile-badge-emoji').textContent = profile.emoji || '🙂';
    $('open-profile').setAttribute('aria-label', `Открыть профиль: ${profile.name || 'Мой профиль'}`);
    $('open-profile').title = profile.name || 'Мой профиль';
    if (workspaceDialog.open && !$('profile-page').hidden) renderProfile();
    if (workspaceDialog.open && !$('statistics-page').hidden) renderStatistics();
    const groupTasksByTime = groupTasks => [...groupTasks].sort((left, right) => {
      const completedOrder = compareCompletionOrder(left, right);
      if (completedOrder) return completedOrder;
      const leftUndated = !left.dueDate, rightUndated = !right.dueDate;
      if (leftUndated !== rightUndated) return leftUndated ? 1 : -1;
      return (left.dueTime || '99:99').localeCompare(right.dueTime || '99:99');
    });
    const dateLabel = key => {
      const date = new Date(`${key}T12:00:00`);
      const offset = Math.round((date - new Date(`${todayKey}T12:00:00`)) / 86400000);
      if (offset === 0) return `Сегодня · ${formatTaskDate(key)}`;
      if (offset === 1) return `Завтра · ${formatTaskDate(key)}`;
      if (offset === 2) return `Послезавтра · ${formatTaskDate(key)}`;
      return formatTaskDate(key);
    };
    const groups = [];
    const hiddenTaskIds = new Set(showHiddenTasks ? visible.filter(task => task.completed && !isCompletionPending(task) && !completedToday(task)).map(task => task.id) : []);
    const groupedVisible = visible.filter(task => !hiddenTaskIds.has(task.id));
    const belongsToToday = task => task.dueDate === selectedTaskDate || (!task.dueDate && selectedTaskDate === todayKey);
    const todayTasks = groupedVisible.filter(belongsToToday);
    const todayTaskIds = new Set(todayTasks.map(task => task.id));
    groups.push({ key: 'today', label: dateLabel(selectedTaskDate), tasks: groupTasksByTime(todayTasks) });
    const remainingVisible = groupedVisible.filter(task => !todayTaskIds.has(task.id));
    const overdueTasks = remainingVisible.filter(task => task.dueDate && task.dueDate < todayKey);
    if (overdueTasks.length) groups.push({ key: 'overdue', label: 'Просроченные', tasks: groupTasksByTime(overdueTasks).sort((left, right) => compareCompletionOrder(left, right) || right.dueDate.localeCompare(left.dueDate)) });
    if (hiddenTaskIds.size) groups.push({ key: 'hidden', label: 'Скрытые', tasks: groupTasksByTime(visible.filter(task => hiddenTaskIds.has(task.id))) });
    $('task-list').innerHTML = groups.map(group => {
      const groupTasks = group.tasks;
      const rows = groupTasks.map(task => renderTaskRow(task)).join('');
      const emptyToday = group.key === 'today' && !rows ? `<div class="today-empty">${selectedTaskDate === todayKey ? 'Сегодня задач нет' : 'На этот день задач нет'}</div>` : '';
      return `<div class="section-label section-label--${escape(group.key)}"><span>${escape(group.label)}</span>${group.key === 'today' ? '' : `<span>${groupTasks.length}</span>`}</div>${rows}${emptyToday}`;
    }).join('') + renderUpcomingTasks(upcomingTasks, todayKey);
    const moreUpcomingTasks = $('upcoming-tasks-more');
    const running = taskViewMode === 'running';
    $('tasks-page').classList.toggle('is-running-list', running);
    $('task-list').hidden = running;
    $('running-list').hidden = !running;
    document.querySelectorAll('[data-task-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.taskView === taskViewMode)));
    if (running) { renderTaskFilters(availableTasks, 0); renderRunningList(availableTasks.filter(matchesTaskFilters), availableTasks.length); }
    else if (moreUpcomingTasks) upcomingTaskObserver.observe(moreUpcomingTasks);
    window.letsTodoCompletionEffects?.refresh();
  }
  $('task-calendar-toggle').addEventListener('click', () => setTaskCalendarVisible(!taskCalendarVisible));
  let runningEditorWidth = 0;
  new ResizeObserver(([entry]) => {
    if (Math.abs(entry.contentRect.width - runningEditorWidth) < .5) return;
    runningEditorWidth = entry.contentRect.width;
    requestAnimationFrame(sizeRunningEditors);
  }).observe($('running-list'));
  document.querySelectorAll('[data-task-view]').forEach(button => button.addEventListener('click', () => {
    taskViewMode = button.dataset.taskView;
    localStorage.setItem(taskViewStorageKey, taskViewMode);
    render();
  }));
  $('running-list').addEventListener('click', event => {
    const textCell = event.target.closest('.running-task-heading');
    if (textCell && !event.target.closest('button, input, textarea')) { textCell.querySelector('[data-running-edit]')?.focus(); return; }
    const habitRow = event.target.closest('[data-running-habit]');
    const habitCell = event.target.closest('[data-running-habit-date]');
    if (habitRow && habitCell) {
      const id = habitRow.dataset.runningHabit, date = habitCell.dataset.runningHabitDate;
      window.letsTodoHabitRunningList?.change(id, date, event.shiftKey);
      $('running-list').querySelector(`[data-running-habit="${CSS.escape(id)}"] [data-running-habit-date="${date}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest('[data-running-habit-open]')) { window.letsTodoHabitRunningList?.open(habitRow.dataset.runningHabit); return; }
    if (event.target.closest('[data-running-add-habit]')) { $('add-habit-entry').click(); return; }
    const createCell = event.target.closest('[data-running-create]');
    if (createCell) { addRunningTask(createCell.dataset.runningCreate); return; }
    const day = event.target.closest('[data-running-select]');
    if (day) { selectTaskDate(day.dataset.runningSelect); $('running-list').querySelector(`[data-running-select="${day.dataset.runningSelect}"]`)?.focus({ preventScroll: true }); return; }
    const row = event.target.closest('[data-id]');
    const task = tasks.find(item => item.id === row?.dataset.id);
    if (!task) return;
    if (event.target.closest('[data-running-open]')) { openTaskDetail(task); return; }
    const cell = event.target.closest('[data-running-date]');
    if (!cell) return;
    const date = cell.dataset.runningDate;
    const subtaskId = row.dataset.subtaskId;
    if (subtaskId) {
      const subtask = task.subtasks?.find(item => item.id === subtaskId);
      if (!subtask) return;
      const completedDate = subtask.completed ? runningDate(subtask.completedAt) || taskListView(task).dueDate || today() : null;
      subtask.completed = completedDate !== date;
      subtask.completedAt = subtask.completed ? new Date(`${date}T12:00:00`).getTime() : null;
      save(); render();
    } else if (event.shiftKey) updateTaskProperty(task.id, 'date', date);
    else toggleRunningCompletion(task, date);
    const selector = subtaskId ? `[data-subtask-id="${CSS.escape(subtaskId)}"]` : '.running-task';
    $('running-list').querySelector(`${selector}[data-id="${CSS.escape(task.id)}"] [data-running-date="${date}"]`)?.focus({ preventScroll: true });
  });
  $('running-list').addEventListener('input', event => {
    if (event.target.id === 'running-task-input') runningDraft = event.target.value;
    if (event.target.matches('[data-running-edit]')) {
      runningEdits.set(event.target.dataset.editKey, event.target.value);
      event.target.style.height = 'auto'; event.target.style.height = `${event.target.scrollHeight}px`;
    }
  });
  function commitRunningEdit(field) {
    if (!field.matches('[data-running-edit]')) return;
    const key = field.dataset.editKey, value = field.value;
    runningEdits.set(key, value);
    // Let a click on a day finish before updating the row that contains it.
    setTimeout(() => {
      if (runningEdits.get(key) !== value) return;
      runningEdits.delete(key);
      const [type, id, subtaskId] = JSON.parse(key);
      const title = value.trim();
      if (!title) { render(); return; }
      if (type === 'habit') {
        const habit = window.letsTodoHabitRunningList?.snapshot([]).find(item => item.id === id);
        if (habit && habit.name !== title) window.letsTodoHabitRunningList.rename(id, title);
        return;
      }
      const task = tasks.find(item => item.id === id);
      const target = type === 'subtask' ? task?.subtasks?.find(item => item.id === subtaskId) : task;
      if (!target || target.title === title) return;
      target.title = title; save(); render();
      if (detailTaskId === id) renderTaskDetail();
    }, 0);
  }
  $('running-list').addEventListener('focusout', event => commitRunningEdit(event.target));
  $('running-list').addEventListener('keydown', event => {
    if (event.target.matches('[data-running-edit]') && !event.isComposing && ['Enter', 'Escape'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Escape') {
        const [type, id, subtaskId] = JSON.parse(event.target.dataset.editKey);
        const task = tasks.find(item => item.id === id);
        event.target.value = type === 'habit' ? window.letsTodoHabitRunningList?.snapshot([]).find(item => item.id === id)?.name || '' : type === 'subtask' ? task?.subtasks?.find(item => item.id === subtaskId)?.title || '' : task?.title || '';
      }
      commitRunningEdit(event.target); event.target.blur(); return;
    }
    if (event.target.id !== 'running-task-input' || event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault(); addRunningTask();
  });
  function addRunningTask(completionDate = null) {
    const raw = runningDraft.trim();
    if (!raw) { $('running-task-input').focus(); return; }
    runningDraft = '';
    createTask(raw, parseNaturalDate(raw), task => {
      if (completionDate) completeTask(task, true, completionDate);
      $('running-task-input')?.focus({ preventScroll: true });
    });
  }
  $('task-list').addEventListener('click', event => {
    if (event.target.closest('[data-upcoming-more]')) loadMoreUpcomingTasks();
  });
  function renderQuickTaskList(activeTasks) {
    $('quick-active-count').textContent = activeTasks.length;
    $('quick-task-list').innerHTML = activeTasks.length ? activeTasks.slice(0, 8).map(task => `<div class="quick-task-row" data-quick-task-id="${escape(task.id)}">${renderTaskCheck(task, 'quick-task-check')}<span class="quick-task-title">${renderTaskText(task.title)}</span>${renderTaskRecurrence(task)}${task.dueDate ? `<small>${escape(overdue(task) ? formatDate(task.dueDate) : formatTaskDate(task.dueDate))}${task.dueTime ? ` · ${escape(task.dueTime)}` : ''}</small>` : ''}</div>${(task.subtasks || []).map(subtask => `<label class="quick-subtask-row ${subtask.completed ? 'is-completed' : ''}" data-quick-task-id="${escape(task.id)}" data-quick-subtask-id="${escape(subtask.id)}"><input type="checkbox" ${subtask.completed ? 'checked' : ''}><span>${escape(subtask.title)}</span></label>`).join('')}`).join('') : '<div class="empty">Активных задач нет</div>';
  }
  $('task-week-days').addEventListener('click', event => {
    const button = event.target.closest('[data-task-date]');
    if (!button) return;
    selectTaskDate(button.dataset.taskDate);
    $('task-week-days').querySelector(`[data-task-date="${selectedTaskDate}"]`)?.focus({ preventScroll: true });
  });
  $('task-week-days').addEventListener('keydown', event => {
    const button = event.target.closest('[data-task-date]');
    if (!button || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const date = new Date(`${button.dataset.taskDate}T12:00:00`);
    const weekday = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() + (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'Home' ? -weekday : 6 - weekday));
    selectTaskDate(toIsoDate(date));
    $('task-week-days').querySelector(`[data-task-date="${selectedTaskDate}"]`)?.focus({ preventScroll: true });
  });
  $('task-go-today').addEventListener('click', () => selectTaskDate(today()));
  $('task-calendar-mode').addEventListener('click', () => { taskCalendarMonth = !taskCalendarMonth; renderTaskWeek(true); });
  document.querySelectorAll('[data-task-period]').forEach(button => button.addEventListener('click', () => {
    const date = new Date(`${selectedTaskDate}T12:00:00`);
    const offset = Number(button.dataset.taskPeriod);
    const navigationPeriod = taskNavigationPeriod();
    if (navigationPeriod === 'month') {
      const day = date.getDate();
      date.setDate(1);
      date.setMonth(date.getMonth() + offset);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(day, lastDay));
    } else date.setDate(date.getDate() + offset * (navigationPeriod === 'week' ? 7 : 1));
    selectTaskDate(toIsoDate(date));
  }));
  $('window-minimize').addEventListener('click', () => window.letsTodo?.minimizeWindow?.());
  $('window-maximize').addEventListener('click', () => window.letsTodo?.toggleMaximizeWindow?.());
  $('window-close').addEventListener('click', () => window.letsTodo?.closeWindow?.());
  $('task-filter-button').addEventListener('click', event => { const panel = $('task-filter-panel'); panel.hidden = !panel.hidden; event.currentTarget.classList.toggle('active', !panel.hidden); event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden)); });
  $('task-filter-panel').addEventListener('click', event => {
    const tagButton = event.target.closest('[data-filter-tag]');
    if (tagButton) { const tag = tagButton.dataset.filterTag; if (selectedTaskTags.has(tag)) selectedTaskTags.delete(tag); else selectedTaskTags.add(tag); upcomingVisibleLimit = upcomingTaskLimit; render(); return; }
    const priorityButton = event.target.closest('[data-filter-priority]');
    if (priorityButton) { selectedTaskPriority = selectedTaskPriority === priorityButton.dataset.filterPriority ? null : priorityButton.dataset.filterPriority; upcomingVisibleLimit = upcomingTaskLimit; render(); return; }
    if (event.target.closest('[data-filter-action="clear"]')) { selectedTaskTags.clear(); selectedTaskPriority = null; showHiddenTasks = false; upcomingVisibleLimit = upcomingTaskLimit; window.dispatchEvent(new CustomEvent('lets-todo:show-hidden-changed', { detail: false })); render(); }
  });
  $('task-filter-show-hidden').addEventListener('change', event => { showHiddenTasks = event.target.checked; upcomingVisibleLimit = upcomingTaskLimit; window.dispatchEvent(new CustomEvent('lets-todo:show-hidden-changed', { detail: showHiddenTasks })); render(); });
  window.addEventListener('lets-todo:show-hidden-visibility', event => { if (event.detail !== false || !showHiddenTasks) return; showHiddenTasks = false; render(); });
  $('open-profile').addEventListener('click', () => showPage('profile'));
  $('open-statistics').addEventListener('click', () => showPage('statistics'));
  const profileDialog = $('profile-editor-dialog');
  const profileEmojis = ['🙂', '😊', '😎', '🧠', '💻', '🎯', '🚀', '🔥', '🌿', '⭐', '🐱', '🦊'];
  let selectedProfileEmoji = profile.emoji || '🙂';
  const renderProfileEmojis = () => { $('profile-emoji-options').innerHTML = profileEmojis.map(emoji => `<button class="${emoji === selectedProfileEmoji ? 'selected' : ''}" type="button" data-profile-emoji="${emoji}">${emoji}</button>`).join(''); };
  $('edit-profile').addEventListener('click', () => { $('profile-name-input').value = profile.name || 'Мой профиль'; selectedProfileEmoji = profile.emoji || '🙂'; renderProfileEmojis(); profileDialog.showModal(); setTimeout(() => $('profile-name-input').focus(), 30); });
  $('profile-emoji-options').addEventListener('click', event => { const button = event.target.closest('[data-profile-emoji]'); if (!button) return; selectedProfileEmoji = button.dataset.profileEmoji; renderProfileEmojis(); });
  $('profile-editor-form').addEventListener('submit', event => { if (event.submitter?.value !== 'save') return; event.preventDefault(); const name = $('profile-name-input').value.trim(); if (!name) return; profile = { id: 'profile', name, emoji: selectedProfileEmoji }; localStorage.setItem(profileKey, JSON.stringify([profile])); window.dispatchEvent(new CustomEvent('lets-todo:data-changed')); renderProfile(); profileDialog.close(); });
  document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
  window.addEventListener('lets-todo:navigate', event => showPage(event.detail));
  document.querySelectorAll('[data-period]').forEach(button => button.addEventListener('click', () => { statsPeriod = button.dataset.period; document.querySelectorAll('[data-period]').forEach(item => item.classList.toggle('active', item === button)); renderStatistics(); }));
  $('open-settings').addEventListener('click', () => showPage('settings'));
  $('header-settings').addEventListener('click', () => showPage('settings'));
  const draftFields = { dueDate: $('draft-date'), dueTime: $('draft-time'), endTime: $('draft-end-time'), priority: $('draft-priority'), recurrence: $('draft-repeat'), tags: $('draft-tags') };
  const editedDraftFields = new Set();
  const refreshDraftOptionLabels = () => {
    const repeat = draftFields.recurrence;
    const priority = draftFields.priority;
    const tags = draftFields.tags.value.trim();
    const subtaskCount = $('draft-subtasks').value.split(/\r?\n/).filter(line => line.trim()).length;
    const labels = {
      date: draftFields.dueDate.value ? formatTaskDate(draftFields.dueDate.value) : 'Дата',
      time: draftFields.dueTime.value || 'Время',
      repeat: repeat.value ? repeat.selectedOptions[0].textContent : 'Повтор',
      priority: priority.value ? priority.selectedOptions[0].textContent : 'Приоритет',
      tags: tags || 'Теги',
      subtasks: subtaskCount ? `Подзадачи · ${subtaskCount}` : 'Подзадачи',
    };
    document.querySelectorAll('[data-draft-option]').forEach(button => {
      const label = labels[button.dataset.draftOption];
      button.querySelector('[data-draft-label]').textContent = label;
      button.title = label;
    });
  };
  const renderDraftTags = () => {
    const selected = parseTagText(draftFields.tags.value);
    renderTagChoices('draft-editor-tag-choices', selected);
  };
  ['draft-editor-tag-choices'].forEach(id => $(id).addEventListener('change', event => {
    const input = event.target.closest('[data-pick-tag]');
    if (!input) return;
    draftFields.tags.value = toggleTag(parseTagText(draftFields.tags.value), input.dataset.pickTag, input.checked).map(tag => `#${tag}`).join(', ');
    draftFields.tags.dispatchEvent(new Event('input', { bubbles: true }));
    ([...$(id).querySelectorAll('input')].find(item => item.dataset.pickTag.toLocaleLowerCase('ru-RU') === input.dataset.pickTag.toLocaleLowerCase('ru-RU')) || document.querySelector('[data-draft-option="tags"]')).focus({ preventScroll: true });
  }));
  draftFields.tags.addEventListener('input', renderDraftTags);
  const syncDraftFields = parsed => {
    Object.entries(draftFields).forEach(([key, input]) => {
      if (editedDraftFields.has(key)) return;
      if (key === 'tags') input.value = (parsed.tags || []).map(tag => `#${tag}`).join(', ');
      else if (key === 'recurrence') {
        const label = parsed.recurrence?.label || '';
        input.value = [...input.options].some(option => option.value === label) ? label : 'text';
        input.querySelector('[value="text"]').textContent = label || 'Из названия';
      } else input.value = parsed[key] || '';
    });
    refreshDraftOptionLabels();
    renderDraftTags();
  };
  Object.entries(draftFields).forEach(([key, input]) => input.addEventListener('input', () => { editedDraftFields.add(key); refreshDraftOptionLabels(); }));
  $('draft-subtasks').addEventListener('input', refreshDraftOptionLabels);
  const renderDraftPreview = (parsed, value = '') => {
    syncDraftFields(parsed);
    const raw = value.trim();
    const preview = $('task-draft-meta');
    $('quick-add').classList.toggle('has-draft', Boolean(raw));
    if (!raw) { preview.hidden = true; preview.innerHTML = ''; return; }
    const priorityLabels = { urgent: 'Срочно', important: 'Важно', 'not-urgent': 'Не срочно' };
    const parts = [];
    if (parsed.dueDate) parts.push(`<span class="draft-date">${icon('calendar')} ${escape(formatTaskDate(parsed.dueDate))}</span>`);
    if (parsed.dueTime) parts.push(`<span class="draft-time">${icon('clock')} ${escape(parsed.dueTime)}</span>`);
    if (parsed.recurrence) parts.push(`<span class="draft-repeat">${icon('repeat')} ${escape(parsed.recurrence.label || 'Повторяется')}</span>`);
    if (parsed.priority) parts.push(`<span class="draft-priority draft-priority--${escape(parsed.priority)}">${icon('flag')}${escape(priorityLabels[parsed.priority])}</span>`);
    (parsed.tags || []).forEach(tag => parts.push(`<span class="draft-tag">${icon('hash')}${escape(tag)}</span>`));
    preview.innerHTML = parts.join('');
    preview.hidden = !parts.length;
  };
  const inputFallbackDate = () => currentPage === 'tasks' && !document.body.classList.contains('quick-window') ? selectedTaskDate : null;
  const mainInput = window.letsTodoTaskComposer.attach(composer, { fallbackDate: inputFallbackDate, onChange: renderDraftPreview });
  let quickSelectedTags = [];
  let quickTagsEdited = false;
  const refreshQuickTagLabel = () => { $('quick-task-tag-value').textContent = quickSelectedTags.length ? quickSelectedTags.map(tag => `#${tag}`).join(', ') : 'Добавить теги'; };
  const renderQuickTags = () => { renderTagChoices('quick-task-tags', quickSelectedTags); refreshQuickTagLabel(); };
  $('quick-task-tags').addEventListener('change', event => {
    const input = event.target.closest('[data-pick-tag]');
    if (input) { quickTagsEdited = true; quickSelectedTags = toggleTag(quickSelectedTags, input.dataset.pickTag, input.checked); refreshQuickTagLabel(); }
  });
  const addQuickTag = () => {
    quickTagsEdited = true;
    quickSelectedTags = [...new Set([...quickSelectedTags, ...parseTagText($('quick-task-new-tag').value)])];
    $('quick-task-new-tag').value = ''; renderQuickTags();
  };
  $('quick-task-add-tag').addEventListener('click', addQuickTag);
  $('quick-task-new-tag').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); addQuickTag(); } });
  const quickInput = window.letsTodoTaskComposer.attach(quickComposer, { fallbackDate: () => $('quick-add-date').value || inputFallbackDate(), onChange: parsed => { if (!quickTagsEdited) quickSelectedTags = parsed.tags || []; renderQuickTags(); } });
  const clearDraftDescription = id => { const input = $(id); input.value = ''; input.hidden = true; input.style.height = ''; };
  const attachDraftDescription = (title, id, formId) => {
    const input = $(id);
    title.setAttribute('aria-description', `${title.getAttribute('aria-description') || ''} Tab — добавить подпись задачи.`);
    const resize = () => { input.style.height = 'auto'; input.style.height = `${input.scrollHeight}px`; };
    title.addEventListener('keydown', event => {
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || !title.textContent.trim()) return;
      event.preventDefault(); input.hidden = false; resize(); input.focus();
    });
    input.addEventListener('input', resize);
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault(); openCreatedTask = event.ctrlKey; $(formId).requestSubmit();
    });
  };
  attachDraftDescription(composer, 'task-draft-description', 'quick-add');
  attachDraftDescription(quickComposer, 'quick-task-description', 'quick-add-modal-form');
  const expandQuickAdd = () => {
    $('quick-add').classList.add('is-expanded');
    $('task-draft-options').hidden = false;
    renderDraftTags();
    composer.setAttribute('aria-expanded', 'true');
    $('draft-tag-suggestions').innerHTML = [...new Set(tasks.flatMap(task => task.tags || []))].sort((a, b) => a.localeCompare(b, 'ru')).map(tag => `<option value="#${escape(tag)}"></option>`).join('');
  };
  composer.addEventListener('focus', expandQuickAdd);
  composer.addEventListener('click', expandQuickAdd);
  const draftEditor = $('draft-property-editor');
  let draftEditorAnchor = null;
  const closeDraftEditor = (focus = false) => {
    const previous = draftEditorAnchor;
    draftEditorAnchor = null;
    if (draftEditor.matches(':popover-open')) draftEditor.hidePopover();
    draftEditor.hidden = true;
    previous?.setAttribute('aria-expanded', 'false');
    if (focus) previous?.focus({ preventScroll: true });
  };
  $('task-draft-options').addEventListener('click', event => {
    const button = event.target.closest('[data-draft-option]');
    if (!button) return;
    if (button === draftEditorAnchor) return closeDraftEditor(true);
    closeDraftEditor();
    window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: draftEditor }));
    draftEditorAnchor = button;
    const field = button.dataset.draftOption;
    const headings = { date: 'Дата', time: 'Время', repeat: 'Повтор', priority: 'Приоритет', tags: 'Теги', subtasks: 'Подзадачи' };
    $('draft-property-heading').textContent = headings[field];
    draftEditor.setAttribute('aria-label', headings[field]);
    draftEditor.querySelectorAll('[data-draft-editor-field]').forEach(group => { group.hidden = group.dataset.draftEditorField !== field; });
    draftEditor.hidden = false;
    draftEditor.showPopover();
    button.setAttribute('aria-expanded', 'true');
    const rect = button.getBoundingClientRect();
    draftEditor.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - draftEditor.offsetWidth - 8))}px`;
    draftEditor.style.top = `${Math.max(8, rect.top - draftEditor.offsetHeight - 8)}px`;
    draftEditor.querySelector('[data-draft-editor-field]:not([hidden]) input, [data-draft-editor-field]:not([hidden]) select, [data-draft-editor-field]:not([hidden]) textarea')?.focus();
  });
  draftEditor.querySelectorAll('[data-draft-editor-close], [data-draft-editor-apply]').forEach(button => button.addEventListener('click', () => closeDraftEditor(true)));
  document.addEventListener('pointerdown', event => {
    if (draftEditorAnchor && !draftEditor.contains(event.target) && !draftEditorAnchor.contains(event.target)) closeDraftEditor();
  });
  window.letsTodoNavigation = { back() {
    const popovers = [...document.querySelectorAll(':popover-open')];
    if (popovers.length) { popovers.at(-1).hidePopover(); return true; }
    const dialog = [...document.querySelectorAll('dialog[open]')].filter(node => node !== workspaceDialog).at(-1);
    if (dialog) {
      // Respect each dialog's cancellation logic, including rejecting a pending pairing.
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      return true;
    }
    const privacyClose = document.querySelector('#privacy-modal.is-open [data-privacy-close]');
    const editorClose = document.querySelector('#habit-editor-modal.is-open [data-editor-close]');
    if (privacyClose || editorClose) { (privacyClose || editorClose).click(); return true; }
    if (detailModal.classList.contains('is-open')) {
      if ($('task-detail-tag-picker').open) $('task-detail-tag-picker').open = false;
      else closeTaskDetail();
      return true;
    }
    if (quickAddModal.classList.contains('is-open')) { closeQuickAdd(); return true; }
    if (workspaceDialog.open) {
      const back = workspaceDialog.querySelector('.app-page:not([hidden]) .back-link[data-page]');
      if (back) back.click(); else workspaceDialog.close();
      return true;
    }
    if (!$('habit-detail-page').hidden) { $('habit-detail-page').querySelector('.back-link').click(); return true; }
    if (!$('task-filter-panel').hidden) { $('task-filter-button').click(); return true; }
    const calendar = $('task-calendar-panel');
    if (calendar && !calendar.hidden) { $('task-calendar-toggle').click(); return true; }
    return false;
  } };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && draftEditorAnchor) { event.preventDefault(); event.stopImmediatePropagation(); closeDraftEditor(true); }
  }, true);
  window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== draftEditor) closeDraftEditor(); });
  window.addEventListener('resize', () => closeDraftEditor());
  const insideQuickAdd = node => Boolean(node && ($('quick-add').contains(node) || mainInput.contains(node)));
  const resetQuickAdd = () => {
    if (!composer.textContent && !$('quick-add').classList.contains('is-expanded') && $('task-draft-description').hidden) return;
    editedDraftFields.clear();
    closeDraftEditor();
    mainInput.clear();
    clearDraftDescription('task-draft-description');
    $('draft-reminder').value = 'auto';
    $('draft-subtasks').value = '';
    refreshDraftOptionLabels();
    $('task-draft-options').hidden = true;
    $('quick-add').classList.remove('is-expanded');
    composer.setAttribute('aria-expanded', 'false');
    openCreatedTask = false;
  };
  document.addEventListener('pointerdown', event => {
    if (!insideQuickAdd(event.target)) resetQuickAdd();
  });
  document.addEventListener('focusout', event => {
    if (!insideQuickAdd(event.target)) return;
    // Let clicks on a highlight move focus into its floating editor first.
    setTimeout(() => { if (!insideQuickAdd(document.activeElement)) resetQuickAdd(); }, 0);
  });
  $('quick-add').addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); resetQuickAdd(); composer.blur(); }
  });
  pastePlainTextOnly(composer);
  $('quick-add-date').addEventListener('change', () => quickInput.refresh());
  window.addEventListener('lets-todo:task-date-changed', () => mainInput.refresh());
  composer.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); openCreatedTask = event.ctrlKey; $('quick-add').requestSubmit(); } });
  const createTask = (rawTitle, parsed, afterCreate, description = '', options = {}) => { const title = parsed.title || rawTitle; const task = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, title, description: description.trim() ? description : '', dueDate: parsed.dueDate || (currentPage === 'tasks' && selectedTaskDate !== today() && !document.body.classList.contains('quick-window') ? selectedTaskDate : null), dueTime: parsed.dueTime || null, endTime: parsed.endTime || null, recurrence: parsed.recurrence || null, priority: parsed.priority || null, tags: parsed.tags || [], reminderMinutes: parsed.dueTime ? 10 : 0, completed: false, inputParsed: true, createdAt: Date.now(), subtasks: [], ...options }; tasks.push(task); save(); render(); afterCreate?.(task); return task; };
  $('quick-add').addEventListener('submit', event => {
    event.preventDefault();
    const { raw, parsed } = mainInput.read();
    const rawTitle = raw.trim();
    if (!rawTitle) { expandQuickAdd(); composer.focus(); return; }
    const values = { ...parsed };
    ['dueDate', 'dueTime', 'endTime', 'priority'].forEach(key => { values[key] = draftFields[key].value || null; });
    if (values.dueTime && !values.dueDate) values.dueDate = inputFallbackDate() || today();
    const repeat = draftFields.recurrence.value;
    const repeatParsed = repeat && repeat !== 'text' ? window.letsTodoTaskLanguage.parse(repeat, { fallbackDate: values.dueDate || inputFallbackDate() }) : null;
    values.recurrence = repeat === 'text' ? parsed.recurrence : repeatParsed?.recurrence || null;
    if (values.recurrence && !values.dueDate) values.dueDate = repeatParsed?.dueDate || today();
    if (!values.dueTime) values.endTime = null;
    values.tags = [...new Set(draftFields.tags.value.split(/[,;\s]+/u).map(tag => tag.replace(/^#+/, '').toLocaleLowerCase('ru-RU')).filter(Boolean))];
    const reminder = $('draft-reminder').value;
    const options = {
      reminderMinutes: values.dueTime ? reminder === 'auto' ? 10 : Number(reminder) : 0,
      subtasks: $('draft-subtasks').value.split(/\r?\n/).map(title => title.trim()).filter(Boolean).map(title => ({ id: crypto.randomUUID(), title, completed: false })),
    };
    const shouldOpen = openCreatedTask;
    openCreatedTask = false;
    createTask(rawTitle, values, task => {
      resetQuickAdd();
      if (shouldOpen) openTaskDetail(task, true);
      else { composer.focus(); expandQuickAdd(); }
    }, $('task-draft-description').value, options);
  });
  pastePlainTextOnly(quickComposer);
  quickComposer.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); openCreatedTask = event.ctrlKey; $('quick-add-modal-form').requestSubmit(); } });
  $('quick-add-modal-form').addEventListener('submit', event => { event.preventDefault(); const { raw, parsed } = quickInput.read(); const rawTitle = raw.trim(); if (!rawTitle) return quickComposer.focus(); parsed.tags = [...quickSelectedTags]; const explicitDate = $('quick-add-date').value; const explicitTime = $('quick-add-time').value; const reminderMinutes = Number($('quick-add-reminder').value) || 0; createTask(rawTitle, parsed, task => { if (explicitDate && !parsed.dueDate) task.dueDate = explicitDate; if (explicitTime && !parsed.dueTime) { task.dueTime = explicitTime; task.dueDate ||= today(); } task.reminderMinutes = reminderMinutes; quickSelectedTags = []; quickTagsEdited = false; $('quick-task-new-tag').value = ''; quickInput.clear(); clearDraftDescription('quick-task-description'); save(); render(); closeQuickAdd(); }, $('quick-task-description').value); });
  $('clear-completed').addEventListener('click', () => {
    const archivedTasks = archiveTasks();
    if (!archivedTasks.length && !window.letsTodoHabitArchive?.entries().length) return;
    if (!confirm('Очистить архив задач и записей? Данные останутся в статистике.')) return;
    const clearedAt = Date.now();
    // Keep completion dates and habit history for statistics and device sync.
    archivedTasks.forEach(task => { task.archiveClearedAt = clearedAt; });
    window.letsTodoHabitArchive?.clear();
    save(); render();
  });
  const onTaskList = (type, handler) => ['task-list', 'archive-list'].forEach(id => $(id).addEventListener(type, handler));
  $('running-list').addEventListener('change', event => {
    if (!event.target.matches('.task-check, .running-subtask-check')) return;
    const id = event.target.closest('[data-id]')?.dataset.id;
    const task = tasks.find(item => item.id === id);
    if (!task) return;
    const subtaskId = event.target.closest('[data-subtask-id]')?.dataset.subtaskId;
    if (subtaskId) {
      const subtask = task.subtasks?.find(item => item.id === subtaskId);
      if (!subtask) return;
      subtask.completed = event.target.checked; subtask.completedAt = subtask.completed ? new Date(`${selectedTaskDate}T12:00:00`).getTime() : null;
      save(); render();
    } else completeTask(task, event.target.checked, event.target.checked ? selectedTaskDate : null);
    const selector = subtaskId ? `[data-subtask-id="${CSS.escape(subtaskId)}"] .running-subtask-check` : `.running-task[data-id="${CSS.escape(id)}"] .task-check`;
    $('running-list').querySelector(selector)?.focus({ preventScroll: true });
  });
  onTaskList('change', event => {
    const row = event.target.closest('[data-id]'); if (!row) return;
    const task = tasks.find(t => t.id === row.dataset.id); if (!task) return;
    const subtaskRow = event.target.closest('[data-subtask-id]');
    if (subtaskRow) { const subtask = task.subtasks?.find(item => item.id === subtaskRow.dataset.subtaskId); if (subtask) subtask.completed = event.target.checked; save(); render(); return; }
    completeTask(task, event.target.checked);
  });
  const detailModal = $('task-detail-modal');
  let taskDetailFromArchive = false;
  const closeTaskDetail = () => { detailModal.classList.remove('is-open'); detailModal.setAttribute('aria-hidden', 'true'); detailTaskId = null; if (taskDetailFromArchive) { taskDetailFromArchive = false; showPage('archive'); } };
  const renderTaskDetail = () => {
    const task = tasks.find(item => item.id === detailTaskId); if (!task) return closeTaskDetail();
    $('task-detail-start').hidden = task.completed || Boolean(task.archiveClearedAt);
    $('task-detail-start').textContent = task.startedAt ? 'Приостановить задачу' : 'Начать задачу';
    const subtasks = task.subtasks || []; const done = subtasks.filter(item => item.completed).length;
    $('task-detail-name').innerHTML = renderTaskEditor(task.title);
    $('task-detail-description').value = taskDescription(task);
    $('task-detail-progress').textContent = subtasks.length ? `${done} из ${subtasks.length} подзадач выполнено` : '';
    $('task-detail-progress').hidden = !subtasks.length;
    $('task-detail-date').value = task.dueDate || '';
    $('task-detail-time').value = task.dueTime || '';
    $('task-reminder').value = String(task.reminderMinutes || 0);
    renderTagChoices('task-detail-tags', task.tags || []);
    $('task-detail-tag-value').textContent = task.tags?.length ? task.tags.map(tag => `#${tag}`).join(', ') : 'Добавить теги';
    const repeat = $('task-repeat-label');
    const repeatLabel = task.recurrence?.label || '';
    repeat.querySelector('[value="custom"]').textContent = repeatLabel || 'Другой повтор';
    repeat.value = !task.recurrence ? '' : [...repeat.options].some(option => option.value === repeatLabel) ? repeatLabel : 'custom';
    $('subtask-list').innerHTML = subtasks.length ? subtasks.map(subtask => `<label class="subtask-row ${subtask.completed ? 'is-completed' : ''}" data-subtask-id="${escape(subtask.id)}"><input type="checkbox" ${subtask.completed ? 'checked' : ''}><span>${escape(subtask.title)}</span><button class="subtask-delete" type="button" data-subtask-action="delete">Удалить</button></label>`).join('') : '';
  };
  function openTaskDetail(task, focusSubtask = false) { taskDetailFromArchive = workspaceDialog.open && !$('archive-page').hidden; if (taskDetailFromArchive) workspaceDialog.close(); detailTaskId = task.id; $('task-detail-tag-picker').open = false; detailModal.classList.add('is-open'); detailModal.setAttribute('aria-hidden', 'false'); renderTaskDetail(); $('subtask-title').value = ''; $('subtask-add-form').hidden = true; $('subtask-add-toggle').hidden = false; if (focusSubtask) setTimeout(() => $('subtask-add-toggle').click(), 50); }
  const saveDetailTags = tags => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    task.tags = tags;
    for (const tag of selectedTaskTags) if (!tasks.some(item => !item.archiveClearedAt && item.tags?.includes(tag))) selectedTaskTags.delete(tag);
    save(); render(); renderTagChoices('task-detail-tags', task.tags);
    $('task-detail-tag-value').textContent = task.tags.length ? task.tags.map(tag => `#${tag}`).join(', ') : 'Добавить теги';
  };
  $('task-detail-tags').addEventListener('change', event => {
    const input = event.target.closest('[data-pick-tag]');
    const task = tasks.find(item => item.id === detailTaskId);
    if (!input || !task) return;
    saveDetailTags(toggleTag(task.tags || [], input.dataset.pickTag, input.checked));
    [...$('task-detail-tags').querySelectorAll('input')].find(item => item.dataset.pickTag === input.dataset.pickTag)?.focus({ preventScroll: true });
  });
  const addDetailTag = () => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    saveDetailTags([...new Set([...(task.tags || []), ...parseTagText($('task-detail-new-tag').value)])]);
    $('task-detail-new-tag').value = '';
  };
  $('task-detail-add-tag').addEventListener('click', addDetailTag);
  $('task-detail-new-tag').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); addDetailTag(); } });
  $('task-detail-close').addEventListener('click', closeTaskDetail);
  $('task-detail-start').addEventListener('click', () => {
    const task = tasks.find(item => item.id === detailTaskId); if (!task || task.completed) return;
    task.startedAt = task.startedAt ? null : Date.now(); save(); render(); renderTaskDetail();
  });
  $('task-detail-delete').addEventListener('click', () => { const task = tasks.find(item => item.id === detailTaskId); if (!task || !confirm(`Удалить задачу «${task.title}»?`)) return; tasks = tasks.filter(item => item.id !== task.id); save(); render(); closeTaskDetail(); });
  detailModal.addEventListener('click', event => { if (event.target === detailModal) closeTaskDetail(); });
  pastePlainTextOnly($('task-detail-name'));
  $('task-detail-name').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); event.currentTarget.blur(); }
  });
  $('task-detail-description').addEventListener('input', event => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task || taskDescription(task) === event.target.value) return;
    task.description = event.target.value;
    save(); render();
  });
  $('task-detail-name').addEventListener('blur', event => { const task = tasks.find(item => item.id === detailTaskId); const title = composerValue(event.target).trim(); if (!task || !title) return renderTaskDetail(); task.title = title; save(); render(); renderTaskDetail(); });
  $('task-reminder').addEventListener('change', event => { const task = tasks.find(item => item.id === detailTaskId); if (!task) return; task.reminderMinutes = Number(event.target.value) || 0; task.reminderSentFor = null; save(); renderTaskDetail(); });
  $('task-repeat-label').addEventListener('change', event => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task || event.target.value === 'custom') return;
    const parsed = event.target.value ? window.letsTodoTaskLanguage.parse(event.target.value, { fallbackDate: task.dueDate || today() }) : null;
    task.recurrence = parsed?.recurrence || null;
    if (task.recurrence) task.dueDate = parsed.dueDate;
    task.reminderSentFor = null;
    save(); render(); renderTaskDetail();
  });
  $('subtask-add-toggle').addEventListener('click', () => {
    $('subtask-add-form').hidden = false;
    $('subtask-add-toggle').hidden = true;
    $('subtask-title').focus();
  });
  $('subtask-title').addEventListener('blur', () => {
    if ($('subtask-title').value.trim()) $('subtask-add-form').requestSubmit();
    $('subtask-add-form').hidden = true;
    $('subtask-add-toggle').hidden = false;
  });
  $('subtask-title').addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); $('subtask-title').value = ''; $('subtask-title').blur(); $('subtask-add-toggle').focus(); }
  });
  $('task-detail-date').addEventListener('change', event => updateTaskProperty(detailTaskId, 'date', event.target.value));
  $('task-detail-time').addEventListener('change', event => updateTaskProperty(detailTaskId, 'time', event.target.value));
  $('subtask-add-form').addEventListener('submit', event => { event.preventDefault(); const title = $('subtask-title').value.trim(); const task = tasks.find(item => item.id === detailTaskId); if (!task || !title) return $('subtask-title').focus(); task.subtasks.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, title, completed: false }); save(); $('subtask-title').value = ''; render(); renderTaskDetail(); $('subtask-add-form').hidden = true; $('subtask-add-toggle').hidden = false; });
  $('subtask-title').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); $('subtask-add-form').requestSubmit(); $('subtask-add-toggle').focus(); } });
  $('subtask-list').addEventListener('change', event => { const row = event.target.closest('[data-subtask-id]'); const task = tasks.find(item => item.id === detailTaskId); const subtask = task?.subtasks.find(item => item.id === row?.dataset.subtaskId); if (!subtask) return; subtask.completed = event.target.checked; save(); render(); renderTaskDetail(); });
  $('subtask-list').addEventListener('click', event => { if (event.target.dataset.subtaskAction !== 'delete') return; const row = event.target.closest('[data-subtask-id]'); const task = tasks.find(item => item.id === detailTaskId); if (!task || !row) return; task.subtasks = task.subtasks.filter(item => item.id !== row.dataset.subtaskId); save(); render(); renderTaskDetail(); });
  onTaskList('click', event => { const row = event.target.closest('[data-id]'); if (!row || event.target.closest('.task-check') || event.target.closest('.subtask-check') || event.target.closest('[data-subtask-id]') || event.target.closest('[data-action]') || event.target.closest('a')) return; const task = tasks.find(t => t.id === row.dataset.id); if (task) openTaskDetail(task); });
  onTaskList('keydown', event => { if (event.key !== 'Enter' && event.key !== ' ') return; const row = event.target.closest('[data-id]'); if (!row || event.target.closest('button, input, a')) return; event.preventDefault(); const task = tasks.find(t => t.id === row.dataset.id); if (task) openTaskDetail(task); });
  onTaskList('click', event => { const anchor = event.target.closest('[data-action]'), action = anchor?.dataset.action, row = event.target.closest('[data-id]'); if (!action || !row) return; const task = tasks.find(t => t.id === row.dataset.id); if (!task) return; if (['date', 'time', 'priority', 'tag'].includes(action)) taskPropertyPopover.open(task, action, anchor); if (action === 'delete' && confirm(`Удалить задачу «${task.title}»?`)) { tasks = tasks.filter(t => t.id !== task.id); save(); render(); } });
  const quickAddModal = $('quick-add-modal');
  const openQuickAdd = (date = document.body.classList.contains('quick-window') ? '' : today()) => { $('quick-task-tag-picker').open = false; $('quick-add-date').value = date || ''; $('quick-add-time').value = ''; $('quick-add-reminder').value = '0'; quickInput.refresh(); renderQuickTags(); quickAddModal.classList.add('is-open'); quickAddModal.setAttribute('aria-hidden', 'false'); setTimeout(() => quickComposer.focus(), 80); };
  const closeQuickAdd = () => { if (!quickAddModal.classList.contains('is-open')) return; quickAddModal.classList.remove('is-open'); quickAddModal.setAttribute('aria-hidden', 'true'); window.letsTodo?.closeQuickAdd?.(); };
  quickAddModal.addEventListener('click', event => { if (event.target === quickAddModal) closeQuickAdd(); });
  $('quick-add-close').addEventListener('click', closeQuickAdd);
  $('quick-task-list').addEventListener('change', event => {
    const row = event.target.closest('[data-quick-task-id]'); if (!row) return;
    const task = tasks.find(item => item.id === row.dataset.quickTaskId); if (!task) return;
    if (row.dataset.quickSubtaskId) { const subtask = task.subtasks?.find(item => item.id === row.dataset.quickSubtaskId); if (subtask) subtask.completed = event.target.checked; save(); render(); return; }
    completeTask(task, event.target.checked);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    // Native dialogs and menus consume Escape before the surrounding screen.
    if (document.querySelector('#profile-editor-dialog[open], #update-dialog[open], #pair-request-dialog[open], .composer-token-menu:popover-open, .habit-detail-menu:popover-open')) return;
    const privacyClose = document.querySelector('#privacy-modal.is-open [data-privacy-close]');
    const editorClose = document.querySelector('#habit-editor-modal.is-open [data-editor-close]');
    if (privacyClose || editorClose) { event.preventDefault(); event.stopImmediatePropagation(); (privacyClose || editorClose).click(); return; }
    if (detailModal.classList.contains('is-open')) {
      event.preventDefault();
      if ($('task-detail-tag-picker').open) $('task-detail-tag-picker').open = false;
      else closeTaskDetail();
      return;
    }
    if (quickAddModal.classList.contains('is-open')) { event.preventDefault(); closeQuickAdd(); return; }
    if (workspaceDialog.open) { event.preventDefault(); workspaceDialog.close(); return; }
    if (!$('habit-detail-page').hidden) { event.preventDefault(); $('habit-detail-page').querySelector('.back-link').click(); }
  });
  document.addEventListener('click', event => { const link = event.target.closest('a[href^="http"]'); if (!link) return; event.preventDefault(); window.letsTodo?.openExternal?.(link.href); });
  window.letsTodo?.onQuickAddOpen?.(openQuickAdd);
  if (window.location.hash === '#quick-add') {
    document.body.classList.add('quick-window');
    document.documentElement.classList.add('quick-window');
    openQuickAdd();
  }
  window.addEventListener('storage', event => {
    if (event.key === storageKey) { try { tasks = JSON.parse(event.newValue || '[]'); } catch (_) {} }
    if (event.key === profileKey) { try { const value = JSON.parse(event.newValue || '[]'); if (value[0]) profile = value[0]; } catch (_) {} }
    if (!event.key || event.key === storageKey || event.key === profileKey || /habit|event/i.test(event.key)) render();
  });
  window.addEventListener('focus', () => {
    const hasPendingCompletions = pendingTaskStatusChanges.size || pendingRecurringCompletions.size;
    pendingRecurringCompletions.clear();
    pendingTaskStatusChanges.clear();
    settledCompletedTaskIds.clear();
    tasks.filter(task => task.completed).forEach(task => settledCompletedTaskIds.add(task.id));
    if (hasPendingCompletions || currentPage !== 'tasks') render();
  });
  window.addEventListener('lets-todo:data-changed', render);
  window.addEventListener('lets-todo:archive-changed', render);
  window.addEventListener('lets-todo:undo-restored', () => { render(); if (detailTaskId) renderTaskDetail(); renderDraftTags(); renderQuickTags(); });
  const checkReminders = () => {
    if (window.letsTodo?.nativeTasks) return;
    const now = Date.now(); let changed = false;
    tasks.forEach(task => {
      if (task.completed || !task.dueDate || !task.dueTime || !task.reminderMinutes) return;
      const dueAt = new Date(`${task.dueDate}T${task.dueTime}:00`).getTime();
      const reminderAt = dueAt - task.reminderMinutes * 60 * 1000;
      const reminderKey = `${task.dueDate}|${task.dueTime}|${task.reminderMinutes}`;
      if (now < reminderAt || now > reminderAt + 90 * 1000 || task.reminderSentFor === reminderKey) return;
      task.reminderSentFor = reminderKey; changed = true;
      window.letsTodo?.showNotification?.({ title: `Через ${task.reminderMinutes} мин: ${task.title}`, body: `Начало в ${task.dueTime}${task.endTime ? ` до ${task.endTime}` : ''}` });
    });
    if (changed) save();
  };
  setInterval(checkReminders, 30 * 1000);
  checkReminders();
  window.letsTodoTaskBridge = {
    snapshot: () => tasks.filter(task => !task.private).map(task => ({ id: String(task.id), title: task.title, dueDate: task.dueDate || null, dueTime: task.dueTime || null, reminderMinutes: task.reminderMinutes || 0, completed: Boolean(task.completed), completedAt: task.completedAt || 0, completionHistory: task.completionHistory || [], startedAt: task.startedAt || 0, archiveClearedAt: task.archiveClearedAt || 0 })),
    applyWidgetActions(actions) {
      const appliedKey = 'lets-todo.widget-actions.v1';
      let applied; try { applied = JSON.parse(localStorage.getItem(appliedKey) || '[]'); } catch (_) { applied = []; }
      const seen = new Set(applied);
      for (const action of actions) {
        if (seen.has(action.id)) continue;
        const task = tasks.find(item => String(item.id) === action.taskId);
        // A stale widget must not complete a newly rescheduled occurrence.
        if (task && !task.completed && !task.private && !task.archiveClearedAt && (task.dueDate || null) === (action.dueDate || null)) completeTask(task, true);
        seen.add(action.id);
      }
      localStorage.setItem(appliedKey, JSON.stringify([...seen].slice(-1000)));
      if (detailTaskId) renderTaskDetail();
      return actions.map(action => action.id);
    },
    add: () => openQuickAdd(),
    open: id => { const task = tasks.find(item => String(item.id) === id && !item.private && !item.archiveClearedAt); if (task) openTaskDetail(task); },
  };
  render();
})();
