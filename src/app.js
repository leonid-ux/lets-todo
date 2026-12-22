(() => {
  const t = window.letsTodoUi.t;
  const $ = id => document.getElementById(id);
  const icon = window.letsTodoIcons.render;
  const taskSubtasks = window.letsTodoSubtasks;
  const storageKey = 'lets-todo.tasks.v1';
  const profileKey = 'lets-todo.profile.v1';
  const taskTagsKey = 'lets-todo.task-tags.v1';
  let tasks = JSON.parse(localStorage.getItem(storageKey) || '[]');
  const settledCompletedTaskIds = new Set(tasks.filter(task => task.completed).map(task => task.id));
  const pendingTaskStatusChanges = new Set();
  const pendingRecurringCompletions = new Map();
  let profile = (() => { try { const value = JSON.parse(localStorage.getItem(profileKey) || '[]'); return Array.isArray(value) && value[0] ? value[0] : { id: 'profile', name: t('Мой профиль'), emoji: '🙂' }; } catch (_) { return { id: 'profile', name: t('Мой профиль'), emoji: '🙂' }; } })();
  let openCreatedTask = false;
  let detailTaskId = null;
  let currentPage = 'tasks';
  const selectedTaskTags = new Set();
  let managedTagFilter = null;
  let selectedTaskPriority = null;
  const taskIsVisible = task => !task.private || Boolean(window.letsTodoPrivateEntries?.canShow());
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
  const fullDateFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'long', year: 'numeric' });
  const taskWeekdayFormat = window.letsTodoUi.calendarFormat({ weekday: 'long' });
  const taskDateFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'long' });
  const taskMonthFormat = window.letsTodoUi.calendarFormat({ month: 'long', year: 'numeric' });
  const taskShortMonthFormat = window.letsTodoUi.calendarFormat({ month: 'short' });
  const taskPlural = new Intl.PluralRules(window.letsTodoUi.locale);
  const taskWord = count => ({ one: t('задача'), few: t('задачи'), many: t('задач') })[taskPlural.select(count)] || t('задач');
  const taskShortDateFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'short' });
  const taskNumericDateFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'numeric' });
  const upcomingDateFormat = window.letsTodoUi.calendarFormat({ weekday: 'long', day: 'numeric', month: 'long' });
  const upcomingDateWithYearFormat = window.letsTodoUi.calendarFormat({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const formatDate = value => fullDateFormat.format(new Date(`${value}T12:00:00`));
  const homePalette = [[0, 49, 61, 132], [6, 178, 103, 58], [12, 57, 123, 80], [18, 139, 86, 108], [24, 49, 61, 132]];
  const weekdayTint = [[10, 9, -9], [-9, 1, 16], [6, -6, 17], [-6, 14, -4], [-8, 8, 10], [14, -9, 1], [16, 5, -12]];
  function renderHomeAtmosphere(now = new Date()) {
    const time = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const part = Math.floor(time / 6);
    const ratio = (time - homePalette[part][0]) / 6;
    const rgb = homePalette[part].slice(1).map((value, index) => Math.round(value + (homePalette[part + 1][index + 1] - value) * ratio + weekdayTint[now.getDay()][index]));
    const light = $('home-light');
    const strength = Math.min(1, time / 1.5, (24 - time) / 1.5);
    for (const layer of [light, $('task-detail-light'), $('quick-add-light')]) {
      layer.style.setProperty('--home-light-x', `${time / 24 * 100}vw`);
      layer.style.setProperty('--home-light-color', rgb.join(' '));
      layer.style.setProperty('--home-light-strength', layer === light ? .55 + .45 * strength : strength);
    }
    if (!light.classList.contains('is-positioned')) requestAnimationFrame(() => light.classList.add('is-positioned'));
  }
  setInterval(renderHomeAtmosphere, 60_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderHomeAtmosphere(); });
  const chromeScrollers = [$('habit-editor-modal'), $('task-detail-modal'), $('quick-add-modal'), $('workspace-dialog'), $('habit-detail-page'), document.querySelector('.app-shell')];
  const desktopTitlebar = document.querySelector('.window-titlebar');
  const desktopTitlebarAnchor = desktopTitlebar?.nextElementSibling;
  const tagManagerWindow = $('task-tag-manager');
  const hasDesktopTitlebar = () => Boolean(desktopTitlebar && !document.documentElement.classList.contains('platform-android') && !document.body.classList.contains('quick-window'));
  const isDesktopWide = () => document.body.classList.contains('desktop-wide');
  function syncDesktopTitlebar(surface) {
    if (!hasDesktopTitlebar()) return;
    const target = surface?.open && !(isDesktopWide() && (surface === $('workspace-dialog') || !surface.matches(':modal'))) ? surface : null;
    for (const dialog of [chromeScrollers[3], tagManagerWindow]) dialog.classList.toggle('has-window-titlebar', dialog === target);
    if (target && desktopTitlebar.parentElement !== target) target.prepend(desktopTitlebar);
    else if (!target && desktopTitlebar.parentElement !== document.body) desktopTitlebarAnchor.before(desktopTitlebar);
  }
  function updateChromeScroll() {
    const [editor, task, quickAdd, workspace, habit, home] = chromeScrollers;
    const modal = tagManagerWindow.open ? tagManagerWindow : workspace.open ? workspace : null;
    syncDesktopTitlebar(modal);
    const active = modal || [editor, task, quickAdd].find(screen => screen.classList.contains('is-open') && !screen.classList.contains('creation-kind-embedded')) || (habit.hidden ? home : habit);
    home.inert = [editor, quickAdd, ...(isDesktopWide() ? [] : [task])].some(screen => screen.classList.contains('is-open'));
    document.body.classList.toggle('has-chrome-scroll', active.scrollTop > 0);
  }
  window.addEventListener('lets-todo:page-shown', updateChromeScroll);
  window.addEventListener('lets-todo:chrome-changed', updateChromeScroll);
  for (const id of ['habit-editor-modal', 'quick-add-modal', 'workspace-dialog', 'task-tag-manager']) $(id).addEventListener('scroll', updateChromeScroll, { passive: true });
  for (const dialog of [chromeScrollers[3], tagManagerWindow]) dialog.addEventListener('close', updateChromeScroll);
  for (const [scroller, layer] of [
    [document.querySelector('.app-shell'), $('home-light')],
    [$('habit-detail-page'), $('habit-detail-light')],
    [$('task-detail-modal'), $('task-detail-light')],
  ]) {
    let frame = 0;
    scroller.addEventListener('scroll', () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        const drift = -scroller.scrollTop * .32;
        layer.style.setProperty('--glow-drift', `${layer.id === 'home-light' ? Math.max(-96, drift) : drift}px`);
        updateChromeScroll();
        frame = 0;
      });
    }, { passive: true });
  }
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const taskLink = rawUrl => {
    try {
      const url = new URL(rawUrl.replace(/\\&/g, '&'));
      return /^https?:$/.test(url.protocol) ? url : null;
    } catch (_) {
      return null;
    }
  };
  const siteLabel = url => url.hostname.replace(/^www\./i, '');
  const siteIcon = url => url
    ? `<img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&amp;sz=32" alt="">`
    : '';
  const siteTag = (rawUrl, label = '') => {
    const url = taskLink(rawUrl);
    if (!url) return escape(label ? `[${label}](${rawUrl})` : rawUrl);
    return `<a class="task-link-tag" href="${escape(url.href)}" target="_blank" rel="noopener noreferrer" title="${escape(url.href)}">${siteIcon(url)}<span>${escape(siteLabel(url))}</span></a>`;
  };
  const renderTaskText = value => {
    const markdown = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi;
    let html = ''; let cursor = 0; let match;
    const renderPlain = text => {
      let output = '';
      let start = 0;
      for (const link of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
        output += escape(text.slice(start, link.index)) + siteTag(link[0]);
        start = link.index + link[0].length;
      }
      return output + escape(text.slice(start));
    };
    while ((match = markdown.exec(String(value)))) {
      html += renderPlain(String(value).slice(cursor, match.index));
      html += siteTag(match[2], match[1]);
      cursor = match.index + match[0].length;
    }
    return html + renderPlain(String(value).slice(cursor));
  };
  window.letsTodoRenderLinks = renderTaskText;
  const tagId = value => value.trim().replace(/^#+/, '').toLocaleLowerCase('ru-RU');
  const readTagCatalog = () => {
    try {
      const items = JSON.parse(localStorage.getItem(taskTagsKey) || '[]');
      return Array.isArray(items) ? items.filter(tag => typeof tag?.id === 'string' && typeof tag?.name === 'string') : [];
    } catch (_) { return []; }
  };
  const tagCatalog = () => {
    const assigned = tasks.filter(task => !task.archiveClearedAt && taskIsVisible(task)).flatMap(task => task.tags || []);
    const values = new Map([...readTagCatalog().map(({ name }) => ({ id: tagId(name), name })), ...assigned.filter(tag => tagId(tag)).map(name => ({ id: tagId(name), name }))].map(tag => [tag.id, tag]));
    return [...values.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  };
  const rememberTags = () => {
    const existing = readTagCatalog();
    const catalog = new Map(existing.map(tag => [tagId(tag.name), tag]));
    for (const task of tasks) {
      if (task.private || task.archiveClearedAt) continue;
      for (const name of task.tags || []) {
        const id = tagId(name);
        if (id && !catalog.has(id)) catalog.set(id, { id: `tag:${id}`, name });
      }
    }
    if (catalog.size !== existing.length) localStorage.setItem(taskTagsKey, JSON.stringify([...catalog.values()]));
  };
  rememberTags();
  const save = () => { rememberTags(); localStorage.setItem(storageKey, JSON.stringify(tasks)); window.dispatchEvent(new CustomEvent('lets-todo:data-changed')); };
  const overdue = task => task.dueDate && task.dueDate < today() && !task.completed;
  const renderTaskRecurrence = task => task.recurrence ? `<span class="task-repeat" role="img" aria-label="${escape(t`Повтор: ${task.recurrence.label || t('Повторяющаяся задача')}`)}" title="${escape(task.recurrence.label || t('Повторяющаяся задача'))}">${icon('repeat')}</span>` : '';
  const parseTagText = text => [...new Set(text.split(/[,;\s]+/u).map(tag => tag.replace(/^#+/, '').toLocaleLowerCase('ru-RU')).filter(Boolean))];
  const renderTagChoices = (id, selected = [], query = '') => {
    const choices = [...new Map([...tagCatalog().map(tag => tag.name), ...selected].map(tag => [tagId(tag), tag])).values()].filter(tag => tagId(tag).includes(tagId(query)));
    $(id).innerHTML = choices.length ? choices.map(tag => `<label class="task-tag-choice"><input class="subtask-check" type="checkbox" data-pick-tag="${escape(tag)}" ${selected.some(value => value.toLocaleLowerCase('ru-RU') === tag.toLocaleLowerCase('ru-RU')) ? 'checked' : ''}><span class="menu-option-label">${icon('tag')}<span>${escape(tag)}</span></span></label>`).join('') : t.markup('<span class="task-tags-empty">Тегов пока нет</span>');
  };
  const toggleTag = (selected, value, checked) => checked ? [...new Set([...selected, value])] : selected.filter(tag => tag.toLocaleLowerCase('ru-RU') !== value.toLocaleLowerCase('ru-RU'));
  const taskDescription = task => typeof task.description === 'string' ? task.description : '';
  const renderTaskDescription = task => taskDescription(task).trim() ? `<p class="task-description">${renderTaskText(taskDescription(task))}</p>` : '';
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
    return listTasks;
  };
  const hasUnfinishedSubtasks = task => (task.subtasks || []).some(subtask => !subtask.completed);
  const subtaskCompletionHint = t('Сначала выполните все подзадачи');
  const completeTask = (task, completed, completionDate = null) => {
    if (completed && hasUnfinishedSubtasks(task)) {
      taskSubtasks.announce(subtaskCompletionHint);
      return;
    }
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
        pendingRecurringCompletions.delete(task.id);
        pendingTaskStatusChanges.delete(task.id);
        save(); return;
      }
    }
    if (completed) window.letsTodoCompletionEffects?.task(task.id);
    const completedAt = completionDate ? new Date(`${completionDate}T12:00:00`).getTime() : Date.now();
    if (completed && task.recurrence) {
      task.startedAt = null;
      const nextDueDate = toIsoDate(nextRepeatDate(completionDate ? { ...task, dueDate: completionDate } : task));
      pendingRecurringCompletions.set(task.id, { dueDate: task.dueDate, nextDueDate, completedAt, reminderSentFor: task.reminderSentFor });
      pendingTaskStatusChanges.add(task.id);
      task.completionHistory = [...(task.completionHistory || []), completedAt]; task.dueDate = nextDueDate; task.completed = false; task.completedAt = null; task.reminderSentFor = null; save(); return;
    }
    pendingTaskStatusChanges.add(task.id);
    task.completed = completed; task.completedAt = completed ? completedAt : null; save();
  };
  const toIsoDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const formatTaskDate = value => taskDateFormat.format(new Date(`${value}T12:00:00`));
  function nextRepeatDate(task) { return window.letsTodoTaskLanguage.nextRepeatDate({ ...task, dueDate: task.dueDate || today() }); }
  function parseNaturalDate(raw, fallbackDate = null) {
    return window.letsTodoTaskLanguage.parse(raw, { fallbackDate, recognition: window.letsTodoSmartInput?.get() });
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
  const updateTaskProperty = (taskId, field, value) => {
    const task = tasks.find(item => item.id === taskId);
    if (!task) return;
    if (field === 'date') {
      pendingRecurringCompletions.delete(task.id); pendingTaskStatusChanges.delete(task.id); task.dueDate = value || null;
    }
    if (field === 'time') {
      task.dueTime = value || null;
      if (task.dueTime && !task.dueDate) task.dueDate = today();
      if (!task.dueTime) task.endTime = null;
    }
    if (field === 'date' || field === 'time') task.reminderSentFor = null;
    if (field === 'priority') task.priority = value || null;
    save();
    if (detailTaskId) renderTaskDetail();
  };
  const taskPropertyPopover = window.letsTodoTaskProperties.create({ onSave: updateTaskProperty });
  window.letsTodoTaskProperties.picker = taskPropertyPopover;
  const composer = $('task-title');
  const quickComposer = $('quick-task-title');
  const composerValue = target => [...target.childNodes].map(node => node.nodeType === Node.ELEMENT_NODE && node.dataset.raw ? node.dataset.raw : node.textContent).join('');
  const composerChip = raw => {
    const isLink = /https?:\/\//i.test(raw);
    const isTime = /утром|дн[её]м|вечером|в\s+\d|\d{1,2}:\d{2}/i.test(raw);
    const isTag = raw.startsWith('#');
    const isPriority = /^(?:важно|срочно|не\s+срочно)$/i.test(raw);
    const isRepeat = /кажд|ежедневно|еженедельно|ежемесячно|по будням/i.test(raw);
    const kind = isLink ? 'link' : isTag ? 'tag' : isPriority ? 'priority' : isRepeat ? 'repeat' : isTime ? 'time' : 'date';
    const url = isLink ? taskLink(/^\[[^\]]+\]\((.*)\)$/.exec(raw)?.[1] ?? raw) : null;
    if (isLink && !url) return escape(raw);
    const label = isLink ? (url ? siteLabel(url) : raw) : isTag ? raw.slice(1) : raw;
    const chipIcon = isLink ? siteIcon(url) : icon(isTag ? 'tag' : isPriority ? 'flag' : isRepeat ? 'repeat' : isTime ? 'clock' : 'calendar');
    const classes = isLink ? 'task-link-tag composer-chip--link' : `composer-chip composer-chip--${kind}`;
    return `<span class="${classes}" contenteditable="false" data-raw="${escape(raw)}"${url ? ` title="${escape(url.href)}"` : ''}>${chipIcon}<span>${escape(label)}</span></span>`;
  };
  const renderTaskEditor = (value, { deferTrailingLink = false } = {}) => {
    const links = /\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>"']+/gi;
    let html = ''; let cursor = 0; let match;
    while ((match = links.exec(String(value)))) {
      html += escape(String(value).slice(cursor, match.index));
      const end = match.index + match[0].length;
      html += deferTrailingLink && end === String(value).length ? escape(match[0]) : composerChip(match[0]);
      cursor = end;
    }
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
  const { periodBounds, habitStatistics, eventCount, completedTaskCount, taskCompletions, eventActivity } = window.letsTodoStatistics.create({
    storage: localStorage,
    schedule: window.letsTodoHabitSchedule,
    toIsoDate,
  });
  let statsActivityMonth = null;
  let statsActivityDay = null;
  let statsActivityData = new Map();
  const statsMonthFormat = window.letsTodoUi.calendarFormat({ month: 'long', year: 'numeric' });
  const statsWeekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => t(day));
  const statsShiftDay = (date, offset) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12);
  const statsDate = key => new Date(key + 'T12:00:00');
  const statsDuration = value => {
    const seconds = Math.floor(value / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
  };
  const statsNumber = new Intl.NumberFormat(window.letsTodoUi.locale);
  const statsLabels = { tasks: t('Задачи'), habits: t('Привычки'), events: t('События'), timers: t('Таймеры') };
  function selectStatsActivityDay(key) {
    statsActivityDay = key;
    $('stats-activity-grid').querySelectorAll('[data-stats-day]').forEach(button => {
      const active = button.dataset.statsDay === key;
      button.tabIndex = active ? 0 : -1;
      button.setAttribute('aria-pressed', String(active));
    });
    $('stats-activity-day').textContent = key ? fullDateFormat.format(statsDate(key)) : '';
    const data = statsActivityData.get(key);
    $('stats-activity-records').innerHTML = data?.items.size ? '<table aria-labelledby="stats-day-heading"><thead><tr><th scope="col">' + escape(t('Запись')) + '</th><th scope="col">' + escape(t('Тип')) + '</th><th scope="col">' + escape(t('Итог')) + '</th></tr></thead><tbody>' +
      Array.from(data.items.values(), ({ type, name, value }) =>
        '<tr><td>' + escape(name) + '</td><td>' + escape(statsLabels[type]) + '</td><td>' +
        (type === 'timers' ? statsDuration(value) : statsNumber.format(value)) + '</td></tr>').join('') + '</tbody></table>' :
      '<p class="muted">' + escape(t('Нет отметок')) + '</p>';
  }
  function renderStatsActivity(bounds, habits) {
    const today = toIsoDate(new Date());
    const liveMonth = today.slice(0, 7);
    statsActivityData = new Map();
    const dayData = day => {
      if (!statsActivityData.has(day)) statsActivityData.set(day, { total: 0, items: new Map() });
      return statsActivityData.get(day);
    };
    const add = (day, type, name, value) => {
      if (!Number.isFinite(value) || value <= 0) return;
      const data = dayData(day);
      if (type !== 'timers') data.total += value;
      const key = type + ':' + name;
      const row = data.items.get(key) || { type, name, value: 0 };
      row.value += value;
      data.items.set(key, row);
    };
    const unnamed = t('Без названия');
    for (const [day, title] of taskCompletions(tasks, bounds)) add(day, 'tasks', title || unnamed, 1);
    for (const row of habits.rows) for (const day of row.reachedDates) add(day, 'habits', row.name, 1);
    for (const [day, title, count] of eventActivity(bounds)) add(day, 'events', title || unnamed, count);
    const from = toIsoDate(bounds.start), to = toIsoDate(bounds.end);
    let timerDuration = 0, sessionCount = 0;
    for (const timer of (window.letsTodoTimerActivity?.() || [])) {
      for (const [day, duration] of timer.records) {
        if (day < from || day >= to) continue;
        add(day, 'timers', timer.name, duration);
        timerDuration += duration;
      }
      for (const [first, last] of timer.sessionRanges) {
        if (last < from || first >= to) continue;
        sessionCount++;
        for (let cursor = statsDate(first < from ? from : first), day = toIsoDate(cursor);
          day <= last && day < to; cursor = statsShiftDay(cursor, 1), day = toIsoDate(cursor)) {
          dayData(day).total++;
        }
      }
    }
    $('stats-timer-duration').textContent = statsDuration(timerDuration);
    $('stats-active-days').textContent = statsNumber.format(statsActivityData.size);
    $('stats-session-count').textContent = statsNumber.format(sessionCount);
    const earliestMonth = [...statsActivityData.keys()].sort()[0]?.slice(0, 7) || liveMonth;
    if (!statsActivityMonth || statsActivityMonth > liveMonth) statsActivityMonth = liveMonth;
    if (statsActivityMonth < earliestMonth) statsActivityMonth = earliestMonth;
    $('stats-activity-navigation').hidden = false;
    $('stats-activity-navigation').querySelector('[data-stats-month="-1"]').disabled = statsActivityMonth <= earliestMonth;
    $('stats-activity-navigation').querySelector('[data-stats-month="1"]').disabled = statsActivityMonth >= liveMonth;
    const monthStart = statsDate(statsActivityMonth + '-01');
    const start = monthStart;
    const offset = (start.getDay() + 6) % 7;
    const title = statsMonthFormat.format(monthStart);
    $('stats-activity-period').textContent = title;
    const length = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
    const keys = Array.from({ length }, (_, index) => toIsoDate(statsShiftDay(start, index)));
    const maximum = Math.max(0, ...keys.map(key => statsActivityData.get(key)?.total || 0));
    const weekdays = statsWeekdays;
    const focused = document.activeElement?.dataset.statsDay;
    $('stats-activity-grid').innerHTML = window.letsTodoStatistics.activityMonthGrid({
      weekday: weekdays, first: -offset, length: length + offset, label: escape(title),
      cell: index => {
        if (index < 0) return '<span class="habit-activity-padding" aria-hidden="true"></span>';
        const key = keys[index];
        const value = statsActivityData.get(key)?.total || 0;
        const level = maximum ? Math.ceil(value / maximum * 4) : 0;
        const future = key > today;
        const label = fullDateFormat.format(statsDate(key)) + (future ? '' : ' · ' + statsNumber.format(value));
        return window.letsTodoStatistics.activityCell({
          date: key, label, level, future, today: key === today, surface: 'statistics', text: Number(key.slice(8)),
        });
      },
    });
    const legend = $('stats-activity-legend');
    legend.hidden = !maximum;
    legend.setAttribute('aria-label', t('Яркость клетки отражает число записей за день'));
    legend.innerHTML = maximum ? '<span>0</span>' +
      [0, 1, 2, 3, 4].map(level => '<span class="habit-activity-cell" data-level="' + level + '" aria-hidden="true"></span>').join('') +
      '<span>' + statsNumber.format(maximum) + '</span>' : '';
    const selected = keys.includes(statsActivityDay) && statsActivityDay <= today ? statsActivityDay :
      keys.includes(today) ? today : keys.find(key => statsActivityData.has(key)) || keys[0];
    selectStatsActivityDay(selected);
    if (focused && keys.includes(focused)) $('stats-activity-grid').querySelector('[data-stats-day="' + focused + '"]')?.focus({ preventScroll: true });
  }
  $('stats-activity').addEventListener('click', event => {
    const day = event.target.closest('[data-stats-day]');
    if (day) return selectStatsActivityDay(day.dataset.statsDay);
    const navigation = event.target.closest('[data-stats-month]');
    if (!navigation || !statsActivityMonth) return;
    const current = statsDate(statsActivityMonth + '-01');
    current.setMonth(current.getMonth() + Number(navigation.dataset.statsMonth));
    statsActivityMonth = toIsoDate(current).slice(0, 7);
    renderStatistics();
    if (navigation?.disabled) $('stats-activity-grid').querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  $('stats-activity-grid').addEventListener('keydown', event => {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!delta || !event.target.matches('[data-stats-day]')) return;
    event.preventDefault();
    const key = toIsoDate(statsShiftDay(statsDate(event.target.dataset.statsDay), delta));
    const button = $('stats-activity-grid').querySelector('[data-stats-day="' + key + '"]:not(:disabled)');
    if (!button) return;
    selectStatsActivityDay(key);
    button.focus({ preventScroll: true });
  });
  function renderStatistics() {
    const bounds = periodBounds('all');
    const habits = habitStatistics(bounds);
    $('stats-tasks-total').textContent = completedTaskCount(tasks, bounds);
    $('stats-habit-goals').textContent = habits.reached;
    $('stats-regularity').textContent = habits.percent === null ? '—' : `${habits.percent}%`;
    $('stats-events-total').textContent = eventCount(bounds);
    renderStatsActivity(bounds, habits);
  }
  function renderProfileBadge() {
    const name = typeof profile.name === 'string' ? profile.name.trim() : '';
    const customName = name && name !== 'Мой профиль';
    $('profile-badge-name').textContent = customName ? name : t('Профиль');
    $('profile-menu-name').textContent = customName ? name : t('Мой профиль');
    $('profile-menu-caption').hidden = !customName;
    $('open-profile').setAttribute('aria-label', t`${customName ? name : t('Профиль')}, меню аккаунта`);
    $('open-profile').title = customName ? name : t('Мой профиль');
    const emoji = profile.emoji || '🙂';
    paintProfileAvatar($('profile-badge-emoji'), emoji);
    paintProfileAvatar($('profile-menu-emoji'), emoji);
  }
  function paintProfileAvatar(avatar, emoji) {
    if (avatar.dataset.emoji === emoji) return;
    avatar.dataset.emoji = emoji;
    const output = avatar.getContext('2d');
    const sample = document.createElement('canvas');
    sample.width = avatar.width * 2;
    sample.height = avatar.height * 2;
    const context = sample.getContext('2d', { willReadFrequently: true });
    if (!output || !context) return;
    const style = getComputedStyle(avatar);
    context.font = `${parseFloat(style.fontSize) * 2}px ${style.fontFamily}`;
    context.fillStyle = style.color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(emoji, sample.width / 2, sample.height / 2, sample.width);

    // Platform emoji fonts can leave unequal margins around the visible glyph.
    const { data } = context.getImageData(0, 0, sample.width, sample.height);
    let left = sample.width;
    let top = sample.height;
    let right = 0;
    let bottom = 0;
    for (let y = 0; y < sample.height; y++) {
      for (let x = 0; x < sample.width; x++) {
        if (data[(y * sample.width + x) * 4 + 3] < 8) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    output.clearRect(0, 0, avatar.width, avatar.height);
    if (left > right) return;
    const width = right - left + 1;
    const height = bottom - top + 1;
    const scale = Math.min(1, (avatar.width - 4) / width, (avatar.height - 4) / height);
    const drawWidth = width * scale;
    const drawHeight = height * scale;
    output.drawImage(sample, left, top, width, height, (avatar.width - drawWidth) / 2, (avatar.height - drawHeight) / 2, drawWidth, drawHeight);
  }

  function renderProfile() {
    const bounds = periodBounds('month');
    $('profile-name').textContent = profile.name || t('Мой профиль');
    $('profile-avatar').textContent = profile.emoji || '🙂';
    $('profile-completed-count').textContent = completedTaskCount(tasks, bounds);
    $('profile-habit-goals').textContent = habitStatistics(bounds).reached;
  }
  const workspaceDialog = $('workspace-dialog');
  const modalPages = ['settings', 'sync', 'profile', 'statistics', 'archive'];
  let workspaceReturnPage = 'tasks';
  const reduceScreenMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let backScreenTransition;
  let restoringHistory = false;
  function revealScreen(screen) {
    if (!reduceScreenMotion.matches && !backScreenTransition && !document.body.classList.contains('quick-window')) {
      screen?.classList.add('screen-entering');
    }
  }
  function transitionBack(change, animate = true) {
    if (!animate || reduceScreenMotion.matches || document.hidden || !document.startViewTransition) {
      change();
      return;
    }
    if (backScreenTransition) return;
    const root = document.documentElement;
    // The compact navigation animates the whole screen. In the desktop
    // workspace only snapshot the closing center/right panel; keep the root still.
    const leavingPanel = isDesktopWide() && !document.querySelector('#habit-editor-modal.is-open, #quick-add-modal.is-open')
      ? document.querySelector('#task-tag-manager.tags-from-nav[open], #task-detail-modal.is-open') || (!$('habit-detail-page').hidden ? $('habit-detail-page') : workspaceDialog.open ? workspaceDialog : null)
      : null;
    root.classList.add('is-going-back');
    if (leavingPanel) { root.classList.add('desktop-panel-going-back'); leavingPanel.classList.add('desktop-leaving-panel'); }
    const transition = document.startViewTransition(change);
    backScreenTransition = transition;
    transition.ready.catch(() => {});
    const finish = () => {
      backScreenTransition = null;
      root.classList.remove('is-going-back', 'desktop-panel-going-back');
      leavingPanel?.classList.remove('desktop-leaving-panel');
    };
    transition.finished.then(finish, finish);
  }
  const finishScreenReveal = event => {
    if (event.animationName === 'screen-reveal') event.target.classList.remove('screen-entering');
  };
  document.addEventListener('animationend', finishScreenReveal);
  document.addEventListener('animationcancel', finishScreenReveal);
  let homeScrollTop = 0;
  let archiveDetailScrollTop = 0;
  const archiveWorkspaceVisible = () => workspaceDialog.open && !$('archive-page').hidden;
  const habitFromArchive = () => !$('habit-detail-page').hidden && $('habit-detail-page').querySelector('.back-link')?.dataset.page === 'archive';
  const showPage = (page, returnPage) => {
    if (page === 'habits') page = 'tasks';
    const workspaceWasOpen = workspaceDialog.open;
    const previousPage = workspaceWasOpen ? workspaceDialog.querySelector('.app-page:not([hidden])') : $(`${currentPage}-page`);
    const nextPage = $(`${page}-page`);
    const isModal = modalPages.includes(page);
    const keepArchive = page === 'habit-detail' && isDesktopWide() && archiveWorkspaceVisible() && $('habit-detail-page').querySelector('.back-link')?.dataset.page === 'archive';
    const shell = document.querySelector('.app-shell');
    if (nextPage !== previousPage) {
      if (previousPage === $('tasks-page')) homeScrollTop = shell.scrollTop;
      document.querySelector('.screen-entering')?.classList.remove('screen-entering');
      // Preserve the home's layout before any scroll reads can force a repaint.
      if (!(isDesktopWide() && page === 'tasks' && currentPage === 'habit-detail')) revealScreen(isModal && !workspaceWasOpen && !hasDesktopTitlebar() ? workspaceDialog : nextPage);
    }
    if (isModal) window.dispatchEvent(new CustomEvent('lets-todo:privacy-lock'));
    if (isModal) {
      if (returnPage || nextPage !== previousPage) workspaceReturnPage = returnPage || (page === 'profile' ? 'tasks' : 'profile');
      currentPage = 'tasks';
      $('tasks-page').hidden = isDesktopWide();
      $('habit-detail-page').hidden = true;
      modalPages.forEach(name => { $(`${name}-page`).hidden = name !== page; });
      workspaceDialog.setAttribute('aria-labelledby', `${page}-heading`);
      workspaceDialog.classList.add('record-workspace');
      const header = $(`${page}-page`).querySelector(':scope > header');
      header.classList.add('record-header');
      header.prepend($('workspace-dialog-close'));

      if (!workspaceWasOpen) { if (isDesktopWide()) workspaceDialog.show(); else workspaceDialog.showModal(); }
      if (nextPage !== previousPage) workspaceDialog.scrollTop = 0;
    } else if (keepArchive) {
      archiveDetailScrollTop = workspaceDialog.scrollTop;
      currentPage = page;
      $('tasks-page').hidden = true;
      $('habit-detail-page').hidden = false;
    } else {
      if (page === 'habit-detail' && archiveWorkspaceVisible()) archiveDetailScrollTop = workspaceDialog.scrollTop;
      workspaceDialog.close();
      currentPage = page;
      ['tasks', 'habit-detail'].forEach(name => { $(`${name}-page`).hidden = name !== page && !(isDesktopWide() && name === 'tasks' && page === 'habit-detail'); });
    }
    if (nextPage !== previousPage) {
      if (page === 'tasks' && !(isDesktopWide() && previousPage === $('habit-detail-page'))) shell.scrollTop = homeScrollTop;
      else if (nextPage) nextPage.scrollTop = 0;
    }
    if (page === 'profile') renderProfile();
    if (page === 'statistics') renderStatistics();
    if (page === 'archive') renderArchive();
    if (isModal) { const heading = $(`${page}-heading`); heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    window.dispatchEvent(new CustomEvent('lets-todo:page-shown', { detail: page }));
  };
  const backFromWorkspace = animate => transitionBack(() => { if (taskDetailFromArchive && detailModal.classList.contains('is-open')) closeTaskDetail(); showPage(workspaceReturnPage); }, animate);
  $('workspace-dialog-close').addEventListener('click', event => backFromWorkspace(event.isTrusted));
  workspaceDialog.addEventListener('cancel', event => { event.preventDefault(); backFromWorkspace(event.isTrusted); });
  workspaceDialog.addEventListener('click', event => { if (event.target !== workspaceDialog) return; const bounds = workspaceDialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) showPage('tasks'); });
  let privacyReturn = null;
  window.addEventListener('lets-todo:privacy-configure', event => {
    const page = event.detail !== 'enter' && workspaceDialog.open && (!$('settings-page').hidden || (event.detail === 'backup' && !$('sync-page').hidden) || document.documentElement.classList.contains('platform-android')) ? modalPages.find(name => !$(`${name}-page`).hidden) : null;
    privacyReturn = page ? { page, returnPage: workspaceReturnPage, scrollTop: workspaceDialog.scrollTop, trigger: document.activeElement } : null;
    showPage('tasks');
  });
  window.addEventListener('lets-todo:privacy-closed', () => {
    const destination = privacyReturn; privacyReturn = null;
    if (destination) {
      showPage(destination.page, destination.returnPage);
      workspaceDialog.scrollTop = destination.scrollTop;
      if (destination.trigger?.getClientRects().length) destination.trigger.focus({ preventScroll: true });
    }
  });
  window.letsTodoExports = {
    tasks: () => ({ exportedAt: new Date().toISOString(), profile: { name: profile.name, emoji: profile.emoji }, tasks: tasks.filter(taskIsVisible), tags: readTagCatalog() }),
    statistics: () => ({ exportedAt: new Date().toISOString(), periods: Object.fromEntries(['week', 'month', 'all'].map(period => { const bounds = periodBounds(period); const habits = habitStatistics(bounds); return [period, { completedTasks: completedTaskCount(tasks, bounds), achievedHabitGoals: habits.reached, habitRegularityPercent: habits.percent, habits: habits.rows.map(row => ({ name: row.name, achievedDays: row.reached, eligibleDays: row.eligibleDays, percent: row.percent })), eventsTotal: eventCount(bounds) }]; })) }),
  };
  const tagUses = id => tasks.filter(task => !task.archiveClearedAt && (task.tags || []).some(tag => tagId(tag) === id));
  let editingTagId = null;
  let tagManagerReturn = null;
  let tagManagerFromPicker = false;
  let tagManagerFromMenu = false, tagManagerReopening = false;
  const tagDetails = window.letsTodoTagDetails.create({
    findTag: id => tagCatalog().find(tag => tag.id === id),
    getTasks: id => tasks.filter(task => taskIsVisible(task) && (task.tags || []).some(tag => tagId(tag) === id)),
    rename: renameManagedTag,
    remove: removeManagedTag,
  });
  function renderTagManager() {
    const catalog = tagCatalog();
    $('task-tag-manager-list').innerHTML = catalog.length ? catalog.map(({ id, name }) => {
      const visible = tagUses(id).filter(taskIsVisible).length;
      const editing = editingTagId === id;
      return `<li data-managed-tag="${escape(id)}">${icon('tag')}${tagManagerFromMenu ? `<button type="button" class="tag-manager-name" data-open-tag-detail="${escape(id)}" ${editing ? 'hidden' : ''}>${escape(name)}</button>` : `<span class="tag-manager-name" ${editing ? 'hidden' : ''}>${escape(name)}</span>`}<form class="tag-rename-form" data-rename-tag="${escape(id)}" ${editing ? '' : 'hidden'}><input class="ui-input" name="tagName" aria-label="${escape(t('Название тега'))}" value="${escape(name)}" maxlength="80" required><button type="submit" class="task-icon-button" aria-label="${escape(t('Сохранить'))}">${icon('check')}</button><button type="button" class="task-icon-button" data-cancel-tag-rename aria-label="${escape(t('Отмена'))}">${icon('x')}</button></form><span class="tag-manager-count muted" ${editing ? 'hidden' : ''}>${visible} ${taskWord(visible)}</span><button type="button" class="task-icon-button" data-tag-actions="${escape(id)}" aria-label="${escape(t`Действия с тегом ${name}`)}" ${editing ? 'hidden' : ''}>${icon('ellipsis-vertical')}</button></li>`;
    }).join('') : t.markup('<li class="muted">Тегов пока нет</li>');
    tagDetails.render();
  }
  function showTagManager(open, returnToPicker = null, fromMenu = false) {
    const dialog = $('task-tag-manager');
    if (!open) { dialog.close(); return; }
    if (dialog.open) return;
    tagDetails.close(false);
    tagManagerFromPicker = Boolean(returnToPicker);
    tagManagerFromMenu = fromMenu;
    dialog.classList.toggle('tags-from-nav', fromMenu);
    tagManagerReturn = fromMenu ? null : returnToPicker || (() => { taskFilterPanel.showPopover(); $('open-tag-manager').focus({ preventScroll: true }); });
    window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: dialog }));
    window.letsTodoPropertyRows.closeWithin(document.body);
    editingTagId = null;
    $('task-tag-manager-name').value = '';
    $('task-tag-manager-add').hidden = true;
    $('task-tag-manager-status').textContent = '';
    renderTagManager();
    if (fromMenu && isDesktopWide()) { $('tasks-page').hidden = true; dialog.show(); revealScreen(dialog); }
    else dialog.showModal();
    updateChromeScroll();
    if (fromMenu) updateDesktopNav();
    $('task-tag-manager-back').focus({ preventScroll: true });
  }
  function renderTaskFilters(sourceTasks, visibleCount) {
    const tags = tagCatalog();
    const tagButtons = $('task-filter-tags');
    const focusedTag = tagButtons.contains(document.activeElement) ? document.activeElement.dataset.filterTag : null;
    tagButtons.innerHTML = tags.length ? tags.map(({ id, name }) => {
      const active = selectedTaskTags.has(id);
      return `<button class="task-tag" type="button" data-filter-tag="${escape(id)}" aria-pressed="${active}">${icon('tag')}<span>${escape(name)}</span></button>`;
    }).join('') : t.markup('<span class="task-filter-empty">Тегов пока нет</span>');
    if (focusedTag) tagButtons.querySelector(`[data-filter-tag="${CSS.escape(focusedTag)}"]`)?.focus({ preventScroll: true });
    if ($('task-tag-manager').open) renderTagManager();
    const prioritySelect = $('task-filter-priority');
    prioritySelect.value = selectedTaskPriority || '';
    $('task-filter-priority-value').textContent = prioritySelect.selectedOptions[0].textContent;
    const privateMode = Boolean(window.letsTodoPrivateEntries?.canShow());
    $('open-private-entries').hidden = privateMode;
    $('close-private-entries').hidden = !privateMode;
    $('task-private-indicator').hidden = !privateMode;
    const filterButton = $('task-filter-button');
    filterButton.classList.toggle('has-private-mode', privateMode);
    const filterCount = selectedTaskTags.size + Number(Boolean(selectedTaskPriority));
    const filterStatus = [
      filterCount ? t`Активные фильтры: ${filterCount}` : '',
      privateMode ? t('Личный режим включён') : '',
    ].filter(Boolean);
    filterButton.setAttribute('aria-label', [t('Фильтры'), ...filterStatus].join('. '));
    filterButton.title = filterButton.getAttribute('aria-label');
    $('task-filter-count').textContent = filterCount;
    $('task-filter-count').hidden = !filterCount;
    filterButton.classList.toggle('has-filters', Boolean(filterCount));
    renderTaskFilterSummary(sourceTasks.length, visibleCount);
  }
  function renderTaskFilterSummary(totalCount, visibleCount) {
    const activeFilters = selectedTaskTags.size || selectedTaskPriority || window.letsTodoPrivateEntries?.canShow();
    const summary = $('task-filter-summary');
    const text = activeFilters ? t`Показано ${visibleCount} из ${totalCount}` : '';
    if (summary.textContent !== text) summary.textContent = text;
    const show = $('task-filter-show');
    const countCategory = taskFilterCountRules.select(visibleCount);
    const label = countCategory === 'one' ? t`Показать ${visibleCount} задачу`
      : countCategory === 'few' ? t`Показать ${visibleCount} задачи`
        : t`Показать ${visibleCount} задач`;
    if (show.textContent !== label) show.textContent = label;
  }
  const taskFilterCountRules = new Intl.PluralRules(window.letsTodoUi.locale);
  const taskNavigationPeriod = () => taskCalendarVisible ? (taskCalendarMonth ? 'month' : 'week') : 'day';
  const taskPeriodLabel = $('task-period-label');
  let taskPeriodLabels = [];
  function fitTaskPeriodLabel() {
    for (const text of taskPeriodLabels) {
      if (taskPeriodLabel.textContent !== text) taskPeriodLabel.textContent = text;
      if (taskPeriodLabel.scrollWidth <= taskPeriodLabel.clientWidth) break;
    }
  }
  function renderTaskWeek(animate = false, availableTasks = tasks.map(taskListView).filter(task => !task.archiveClearedAt && taskIsVisible(task))) {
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
    $('current-date-heading').textContent = taskWeekdayFormat.format(selected);
    $('date-label').textContent = formatDate(selectedTaskDate);
    const sameYear = start.getFullYear() === end.getFullYear();
    const sameMonth = sameYear && start.getMonth() === end.getMonth();
    const weekLabels = [taskDateFormat, taskShortDateFormat, taskNumericDateFormat].map((format, index) => {
      const firstDay = sameMonth && index < 2 ? start.getDate() : format.format(start);
      const lastDay = format.format(end);
      if (index > 0) return `${firstDay}–${lastDay}`;
      const firstYear = sameYear ? '' : ` ${start.getFullYear()}`;
      return sameMonth ? `${firstDay}–${lastDay} ${end.getFullYear()}` : `${firstDay}${firstYear} — ${lastDay} ${end.getFullYear()}`;
    });
    const navigationPeriod = taskNavigationPeriod();
    const label = $('task-week-label');
    taskPeriodLabels = {
      day: [taskDateFormat, taskShortDateFormat, taskNumericDateFormat].map(format => format.format(selected)),
      week: weekLabels,
      month: [taskMonthFormat.format(selected), taskShortMonthFormat.format(selected)],
    }[navigationPeriod];
    const period = navigationPeriod === 'day' ? formatDate(selectedTaskDate) : taskPeriodLabels[0];
    const action = taskCalendarVisible ? t('Скрыть календарь') : t('Показать календарь');
    label.setAttribute('aria-expanded', String(taskCalendarVisible));
    label.title = taskCalendarVisible ? period : `${action} · ${period}`;
    label.setAttribute('aria-label', taskCalendarVisible ? period : `${action}, ${period}`);
    label.setAttribute('aria-disabled', String(taskCalendarVisible));
    $('task-date-toggle').setAttribute('aria-expanded', String(taskCalendarVisible));
    $('task-date-toggle').title = action;
    $('task-calendar-mode').setAttribute('aria-expanded', String(taskCalendarMonth));
    $('task-calendar-mode').setAttribute('aria-label', taskCalendarMonth ? t('Свернуть календарь до недели') : t('Развернуть календарь на месяц'));
    $('task-calendar-mode').title = $('task-calendar-mode').getAttribute('aria-label');
    document.querySelector('.task-day-navigation').setAttribute('aria-label', { day: t('Переключение дней'), week: t('Переключение недель'), month: t('Переключение месяцев') }[navigationPeriod]);
    document.querySelectorAll('[data-task-period]').forEach(button => {
      const previous = Number(button.dataset.taskPeriod) < 0;
      button.title = { day: previous ? t('Предыдущий день') : t('Следующий день'), week: previous ? t('Предыдущая неделя') : t('Следующая неделя'), month: previous ? t('Предыдущий месяц') : t('Следующий месяц') }[navigationPeriod];
      button.setAttribute('aria-label', button.title);
    });
    $('task-week-days').closest('.task-week-calendar').classList.toggle('task-calendar-month', taskCalendarMonth);
    const todayKey = today();
    fitTaskPeriodLabel();
    const countsByDate = new Map();
    for (const task of availableTasks) {
      const key = task.dueDate || todayKey;
      let counts = countsByDate.get(key);
      if (!counts) {
        counts = { total: 0, done: 0 };
        countsByDate.set(key, counts);
      }
      counts.total++;
      if (task.completed) counts.done++;
    }
    const calendarHadFocus = grid.contains(document.activeElement);
    grid.innerHTML = Array.from({ length }, (_, index) => {
      const date = new Date(start); date.setDate(date.getDate() + index);
      const key = toIsoDate(date);
      const counts = countsByDate.get(key);
      const total = counts?.total || 0;
      const done = counts?.done || 0;
      const isToday = key === todayKey;
      const outside = taskCalendarMonth && date.getMonth() !== selected.getMonth();
      return t.html`<button class="week-day ${key === selectedTaskDate ? 'selected' : ''} ${isToday ? 'is-today' : ''} ${total ? 'has-tasks' : ''} ${outside ? 'outside' : ''}" type="button" data-task-date="${key}" tabindex="${key === selectedTaskDate ? 0 : -1}" aria-label="${escape(formatDate(key))}${isToday ? t(', сегодня') : ''}, выполнено задач: ${done} из ${total}" aria-pressed="${key === selectedTaskDate}" ${isToday ? 'aria-current="date"' : ''}><span class="week-number">${date.getDate()}</span></button>`;
    }).join('');
    if (calendarHadFocus) grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
    const currentDay = grid.querySelector('[aria-current="date"]');
    const todayWeekday = currentDay ? (new Date(`${todayKey}T12:00:00`).getDay() + 6) % 7 : -1;
    [...$('task-calendar-weekdays').children].forEach((label, index) => label.classList.toggle('is-today', index === todayWeekday));
    if (!shouldAnimate) return;
    const targetHeight = body.getBoundingClientRect().height;
    if (Math.abs(previousHeight - targetHeight) < 1) return;
    // Keep outgoing rows visible while the viewport closes, but remove them from interaction.
    outgoingDays.forEach(day => {
      day.inert = true;
      day.tabIndex = -1;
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
    if (isDesktopWide()) return;
    const panel = $('task-calendar-panel');
    const previousHeight = panel.hidden ? 0 : panel.getBoundingClientRect().height;
    const previousMargin = panel.hidden ? 0 : parseFloat(getComputedStyle(panel).marginBottom);
    taskCalendarVisibilityAnimation?.cancel();
    taskCalendarVisibilityAnimation = null;
    taskCalendarVisible = visible;
    if (visible && panel.hidden) taskCalendarMonth = false;
    panel.hidden = false;
    panel.inert = !visible;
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
    if (isDesktopWide() && tagManagerFromMenu && tagManagerWindow.open) closeTagsNavigation();
    if (isDesktopWide() && workspaceDialog.open) showPage('tasks');
    if (selectedTaskDate !== key) upcomingVisibleLimit = upcomingTaskLimit;
    selectedTaskDate = key;
    render();
    window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: key }));
  }
  function renderTaskCheck(task, className = 'task-check') {
    const subtasks = task.subtasks || [];
    const done = taskSubtasks.completedCount(subtasks);
    const progress = subtasks.length ? done / subtasks.length * 100 : 0;
    const blocked = !task.completed && hasUnfinishedSubtasks(task);
    const description = blocked ? subtaskCompletionHint : subtasks.length ? t`Выполнено подзадач: ${done} из ${subtasks.length}` : '';
    return `<input class="${className} task-progress-check" type="checkbox" ${task.completed ? 'checked' : ''} ${blocked ? 'aria-disabled="true"' : ''} style="--check-progress:${progress}%" aria-label="${task.completed ? t('Отменить выполнение задачи') : t('Выполнить задачу')}" ${description ? `aria-description="${description}" title="${description}"` : ''}>`;
  }
  function renderTaskRow(task, { editableProperties = false } = {}) {
    const subtasks = task.subtasks || [];
    const visibleSubtasks = task.recurrence ? subtasks.filter(subtask => !subtask.completed) : subtasks;
    const editAttributes = (field, label) => `data-action="${field}" aria-label="${escape(label)}" aria-haspopup="dialog" aria-controls="task-property-popover" aria-expanded="false"`;
    const dateMeta = overdue(task)
      ? `<span class="due-badge due-badge--date overdue" title="${escape(formatDate(task.dueDate))}">${icon('calendar')} ${escape(formatDate(task.dueDate))}</span>`
      : '';
    const timeLabel = task.dueTime ? `${icon('clock')} ${escape(task.dueTime)}${task.endTime ? `–${escape(task.endTime)}` : ''}` : '';
    const dueMeta = !timeLabel ? '' : editableProperties
      ? `<button class="due-badge due-badge--time" ${editAttributes('time', t('Изменить время'))} type="button">${timeLabel}</button>`
      : `<span class="due-badge due-badge--time">${timeLabel}</span>`;
    const priorityLabels = window.letsTodoTaskProperties.priorities;
    const priorityLabel = priorityLabels[task.priority] ? `${icon('flag')} ${escape(priorityLabels[task.priority])}` : '';
    const priorityClass = `priority-badge priority-badge--${escape(task.priority || '')}`;
    const priorityMeta = !priorityLabel ? '' : editableProperties
      ? `<button type="button" class="${priorityClass}" ${editAttributes('priority', t('Изменить приоритет'))}>${priorityLabel}</button>`
      : `<span class="${priorityClass}">${priorityLabel}</span>`;
    const privateMeta = task.private ? `<span class="task-status-indicator task-private-status" role="img" aria-label="${t('Личная')}" title="${t('Личная')}">${icon('eye')}</span>` : '';
    const headingMeta = renderTaskRecurrence(task) + privateMeta;
    const tagMeta = (task.tags || []).map(tag => `<span class="task-tag">${icon('tag')}${escape(tag)}</span>`).join('');
    const taskMeta = `${task.startedAt && !task.completed ? t.markup('<span class="task-started-state">В работе</span>') : ''}${dateMeta}${dueMeta}${priorityMeta}${tagMeta}`;
    const inlineSubtasks = taskSubtasks.inlineList(visibleSubtasks);
    return t.html`<article class="task ${task.completed ? 'completed' : ''}" data-id="${escape(task.id)}" role="button" tabindex="0" aria-keyshortcuts="Shift+F10">${renderTaskCheck(task)}<div class="task-body"><div class="task-heading"><div class="task-title"><span class="list-strike-text">${renderTaskText(task.title)}</span></div>${headingMeta ? `<div class="task-heading-meta">${headingMeta}</div>` : ''}</div>${renderTaskDescription(task)}${inlineSubtasks}${taskMeta ? `<div class="task-meta task-schedule">${taskMeta}</div>` : ''}</div></article>`;
  }
  const archiveTasks = () => tasks.filter(task => task.completed && !task.archiveClearedAt && taskIsVisible(task));
  function renderArchive() {
    const archivedTasks = archiveTasks();
    const archivedHabits = window.letsTodoHabitArchive?.entries() || [];
    const entries = [
      ...archivedTasks.map(task => ({ at: task.completedAt || 0, html: renderTaskRow(task, { editableProperties: true }) })),
      ...archivedHabits.map(entry => ({ at: entry.archivedAt, html: window.letsTodoHabitArchive.row(entry) })),
    ].sort((left, right) => new Date(right.at).getTime() - new Date(left.at).getTime());
    $('archive-count').textContent = entries.length;
    $('clear-completed').disabled = !entries.length;
    $('archive-list').innerHTML = entries.length ? entries.map(entry => entry.html).join('') : t.markup('<div class="empty">Архив пуст</div>');
  }
  function formatTaskDayHeading(key, todayKey) {
    const date = new Date(`${key}T12:00:00`);
    const format = date.getFullYear() === Number(todayKey.slice(0, 4)) ? upcomingDateFormat : upcomingDateWithYearFormat;
    return format.format(date);
  }
  function renderUpcomingDay(key, dayTasks, todayKey, timerRows = []) {
    const offset = Math.round((new Date(`${key}T12:00:00`) - new Date(`${todayKey}T12:00:00`)) / 86400000);
    const date = formatTaskDayHeading(key, todayKey);
    const label = offset === 1 ? t`Завтра · ${date}` : offset === 2 ? t`Послезавтра · ${date}` : date;
    const timers = timerRows.length ? `<div class="upcoming-timers day-habit-rows">${timerRows.join('')}</div>` : '';
    return `<div class="upcoming-day" data-upcoming-date="${key}"><h3 class="upcoming-day-label">${escape(label)}</h3>${dayTasks.map(task => renderTaskRow(task)).join('')}${timers}</div>`;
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
    const timerDays = new Map();
    if (selectedTaskDate === todayKey) {
      for (const { date, html } of window.letsTodoUpcomingHabitRows?.(todayKey) || []) {
        if (!timerDays.has(date)) timerDays.set(date, []);
        timerDays.get(date).push(html);
      }
    }
    if (!upcomingTasks.length && !timerDays.size) return '';
    const taskDays = groupUpcomingTasks(upcomingTasks.slice(0, upcomingVisibleLimit));
    const dates = [...new Set([...taskDays.keys(), ...timerDays.keys()])].sort();
    const groups = dates.map(key => renderUpcomingDay(key, taskDays.get(key) || [], todayKey, timerDays.get(key))).join('');
    const remaining = upcomingTasks.length - upcomingTaskState.renderedCount;
    const more = remaining > 0 ? t.html`<button id="upcoming-tasks-more" class="upcoming-tasks-more" type="button" data-upcoming-more aria-controls="upcoming-task-groups">Показать ещё · ${remaining}${icon('chevron-down')}</button>` : '';
    return t.html`<section class="upcoming-tasks" aria-label="Предстоящие задачи"><div id="upcoming-task-groups">${groups}</div>${more}</section>`;
  }
  const upcomingTaskObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting && entry.target === $('upcoming-tasks-more'))) loadMoreUpcomingTasks();
  }, { root: document.querySelector('.app-shell'), rootMargin: '0px 0px 180px 0px' });
  // Reflow the existing list nodes only when the central Windows area has room for a date rail.
  // The compact layout keeps its original flat DOM, including the same habits and task controls.
  function updateWideDayGroups() {
    const list = $('task-list');
    const wide = isDesktopWide() && list.clientWidth >= 640 && !managedTagFilter;
    const focus = list.contains(document.activeElement) ? document.activeElement : null;
    const wasGrouped = list.classList.contains('has-day-layout');
    const createItems = () => { const items = document.createElement('div'); items.className = 'day-layout-items'; return items; };
    const countTasks = (label, items) => {
      let count = label.querySelector('.day-layout-count');
      if (!count) { count = document.createElement('span'); count.className = 'day-layout-count'; label.append(count); }
      const total = items.querySelectorAll('.task[data-id]').length;
      const value = `${total} ${taskWord(total)}`;
      if (count.textContent !== value) count.textContent = value;
    };
    if (!wide) {
      if (!wasGrouped) return;
      for (const group of [...list.querySelectorAll(':scope > .day-layout-group')]) {
        const label = group.querySelector(':scope > .section-label'), items = group.querySelector(':scope > .day-layout-items');
        label.querySelector('.day-layout-count')?.remove();
        group.replaceWith(label, ...items.childNodes);
      }
      for (const day of list.querySelectorAll('.upcoming-day.day-layout-group')) {
        const label = day.querySelector(':scope > .upcoming-day-label'), items = day.querySelector(':scope > .day-layout-items');
        label.querySelector('.day-layout-count')?.remove(); items.replaceWith(...items.childNodes); day.classList.remove('day-layout-group');
      }
      list.classList.remove('has-day-layout');
    } else {
      list.classList.add('has-day-layout');
      let group = null, items = null;
      for (const child of [...list.children]) {
        if (child.classList.contains('section-label')) {
          group = document.createElement('div'); group.className = 'day-layout-group'; items = createItems();
          child.before(group); group.append(child,items);
        } else if (child.classList.contains('upcoming-tasks') || child.classList.contains('day-layout-group')) { group = items = null; }
        else if (group && items) items.append(child);
      }
      for (const day of list.querySelectorAll('.upcoming-day:not(.day-layout-group)')) {
        const label = day.querySelector(':scope > .upcoming-day-label'); if (!label) continue;
        const content = createItems(); for (const child of [...day.children]) if (child !== label) content.append(child);
        day.append(content); day.classList.add('day-layout-group');
      }
      for (const section of list.querySelectorAll('.day-layout-group')) {
        const label = section.querySelector(':scope > :is(.section-label,.upcoming-day-label)'), content = section.querySelector(':scope > .day-layout-items');
        if (label && content) countTasks(label,content);
      }
    }
    if (focus?.isConnected && document.activeElement !== focus) focus.focus({ preventScroll: true });
  }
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
      const existing = container.querySelector(`[data-upcoming-date="${key}"]`);
      if (existing) {
        const timers = existing.querySelector('.upcoming-timers');
        (timers || existing.querySelector(':scope > .day-layout-items') || existing).insertAdjacentHTML(timers ? 'beforebegin' : 'beforeend', dayTasks.map(task => renderTaskRow(task)).join(''));
      } else {
        const following = [...container.children].find(day => day.dataset.upcomingDate > key);
        (following || container).insertAdjacentHTML(following ? 'beforebegin' : 'beforeend', renderUpcomingDay(key, dayTasks, today()));
      }
    }
    updateWideDayGroups();
    upcomingVisibleLimit = nextCount;
    state.renderedCount = nextCount;
    renderTaskFilterSummary(state.totalTaskCount, state.dayTaskCount + nextCount);
    upcomingTaskObserver.unobserve(more);
    const remaining = state.items.length - nextCount;
    if (remaining > 0) {
      more.innerHTML = t`Показать ещё · ${remaining}${icon('chevron-down')}`;
      upcomingTaskObserver.observe(more);
    } else {
      if (more === document.activeElement) {
        const nextRow = container.querySelector(`[data-id="${CSS.escape(nextPage[0].id)}"]`);
        nextRow?.focus({ preventScroll: true });
      }
      more.remove();
    }
  }
  // List rendering replaces checkboxes, so carry the visible fill across the replacement.
  const taskProgressSelector = ':is(#task-list, #quick-task-list) .task-progress-check';
  const taskProgressKey = check => {
    const row = check.closest('[data-id], [data-quick-task-id]');
    return JSON.stringify([check.closest('#task-list, #quick-task-list').id, row?.dataset.id ?? row?.dataset.quickTaskId]);
  };
  function render() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return renderTaskViews();
    const previous = new Map();
    document.querySelectorAll(taskProgressSelector).forEach(check => {
      if (!check.checked) {
        const value = check.getAnimations().length
          ? getComputedStyle(check).getPropertyValue('--check-progress')
          : check.style.getPropertyValue('--check-progress');
        previous.set(taskProgressKey(check), parseFloat(value));
      }
    });
    renderTaskViews();
    if (!previous.size) return;
    document.querySelectorAll(taskProgressSelector).forEach(check => {
      if (check.checked) return;
      const from = previous.get(taskProgressKey(check));
      const to = parseFloat(check.style.getPropertyValue('--check-progress'));
      if (Number.isFinite(from) && Math.abs(from - to) > 0.1) {
        check.animate([{ '--check-progress': `${from}%` }, { '--check-progress': `${to}%` }],
          { duration: 280, easing: 'cubic-bezier(.2,.65,.3,1)' });
      }
    });
  }
  function renderTaskViews() {
    if (detailTaskId && !tasks.some(task => task.id === detailTaskId && taskIsVisible(task))) closeTaskDetail();
    const availableTasks = syncCompletionPresentation().filter(taskIsVisible);
    upcomingTaskObserver.disconnect();
    taskPropertyPopover.close();
    renderTaskWeek(false, availableTasks);
    const active = availableTasks.filter(task => !task.completed || isCompletionPending(task) || completedToday(task));
    const matchesTaskFilters = task => {
      const matchesTag = !selectedTaskTags.size || (task.tags || []).some(tag => selectedTaskTags.has(tagId(tag)));
      const matchesPriority = !selectedTaskPriority || task.priority === selectedTaskPriority;
      return matchesTag && matchesPriority;
    };
    const todayKey = today();
    const taskList = $('task-list');
    const habitSection = document.querySelector('#tasks-page .today-habits');
    habitSection.classList.toggle('day-habit-rows', !managedTagFilter);
    habitSection.hidden = Boolean(managedTagFilter);
    if (managedTagFilter && taskList.contains(habitSection)) taskList.before(habitSection);
    renderArchive();
    renderQuickTaskList([...active].sort(compareCompletionOrder));
    renderProfileBadge();
    renderHomeAtmosphere();
    if (workspaceDialog.open && !$('profile-page').hidden) renderProfile();
    if (workspaceDialog.open && !$('statistics-page').hidden) renderStatistics();
    if (managedTagFilter) {
      const matching = availableTasks.filter(matchesTaskFilters);
      const name = tagCatalog().find(tag => tag.id === managedTagFilter)?.name || managedTagFilter;
      taskList.innerHTML = t.html`<div class="section-label"><span>Задачи с тегом #${escape(name)}</span><button class="task-property-option" type="button" data-clear-managed-tag>Сбросить</button></div>${matching.map(task => renderTaskRow(task)).join('') || t.markup('<p class="today-empty">Задач с этим тегом нет</p>')}`;
      updateWideDayGroups();
        $('desktop-home-count').textContent = `${matching.length} ${taskWord(matching.length)}`;
      renderTaskFilters(availableTasks, matching.length);
    } else {
      renderDayTaskList(active, todayKey, matchesTaskFilters);
    }
    window.letsTodoCompletionEffects?.refresh();
  }

  function renderDayTaskList(active, todayKey, matchesTaskFilters) {
    const filteredTasks = active.filter(matchesTaskFilters);
    const visible = filteredTasks.filter(task => (task.dueDate || todayKey) === selectedTaskDate || (selectedTaskDate === todayKey && task.dueDate < todayKey && (!task.completed || isCompletionPending(task) || completedToday(task))));
    const upcomingTasks = selectedTaskDate === todayKey ? filteredTasks.filter(task => (!task.completed || isCompletionPending(task) || completedToday(task)) && task.dueDate > todayKey)
      .sort((left, right) => left.dueDate.localeCompare(right.dueDate) || compareCompletionOrder(left, right) || (left.dueTime || '99:99').localeCompare(right.dueTime || '99:99')) : [];
    if (!upcomingTasks.length) upcomingVisibleLimit = upcomingTaskLimit;
    upcomingTaskState = { items: upcomingTasks, renderedCount: Math.min(upcomingVisibleLimit, upcomingTasks.length), dayTaskCount: visible.length, totalTaskCount: active.length };
    const totalShown = visible.length + upcomingTasks.length;
    $('desktop-home-count').textContent = `${totalShown} ${taskWord(totalShown)}`;
    renderTaskFilters(active, visible.length + upcomingTaskState.renderedCount);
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
      const deadline = formatTaskDayHeading(key, todayKey);
      if (offset === 0) return t`Сегодня · ${deadline}`;
      if (offset === 2) return t`Послезавтра · ${deadline}`;
      return deadline;
    };
    const groups = [];
    const belongsToToday = task => task.dueDate === selectedTaskDate || (!task.dueDate && selectedTaskDate === todayKey);
    const todayTasks = visible.filter(belongsToToday);
    const todayTaskIds = new Set(todayTasks.map(task => task.id));
    groups.push({ key: 'today', label: dateLabel(selectedTaskDate), tasks: groupTasksByTime(todayTasks) });
    const remainingVisible = visible.filter(task => !todayTaskIds.has(task.id));
    const overdueTasks = remainingVisible.filter(task => task.dueDate && task.dueDate < todayKey);
    if (overdueTasks.length) groups.push({ key: 'overdue', label: t('Просроченные'), tasks: groupTasksByTime(overdueTasks).sort((left, right) => compareCompletionOrder(left, right) || right.dueDate.localeCompare(left.dueDate)) });
    const taskList = $('task-list');
    const habitSection = document.querySelector('#tasks-page .today-habits');
    const habitFocus = habitSection.contains(document.activeElement) ? document.activeElement : null;
    if (taskList.contains(habitSection)) taskList.before(habitSection);
    taskList.innerHTML = groups.map(group => {
      const groupTasks = group.tasks;
      const rows = groupTasks.map(task => renderTaskRow(task)).join('');
      const emptyToday = group.key === 'today' && !rows ? `<div class="today-empty">${selectedTaskDate === todayKey ? t('Сегодня задач нет') : t('На этот день задач нет')}</div>` : '';
      return `<div class="section-label section-label--${escape(group.key)}"><span>${escape(group.label)}</span>${group.key === 'today' ? '' : `<span>${groupTasks.length}</span>`}</div>${rows}${group.key === 'today' ? '<span data-day-habit-anchor hidden></span>' : ''}${emptyToday}`;
    }).join('') + renderUpcomingTasks(upcomingTasks, todayKey);
    taskList.querySelector('[data-day-habit-anchor]').replaceWith(habitSection);
    updateWideDayGroups();
    habitFocus?.focus({ preventScroll: true });
    const moreUpcomingTasks = $('upcoming-tasks-more');
    if (moreUpcomingTasks) upcomingTaskObserver.observe(moreUpcomingTasks);
  }
  new ResizeObserver(fitTaskPeriodLabel).observe($('task-week-label'));
  $('task-week-label').addEventListener('click', () => { if (!taskCalendarVisible) setTaskCalendarVisible(true); });
  $('task-date-toggle').addEventListener('click', () => setTaskCalendarVisible(!taskCalendarVisible));
  $('task-list').addEventListener('click', event => {
    if (event.target.closest('[data-upcoming-more]')) loadMoreUpcomingTasks();
  });
  function renderQuickTaskList(activeTasks) {
    $('quick-active-count').textContent = activeTasks.length;
    $('quick-task-list').innerHTML = activeTasks.length ? activeTasks.slice(0, 8).map(task => `<div class="quick-task-row" data-quick-task-id="${escape(task.id)}">${renderTaskCheck(task, 'quick-task-check')}<span class="quick-task-title">${renderTaskText(task.title)}</span>${renderTaskRecurrence(task)}${task.dueDate ? `<small>${escape(overdue(task) ? formatDate(task.dueDate) : formatTaskDate(task.dueDate))}${task.dueTime ? ` · ${escape(task.dueTime)}` : ''}</small>` : ''}</div>${(task.subtasks || []).map(subtask => `<label class="quick-subtask-row ${subtask.completed ? 'is-completed' : ''}" data-quick-task-id="${escape(task.id)}" data-quick-subtask-id="${escape(subtask.id)}"><input type="checkbox" ${subtask.completed ? 'checked' : ''}><span>${escape(subtask.title)}</span></label>`).join('')}`).join('') : t.markup('<div class="empty">Активных задач нет</div>');
  }
  $('task-week-days').addEventListener('click', event => {
    const button = event.target.closest('[data-task-date]');
    if (!button) return;
    selectTaskDate(button.dataset.taskDate);
    $('task-week-days').querySelector(`[data-task-date="${selectedTaskDate}"]`)?.focus({ preventScroll: true });
  });
  $('task-week-days').addEventListener('keydown', event => {
    const button = event.target.closest('[data-task-date]');
    if (!button) return;
    const date = new Date(`${button.dataset.taskDate}T12:00:00`);
    const offset = window.letsTodoTaskProperties.calendarDayOffset(date, event.key, taskCalendarMonth);
    if (offset === undefined) return;
    event.preventDefault();
    date.setDate(date.getDate() + offset);
    selectTaskDate(toIsoDate(date));
    $('task-week-days').querySelector(`[data-task-date="${selectedTaskDate}"]`)?.focus({ preventScroll: true });
  });
  $('task-go-today').addEventListener('click', () => {
    selectTaskDate(today());
    $(isDesktopWide() ? 'task-go-today' : 'task-date-toggle').focus({ preventScroll: true });
  });
  function closeTaskCalendar() {
    setTaskCalendarVisible(false);
    $(isDesktopWide() ? 'task-go-today' : 'task-date-toggle').focus({ preventScroll: true });
  }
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
  const taskFilterButton = $('task-filter-button');
  const taskFilterPanel = $('task-filter-panel');
  const filterPriority = $('task-filter-priority');
  const filterPriorityTrigger = $('task-filter-priority-trigger');
  filterPriorityTrigger.addEventListener('click', () => taskPropertyPopover.openChoices(filterPriority, filterPriorityTrigger, { alignToValue: true }));
  filterPriority.addEventListener('change', () => {
    selectedTaskPriority = filterPriority.value || null;
    upcomingVisibleLimit = upcomingTaskLimit;
    render();
  });
  function positionHeaderPopover(button, panel, alignStart = false) {
    if (!panel.matches(':popover-open')) return;
    const anchor = button.getBoundingClientRect();
    const height = window.visualViewport?.height || innerHeight;
    const top = alignStart ? Math.max(8, parseFloat(getComputedStyle(document.body).getPropertyValue('--record-top')) || 0) : 8;
    const above = Math.max(0, anchor.top - top - 8);
    const below = Math.max(0, height - anchor.bottom - 16);
    panel.style.maxHeight = alignStart ? `${height - top - 8}px` : '';
    const openBelow = panel.scrollHeight + 2 <= below || below >= above;
    if (!alignStart) panel.style.maxHeight = `${openBelow ? below : above}px`;
    const left = alignStart ? anchor.left : anchor.right - panel.offsetWidth;
    panel.style.left = `${Math.max(8, Math.min(left, innerWidth - panel.offsetWidth - 8))}px`;
    const preferredTop = openBelow ? anchor.bottom + 8 : anchor.top - panel.offsetHeight - 8;
    panel.style.top = `${Math.max(top, Math.min(preferredTop, height - panel.offsetHeight - 8))}px`;
  }
  function positionTaskFilters() { positionHeaderPopover(taskFilterButton, taskFilterPanel, true); }
  function closeTaskFilters(returnFocus = false) {
    if (!taskFilterPanel.matches(':popover-open')) return;
    taskFilterPanel.hidePopover();
    if (returnFocus) taskFilterButton.focus({ preventScroll: true });
  }
  function backFromTaskFilters() {
    closeTaskFilters(true);
  }
  taskFilterPanel.addEventListener('beforetoggle', event => {
    const open = event.newState === 'open';
    taskFilterButton.setAttribute('aria-expanded', String(open));
    if (open) {
      window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: taskFilterPanel }));
      requestAnimationFrame(positionTaskFilters);
    } else {
      if (filterPriorityTrigger.getAttribute('aria-expanded') === 'true') taskPropertyPopover.close();
      $('task-filter-controls').hidden = false;
      taskFilterPanel.scrollTop = 0;
    }
  });
  taskFilterPanel.addEventListener('toggle', positionTaskFilters);
  for (const id of ['open-private-entries', 'close-private-entries']) $(id).addEventListener('click', () => closeTaskFilters(true));
  taskFilterPanel.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    backFromTaskFilters();
  });
  new ResizeObserver(positionTaskFilters).observe(taskFilterPanel);
  window.addEventListener('resize', positionTaskFilters);
  window.visualViewport?.addEventListener('resize', positionTaskFilters);
  document.querySelector('.app-shell').addEventListener('scroll', () => closeTaskFilters(), { passive: true });
  window.addEventListener('lets-todo:page-shown', () => closeTaskFilters());
  window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== taskFilterPanel && !taskFilterPanel.contains(event.detail)) closeTaskFilters(); });
  document.addEventListener('click', event => { if (event.target.closest('[data-open-tag-manager]')) showTagManager(true); });
  $('task-filter-show').addEventListener('click', () => closeTaskFilters(true));
  $('task-tag-manager-back').addEventListener('click', event => { if (isDesktopWide() && tagManagerFromMenu) transitionBack(() => showTagManager(false), event.isTrusted); else showTagManager(false); });
  $('task-tag-manager').addEventListener('close', () => {
    if (tagManagerReopening) { tagManagerReopening = false; return; }
    tagDetails.close(false);
    const wasMenu = tagManagerFromMenu;
    tagManagerFromMenu = false;
    tagManagerWindow.classList.remove('tags-from-nav');
    if (wasMenu && !workspaceDialog.open) showPage('tasks');
    updateDesktopNav();
    editingTagId = null;
    renderDraftTags(); renderQuickTags();
    const restore = tagManagerReturn; tagManagerReturn = null;
    tagManagerFromPicker = false;
    restore?.();
  });
  $('task-tag-manager-name').addEventListener('input', () => { $('task-tag-manager-add').hidden = !$('task-tag-manager-name').value.trim(); });
  $('task-tag-manager-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('task-tag-manager-name');
    const [id, ...rest] = parseTagText(input.value);
    const status = $('task-tag-manager-status');
    if (!id || rest.length) { status.textContent = t('Введите один тег без пробелов.'); return; }
    if (tagCatalog().some(tag => tag.id === id)) { status.textContent = t('Этот тег уже есть.'); return; }
    localStorage.setItem(taskTagsKey, JSON.stringify([...readTagCatalog(), { id: `tag:${id}`, name: id }]));
    input.value = '';
    $('task-tag-manager-add').hidden = true;
    window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
    render();
    status.textContent = t`Тег #${id} добавлен.`;
    input.focus({ preventScroll: true });
  });
  function updateManagedTag(id, name) {
    const update = tags => [...new Map((tags || []).flatMap(tag => tagId(tag) === id ? name ? [name] : [] : [tag]).map(tag => [tagId(tag), tag])).values()];
    for (const task of tasks) if ((task.tags || []).some(tag => tagId(tag) === id)) task.tags = update(task.tags);
    const catalog = readTagCatalog().flatMap(tag => tagId(tag.name) === id ? name ? [{ ...tag, id: `tag:${name}`, name }] : [] : [tag]);
    localStorage.setItem(taskTagsKey, JSON.stringify(catalog));
    if (selectedTaskTags.delete(id) && name) selectedTaskTags.add(name);
    if (managedTagFilter === id) managedTagFilter = name || null;
    const draftTags = parseTagText(draftFields.tags.value);
    if (draftTags.some(tag => tagId(tag) === id)) {
      draftFields.tags.value = update(draftTags).map(tag => `#${tag}`).join(', ');
      editedDraftFields.add('tags');
    }
    if (quickSelectedTags.some(tag => tagId(tag) === id)) { quickSelectedTags = update(quickSelectedTags); quickTagsEdited = true; }
    editingTagId = null;
    save(); render(); refreshDraftOptionLabels(); renderDraftTags(); renderQuickTags();
    if (detailTaskId) renderTaskDetail();
  }
  function cancelTagRename() {
    const id = editingTagId; editingTagId = null; renderTagManager();
    $('task-tag-manager-list').querySelector(`[data-tag-actions="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }
  function renameManagedTag(id, raw, status) {
    const names = parseTagText(raw);
    if (names.length !== 1) { status.textContent = t('Введите один тег без пробелов.'); return null; }
    const name = names[0];
    if (name !== id && (tasks.some(task => (task.tags || []).some(tag => tagId(tag) === name)) || tagCatalog().some(tag => tag.id === name))) { status.textContent = t('Этот тег уже есть.'); return null; }
    if (tagDetails.id() === id) tagDetails.changeId(name);
    updateManagedTag(id, name);
    status.textContent = t('Тег переименован.');
    return name;
  }
  function removeManagedTag(id, returnFocus) {
    const name = tagCatalog().find(tag => tag.id === id)?.name;
    if (!name) return;
    const remove = () => { if (tagDetails.id() === id) tagDetails.close(false); updateManagedTag(id, null); $('task-tag-manager-status').textContent = t`Тег #${id} удалён.`; $('task-tag-manager-name').focus({ preventScroll: true }); };
    if (!tasks.some(task => (task.tags || []).some(tag => tagId(tag) === id))) return remove();
    window.letsTodoConfirmDestructiveAction({ title: t`Удалить тег «${name}»?`, description: t('Тег будет снят со всех задач. Сами задачи сохранятся.'), onConfirm: remove, returnFocus });
  }
  $('task-tag-manager-list').addEventListener('submit', event => {
    const form = event.target.closest('[data-rename-tag]');
    if (!form) return;
    event.preventDefault(); event.stopPropagation();
    const name = renameManagedTag(form.dataset.renameTag, form.elements.tagName.value, $('task-tag-manager-status'));
    if (name) $('task-tag-manager-list').querySelector(`[data-tag-actions="${CSS.escape(name)}"]`)?.focus({ preventScroll: true });
  });
  $('task-tag-manager-list').addEventListener('keydown', event => {
    if (event.key === 'Escape' && event.target.closest('[data-rename-tag]')) { event.preventDefault(); event.stopPropagation(); cancelTagRename(); }
  });
  $('task-tag-manager-list').addEventListener('click', event => {
    if (event.target.closest('[data-cancel-tag-rename]')) return cancelTagRename();
    const button = event.target.closest('[data-tag-actions]');
    if (!button) {
      const row = event.target.closest('[data-managed-tag]');
      if (tagManagerFromMenu && row && !event.target.closest('form')) tagDetails.open(row.dataset.managedTag);
      return;
    }
    const id = button.dataset.tagActions;
    const name = tagCatalog().find(tag => tag.id === id)?.name;
    if (!name) return;
    const actions = [
      { label: t('Переименовать'), icon: 'pencil', run() {
        editingTagId = id; renderTagManager();
        const input = $('task-tag-manager-list').querySelector(`[data-rename-tag="${CSS.escape(id)}"] input`);
        input.focus({ preventScroll: true }); input.select();
      } },
      { label: t('Удалить тег'), icon: 'trash-2', danger: true, run() { removeManagedTag(id, button); } },
    ];
    if (!tagManagerFromPicker && tagUses(id).some(taskIsVisible)) actions.push({ label: t('Показать задачи'), icon: 'list-checks', run() {
      tagManagerReturn = null; $('task-tag-manager').close();
      managedTagFilter = id; selectedTaskTags.clear(); selectedTaskTags.add(id); selectedTaskPriority = null;
      closeTaskFilters(); render(); $('task-list').querySelector('[data-clear-managed-tag]')?.focus({ preventScroll: true });
    } });
    taskPropertyPopover.openActions(button, t`Действия с тегом ${name}`, actions);
  });
  $('task-list').addEventListener('click', event => {
    if (event.target.closest('[data-clear-managed-tag]')) {
      selectedTaskTags.delete(managedTagFilter);
      managedTagFilter = null;
      render();
      $('task-filter-button').focus({ preventScroll: true });
    }
  });
  taskFilterPanel.addEventListener('click', event => {
    const tagButton = event.target.closest('[data-filter-tag]');
    if (tagButton) {
      managedTagFilter = null;
      const tag = tagButton.dataset.filterTag;
      if (selectedTaskTags.has(tag)) selectedTaskTags.delete(tag); else selectedTaskTags.add(tag);
      upcomingVisibleLimit = upcomingTaskLimit;
      render();
      taskFilterPanel.querySelector(`[data-filter-tag="${CSS.escape(tag)}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest('[data-filter-action="clear"]')) { managedTagFilter = null; selectedTaskTags.clear(); selectedTaskPriority = null; upcomingVisibleLimit = upcomingTaskLimit; window.dispatchEvent(new CustomEvent('lets-todo:privacy-lock')); render(); }
  });
  const profileButton = $('open-profile');
  const profileMenu = $('profile-menu');
  const profileMenuItems = [...profileMenu.querySelectorAll('[data-profile-page]')];
  const positionProfileMenu = () => {
    if (!profileMenu.matches(':popover-open')) return;
    positionHeaderPopover(profileButton, profileMenu);
    profileMenu.dataset.positioned = '';
  };
  function openProfileMenu() {
    if (!profileMenu.matches(':popover-open')) profileMenu.showPopover({ source: profileButton });
    positionProfileMenu();
  }
  profileButton.addEventListener('click', event => {
    event.preventDefault();
    if (profileMenu.matches(':popover-open')) closeProfileMenu(true);
    else openProfileMenu();
  });
  function closeProfileMenu(returnFocus = false) {
    if (!profileMenu.matches(':popover-open')) return;
    profileMenu.hidePopover();
    if (returnFocus) profileButton.focus({ preventScroll: true });
  }
  profileMenu.addEventListener('beforetoggle', event => {
    const open = event.newState === 'open';
    delete profileMenu.dataset.positioned;
    profileButton.setAttribute('aria-expanded', String(open));
    if (open) window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: profileMenu }));
  });
  profileMenu.addEventListener('toggle', event => {
    if (event.newState !== 'open') return;
    positionProfileMenu();
    if (!profileMenu.contains(document.activeElement)) profileMenuItems[0].focus({ preventScroll: true });
  });
  profileButton.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    openProfileMenu();
    profileMenuItems.at(event.key === 'ArrowUp' ? -1 : 0).focus({ preventScroll: true });
  });
  profileMenu.addEventListener('keydown', event => {
    if (event.key === 'Tab') { closeProfileMenu(true); return; }
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); closeProfileMenu(true); return;
    }
    const index = profileMenuItems.indexOf(document.activeElement);
    const count = profileMenuItems.length;
    const target = { Home: 0, End: count - 1, ArrowDown: (index + 1) % count, ArrowUp: (index - 1 + count) % count }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    profileMenuItems[target].focus({ preventScroll: true });
  });
  profileMenu.addEventListener('click', event => {
    const page = event.target.closest('[data-profile-page]')?.dataset.profilePage;
    if (!page) return;
    closeProfileMenu();
    if (page === 'tags') { showPage('tasks'); showTagManager(true, null, true); }
    else if (page === 'settings') openSettings('app', 'tasks');
    else showPage(page, 'tasks');
  });
  window.addEventListener('resize', positionProfileMenu);
  window.visualViewport?.addEventListener('resize', positionProfileMenu);
  document.querySelector('.app-shell').addEventListener('scroll', () => closeProfileMenu(), { passive: true });
  window.addEventListener('lets-todo:page-shown', () => closeProfileMenu());
  window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== profileMenu) closeProfileMenu(); });
  $('open-statistics').addEventListener('click', () => showPage('statistics'));
  const profileDialog = $('profile-editor-dialog');
  const profileEmojis = ['🙂', '😊', '😎', '🧠', '💻', '🎯', '🚀', '🔥', '🌿', '⭐', '🐱', '🦊'];
  let selectedProfileEmoji = profile.emoji || '🙂';
  const renderProfileEmojis = () => { $('profile-emoji-options').innerHTML = profileEmojis.map(emoji => `<button class="${emoji === selectedProfileEmoji ? 'selected' : ''}" type="button" data-profile-emoji="${emoji}">${emoji}</button>`).join(''); };
  $('edit-profile').addEventListener('click', () => { $('profile-name-input').value = profile.name || t('Мой профиль'); selectedProfileEmoji = profile.emoji || '🙂'; renderProfileEmojis(); profileDialog.showModal(); setTimeout(() => $('profile-name-input').focus(), 30); });
  $('profile-emoji-options').addEventListener('click', event => { const button = event.target.closest('[data-profile-emoji]'); if (!button) return; selectedProfileEmoji = button.dataset.profileEmoji; renderProfileEmojis(); });
  $('profile-editor-form').addEventListener('submit', event => { if (event.submitter?.value !== 'save') return; event.preventDefault(); const name = $('profile-name-input').value.trim(); if (!name) return; profile = { id: 'profile', name, emoji: selectedProfileEmoji }; localStorage.setItem(profileKey, JSON.stringify([profile])); window.dispatchEvent(new CustomEvent('lets-todo:data-changed')); renderProfile(); renderHomeAtmosphere(); profileDialog.close(); });
  document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', event => {
    if (button.matches('.record-back')) transitionBack(() => showPage(button.dataset.page), event.isTrusted);
    else showPage(button.dataset.page);
  }));
  window.addEventListener('lets-todo:navigate', event => { if (isDesktopWide() && event.detail === 'habit-detail' && detailModal.classList.contains('is-open')) closeTaskDetail(); showPage(event.detail); });
  function openSettings(section, returnPage) {
    showPage('settings', returnPage);
    window.dispatchEvent(new CustomEvent('lets-todo:settings-section', { detail: section }));
  }
  $('open-settings').addEventListener('click', () => openSettings('app'));
  $('open-sync-settings').addEventListener('click', () => showPage('sync'));
  const draftFields = { dueDate: $('draft-date'), dueTime: $('draft-time'), endTime: $('draft-end-time'), priority: $('draft-priority'), recurrence: $('draft-repeat'), tags: $('draft-tags') };
  const draftTagToggle = document.querySelector('[data-draft-option="tags"]');
  const draftTagPicker = cloneTaskTagPicker('draft-tag-picker', ['draft-editor-tag-choices', 'draft-new-tag', 'draft-add-tag'], $('quick-add'));
  const draftRowNames = { date: t('Дата'), time: t('Время'), priority: t('Приоритет'), tags: t('Теги'), reminder: t('Напоминание'), repeat: t('Повтор') };
  $('task-draft-options').classList.add('record-properties');
  for (const [field, label] of Object.entries(draftRowNames)) {
    const button = document.querySelector(`[data-draft-option="${field}"]`);
    window.letsTodoPropertyRows.decorate(button, label, button.querySelector('[data-draft-label]'));
    $('task-draft-options').append(button);
  }
  const editedDraftFields = new Set();
  const refreshDraftOptionLabels = () => {
    const repeat = draftFields.recurrence;
    const priority = draftFields.priority;
    const tags = draftFields.tags.value.trim();
    const values = {
      date: draftFields.dueDate.value,
      time: draftFields.dueTime.value,
      repeat: repeat.value,
      reminder: Number($('draft-reminder').value) > 0,
      priority: priority.value,
      tags,
    };
    const labels = {
      date: draftFields.dueDate.value ? formatTaskDate(draftFields.dueDate.value) : t('Дата'),
      time: draftFields.dueTime.value || t('Время'),
      repeat: repeat.value ? repeat.selectedOptions[0].textContent : t('Повтор'),
      priority: priority.value ? priority.selectedOptions[0].textContent : t('Приоритет'),
      tags: tags || t('Тег'),
      reminder: $('draft-reminder').value === 'auto' || $('draft-reminder').value === '0' ? t('Напомнить') : $('draft-reminder').selectedOptions[0].textContent,
    };
    document.querySelectorAll('[data-draft-option]').forEach(button => {
      const option = button.dataset.draftOption;
      const label = labels[option];
      button.dataset.draftValue = option === 'priority' ? priority.value : values[option] ? 'set' : '';
      button.querySelector('[data-draft-label]').textContent = label;
      button.title = label;
    });
  };
  const renderDraftTags = () => renderTagChoices('draft-editor-tag-choices', parseTagText(draftFields.tags.value));
  const setDraftTags = tags => {
    draftFields.tags.value = tags.map(tag => `#${tag}`).join(', ');
    draftFields.tags.dispatchEvent(new Event('input', { bubbles: true }));
  };
  $('draft-editor-tag-choices').addEventListener('change', event => {
    const input = event.target.closest('[data-pick-tag]');
    if (!input) return;
    setDraftTags(toggleTag(parseTagText(draftFields.tags.value), input.dataset.pickTag, input.checked));
    const replacement = [...$('draft-editor-tag-choices').querySelectorAll('[data-pick-tag]')]
      .find(item => tagId(item.dataset.pickTag) === tagId(input.dataset.pickTag));
    (replacement || draftTagToggle).focus({ preventScroll: true });
  });
  const addDraftTag = () => {
    const field = $('draft-new-tag');
    const names = parseTagText(field.value);
    if (!names.length) return;
    setDraftTags([...new Set([...parseTagText(draftFields.tags.value), ...names])]);
    field.value = '';
    field.focus({ preventScroll: true });
  };
  $('draft-add-tag').addEventListener('click', addDraftTag);
  $('draft-new-tag').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); addDraftTag(); }
  });
  draftFields.tags.addEventListener('input', renderDraftTags);
  const syncDraftFields = parsed => {
    Object.entries(draftFields).forEach(([key, input]) => {
      if (editedDraftFields.has(key)) return;
      if (key === 'tags') input.value = (parsed.tags || []).map(tag => `#${tag}`).join(', ');
      else if (key === 'recurrence') {
        const label = parsed.recurrence?.label || '';
        input.value = [...input.options].some(option => option.value === label) ? label : 'text';
        input.querySelector('[value="text"]').textContent = label || t('Из названия');
      } else input.value = parsed[key] || '';
    });
    refreshDraftOptionLabels();
    renderDraftTags();
  };
  Object.entries(draftFields).forEach(([key, input]) => input.addEventListener('input', () => { editedDraftFields.add(key); refreshDraftOptionLabels(); }));
  const renderDraftPreview = (parsed, value = '') => {
    syncDraftFields(parsed);
    const raw = value.trim();
    const preview = $('task-draft-meta');
    $('quick-add').classList.toggle('has-draft', Boolean(raw));
    if (!raw) { preview.hidden = true; preview.innerHTML = ''; return; }
    const priorityLabels = { urgent: t('Срочно'), important: t('Важно'), 'not-urgent': t('Не срочно') };
    const parts = [];
    if (parsed.dueDate) parts.push(`<span class="draft-date">${icon('calendar')} ${escape(formatTaskDate(parsed.dueDate))}</span>`);
    if (parsed.dueTime) parts.push(`<span class="draft-time">${icon('clock')} ${escape(parsed.dueTime)}</span>`);
    if (parsed.recurrence) parts.push(`<span class="draft-repeat">${icon('repeat')} ${escape(parsed.recurrence.label || t('Повторяется'))}</span>`);
    if (parsed.priority) parts.push(`<span class="draft-priority draft-priority--${escape(parsed.priority)}">${icon('flag')}${escape(priorityLabels[parsed.priority])}</span>`);
    (parsed.tags || []).forEach(tag => parts.push(`<span class="draft-tag">${icon('tag')}${escape(tag)}</span>`));
    preview.innerHTML = parts.join('');
    preview.hidden = !parts.length;
  };
  const inputFallbackDate = () => currentPage === 'tasks' && !document.body.classList.contains('quick-window') ? selectedTaskDate : null;
  const mainInput = window.letsTodoTaskComposer.attach(composer, { fallbackDate: inputFallbackDate, onChange: renderDraftPreview, renderText: renderTaskEditor });
  const languageDraftKey = 'lets-todo.ui.language-draft';
  window.addEventListener('lets-todo:language-changing', () => {
    const snapshot = mainInput.snapshot();
    const description = $('task-draft-description').value;
    if (!snapshot.raw && !description && !editedDraftFields.size) return;
    const fields = Object.fromEntries([...editedDraftFields].map(key => [key, draftFields[key].value]));
    sessionStorage.setItem(languageDraftKey, JSON.stringify({ snapshot, description, fields, reminder: $('draft-reminder').value }));
  });
  const languageDraft = sessionStorage.getItem(languageDraftKey);
  if (languageDraft) {
    sessionStorage.removeItem(languageDraftKey);
    try {
      const { snapshot, description, fields, reminder } = JSON.parse(languageDraft);
      for (const [key, value] of Object.entries(fields)) {
        draftFields[key].value = value;
        editedDraftFields.add(key);
      }
      $('task-draft-description').value = description;
      $('draft-reminder').value = reminder;
      mainInput.restoreDraft(snapshot);
    } catch { mainInput.clear(); }
  }
  let quickSelectedTags = [];
  let quickDefaultDate = '';
  const quickEditedFields = new Set();
  const quickFields = { dueDate: $('quick-add-date'), dueTime: $('quick-add-time'), priority: $('quick-add-priority'), recurrence: $('quick-add-repeat') };
  function refreshQuickPriorityTone() {
    const priority = $('quick-add-priority');
    const chip = priority.closest('details')?.querySelector('summary');
    if (chip) chip.dataset.priority = priority.value;
  }
  $('quick-add-priority').addEventListener('change', refreshQuickPriorityTone);
  $('quick-add-priority').addEventListener('input', refreshQuickPriorityTone);
  function refreshQuickProperties(parsed) {
    for (const [key, input] of Object.entries(quickFields)) {
      if (quickEditedFields.has(key)) continue;
      if (key === 'recurrence') {
        const label = parsed.recurrence?.label || '';
        input.querySelector('[value="custom"]').textContent = label || t('Другой повтор');
        input.value = [...input.options].some(option => option.value === label) ? label : 'custom';
      } else input.value = parsed[key] || (key === 'dueDate' ? quickDefaultDate : '');
    }
    refreshQuickPriorityTone();
    window.letsTodoPropertyRows.refresh($('quick-add-modal-form'));
  }
  for (const [key, input] of Object.entries(quickFields)) for (const name of ['input', 'change']) input.addEventListener(name, () => quickEditedFields.add(key));
  function bindTaskTagMenu(trigger, panel, screen, canRestore = () => screen.classList.contains('is-open')) {
    const position = () => {
      if (!panel.matches(':popover-open')) return;
      const anchor = trigger.getBoundingClientRect();
      const below = anchor.bottom + 8;
      panel.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - panel.offsetWidth - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(below + panel.offsetHeight <= innerHeight - 8 ? below : anchor.top - panel.offsetHeight - 8, innerHeight - panel.offsetHeight - 8))}px`;
    };
    const close = (returnFocus = false) => {
      if (panel.matches(':popover-open')) panel.hidePopover();
      panel.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) trigger.focus({ preventScroll: true });
    };
    function open() {
      if (panel.matches(':popover-open')) return;
      window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: panel }));
      panel.hidden = false;
      panel.showPopover({ source: trigger });
      position();
      trigger.setAttribute('aria-expanded', 'true');
    }
    panel.addEventListener('beforetoggle', event => {
      if (event.newState === 'closed') trigger.setAttribute('aria-expanded', 'false');
    });
    panel.addEventListener('toggle', () => { if (!panel.matches(':popover-open')) panel.hidden = true; });
    window.addEventListener('lets-todo:popover-open', event => {
      if (event.detail !== panel && panel.matches(':popover-open')) close();
    });
    window.addEventListener('resize', position);
    screen.addEventListener('scroll', position, { passive: true });
    const manage = panel.querySelector('[data-manage-task-tags]');
    manage.addEventListener('click', () => {
      close();
      showTagManager(true, () => {
        if (!canRestore()) return;
        open();
        manage.focus({ preventScroll: true });
      });
    });
    return { open, close };
  }
  function cloneTaskTagPicker(id, ids, container) {
    const picker = $('task-detail-tag-picker').cloneNode(true);
    picker.id = id;
    ['task-detail-tags', 'task-detail-new-tag', 'task-detail-add-tag'].forEach((original, index) => {
      picker.querySelector('#' + original).id = ids[index];
    });
    container.append(picker);
    return picker;
  }
  const quickTagToggle = $('quick-task-tag-toggle');
  const quickTagPicker = cloneTaskTagPicker('quick-task-tag-picker', ['quick-task-tags', 'quick-task-new-tag', 'quick-task-add-tag'], $('quick-add-modal'));
  const draftTagMenu = bindTaskTagMenu(draftTagToggle, draftTagPicker, $('quick-add'), () => {
    if (currentPage !== 'tasks') return false;
    expandQuickAdd();
    return true;
  });
  const quickTagMenu = bindTaskTagMenu(quickTagToggle, quickTagPicker, $('quick-add-modal'));
  quickTagToggle.addEventListener('click', () => quickTagPicker.matches(':popover-open') ? quickTagMenu.close(true) : quickTagMenu.open());
  let quickTagsEdited = false;
  const refreshQuickTagLabel = () => { $('quick-task-tag-value').textContent = quickSelectedTags.length ? quickSelectedTags.map(tag => `#${tag}`).join(', ') : t('Теги'); quickTagToggle.classList.toggle('has-tags', Boolean(quickSelectedTags.length)); };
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
  const quickInput = window.letsTodoTaskComposer.attach(quickComposer, { fallbackDate: () => quickEditedFields.has('dueDate') ? quickFields.dueDate.value : quickDefaultDate || inputFallbackDate(), renderText: renderTaskEditor, onChange: parsed => { if (!quickTagsEdited) quickSelectedTags = parsed.tags || []; renderQuickTags(); refreshQuickProperties(parsed); } });
  const quickProperties = $('quick-add-modal-form').querySelector('.full-add-properties');
  quickProperties.classList.add('record-properties');
  for (const [id, label, symbol] of [['quick-add-date', t('Дата'), 'calendar'], ['quick-add-time', t('Время'), 'clock'], ['quick-add-priority', t('Приоритет'), 'flag'], ['quick-add-reminder', t('Напоминание'), 'bell'], ['quick-add-repeat', t('Повторение'), 'repeat']]) {
    const input = $(id);
    const filled = () => Boolean(input.value && input.value !== '0');
    const value = () => !filled() ? label : input.tagName === 'SELECT' ? input.selectedOptions[0]?.textContent || label : input.type === 'date' ? formatTaskDate(input.value) : input.value;
    window.letsTodoPropertyRows.inline(input.closest('label'), { label, symbol, tooltip: label, value, filled });
    if (['quick-add-date', 'quick-add-repeat', 'quick-add-time', 'quick-add-priority', 'quick-add-reminder'].includes(id)) {
      const field = input.closest('details');
      const trigger = field.querySelector('summary');
      trigger.addEventListener('click', event => {
        event.preventDefault();
        window.letsTodoPropertyRows.closeWithin(quickProperties);
        if (['quick-add-repeat', 'quick-add-priority', 'quick-add-reminder'].includes(id)) return taskPropertyPopover.openChoices(input, trigger);
        if (id === 'quick-add-time') return taskPropertyPopover.openTimePicker(input.value, trigger, value => {
          input.value = value || '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        taskPropertyPopover.openDatePicker(input.value, trigger, value => {
          input.value = value || '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }, { manual: true });
      });
    }
  }
  window.letsTodoPropertyRows.decorate(quickTagToggle, t('Теги'), $('quick-task-tag-value'));
  quickTagToggle.title = t('Теги');
  if (window.location.hash !== '#quick-add') {
    quickProperties.replaceChildren($('quick-add-date').closest('details'), $('quick-add-time').closest('details'), $('quick-add-priority').closest('details'), quickTagToggle, $('quick-add-repeat').closest('details'), $('quick-add-reminder').closest('details'));
    quickProperties.append($('quick-task-privacy-row'));
    $('quick-add-title').classList.add('visually-hidden');
    $('quick-add-title').parentElement.querySelector('.eyebrow').hidden = true;
    $('quick-add-title').after(quickComposer, $('quick-task-description'));
    quickComposer.classList.add('record-name-input');
    $('quick-task-description').rows = 1;
    $('quick-task-description').setAttribute('form', 'quick-add-modal-form');
  } else {
    const quickTagSlot = document.createElement('div');
    quickTagSlot.className = 'record-properties';
    quickTagToggle.before(quickTagSlot);
    quickTagSlot.append(quickTagToggle, $('quick-task-privacy-row'));
  }
  if (window.location.hash !== '#quick-add') {
    const habitEditor = $('habit-editor-modal');
    const habitEditorHome = habitEditor.parentElement;
    const habitEditorNext = habitEditor.nextSibling;
    quickProperties.prepend(window.letsTodoPropertyRows.creationType('task', () => {
      const quickAddModal = $('quick-add-modal');
      const { raw, parsed } = quickInput.read();
      const name = parsed.title?.trim() || raw.trim();
      const description = $('quick-task-description').value;
      window.letsTodoPropertyRows.closeWithin(quickAddModal);
      quickTagMenu.close();
      taskPropertyPopover.close();
      window.letsTodoTaskComposer.closeMenu();
      quickAddModal.classList.remove('screen-entering');
      quickAddModal.classList.add('creation-kind-habit');
      habitEditor.classList.add('creation-kind-embedded');
      quickAddModal.append(habitEditor);
      window.dispatchEvent(new CustomEvent('lets-todo:open-habit-creation', { detail: { name, description } }));
    }));
    window.addEventListener('lets-todo:habit-creation-closed', event => {
      const quickAddModal = $('quick-add-modal');
      if (!quickAddModal.classList.contains('creation-kind-habit')) return;
      quickAddModal.classList.remove('creation-kind-habit');
      habitEditor.classList.remove('creation-kind-embedded');
      habitEditorHome.insertBefore(habitEditor, habitEditorNext?.parentNode === habitEditorHome ? habitEditorNext : null);
      const { saved, name, description, switched, originalName } = event.detail;
      if (saved) {
        if (quickAddFromDraft) resetQuickAdd();
        quickAddFromDraft = false;
        quickInput.clear();
        clearDraftDescription('quick-task-description');
        closeQuickAdd();
        return;
      }
      if (switched) {
        if (name !== originalName) quickInput.restoreDraft({ raw: name, ignored: [] });
        $('quick-task-description').value = description;
        updateChromeScroll();
        quickProperties.querySelector('.creation-kind summary')?.focus({ preventScroll: true });
      } else closeQuickAdd();
    });
  }
  const clearDraftDescription = id => { const input = $(id); input.value = ''; input.hidden = true; input.style.height = ''; };
  const attachDraftDescription = (title, id, formId) => {
    const input = $(id);
    title.setAttribute('aria-description', t`${title.getAttribute('aria-description') || ''} Tab — добавить подпись задачи.`);
    const resize = formId === 'quick-add' ? null : () => {
      input.style.height = 'auto';
      input.style.height = `${input.scrollHeight}px`;
    };
    title.addEventListener('keydown', event => {
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || !title.textContent.trim()) return;
      event.preventDefault(); input.hidden = false; resize?.(); input.focus();
    });
    if (resize) input.addEventListener('input', resize);
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault(); openCreatedTask = event.ctrlKey; $(formId).requestSubmit();
    });
  };
  attachDraftDescription(composer, 'task-draft-description', 'quick-add');
  attachDraftDescription(quickComposer, 'quick-task-description', 'quick-add-modal-form');
  const expandQuickAdd = () => {
    $('quick-add').classList.add('is-expanded');
    if ($('task-draft-description').value) $('task-draft-description').hidden = false;
    $('task-draft-options').hidden = false;
    renderDraftTags();
    composer.setAttribute('aria-expanded', 'true');
  };
  composer.addEventListener('focus', expandQuickAdd);
  composer.addEventListener('click', expandQuickAdd);
  $('task-draft-expand').addEventListener('click', () => openQuickAdd(defaultTaskDate() || '', { fromDraft: true }));
  const draftEditor = $('draft-property-editor');
  const draftReminder = $('draft-reminder');
  draftReminder.addEventListener('input', refreshDraftOptionLabels);
  const draftReminderChoices = $('draft-reminder-choices');
  draftReminderChoices.innerHTML = [...draftReminder.options].map(option => `<button type="button" class="task-property-option draft-reminder-choice" data-draft-reminder="${escape(option.value)}">${icon(option.dataset.choiceIcon)}<span>${escape(option.textContent)}</span></button>`).join('');
  const renderDraftReminders = () => draftReminderChoices.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.draftReminder === draftReminder.value)));
  draftReminderChoices.addEventListener('click', event => {
    const choice = event.target.closest('[data-draft-reminder]');
    if (choice) { draftReminder.value = choice.dataset.draftReminder; draftReminder.dispatchEvent(new Event('input', { bubbles: true })); renderDraftReminders(); }
  });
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
    const field = button.dataset.draftOption;
    if (field === 'tags') { draftTagPicker.matches(':popover-open') ? draftTagMenu.close(true) : draftTagMenu.open(); return; }
    if (field === 'reminder') { taskPropertyPopover.openChoices(draftReminder, button); return; }
    if (field === 'time') {
      taskPropertyPopover.openTimePicker(draftFields.dueTime.value, button, value => {
        draftFields.dueTime.value = value || '';
        if (!value) draftFields.endTime.value = '';
        draftFields.dueTime.dispatchEvent(new Event('input', { bubbles: true }));
      });
      return;
    }
    if (field === 'date') {
      taskPropertyPopover.openDatePicker(draftFields.dueDate.value, button, value => {
        draftFields.dueDate.value = value || '';
        draftFields.dueDate.dispatchEvent(new Event('input'));
      }, { manual: true, fallbackDate: selectedTaskDate, focusTarget: () => $('task-title') });
      return;
    }
    if (field === 'repeat' || field === 'priority') {
      taskPropertyPopover.openChoices(field === 'repeat' ? draftFields.recurrence : draftFields.priority, button);
      return;
    }
    openDraftPropertyEditor(button, field);
  });
  function openDraftPropertyEditor(button, field) {
    window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: draftEditor }));
    draftEditorAnchor = button;
    if (field === 'time') renderDraftReminders();
    const headings = { time: t('Время') };
    draftEditor.setAttribute('aria-label', headings[field]);
    draftEditor.querySelectorAll('[data-draft-editor-field]').forEach(group => { group.hidden = group.dataset.draftEditorField !== field; });
    draftEditor.hidden = false;
    draftEditor.showPopover();
    button.setAttribute('aria-expanded', 'true');
    const rect = button.getBoundingClientRect();
    draftEditor.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - draftEditor.offsetWidth - 8))}px`;
    draftEditor.style.top = `${Math.max(8, rect.top - draftEditor.offsetHeight - 8)}px`;
    draftEditor.querySelector('[data-draft-editor-field]:not([hidden]) input')?.focus();
  }
  draftEditor.querySelector('[data-draft-editor-apply]').addEventListener('click', () => closeDraftEditor(true));
  document.addEventListener('pointerdown', event => {
    if (draftEditorAnchor && !draftEditor.contains(event.target) && !draftEditorAnchor.contains(event.target)) closeDraftEditor();
  });
  window.letsTodoNavigation = { transitionBack, revealScreen, back({ animate = false } = {}) {
    if (document.documentElement.classList.contains('device-lock-required')) return false;
    if (backScreenTransition && !restoringHistory) return true;
    if (taskSubtasks.backFromEdit()) return true;
    const popovers = [...document.querySelectorAll(':popover-open:not(.undo-notice)')];
    if (popovers.length) {
      const top = popovers.at(-1);
      if (top.id === 'task-property-popover') taskPropertyPopover.close(true);
      else if (top === taskFilterPanel) backFromTaskFilters();
      else if (top === profileMenu) closeProfileMenu(true);
      else if (top === draftTagPicker) draftTagMenu.close(true);
      else if (top === detailTagPicker) closeTaskDetailSection();
      else top.hidePopover();
      return true;
    }
    if (tagManagerWindow.open) { showTagManager(false); return true; }
    const dialog = [...document.querySelectorAll('dialog[open]')].filter(node => node !== workspaceDialog).at(-1);
    if (dialog) {
      // Respect each dialog's cancellation logic, including rejecting a pending pairing.
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      return true;
    }
    const privacyClose = document.querySelector('#privacy-modal.is-open [data-privacy-close]');
    const editorClose = document.querySelector('#habit-editor-modal.is-open [data-editor-close]');
    if (privacyClose || editorClose) {
      if (privacyClose) privacyClose.click();
      else transitionBack(() => editorClose.click(), animate);
      return true;
    }
    if (detailModal.classList.contains('is-open')) {
      if (!closeTaskDetailSection()) transitionBack(closeTaskDetail, animate);
      return true;
    }
    if (quickAddModal.classList.contains('is-open')) { transitionBack(closeQuickAdd, animate); return true; }
    if (archiveWorkspaceVisible() && habitFromArchive()) { transitionBack(() => $('habit-detail-page').querySelector('.back-link').click(), animate); return true; }
    if (workspaceDialog.open) {
      const back = workspaceDialog.querySelector('.app-page:not([hidden]) .back-link[data-page]');
      if (back) transitionBack(() => back.click(), animate); else backFromWorkspace(animate);
      return true;
    }
    if (!$('habit-detail-page').hidden) {
      transitionBack(() => $('habit-detail-page').querySelector('.back-link').click(), animate);
      return true;
    }
    if (taskCalendarVisible) {
      closeTaskCalendar();
      return true;
    }
    return false;
  } };
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && draftEditorAnchor) { event.preventDefault(); event.stopImmediatePropagation(); closeDraftEditor(true); }
  }, true);
  window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== draftEditor) closeDraftEditor(); });
  window.addEventListener('resize', () => closeDraftEditor());
  const insideQuickAdd = node => Boolean(node && ($('quick-add').contains(node) || draftEditor.contains(node) || mainInput.contains(node) || taskPropertyPopover.owns(node, $('quick-add'))));
  const collapseQuickAdd = () => {
    closeDraftEditor();
    draftTagMenu.close();
    $('task-draft-description').hidden = true;
    $('task-draft-options').hidden = true;
    $('quick-add').classList.remove('is-expanded');
    composer.setAttribute('aria-expanded', 'false');
    openCreatedTask = false;
  };
  let draftPrivateOverride = null;
  const resetQuickAdd = () => {
    draftPrivateOverride = null;
    editedDraftFields.clear();
    mainInput.clear();
    clearDraftDescription('task-draft-description');
    $('draft-reminder').value = 'auto';
    refreshDraftOptionLabels();
    collapseQuickAdd();
  };
  function outsideDismissal(target) {
    if (target.closest?.('#quick-add-modal.is-open .record-back')) return null;
    const popup = [...document.querySelectorAll(':popover-open:not(.undo-notice)')].at(-1);
    if (popup) {
      if (popup.contains(target)) return null;
      if (target.closest?.('.record-property-row:not(.record-property-static)')) return null;
      if (popup.id === 'task-property-popover') return () => taskPropertyPopover.close(taskPropertyPopover.owns(popup, $('quick-add')));
      if (popup === draftEditor) return () => closeDraftEditor(true);
      if (popup === taskFilterPanel) return () => closeTaskFilters();
      if (popup === profileMenu) return () => closeProfileMenu();
      if (popup === detailTagPicker) return () => showDetailPanel(null);
      return () => popup.hidePopover();
    }
    const tokenMenu = $('composer-token-menu');
    if (!tokenMenu.hidden) return tokenMenu.contains(target) || target.closest?.('[data-composer-range]') ? null : () => window.letsTodoTaskComposer.closeMenu();
    const taskActions = $('task-detail-menu');
    if (taskActions.open) return taskActions.contains(target) ? null : () => { taskActions.open = false; };
    if (target.closest?.('[data-composer-range], .record-screen.is-open, #task-tag-manager[open]')) return null;
    if ($('quick-add').classList.contains('is-expanded') && !insideQuickAdd(target)) {
      return () => {
        if (insideQuickAdd(document.activeElement)) document.activeElement.blur();
        collapseQuickAdd();
      };
    }
    return null;
  }
  let consumeOutsideClick = false;
  const isDayEntryTarget = target => Boolean(target.closest?.(' #task-list .task[data-id], #today-habits-content .habit-card, #task-list :is([data-upcoming-timer], [data-upcoming-habit])'));
  const canActivateCollapsedDayEntry = target => isDayEntryTarget(target) && $('quick-add').classList.contains('is-expanded')
    && !document.querySelector(':popover-open:not(.undo-notice)') && $('composer-token-menu').hidden && !$('task-detail-menu').open;
  const focusDismissedInput = target => target.closest?.('.subtask-add-row, .task-description-field')?.querySelector('textarea, input')?.focus({ preventScroll: true });
  window.addEventListener('pointerdown', event => {
    consumeOutsideClick = false;
    if (event.button !== 0 || !event.isPrimary) return;
    const dismiss = outsideDismissal(event.target);
    if (!dismiss) return;
    if (canActivateCollapsedDayEntry(event.target)) { dismiss(); return; }
    consumeOutsideClick = true;
    event.preventDefault();
    event.stopImmediatePropagation();
    dismiss();
    focusDismissedInput(event.target);
  }, true);
  window.addEventListener('pointercancel', () => { consumeOutsideClick = false; }, true);
  window.addEventListener('click', event => {
    const dismiss = event.detail === 0 && outsideDismissal(event.target);
    if (dismiss && canActivateCollapsedDayEntry(event.target)) { dismiss(); return; }
    if (!(consumeOutsideClick && event.detail > 0) && !dismiss) return;
    consumeOutsideClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (dismiss) { dismiss(); focusDismissedInput(event.target); }
  }, true);
  document.addEventListener('focusout', event => {
    if (!insideQuickAdd(event.target) || insideQuickAdd(event.relatedTarget)) return;
    // Tapping a label can blur the text input before the checkbox receives focus.
    setTimeout(() => {
      const active = document.activeElement;
      if (insideQuickAdd(active) || tagManagerFromPicker) return;
      if ((draftEditor.matches(':popover-open') || draftTagPicker.matches(':popover-open')) && (!active || active === document.body)) return;
      collapseQuickAdd();
    }, 0);
  });
  $('quick-add').addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (draftTagPicker.matches(':popover-open')) { draftTagMenu.close(true); return; }
      collapseQuickAdd(); document.activeElement?.blur();
    }
  });
  pastePlainTextOnly(composer);
  $('quick-add-date').addEventListener('change', () => quickInput.refresh());
  window.addEventListener('lets-todo:task-date-changed', () => mainInput.refresh());
  composer.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); openCreatedTask = event.ctrlKey; $('quick-add').requestSubmit(); } });
  function defaultTaskDate() {
    return currentPage === 'tasks' && selectedTaskDate !== today() && !document.body.classList.contains('quick-window') ? selectedTaskDate : null;
  }
  function createTask(rawTitle, parsed, afterCreate, description = '', options = {}) {
    const now = Date.now();
    const task = {
      id: `${now}-${Math.random().toString(36).slice(2)}`,
      title: parsed.title || rawTitle,
      description: description.trim() ? description : '',
      dueDate: parsed.dueDate || defaultTaskDate(),
      dueTime: parsed.dueTime || null,
      endTime: parsed.endTime || null,
      recurrence: parsed.recurrence || null,
      priority: parsed.priority || null,
      tags: parsed.tags || [],
      reminderMinutes: parsed.dueTime ? 10 : 0,
      completed: false,
      inputParsed: true,
      createdAt: now,
      subtasks: [],
      ...options,
    };
    tasks.push(task);
    save();
    afterCreate?.(task);
    return task;
  }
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
      private: draftPrivateOverride ?? Boolean(window.letsTodoPrivateEntries?.canShow()),
    };
    const shouldOpen = openCreatedTask;
    openCreatedTask = false;
    createTask(rawTitle, values, task => {
      resetQuickAdd();
      if (shouldOpen) openTaskDetail(task, { focusSubtask: true, trigger: composer });
      else { composer.focus(); expandQuickAdd(); }
    }, $('task-draft-description').value, options);
  });
  pastePlainTextOnly(quickComposer);
  quickComposer.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); openCreatedTask = event.ctrlKey; $('quick-add-modal-form').requestSubmit(); } });
  $('quick-add-modal-form').addEventListener('submit', event => {
    event.preventDefault();
    const { raw, parsed } = quickInput.read();
    const rawTitle = raw.trim();
    if (!rawTitle) return quickComposer.focus();
    parsed.tags = [...quickSelectedTags];
    const explicitDate = $('quick-add-date').value;
    const explicitTime = $('quick-add-time').value;
    const reminderMinutes = Number($('quick-add-reminder').value) || 0;
    const options = {
      dueDate: explicitDate || defaultTaskDate() || (explicitTime ? today() : null),
      dueTime: explicitTime || null,
      endTime: explicitTime ? parsed.endTime || null : null,
      priority: $('quick-add-priority').value || null,
      recurrence: $('quick-add-repeat').value === 'custom' ? parsed.recurrence : $('quick-add-repeat').value ? window.letsTodoTaskLanguage.parse($('quick-add-repeat').value, { fallbackDate: explicitDate || today() }).recurrence : null,
      reminderMinutes: explicitTime ? reminderMinutes : 0,
      private: $('quick-task-private').checked,
    };
    createTask(rawTitle, parsed, () => {
      if (quickAddFromDraft) resetQuickAdd();
      quickAddFromDraft = false;
      quickSelectedTags = []; quickTagsEdited = false;
      $('quick-task-new-tag').value = '';
      quickInput.clear();
      clearDraftDescription('quick-task-description');
      closeQuickAdd();
    }, $('quick-task-description').value, options);
  });
  $('clear-completed').addEventListener('click', () => {
    const taskIds = new Set(archiveTasks().map(task => task.id));
    const habitArchive = window.letsTodoHabitArchive;
    const habitIds = new Set(habitArchive?.entries().map(entry => entry.id));
    if (!taskIds.size && !habitIds.size) return;
    window.letsTodoConfirmDestructiveAction({
      title: t('Очистить архив?'),
      description: t('Задачи и записи исчезнут из архива. Данные останутся в статистике.'),
      confirmLabel: t('Очистить архив'),
      returnFocus: $('clear-completed'),
      onConfirm() {
        const clearedAt = Date.now();
        // Keep completion dates and habit history for statistics and device sync.
        archiveTasks().filter(task => taskIds.has(task.id)).forEach(task => { task.archiveClearedAt = clearedAt; });
        habitArchive?.clear(habitIds, clearedAt);
        save();
        $('archive-heading').focus({ preventScroll: true });
      },
    });
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.task-progress-check[aria-disabled="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
    taskSubtasks.announce(subtaskCompletionHint);
  }, true);
  const onTaskList = (type, handler) => ['task-list', 'archive-list'].forEach(id => $(id).addEventListener(type, handler));
  function removeTaskSubtask(task, id) {
    if (!task?.subtasks?.some(item => item.id === id)) return;
    task.subtasks = task.subtasks.filter(item => item.id !== id);
    save();
    if (task.id === detailTaskId) renderTaskDetail();
  }
  onTaskList('change', event => {
    const row = event.target.closest('[data-id]'); if (!row) return;
    const task = tasks.find(t => t.id === row.dataset.id); if (!task) return;
    const subtaskRow = event.target.closest('[data-subtask-id]');
    if (subtaskRow) {
      const { subtaskId } = subtaskRow.dataset;
      const subtask = task.subtasks?.find(item => item.id === subtaskId);
      if (!subtask) return;
      const restoreFocus = document.activeElement === event.target;
      subtask.completed = event.target.checked;
      save();
      if (restoreFocus) event.currentTarget.querySelector(`[data-id="${CSS.escape(task.id)}"] [data-subtask-id="${CSS.escape(subtaskId)}"] input`)?.focus({ preventScroll: true });
      return;
    }
    completeTask(task, event.target.checked);
  });
  const detailModal = $('task-detail-modal');
  const taskDetailBackground = document.querySelector('.app-shell');
  const taskDetailCloseButton = $('task-detail-close');
  document.addEventListener('keydown', event => {
    if (isDesktopWide() || event.key !== 'Tab' || event.defaultPrevented || !detailModal.classList.contains('is-open')) return;
    if (event.target.closest?.('dialog[open], :popover-open, #device-lock-screen')) return;
    const controls = [...detailModal.querySelectorAll('a[href], button, input, select, textarea, summary, [contenteditable="true"], [tabindex]')]
      .filter(control => control.tabIndex >= 0 && !control.matches(':disabled') && control.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (detailModal.contains(document.activeElement) && document.activeElement !== (event.shiftKey ? first : last)) return;
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  });
  const detailDescription = $('task-detail-description');
  const detailDescriptionPreview = $('task-detail-description-preview');
  const detailDescriptionText = $('task-detail-description-text');
  const detailDescriptionEditor = detailDescription.closest('label');
  const nativeDescriptionSizing = CSS.supports('field-sizing', 'content');
  const sizeDetailDescription = () => {
    if (nativeDescriptionSizing || detailDescriptionEditor.hidden) return;
    detailDescription.style.height = 'auto';
    detailDescription.style.height = `${detailDescription.scrollHeight}px`;
  };
  if (!nativeDescriptionSizing) {
    let editorWidth;
    new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width === editorWidth) return;
      editorWidth = contentRect.width;
      sizeDetailDescription();
    }).observe(detailDescriptionEditor);
  }
  const renderDetailDescription = (editing = false) => {
    detailDescriptionText.innerHTML = renderTaskText(detailDescription.value);
    const showPreview = Boolean(detailDescriptionText.querySelector('.task-link-tag')) && !editing;
    detailDescriptionPreview.hidden = !showPreview;
    detailDescriptionEditor.hidden = showPreview;
    sizeDetailDescription();
  };
  const editDetailDescription = () => {
    detailDescriptionPreview.hidden = true;
    detailDescriptionEditor.hidden = false;
    sizeDetailDescription();
    detailDescription.focus();
    const end = detailDescription.value.length;
    detailDescription.setSelectionRange(end, end);
  };
  detailDescriptionPreview.addEventListener('click', event => {
    if (!event.target.closest('a')) editDetailDescription();
  });
  detailDescriptionPreview.addEventListener('keydown', event => {
    if (event.target !== detailDescriptionPreview || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    editDetailDescription();
  });
  taskSubtasks.watchEdit(detailDescription);
  taskSubtasks.watchEdit($('task-detail-name'), {
    read: () => composerValue($('task-detail-name')),
    restore: value => { $('task-detail-name').innerHTML = renderTaskEditor(value); },
  });
  detailDescription.addEventListener('blur', () => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (task && taskDescription(task) !== detailDescription.value) {
      task.description = detailDescription.value;
      save();
    }
    renderDetailDescription();
  });
  const detailComplete = $('task-detail-complete');
  const detailMenu = $('task-detail-menu');
  const detailScheduleToggle = $('task-detail-schedule-toggle');
  const detailPriority = $('task-detail-priority');
  const detailTagToggle = $('task-detail-tag-toggle');
  const detailTagPicker = $('task-detail-tag-picker');
  const detailPanels = [
    { trigger: detailScheduleToggle, panel: $('task-detail-schedule') },
    { trigger: detailTagToggle, panel: detailTagPicker },
  ];
  const subtaskInput = $('subtask-title');
  const taskChecklist = taskSubtasks.composer($('task-detail-checklist'), subtask => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    task.subtasks.push(subtask);
    save();
    $('subtask-list').insertAdjacentHTML('beforeend', taskSubtasks.row(subtask));
    updateTaskCompletion(task);
  }, () => showDetailPanel(null));
  const findTaskSubtask = (id, row) => tasks.find(task => task.id === id)?.subtasks?.find(item => item.id === row.dataset.subtaskId);
  taskSubtasks.editRows($('task-detail-checklist'), row => findTaskSubtask(detailTaskId, row), (row, value) => {
    const item = findTaskSubtask(detailTaskId, row);
    if (item) { item.title = value; save(); renderTaskDetail(); }
  });
  for (const id of ['task-list', 'archive-list']) {
    const lookup = row => findTaskSubtask(row.closest('[data-id]')?.dataset.id, row);
    taskSubtasks.enableRowCopy($(id), lookup);
  }
  const isDetailTaskCompleted = task => Boolean(task.completed || pendingRecurringCompletions.has(task.id));
  const renderDetailTags = tags => {
    const text = tags.map(tag => `#${tag}`).join(', ');
    renderTagChoices('task-detail-tags', tags);
    $('task-detail-tag-value').textContent = text || t('Не выбраны');
    detailTagToggle.title = text ? t`Теги: ${text}` : t('Теги');
    detailTagToggle.setAttribute('aria-label', detailTagToggle.title);
    detailTagToggle.classList.toggle('has-tags', Boolean(tags.length));
  };
  const renderDetailSelectChip = select => {
    const chip = select.closest('.task-detail-select-chip');
    const hasValue = select.selectedIndex > 0;
    chip.classList.toggle('has-value', hasValue);
    const label = select.selectedOptions[0].textContent;
    chip.querySelector('.task-detail-chip-label').textContent = label;
    chip.querySelector('button').setAttribute('aria-label', hasValue ? `${select.getAttribute('aria-label')}: ${label}` : select.getAttribute('aria-label'));
  };
  for (const id of ['task-repeat-label', 'task-reminder']) {
    const select = $(id);
    const chip = select.closest('.task-detail-select-chip');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'task-select-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'task-property-popover');
    select.hidden = true;
    chip.append(trigger);
    trigger.addEventListener('click', event => {
      event.preventDefault();
      showDetailPanel(null);
      taskPropertyPopover.openChoices(select, trigger);
    });
  }
  const taskPropertyRows = window.letsTodoPropertyRows;
  const taskProperties = detailScheduleToggle.parentElement;
  taskProperties.classList.add('record-properties');
  taskPropertyRows.decorate(detailScheduleToggle, t('Дата'), $('task-detail-schedule-label'));
  taskPropertyRows.decorate($('task-detail-time-toggle'), t('Время'), $('task-detail-time-label'));
  $('task-detail-time-toggle').addEventListener('click', () => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    showDetailPanel(null);
    taskPropertyPopover.open(task, 'time', $('task-detail-time-toggle'));
  });
  taskPropertyRows.decorate(detailPriority, t('Приоритет'), $('task-detail-priority-label'));
  taskPropertyRows.decorate(detailTagToggle, t('Теги'), $('task-detail-tag-value'));
  const detailRepeatRow = $('task-repeat-label').closest('.task-detail-select-chip');
  const detailReminderRow = $('task-reminder').closest('.task-detail-select-chip');
  taskPropertyRows.decorate(detailRepeatRow, t('Повтор'), detailRepeatRow.querySelector('.task-detail-chip-label'));
  taskPropertyRows.decorate(detailReminderRow, t('Напоминание'), detailReminderRow.querySelector('.task-detail-chip-label'));
  $('task-detail-schedule').classList.add('record-property-editor');
  taskProperties.append(detailScheduleToggle, $('task-detail-schedule'), $('task-detail-time-toggle'), detailPriority, detailTagToggle, detailReminderRow, detailRepeatRow, $('task-detail-access'));
  const detailTagMenu = bindTaskTagMenu(detailTagToggle, detailTagPicker, detailModal);
  const showDetailPanel = activeTrigger => {
    for (const { trigger, panel } of detailPanels) {
      const open = trigger === activeTrigger;
      if (panel === detailTagPicker) open ? detailTagMenu.open() : detailTagMenu.close();
      panel.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
    }
  };
  const closeTaskDetailSection = () => {
    if (detailMenu.open) {
      detailMenu.open = false;
      detailMenu.querySelector('summary').focus({ preventScroll: true });
      return true;
    }
    const expanded = detailPanels.find(({ panel }) => !panel.hidden);
    if (!expanded) return false;
    showDetailPanel(null);
    expanded.trigger.focus({ preventScroll: true });
    return true;
  };
  let taskDetailFromArchive = false;
  let taskDetailOrigin;
  function restoreRecordFocus(element, keyboard = true) {
    if (!element) return;
    if (!keyboard) {
      element.classList.add('silent-focus-return');
      const clear = () => element.classList.remove('silent-focus-return');
      element.addEventListener('blur', clear, { once: true });
    }
    element.focus({ preventScroll: true, focusVisible: keyboard });
  }
  document.addEventListener('keydown', event => {
    if (['Tab','Enter',' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) document.querySelectorAll('.silent-focus-return').forEach(element => element.classList.remove('silent-focus-return'));
  }, true);
  const closeTaskDetail = () => {
    if (detailModal.contains(document.activeElement)) document.activeElement.blur();
    taskChecklist.reset();
    taskPropertyPopover.close();
    showDetailPanel(null);
    detailMenu.open = false;
    taskSubtasks.hideEditNotice();
    detailModal.classList.remove('is-open', 'screen-entering');
    detailModal.setAttribute('aria-hidden', 'true');
    detailTaskId = null;
    delete detailModal.dataset.taskId;
    taskDetailBackground.inert = false;
    updateChromeScroll();
    const origin = taskDetailOrigin;
    taskDetailOrigin = null;
    if (taskDetailFromArchive) {
      taskDetailFromArchive = false;
      if (!archiveWorkspaceVisible()) { showPage('archive', origin?.archiveReturnPage); workspaceDialog.scrollTop = archiveDetailScrollTop; }
    }
    if (origin?.trigger?.isConnected && origin.trigger.getClientRects().length) {
      restoreRecordFocus(origin.trigger, origin.keyboard);
      if (document.activeElement === origin.trigger) return;
    }
    const row = origin?.listId && $(origin.listId).querySelector(`[data-id="${CSS.escape(origin.taskId)}"]`);
    const fallback = origin?.listId === 'archive-list' ? $('archive-heading') : $('task-filter-button');
    const restored = row;
    restoreRecordFocus(restored?.getClientRects().length ? restored : fallback, origin?.keyboard ?? true);
  };
  function updateTaskCompletion(task) {
    const completed = isDetailTaskCompleted(task);
    $('task-detail-pause').hidden = completed || Boolean(task.archiveClearedAt) || !task.startedAt;
    $('task-detail-started').hidden = $('task-detail-pause').hidden;
    const subtasks = task.subtasks || [];
    const canComplete = completed || !hasUnfinishedSubtasks(task);
    if (canComplete) detailComplete.removeAttribute('aria-disabled');
    else detailComplete.setAttribute('aria-disabled', 'true');
    detailComplete.classList.toggle('ui-button--primary', !completed);
    detailComplete.classList.toggle('is-completed', completed);
    detailComplete.title = completed ? t('Отменить выполнение задачи') : canComplete ? '' : subtaskCompletionHint;
    $('task-detail-complete-hint').hidden = canComplete;
    if (canComplete) detailComplete.removeAttribute('aria-describedby');
    else detailComplete.setAttribute('aria-describedby', 'task-detail-complete-hint');
    $('task-detail-complete-icon').hidden = !completed;
    $('task-detail-complete-label').textContent = completed ? t('Выполнено') : t('Выполнить задачу');
    taskChecklist.setProgress(subtasks);
  }
  const renderTaskDetail = (fromDeviceSync = false) => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task || !taskIsVisible(task)) return closeTaskDetail();
    updateTaskCompletion(task);
    $('task-detail-private').checked = Boolean(task.private);
    $('task-detail-private-action').textContent = task.private ? t('Вернуть в обычные задачи') : t('Перенести задачу в личные');
    const title = $('task-detail-name');
    if (!fromDeviceSync || document.activeElement !== title) title.innerHTML = renderTaskEditor(task.title);
    if (!fromDeviceSync || document.activeElement !== detailDescription) detailDescription.value = taskDescription(task);
    renderDetailDescription(document.activeElement === detailDescription);
    $('task-detail-date').value = task.dueDate || '';
    $('task-detail-time').value = task.dueTime || '';
    const dueLabel = task.dueDate === today() ? t('Сегодня') : task.dueDate ? formatTaskDate(task.dueDate) : '';
    const timeLabel = task.dueTime && task.endTime ? `${task.dueTime}–${task.endTime}` : task.dueTime;
    $('task-detail-schedule-label').textContent = dueLabel || t('Без даты');
    $('task-detail-time-label').textContent = timeLabel || t('Без времени');
    detailScheduleToggle.classList.toggle('has-value', Boolean(task.dueDate));
    $('task-detail-time-toggle').classList.toggle('has-value', Boolean(task.dueTime));
    const priority = window.letsTodoTaskProperties.priorities[task.priority] || '';
    detailPriority.dataset.priority = priority ? task.priority : '';
    $('task-detail-priority-label').textContent = priority || t('Без приоритета');
    const reminder = $('task-reminder');
    const reminderValue = String(task.reminderMinutes || 0);
    if (![...reminder.options].some(option => option.value === reminderValue)) reminder.add(new Option(t`За ${reminderValue} мин`, reminderValue));
    reminder.value = reminderValue;
    renderDetailSelectChip(reminder);
    renderDetailTags(task.tags || []);
    const repeat = $('task-repeat-label');
    const repeatLabel = task.recurrence?.label || '';
    repeat.querySelector('[value="custom"]').textContent = repeatLabel || t('Другой повтор');
    repeat.value = !task.recurrence ? '' : [...repeat.options].some(option => option.value === repeatLabel) ? repeatLabel : 'custom';
    renderDetailSelectChip(repeat);
    taskSubtasks.renderRows([[$('subtask-list'), (task.subtasks || []).map(subtask => taskSubtasks.row(subtask)).join('')]], fromDeviceSync);
  };
  function openTaskDetail(task, { focusSubtask = false, trigger = document.activeElement, keyboard = trigger?.matches(':focus-visible') || false } = {}) {
    if (isDesktopWide() && currentPage === 'habit-detail') showPage(archiveWorkspaceVisible() ? 'archive' : 'tasks');
    if (!taskIsVisible(task)) return;
    if (!detailTaskId) {
      taskDetailFromArchive = workspaceDialog.open && !$('archive-page').hidden;
      const listId = trigger?.closest('#task-list, #archive-list')?.id
        || (taskDetailFromArchive ? 'archive-list' : 'task-list');
      taskDetailOrigin = { trigger, listId, taskId: task.id, keyboard, archiveReturnPage: workspaceReturnPage };
      if (taskDetailFromArchive) { archiveDetailScrollTop = workspaceDialog.scrollTop; if (!isDesktopWide()) workspaceDialog.close(); }
    } else if (taskDetailFromArchive && trigger?.closest('#archive-list')) {
      taskDetailOrigin = { ...taskDetailOrigin, trigger, taskId: task.id, keyboard };
    }
    detailTaskId = task.id;
    detailModal.dataset.taskId = String(task.id);
    detailMenu.open = false;
    showDetailPanel(null);
    detailModal.scrollTop = 0;
    detailModal.querySelector('.record-panel').scrollTop = 0;
    detailModal.classList.add('is-open');
    revealScreen(detailModal);
    detailModal.setAttribute('aria-hidden', 'false');
    updateChromeScroll();
    renderTaskDetail();
    $('task-detail-new-tag').value = '';
    taskChecklist.reset();
    (focusSubtask ? subtaskInput : taskDetailCloseButton).focus({ preventScroll: true });
    taskDetailBackground.inert = !isDesktopWide();
  }
  const saveDetailTags = tags => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    task.tags = tags;
    save(); renderDetailTags(task.tags);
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
  taskDetailCloseButton.addEventListener('click', event => transitionBack(closeTaskDetail, event.isTrusted));
  for (const { trigger, panel } of detailPanels) {
    trigger.addEventListener('click', () => {
      if (trigger !== detailScheduleToggle) return showDetailPanel(panel.hidden ? trigger : null);
      const task = tasks.find(item => item.id === detailTaskId);
      if (!task) return;
      showDetailPanel(null);
      taskPropertyPopover.openDatePicker(task.dueDate, trigger, value => updateTaskProperty(task.id, 'date', value), { manual: true });
    });
  }
  detailPriority.addEventListener('click', () => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    showDetailPanel(null);
    taskPropertyPopover.open(task, 'priority', detailPriority);
  });
  $('task-detail-pause').addEventListener('click', () => {
    const task = tasks.find(item => item.id === detailTaskId); if (!task?.startedAt || isDetailTaskCompleted(task) || task.archiveClearedAt) return;
    detailMenu.open = false;
    detailMenu.querySelector('summary').focus({ preventScroll: true });
    task.startedAt = null; save(); renderTaskDetail();
  });
  function changeDetailPrivacy(value, returnFocus) {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task || !taskIsVisible(task)) return;
    detailMenu.open = false;
    task.private = value;
    save();
    renderTaskDetail();
    if (detailTaskId) returnFocus?.focus({ preventScroll: true });
  }
  $('task-detail-toggle-private').addEventListener('click', () => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (task) changeDetailPrivacy(!task.private, detailMenu.querySelector('summary'));
  });
  $('task-detail-private').addEventListener('change', event => changeDetailPrivacy(event.target.checked, event.target));
  const recordDeleteDialog = $('record-delete-dialog');
  let pendingConfirmation;
  window.letsTodoConfirmDestructiveAction = ({ title, description, confirmLabel = t('Удалить'), onConfirm, returnFocus }) => {
    if (recordDeleteDialog.open) return;
    pendingConfirmation = { onConfirm, returnFocus };
    $('record-delete-heading').textContent = title;
    $('record-delete-description').textContent = description;
    recordDeleteDialog.querySelector('[value="delete"]').textContent = confirmLabel;
    recordDeleteDialog.showModal();
  };
  const finishConfirmation = confirmed => {
    const request = pendingConfirmation;
    pendingConfirmation = null;
    recordDeleteDialog.close();
    if (confirmed) request?.onConfirm();
    else {
      const target = typeof request?.returnFocus === 'function' ? request.returnFocus() : request?.returnFocus;
      target?.focus({ preventScroll: true });
    }
  };
  recordDeleteDialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    finishConfirmation(event.submitter?.value === 'delete');
  });
  recordDeleteDialog.addEventListener('cancel', event => {
    event.preventDefault();
    finishConfirmation(false);
  });
  function confirmTaskDeletion(task, returnFocus) {
    window.letsTodoConfirmDestructiveAction({
      title: t('Удалить задачу?'), description: task.title, returnFocus,
      onConfirm() {
        if (!tasks.some(item => item.id === task.id)) return;
        tasks = tasks.filter(item => item.id !== task.id);
        save();
        if (detailTaskId === task.id) closeTaskDetail();
        else if (typeof returnFocus === 'function') returnFocus()?.focus({ preventScroll: true });
      },
    });
  }
  $('task-detail-delete').addEventListener('click', () => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    detailMenu.open = false;
    confirmTaskDeletion(task, detailMenu.querySelector('summary'));
  });
  detailComplete.addEventListener('click', () => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    const completed = isDetailTaskCompleted(task);
    completeTask(task, !completed);
    renderTaskDetail();
  });
  detailModal.addEventListener('click', event => {
    if (event.target === detailModal) closeTaskDetail();
    else if (detailMenu.open && !detailMenu.contains(event.target)) detailMenu.open = false;
  });
  pastePlainTextOnly($('task-detail-name'));
  $('task-detail-name').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); event.currentTarget.blur(); }
  });
  detailDescription.addEventListener('input', sizeDetailDescription);
  $('task-detail-name').addEventListener('blur', event => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task) return;
    const raw = composerValue(event.target).trim();
    if (raw === task.title) return;
    const tagTokens = parseNaturalDate(raw).tokens.filter(token => token.kind === 'tag');
    let title = raw;
    if (tagTokens.length) {
      let cursor = 0;
      title = '';
      const tags = [...(task.tags || [])];
      for (const token of tagTokens) {
        title += raw.slice(cursor, token.start);
        cursor = token.end;
        if (!tags.some(tag => tag.toLocaleLowerCase('ru-RU') === token.value)) tags.push(token.value);
      }
      title = (title + raw.slice(cursor)).replace(/[ \t]{2,}/g, ' ').replace(/ +([,.!?])/g, '$1').trim();
      task.tags = tags;
    }
    if (title) task.title = title;
    if (title || tagTokens.length) { save(); }
    renderTaskDetail();
  });
  $('task-reminder').addEventListener('change', event => { const task = tasks.find(item => item.id === detailTaskId); if (!task) return; task.reminderMinutes = Number(event.target.value) || 0; task.reminderSentFor = null; save(); renderTaskDetail(); });
  $('task-repeat-label').addEventListener('change', event => {
    const task = tasks.find(item => item.id === detailTaskId);
    if (!task || event.target.value === 'custom') return;
    const parsed = event.target.value ? window.letsTodoTaskLanguage.parse(event.target.value, { fallbackDate: task.dueDate || today() }) : null;
    task.recurrence = parsed?.recurrence || null;
    if (task.recurrence) task.dueDate = parsed.dueDate;
    task.reminderSentFor = null;
    save(); renderTaskDetail();
  });
  $('task-detail-date').addEventListener('change', event => updateTaskProperty(detailTaskId, 'date', event.target.value));
  $('task-detail-time').addEventListener('change', event => updateTaskProperty(detailTaskId, 'time', event.target.value));
  $('subtask-list').addEventListener('change', event => {
    const id = event.target.closest('[data-subtask-id]')?.dataset.subtaskId;
    const task = tasks.find(item => item.id === detailTaskId);
    const subtask = task?.subtasks?.find(item => item.id === id);
    if (!subtask) return;
    const restoreFocus = document.activeElement === event.target;
    subtask.completed = event.target.checked;
    save(); renderTaskDetail();
    if (restoreFocus) $('subtask-list').querySelector(`[data-subtask-id="${CSS.escape(id)}"] input`)?.focus({ preventScroll: true });
  });
  $('subtask-list').addEventListener('click', event => {
    const button = event.target.closest('[data-subtask-action="delete"]');
    if (!button) return;
    const focused = document.activeElement === button;
    removeTaskSubtask(tasks.find(item => item.id === detailTaskId), button.closest('[data-subtask-id]').dataset.subtaskId);
    if (focused) subtaskInput.focus({ preventScroll: true });
  });
  onTaskList('click', event => {
    const button = event.target.closest('[data-subtask-action="delete"]');
    if (!button) return;
    const id = button.closest('[data-id]').dataset.id;
    const focused = document.activeElement === button;
    removeTaskSubtask(tasks.find(item => item.id === id), button.closest('[data-subtask-id]').dataset.subtaskId);
    if (focused) event.currentTarget.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  });
  onTaskList('click', event => { const row = event.target.closest('[data-id]'); if (!row || event.target.closest('.task-check, .subtask-check, [data-subtask-id], [data-action], a')) return; const task = tasks.find(t => t.id === row.dataset.id); if (task) openTaskDetail(task, { trigger: row, keyboard: event.detail === 0 }); });
  onTaskList('keydown', event => { if (event.defaultPrevented || (event.key !== 'Enter' && event.key !== ' ')) return; const row = event.target.closest('[data-id]'); if (!row || event.target.closest('button, input, textarea, a, [data-subtask-edit]')) return; event.preventDefault(); const task = tasks.find(t => t.id === row.dataset.id); if (task) openTaskDetail(task, { trigger: row, keyboard: true }); });
  onTaskList('click', event => { const anchor = event.target.closest('[data-action]'), action = anchor?.dataset.action, row = event.target.closest('[data-id]'); if (!action || !row) return; const task = tasks.find(t => t.id === row.dataset.id); if (!task) return; if (['time', 'priority'].includes(action)) taskPropertyPopover.open(task, action, anchor); if (action === 'delete') confirmTaskDeletion(task, anchor); });

  function taskContextActions(task, focusTarget) {
    const completed = isDetailTaskCompleted(task);
    const completionBlocked = !completed && hasUnfinishedSubtasks(task);
    const open = () => openTaskDetail(task, { trigger: focusTarget() });
    const openProperty = field => taskPropertyPopover.open(task, field, focusTarget(), focusTarget);
    return [
      { label: t('Открыть задачу'), icon: 'arrow-up-right', run: open },
      { label: t('Изменить дату…'), icon: 'calendar', run: () => openProperty('date') },
      { label: t('Изменить приоритет…'), icon: 'flag', run: () => openProperty('priority') },
      { label: completed ? t('Отменить выполнение') : t('Выполнить задачу'), icon: completed ? 'rotate-ccw' : 'check',
        description: completionBlocked ? subtaskCompletionHint : '', run() {
          completeTask(task, !completed);
          focusTarget()?.focus({ preventScroll: true });
        } },
      { label: t('Удалить задачу…'), icon: 'trash-2', danger: true, run: () => confirmTaskDeletion(task, focusTarget) },
    ];
  }

  function openRecordContext(row, point) {
    const container = row.closest('#task-list, #archive-list, #today-habits-content');
    const origin = container.id === 'archive-list' ? 'archive' : 'tasks';
    const id = row.dataset.id ?? row.dataset.entryId;
    const key = row.dataset.id ? 'data-id' : 'data-entry-id';
    const selector = `[${key}="${CSS.escape(id)}"]:not([data-subtask-id])`;
    const preferred = '[data-open-entry]';
    const focusTarget = () => {
      const current = container.querySelector(selector);
      return current?.querySelector(preferred) || current || $(origin === 'archive' ? 'archive-heading' : 'task-filter-button');
    };
    const task = key === 'data-id' && tasks.find(item => item.id === id && !item.archiveClearedAt && taskIsVisible(item));
    const actions = task ? taskContextActions(task, focusTarget)
      : key !== 'data-id' ? window.letsTodoHabitContext?.actions(id, origin, focusTarget) : null;
    if (!actions?.length) return false;
    taskPropertyPopover.openActions(focusTarget(), task ? t('Действия с задачей') : t('Действия с записью'), actions, point, focusTarget);
    return true;
  }

  function rowForContext(target, wholeTask = false) {
    const row = target.closest?.('#task-list .task[data-id], #archive-list .task, #today-habits-content .habit-card, #task-list :is([data-upcoming-timer], [data-upcoming-habit])');
    if (!row) return null;
    if (wholeTask && row.dataset.id) return row;
    return target.closest('a, [data-subtask-id], textarea:not([readonly]), input:not([type="checkbox"]), select, [contenteditable="true"]') ? null : row;
  }
  const androidContextMenus = document.documentElement.classList.contains('platform-android');
  let heldRecord, press;
  function cancelHold() {
    clearTimeout(press?.timer);
    press = null;
  }
  document.addEventListener('contextmenu', event => {
    const pointerIsMouse = event.pointerType === 'mouse' || (!event.pointerType && !androidContextMenus);
    const row = rowForContext(event.target, pointerIsMouse);
    if (!row) return;
    const fromHold = event.pointerType === 'touch' || press?.row === row || heldRecord === row;
    if (fromHold && !androidContextMenus) return;
    const point = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : undefined;
    if (heldRecord !== row && !openRecordContext(row, point)) return;
    event.preventDefault();
    if (fromHold) {
      heldRecord = row;
      cancelHold();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
    const row = rowForContext(event.target);
    if (row && openRecordContext(row)) event.preventDefault();
  });
  if (androidContextMenus) {
    document.addEventListener('pointerdown', event => {
      cancelHold();
      heldRecord = null;
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      const row = rowForContext(event.target);
      if (!row) return;
      const { pointerId, clientX: x, clientY: y } = event;
      press = { row, pointerId, x, y, timer: setTimeout(() => {
        if (row.isConnected && openRecordContext(row, { x, y })) heldRecord = row;
      }, 480) };
    }, { passive: true });
    document.addEventListener('pointermove', event => {
      if (press?.pointerId === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancelHold();
    }, { passive: true });
    document.addEventListener('pointerup', cancelHold, { passive: true });
    document.addEventListener('pointercancel', cancelHold, { passive: true });
    document.addEventListener('scroll', cancelHold, { capture: true, passive: true });
    window.addEventListener('click', event => {
      if (heldRecord?.contains(event.target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        heldRecord = null;
      }
    }, true);
  }
  const quickAddModal = $('quick-add-modal');
  let quickAddFromDraft = false;
  let quickAddSourceReminder = '0';
  let quickAddReminderEdited = false;
  let quickPrivacyEdited = false;
  $('quick-task-private').addEventListener('change', () => { quickPrivacyEdited = true; });
  $('quick-add-reminder').addEventListener('change', () => { quickAddReminderEdited = true; });
  const openQuickAdd = (date = document.body.classList.contains('quick-window') ? '' : today(), { fromDraft = false } = {}) => {
    quickAddModal.classList.remove('creation-kind-habit');
    const draftSnapshot = fromDraft ? mainInput.snapshot() : null;
    const draftDescription = fromDraft ? $('task-draft-description').value : '';
    const draftValues = fromDraft ? Object.fromEntries(Object.entries(draftFields).map(([key, field]) => [key, field.value])) : null;
    const draftReminderValue = fromDraft ? $('draft-reminder').value : '0';
    collapseQuickAdd();
    window.letsTodoTaskComposer.closeMenu();
    quickAddFromDraft = fromDraft;
    quickAddSourceReminder = draftReminderValue;
    quickAddReminderEdited = false;
    quickPrivacyEdited = fromDraft && draftPrivateOverride !== null;
    $('quick-task-private').checked = (fromDraft ? draftPrivateOverride : null) ?? Boolean(window.letsTodoPrivateEntries?.canShow());
    quickDefaultDate = date || '';
    quickEditedFields.clear();
    quickTagMenu.close();
    $('quick-add-date').value = date || '';
    $('quick-add-time').value = '';
    $('quick-add-reminder').value = '0';
    if (fromDraft) {
      for (const key of ['dueDate', 'dueTime', 'priority', 'recurrence']) {
        if (editedDraftFields.has(key)) {
          quickEditedFields.add(key);
          quickFields[key].value = draftValues[key] === 'text' ? 'custom' : draftValues[key];
        }
      }
      quickSelectedTags = parseTagText(draftValues.tags);
      quickTagsEdited = editedDraftFields.has('tags');
      $('quick-task-description').value = draftDescription;
      $('quick-add-reminder').value = draftReminderValue === 'auto' ? '0' : draftReminderValue;
      quickInput.restoreDraft(draftSnapshot);
    } else quickInput.refresh();
    renderQuickTags();
    quickAddModal.scrollTop = 0;
    quickAddModal.querySelector('.record-panel').scrollTop = 0;
    quickAddModal.classList.add('is-open');
    revealScreen(quickAddModal);
    quickAddModal.setAttribute('aria-hidden', 'false');
    $('quick-task-description').hidden = false;
    updateChromeScroll();
    setTimeout(() => {
      if (quickAddModal.classList.contains('is-open') && !quickAddModal.classList.contains('creation-kind-habit') && !tagManagerWindow.open && !quickAddModal.querySelector(':popover-open') && !quickAddModal.contains(document.activeElement)) quickComposer.focus({ preventScroll: true });
    }, 80);
  };
  const closeQuickAdd = () => {
    if (!quickAddModal.classList.contains('is-open')) return;
    const wasFromDraft = quickAddFromDraft;
    if (quickAddFromDraft) {
      const edited = new Set(quickEditedFields);
      const values = Object.fromEntries(Object.entries(quickFields).map(([key, field]) => [key, field.value]));
      const tags = quickSelectedTags.map(tag => `#${tag}`).join(', ');
      mainInput.restoreDraft(quickInput.snapshot());
      for (const key of ['dueDate', 'dueTime', 'priority', 'recurrence']) {
        if (!edited.has(key)) continue;
        editedDraftFields.add(key);
        draftFields[key].value = values[key] === 'custom' ? 'text' : values[key];
      }
      if (quickTagsEdited) { editedDraftFields.add('tags'); draftFields.tags.value = tags; }
      $('task-draft-description').value = $('quick-task-description').value;
      if (quickPrivacyEdited) draftPrivateOverride = $('quick-task-private').checked;
      $('draft-reminder').value = quickAddReminderEdited ? $('quick-add-reminder').value : quickAddSourceReminder;
      refreshDraftOptionLabels();
      quickInput.clear();
      quickAddFromDraft = false;
    }
    window.letsTodoPropertyRows.closeWithin(quickAddModal);
    quickTagMenu.close();
    if (taskPropertyPopover.owns($('task-property-popover'), quickAddModal)) taskPropertyPopover.close();
    window.letsTodoTaskComposer.closeMenu();
    quickAddModal.classList.remove('is-open', 'screen-entering');
    quickAddModal.setAttribute('aria-hidden', 'true');
    updateChromeScroll();
    if (wasFromDraft) { expandQuickAdd(); composer.focus({ preventScroll: true }); }
    window.letsTodo?.closeQuickAdd?.();
  };
  quickAddModal.addEventListener('click', event => { if (event.target === quickAddModal) closeQuickAdd(); });
  $('quick-add-close').addEventListener('click', closeQuickAdd);
  $('quick-task-list').addEventListener('change', event => {
    const row = event.target.closest('[data-quick-task-id]'); if (!row) return;
    const task = tasks.find(item => item.id === row.dataset.quickTaskId); if (!task) return;
    if (row.dataset.quickSubtaskId) { const subtask = task.subtasks?.find(item => item.id === row.dataset.quickSubtaskId); if (subtask) subtask.completed = event.target.checked; save(); return; }
    completeTask(task, event.target.checked);
  });
  if (document.documentElement.classList.contains('platform-android')) installAndroidGestures();
  function installAndroidGestures() {
    const appShell = document.querySelector('.app-shell');
    const indicator = $('task-refresh-indicator');
    const status = $('task-refresh-status');
    const refreshThreshold = 70;
    const backThreshold = 72;
    let gesture;
    let refreshing = false;

    function showPull(distance) {
      const progress = Math.min(1, distance / refreshThreshold);
      indicator.hidden = false;
      indicator.dataset.phase = progress === 1 ? 'ready' : 'pull';
      indicator.style.setProperty('--pull-offset', `${Math.min(26, distance * .3)}px`);
      indicator.style.setProperty('--pull-turn', `${progress * 135}deg`);
    }

    async function refreshTasks() {
      refreshing = true;
      indicator.hidden = false;
      indicator.dataset.phase = 'loading';
      status.textContent = t('Обновление задач');
      const started = performance.now();
      try {
        await window.letsTodoTaskBridge.refresh?.();
        const result = await window.letsTodoDeviceSync?.synchronize();
        if (currentPage === 'tasks' && !document.querySelector('.quick-add-modal.is-open, dialog[open], :popover-open:not(.undo-notice)')) render();
        if (result?.error) {
          status.textContent = '';
          taskSubtasks.announce(t`Список обновлён. Не удалось завершить синхронизацию. ${result.error}`);
        } else status.textContent = t('Список задач обновлён');
      } catch {
        status.textContent = '';
        taskSubtasks.announce(t('Не удалось обновить задачи. Попробуйте ещё раз.'));
      } finally {
        const remaining = Math.max(0, 300 - (performance.now() - started));
        setTimeout(() => {
          refreshing = false;
          indicator.hidden = true;
        }, remaining);
      }
    }

    function stopGesture() {
      gesture = null;
      document.removeEventListener('touchmove', moveGesture);
      if (!refreshing) indicator.hidden = true;
    }

    function moveGesture(event) {
      if (!gesture || event.touches.length !== 1) return stopGesture();
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (!gesture.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        if (gesture.canGoBack && dx > 0 && dx > Math.abs(dy) * 1.25) gesture.axis = 'back';
        else if (gesture.canRefresh && dy > 0 && dy > Math.abs(dx) * 1.25 && appShell.scrollTop <= 1) gesture.axis = 'refresh';
        else return stopGesture();
      }
      if (!event.cancelable) return stopGesture();
      event.preventDefault();
      if (gesture.axis === 'refresh') showPull(Math.max(0, dy));
    }

    document.addEventListener('touchstart', event => {
      stopGesture();
      if (event.touches.length !== 1 || backScreenTransition || document.documentElement.classList.contains('device-lock-required')) return;
      if (event.target.closest('input, textarea, select, [contenteditable="true"], .swipe-notice')) return;
      const touch = event.touches[0];
      const overlay = document.querySelector('.quick-add-modal.is-open, dialog[open], :popover-open:not(.undo-notice)');
      const canGoBack = touch.clientX <= 36 && Boolean(overlay || currentPage !== 'tasks' || taskCalendarVisible);
      const canRefresh = !refreshing && !overlay && currentPage === 'tasks' && appShell.scrollTop <= 1 && appShell.contains(event.target);
      if (!canGoBack && !canRefresh) return;
      gesture = { x: touch.clientX, y: touch.clientY, canGoBack, canRefresh, axis: null };
      document.addEventListener('touchmove', moveGesture, { passive: false });
    }, { passive: true });
    document.addEventListener('touchend', event => {
      if (!gesture) return;
      const { x, y, axis } = gesture;
      const touch = event.changedTouches[0];
      stopGesture();
      if (!axis || !touch) return;
      if (event.cancelable) event.preventDefault();
      if (axis === 'refresh' && touch.clientY - y >= refreshThreshold) void refreshTasks();
      if (axis === 'back' && touch.clientX - x >= backThreshold) window.letsTodoNavigation.back({ animate: true });
    }, { passive: false });
    document.addEventListener('touchcancel', stopGesture, { passive: true });
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || tagManagerWindow.open) return;
    if (detailTagPicker.matches(':popover-open')) { event.preventDefault(); closeTaskDetailSection(); return; }
    if (quickTagPicker.matches(':popover-open')) { event.preventDefault(); quickTagMenu.close(true); return; }
    // Native dialogs and menus consume Escape before the surrounding screen.
    if (document.querySelector('#profile-editor-dialog[open], #update-dialog[open], #pair-request-dialog[open], #record-delete-dialog[open], .composer-token-menu:popover-open, .habit-detail-menu:popover-open, #habit-property-popover:popover-open')) return;
    const privacyClose = document.querySelector('#privacy-modal.is-open [data-privacy-close]');
    const editorClose = document.querySelector('#habit-editor-modal.is-open [data-editor-close]');
    if (privacyClose || editorClose) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (privacyClose) privacyClose.click();
      else transitionBack(() => editorClose.click(), event.isTrusted);
      return;
    }
    if (detailModal.classList.contains('is-open')) {
      event.preventDefault();
      if (!closeTaskDetailSection()) transitionBack(closeTaskDetail, event.isTrusted);
      return;
    }
    if (quickAddModal.classList.contains('is-open')) { event.preventDefault(); transitionBack(closeQuickAdd, event.isTrusted); return; }
    if (archiveWorkspaceVisible() && habitFromArchive()) { event.preventDefault(); window.letsTodoNavigation.back({ animate: event.isTrusted }); return; }
    if (workspaceDialog.open) { event.preventDefault(); backFromWorkspace(event.isTrusted); return; }
    if (!$('habit-detail-page').hidden) { event.preventDefault(); window.letsTodoNavigation.back({ animate: event.isTrusted }); }
    else if (taskCalendarVisible && event.target.closest?.('.task-day-navigation, #task-calendar-panel')) { event.preventDefault(); closeTaskCalendar(); }
  });
  document.addEventListener('click', event => { const link = event.target.closest('a[href^="http"]'); if (!link || !window.letsTodo?.openExternal) return; event.preventDefault(); window.letsTodo.openExternal(link.href); });
  if (window.letsTodo?.onNavigationCommand && !document.body.classList.contains('quick-window')) {
    const navigationNodes = [workspaceDialog, ...modalPages.map(page => $(`${page}-page`)), $('habit-detail-page'), detailModal, quickAddModal, $('habit-editor-modal')];
    const location = () => ({
      page: workspaceDialog.open ? modalPages.find(name => !$(`${name}-page`).hidden) : currentPage,
      taskId: detailModal.classList.contains('is-open') ? detailTaskId : null,
      taskFromArchive: detailModal.classList.contains('is-open') && taskDetailFromArchive,
      quickAdd: quickAddModal.classList.contains('is-open'),
      habitId: !$('habit-detail-page').hidden ? $('habit-detail-page').dataset.entryId : null,
      habitOrigin: !$('habit-detail-page').hidden ? $('habit-detail-page').querySelector('.back-link')?.dataset.page : null,
      habitEditor: $('habit-editor-modal').classList.contains('is-open') && !$('habit-editor-modal').classList.contains('creation-kind-embedded'),
    });
    const key = state => JSON.stringify(state);
    const entries = [location()];
    let position = 0;
    let restoring = false;
    const record = () => {
      if (restoring) return;
      const next = location();
      if (key(next) === key(entries[position])) return;
      if (position > 0 && key(next) === key(entries[position - 1])) { position--; return; }
      if (position + 1 < entries.length && key(next) === key(entries[position + 1])) { position++; return; }
      entries.splice(position + 1);
      entries.push(next);
      position = entries.length - 1;
    };
    const observer = new MutationObserver(record);
    navigationNodes.forEach(node => observer.observe(node, { attributes: true, attributeFilter: ['class', 'hidden', 'open', 'data-entry-id'] }));
    const restore = target => {
      restoring = true;
      restoringHistory = true;
      try {
        for (let count = 0; count < 8 && (workspaceDialog.open || detailModal.classList.contains('is-open') || quickAddModal.classList.contains('is-open') || $('habit-editor-modal').classList.contains('is-open') || currentPage === 'habit-detail'); count++) {
          if (!window.letsTodoNavigation.back({ animate: false })) break;
        }
        showPage(target.taskFromArchive || target.habitOrigin === 'archive' ? 'archive' : target.page === 'habit-detail' ? 'tasks' : target.page || 'tasks');
        if (target.habitId) window.letsTodoOpenHabitDetail?.(target.habitId, target.habitOrigin || 'tasks');
        if (target.taskId) { const task = tasks.find(item => item.id === target.taskId); if (task) openTaskDetail(task); }
        if (target.quickAdd) openQuickAdd();
        if (target.habitEditor) $('add-habit-entry').click();
      } finally { queueMicrotask(() => { restoring = false; restoringHistory = false; }); }
    };
    const travel = direction => {
      if (backScreenTransition) return;
      record();
      const next = position + (direction === 'back' ? -1 : 1);
      if (next < 0 || next >= entries.length) return;
      position = next;
      transitionBack(() => restore(entries[position]), direction === 'back');
    };
    let lastMouseNavigation = { direction: '', time: 0 };
    const travelFromMouse = direction => {
      const now = performance.now();
      if (lastMouseNavigation.direction === direction && now - lastMouseNavigation.time < 180) return;
      lastMouseNavigation = { direction, time: now };
      travel(direction);
    };
    window.letsTodo.onNavigationCommand(travelFromMouse);
    const onMouseNavigation = event => {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      travelFromMouse(event.button === 3 ? 'back' : 'forward');
    };
    document.addEventListener('auxclick', onMouseNavigation, true);
    document.addEventListener('mouseup', onMouseNavigation, true);
    document.addEventListener('keydown', event => {
      const browserKey = { BrowserBack: 'back', BrowserForward: 'forward' }[event.key];
      const altArrow = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && { ArrowLeft: 'back', ArrowRight: 'forward' }[event.key];
      if (event.isComposing || !(browserKey || altArrow)) return;
      event.preventDefault();
      travel(browserKey || altArrow);
    });
  }
  window.letsTodo?.onQuickAddOpen?.(openQuickAdd);
  if (window.location.hash === '#quick-add') {
    document.body.classList.add('quick-window');
    document.documentElement.classList.add('quick-window');
    openQuickAdd();
  }
  window.addEventListener('storage', event => {
    if (event.key === storageKey) { try { tasks = JSON.parse(event.newValue || '[]'); rememberTags(); } catch (_) {} }
    if (event.key === profileKey) { try { const value = JSON.parse(event.newValue || '[]'); if (value[0]) profile = value[0]; } catch (_) {} }
    if (!event.key || event.key === storageKey || event.key === profileKey || event.key === taskTagsKey || /habit|event/i.test(event.key)) render();
    if (event.fromDeviceSync && event.key === storageKey && detailTaskId) renderTaskDetail(true);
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
  window.addEventListener('lets-todo:entries-cleared', () => {
    selectedTaskTags.clear(); selectedTaskPriority = null; managedTagFilter = null;
    pendingTaskStatusChanges.clear(); pendingRecurringCompletions.clear(); settledCompletedTaskIds.clear();
  });
  window.addEventListener('lets-todo:undo-restored', () => { render(); if (detailTaskId) renderTaskDetail(); renderDraftTags(); renderQuickTags(); });
  const checkReminders = () => {
    const now = Date.now(); let changed = false;
    tasks.forEach(task => {
      if (task.completed || task.archiveClearedAt || task.private || !task.dueDate || !task.dueTime || !task.reminderMinutes) return;
      const dueAt = new Date(`${task.dueDate}T${task.dueTime}:00`).getTime();
      if (!Number.isFinite(dueAt)) return;
      const reminderAt = dueAt - task.reminderMinutes * 60 * 1000;
      const reminderKey = `${task.dueDate}|${task.dueTime}|${task.reminderMinutes}`;
      if (now < reminderAt || now > reminderAt + 90 * 1000 || task.reminderSentFor === reminderKey) return;
      task.reminderSentFor = reminderKey; changed = true;
      window.letsTodo?.showNotification?.({ title: t`Через ${task.reminderMinutes} мин: ${task.title}`, body: t`Начало в ${task.dueTime}${task.endTime ? t` до ${task.endTime}` : ''}` });
    });
    if (changed) save();
  };
  if (!window.letsTodo?.nativeTasks && window.letsTodo?.showNotification && window.location.hash !== '#quick-add') {
    setInterval(checkReminders, 30 * 1000);
    checkReminders();
  }
  window.letsTodoTaskBridge = {
    snapshot: () => tasks.filter(task => !task.private).map(task => ({ id: String(task.id), title: task.title, dueDate: task.dueDate || null, dueTime: task.dueTime || null, reminderMinutes: task.reminderMinutes || 0, completed: Boolean(task.completed), completionBlocked: hasUnfinishedSubtasks(task), completedAt: task.completedAt || 0, completionHistory: task.completionHistory || [], startedAt: task.startedAt || 0, archiveClearedAt: task.archiveClearedAt || 0 })),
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
  // Move the existing calendar, never clone it; preserve compact-mode preferences.
  const sidebar = $('desktop-sidebar'), sidebarCalendar = $('desktop-calendar'), sidebarNav = sidebar.querySelector('.desktop-nav');
  const calendarPanel = $('task-calendar-panel'), calendarControls = document.querySelector('.task-header-controls');
  const panelAnchor = document.createComment('compact calendar position'), controlsAnchor = document.createComment('compact calendar controls');
  calendarPanel.before(panelAnchor); calendarControls.before(controlsAnchor);
  const desktopWideQuery = window.matchMedia('(min-width: 1200px)');
  let compactCalendar = null;
  function refreshDesktopLayout() {
    const wide = window.innerWidth >= 1200 && hasDesktopTitlebar();
    if (wide === isDesktopWide()) return;
    if (wide) {
      compactCalendar = { visible: taskCalendarVisible, month: taskCalendarMonth };
      closeProfileMenu();
      taskCalendarVisibilityAnimation?.cancel(); taskCalendarVisibilityAnimation = null;
      taskCalendarAnimation?.cancel(); taskCalendarAnimation = null;
      calendarPanel.classList.remove('is-animating'); $('task-calendar-body').classList.remove('is-animating');
      document.body.classList.add('desktop-wide');
      sidebar.hidden = false;
      for (const item of profileMenuItems) { item.removeAttribute('role'); item.removeAttribute('tabindex'); if (item.dataset.profilePage === 'profile') sidebarNav.prepend(item); else sidebarNav.append(item); }
      sidebarCalendar.append(calendarControls, calendarPanel);
      taskCalendarVisible = true; taskCalendarMonth = true; calendarPanel.hidden = false; calendarPanel.inert = false;
    } else {
      document.body.classList.remove('desktop-wide');
      sidebar.hidden = true;
      for (const item of profileMenuItems) { item.setAttribute('role','menuitem'); item.setAttribute('tabindex','-1'); item.removeAttribute('aria-current'); profileMenu.append(item); }
      controlsAnchor.after(calendarControls); panelAnchor.after(calendarPanel);
      taskCalendarVisible = compactCalendar?.visible || false;
      taskCalendarMonth = compactCalendar?.month || false;
      calendarPanel.hidden = !taskCalendarVisible; calendarPanel.inert = !taskCalendarVisible;
      compactCalendar = null;
    }
    const archiveRecordOpen = (taskDetailFromArchive && detailModal.classList.contains('is-open')) || habitFromArchive();
    if (archiveRecordOpen && !wide && archiveWorkspaceVisible()) {
      archiveDetailScrollTop = workspaceDialog.scrollTop; workspaceDialog.close();
    } else if (archiveRecordOpen && wide && !workspaceDialog.open) {
      workspaceDialog.show(); workspaceDialog.scrollTop = archiveDetailScrollTop;
    }
    if (workspaceDialog.open && workspaceDialog.matches(':modal') === wide) {
      const focus = document.activeElement, scroll = workspaceDialog.scrollTop;
      workspaceDialog.close();
      if (wide) workspaceDialog.show(); else workspaceDialog.showModal();
      workspaceDialog.scrollTop = scroll;
      if (workspaceDialog.contains(focus)) focus.focus({ preventScroll: true });
    }
    if (tagManagerWindow.open && tagManagerFromMenu && tagManagerWindow.matches(':modal') === wide) {
      const focus = document.activeElement, scroll = tagManagerWindow.scrollTop;
      tagManagerReopening = true; tagManagerWindow.close();
      if (wide) tagManagerWindow.show(); else tagManagerWindow.showModal();
      tagManagerWindow.scrollTop = scroll;
      if (tagManagerWindow.contains(focus)) focus.focus({ preventScroll: true });
    }
    $('tasks-page').hidden = (wide && (workspaceDialog.open || (tagManagerFromMenu && tagManagerWindow.open))) || (currentPage !== 'tasks' && !(wide && currentPage === 'habit-detail'));
    detailModal.querySelector('.record-panel').setAttribute('aria-modal', String(!wide));
    renderTaskWeek();
    updateChromeScroll();
    updateDesktopNav();
  }
  function closeTagsNavigation() { if (tagManagerFromMenu && tagManagerWindow.open) { tagManagerFromMenu = false; tagManagerWindow.classList.remove('tags-from-nav'); tagManagerReturn = null; tagManagerWindow.close(); $('tasks-page').hidden = false; } }
  sidebar.addEventListener('click', event => {
    const item = event.target.closest('[data-desktop-page], [data-profile-page]');
    const page = item?.dataset.desktopPage || item?.dataset.profilePage;
    if (!page) return;
    if (page === 'tags' && tagManagerWindow.open) return;
    if (page !== 'tags') closeTagsNavigation();
    if (detailModal.classList.contains('is-open')) closeTaskDetail();
    if (page === 'tags') { showPage('tasks'); showTagManager(true, null, true); }
    else if (page === 'settings') openSettings('app', 'tasks');
    else showPage(page, 'tasks');
  });
  function updateDesktopNav() {
    const page = tagManagerFromMenu && tagManagerWindow.open ? 'tags' : workspaceDialog.open ? modalPages.find(name => !$(`${name}-page`).hidden) || 'tasks' : 'tasks';
    for (const button of sidebar.querySelectorAll('[data-desktop-page], [data-profile-page]')) {
      if ((button.dataset.desktopPage || button.dataset.profilePage) === page) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && isDesktopWide() && tagManagerFromMenu && tagManagerWindow.open && !document.querySelector(':popover-open, dialog[open]:not(#task-tag-manager)')) { event.preventDefault(); transitionBack(() => showTagManager(false), event.isTrusted); }
  });
  window.addEventListener('lets-todo:page-shown', updateDesktopNav);
  workspaceDialog.addEventListener('close', updateDesktopNav);
  function updateRecordSelection() {
    const taskId = isDesktopWide() && detailModal.classList.contains('is-open') ? detailModal.dataset.taskId : null;
    const habitPage = $('habit-detail-page');
    const habitId = isDesktopWide() && !habitPage.hidden ? habitPage.dataset.entryId : null;
    const list = archiveWorkspaceVisible() ? $('archive-list') : $('task-list');
    const selected = taskId ? list.querySelector('.task[data-id="' + CSS.escape(taskId) + '"]')
      : habitId ? list.querySelector('[data-entry-id="' + CSS.escape(habitId) + '"]') : null;
    for (const row of document.querySelectorAll('#task-list .is-record-selected, #archive-list .is-record-selected')) {
      if (row === selected) continue;
      row.classList.remove('is-record-selected');
      row.removeAttribute('aria-current');
    }
    if (selected && !selected.classList.contains('is-record-selected')) {
      selected.classList.add('is-record-selected');
      selected.setAttribute('aria-current', 'true');
    }
  }
  const recordSelectionObserver = new MutationObserver(updateRecordSelection);
  recordSelectionObserver.observe($('task-list'), { childList: true, subtree: true });
  recordSelectionObserver.observe($('archive-list'), { childList: true, subtree: true });
  recordSelectionObserver.observe(workspaceDialog, { attributes: true, attributeFilter: ['open'] });
  recordSelectionObserver.observe(detailModal, { attributes: true, attributeFilter: ['class','data-task-id'] });
  recordSelectionObserver.observe($('habit-detail-page'), { attributes: true, attributeFilter: ['hidden','data-entry-id'] });
  recordSelectionObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  desktopWideQuery.addEventListener('change', refreshDesktopLayout);
  window.addEventListener('resize', refreshDesktopLayout);
  new ResizeObserver(refreshDesktopLayout).observe(document.documentElement);
  new ResizeObserver(updateWideDayGroups).observe($('task-list'));
  refreshDesktopLayout();
  render();
})();
