(() => {
  const daily = Object.freeze({ mode: 'daily' });
  const dayNumber = key => Date.parse(`${key}T00:00:00Z`) / 86400000;
  const dateKey = day => new Date(day * 86400000).toISOString().slice(0, 10);
  const weekday = day => ((day + 3) % 7 + 7) % 7;
  const weekStart = day => day - weekday(day);

  function scheduleOn(entry, key) {
    const schedule = (entry.scheduleHistory || []).reduce((match, schedule) =>
      schedule.from <= key && (!match.from || schedule.from >= match.from) ? schedule : match, entry.type === 'event' ? { mode: 'none' } : daily);
    // Unsupported draft timer modes fall back to daily without deleting stored schedules or sessions.
    return entry.type === 'timer' && !['daily', 'days'].includes(schedule.mode) ? daily : schedule;
  }

  function breakOn(entry, key) {
    return (entry.breaks || []).find(period => period.from <= key && key < period.until);
  }

  function isPlanned(entry, key) {
    const created = typeof entry.createdAt === 'string' ? entry.createdAt.match(/^\d{4}-\d{2}-\d{2}/)?.[0] : null;
    if ((created && key < created) || breakOn(entry, key)) return false;
    const schedule = scheduleOn(entry, key);
    if (schedule.mode === 'once') return key === schedule.date;
    if (schedule.mode === 'monthly' || schedule.mode === 'yearly') {
      const date = new Date(`${key}T12:00:00Z`);
      const anchor = new Date(`${schedule.date || schedule.from}T12:00:00Z`);
      if (!Number.isFinite(anchor.getTime())) return false;
      if (schedule.mode === 'yearly' && date.getUTCMonth() !== anchor.getUTCMonth()) return false;
      const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      return date.getUTCDate() === Math.min(anchor.getUTCDate(), last);
    }
    if (schedule.date && key < schedule.date) return false;
    return schedule.mode !== 'days' || schedule.days?.includes(weekday(dayNumber(key)));
  }

  function weeklyProgress(entry, key, reached) {
    const day = dayNumber(key);
    const schedule = scheduleOn(entry, key);
    const first = Math.max(weekStart(day), schedule.from ? dayNumber(schedule.from) : -Infinity);
    let done = 0;
    for (let cursor = first; cursor <= day; cursor++) {
      const date = dateKey(cursor);
      if (isPlanned(entry, date) && reached(date)) done++;
    }
    return { done, goal: schedule.target };
  }

  function summarize(entry, start, end, reached) {
    let eligible = 0;
    let completed = 0;
    const weeks = new Map();
    for (let day = dayNumber(start), last = dayNumber(end); day < last; day++) {
      const key = dateKey(day);
      if (!isPlanned(entry, key)) continue;
      const schedule = scheduleOn(entry, key);
      if (schedule.mode === 'weekly') {
        const id = `${weekStart(day)}:${schedule.from}`;
        const week = weeks.get(id) || { target: schedule.target, days: 0, done: 0 };
        week.days++;
        if (reached(key)) week.done++;
        weeks.set(id, week);
      } else {
        eligible++;
        if (reached(key)) completed++;
      }
    }
    for (const week of weeks.values()) {
      eligible += Math.min(week.days, week.target);
      completed += Math.min(week.done, week.target);
    }
    return { eligible, completed };
  }

  const api = { dayNumber, dateKey, scheduleOn, breakOn, isPlanned, weeklyProgress, summarize };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.letsTodoHabitSchedule = api;
})();
