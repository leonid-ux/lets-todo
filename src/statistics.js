(() => {
  const escapeActivity = value => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const activityCell = ({ date, label, level, future, today, onBreak = false, picked = false, focusable = false, color, surface = 'habit', text = '' }) => {
    const classes = ['habit-activity-cell', future && 'is-future', today && 'is-today', onBreak && 'is-break'].filter(Boolean).join(' ');
    const dateAttribute = surface === 'statistics' ? 'data-stats-day' : 'data-activity-date';
    const colorAttributes = color ? ' data-state-color="' + escapeActivity(color) + '" style="background:' + escapeActivity(color) + '"' : '';
    const safeLabel = escapeActivity(label);
    return '<button type="button" class="' + classes + '" ' + dateAttribute + '="' + escapeActivity(date) + '" data-level="' + escapeActivity(level) + '"' +
      colorAttributes + ' aria-label="' + safeLabel + '" title="' + safeLabel + '" aria-pressed="' + Boolean(picked) + '" tabindex="' + (focusable ? 0 : -1) + '"' +
      (today ? ' aria-current="date"' : '') + (future ? ' disabled' : '') + '>' + escapeActivity(text) + '</button>';
  };
  const activityMonthGrid = ({ weekday, first, length, cell, title = '', label = '' }) =>
    '<section class="habit-activity-month" aria-label="' + label + '">' + (title ? '<h4>' + title + '</h4>' : '') +
    '<div class="habit-activity-month-weekdays" aria-hidden="true">' + weekday.map(day => '<span>' + day + '</span>').join('') +
    '</div><div class="habit-activity-month-days">' + Array.from({ length }, (_, index) => cell(first + index)).join('') + '</div></section>';
  function create({ storage, schedule, toIsoDate }) {
    const readStoredList = keys => {
      for (const key of keys) {
        try {
          const value = JSON.parse(storage.getItem(key) || 'null');
          if (Array.isArray(value)) return value;
          if (Array.isArray(value?.items)) return value.items;
        } catch (_) {}
      }
      return [];
    };
    const asDate = value => {
      if (!value) return null;
      const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T12:00:00` : value);
      return Number.isNaN(date.getTime()) ? null : date;
    };
    const startOfDay = value => {
      const date = new Date(value);
      date.setHours(0, 0, 0, 0);
      return date;
    };
    const periodBounds = period => {
      const start = startOfDay(new Date());
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      if (period === 'week') start.setDate(start.getDate() - 6);
      else if (period === 'month') start.setDate(1);
      else start.setTime(0);
      return { start, end };
    };
    const inBounds = (value, bounds) => { const date = asDate(value); return date && date >= bounds.start && date < bounds.end; };
    const habitEntries = habit => {
      const source = habit.completedDates || habit.completions || habit.history || habit.records || habit.entries || habit.logs || [];
      if (Array.isArray(source)) return source.filter(entry => entry != null).map(entry => typeof entry === 'object' ? entry : { date: entry, completed: true });
      return Object.entries(source).map(([date, value]) => value && typeof value === 'object' ? { date, ...value } : { date, completed: Boolean(value), value });
    };
    const habitEntryReached = (habit, entry) => entry.completed === true || entry.reached === true || Number(entry.value ?? entry.count ?? entry.progress ?? 0) >= Number(habit.goal ?? habit.target ?? 1);
    const habitStatistics = bounds => {
      const habits = readStoredList(['lets-todo.habits.v1', 'lets-todo.habits', 'habits']).filter(habit => !habit.private);
      let storedHistory = {};
      try { storedHistory = JSON.parse(storage.getItem('lets-todo.habit-history.v1') || '{}'); } catch (_) {}
      const rows = habits.map((habit, index) => {
        const entries = Object.entries(storedHistory[habit.id] || {}).map(([date, value]) => ({ date, value, count: value, completed: Number(value) >= Number(habit.goal || 1) }));
        if (!entries.length) entries.push(...habitEntries(habit));
        let firstEntryDate;
        const completedDates = [];
        for (const entry of entries) {
          const date = asDate(entry.date || entry.createdAt || entry.timestamp);
          if (!date) continue;
          if (!firstEntryDate || date < firstEntryDate) firstEntryDate = date;
          if (date >= bounds.start && date < bounds.end && habitEntryReached(habit, entry)) completedDates.push(date);
        }
        const created = startOfDay(asDate(habit.createdAt || habit.createdDate || habit.created) || firstEntryDate || new Date());
        const eligibleStart = new Date(Math.max(bounds.start.getTime(), created.getTime()));
        const archived = asDate(habit.archivedAt);
        const eligibleEnd = new Date(Math.min(bounds.end.getTime(), archived ? startOfDay(archived).getTime() : bounds.end.getTime()));
        const reachedDates = new Set();
        for (const date of completedDates) {
          if (date >= eligibleStart && date < eligibleEnd) reachedDates.add(toIsoDate(date));
        }
        const scheduled = habit.scheduleHistory?.length || habit.breaks?.length
          ? schedule.summarize(habit, toIsoDate(eligibleStart), toIsoDate(eligibleEnd), date => reachedDates.has(date)) : null;
        const eligibleDays = scheduled?.eligible ?? Math.max(0, Math.ceil((eligibleEnd - eligibleStart) / 86400000));
        const reached = scheduled?.completed ?? Math.min(reachedDates.size, eligibleDays);
        const fallbackName = globalThis.letsTodoUi ? globalThis.letsTodoUi.t`Привычка ${index + 1}` : `Привычка ${index + 1}`;
        return { name: habit.name || habit.title || fallbackName, color: habit.color || 'var(--color-accent)', reachedDates, reached, eligibleDays, percent: eligibleDays ? Math.round(reached / eligibleDays * 100) : 0 };
      });
      const reached = rows.reduce((sum, row) => sum + row.reached, 0);
      const eligible = rows.reduce((sum, row) => sum + row.eligibleDays, 0);
      return { rows, reached, percent: eligible ? Math.round(reached / eligible * 100) : null };
    };
    function* eventActivity(bounds) {
      const events = readStoredList(['lets-todo.events.v1', 'lets-todo.events', 'events']).filter(event => !event.private && event.type !== 'scale');
      let history = {};
      try { history = JSON.parse(storage.getItem('lets-todo.habit-history.v1') || '{}'); } catch (_) {}
      for (const event of events) for (const [date, count] of Object.entries(history[event.id] || {})) {
        if (inBounds(date, bounds)) yield [toIsoDate(asDate(date)), event.name || event.title, Number(count || 0)];
      }
    }
    const eventCount = bounds => {
      let total = 0;
      for (const [, , count] of eventActivity(bounds)) total += count;
      return total;
    };
    function* taskCompletions(tasks, bounds) {
      for (const task of tasks) {
        if (task.private) continue;
        for (const value of [task.completedAt, ...(task.completionHistory || [])]) {
          if (inBounds(value, bounds)) yield [toIsoDate(asDate(value)), task.title];
        }
      }
    }
    const completedTaskCount = (tasks, bounds) => {
      let total = 0;
      for (const completion of taskCompletions(tasks, bounds)) total++;
      return total;
    };
    return { periodBounds, habitStatistics, eventCount, completedTaskCount, taskCompletions, eventActivity };
  }

  if (typeof module !== 'undefined') module.exports = { create };
  if (typeof window !== 'undefined') window.letsTodoStatistics = { create, activityMonthGrid, activityCell };
})();
