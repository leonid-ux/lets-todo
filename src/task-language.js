/* One parse supplies both the highlighted ranges and the saved task. */
(() => {
  const pad = value => String(value).padStart(2, '0');
  const iso = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const months = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
  const days = [
    'воскресенье воскресенья воскресенью воскресеньем sunday',
    'понедельник понедельника понедельнику понедельником понедельнике monday',
    'вторник вторника вторнику вторником вторнике tuesday',
    'среда среды среде среду средой средою wednesday',
    'четверг четверга четвергу четвергом четверге thursday',
    'пятница пятницы пятнице пятницу пятницей пятницею friday',
    'суббота субботы субботе субботу субботой субботою saturday',
  ];
  const dayMap = Object.fromEntries(days.flatMap((words, day) => words.split(' ').map(word => [word, day])));
  const weekday = Object.keys(dayMap).sort((a, b) => b.length - a.length).join('|');
  const hour = '(?:[01]?\\d|2[0-3])';
  const clock = `${hour}:[0-5]\\d`;
  const bound = source => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`, 'iu');

  function parse(raw, { fallbackDate = null, ignored = [], now = new Date(), recognition = null } = {}) {
    raw = String(raw);
    let source = raw;
    const mask = (start, end) => { source = source.slice(0, start) + '\uFFFC'.repeat(end - start) + source.slice(end); };
    // Quoted text, links and explicit literal ranges never become scheduling instructions.
    for (const match of raw.matchAll(/\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s]+|"[^"\n]*"|«[^»\n]*»|“[^”\n]*”|`[^`\n]*`/gu)) mask(match.index, match.index + match[0].length);
    ignored.forEach(range => mask(range.start, range.end));
    const tokens = [];
    const enabled = kind => recognition?.[kind] !== false;
    const take = (pattern, kind, value) => {
      const match = source.match(pattern);
      if (!match) return null;
      const token = { start: match.index, end: match.index + match[0].length, raw: raw.slice(match.index, match.index + match[0].length), kind, value: typeof value === 'function' ? value(match) : value };
      // Disabled phrases still own their range so another parser cannot consume part of them.
      if (enabled(kind)) tokens.push(token);
      mask(token.start, token.end);
      return token;
    };
    // Hashtags own their complete text, even when the tag is called #завтра.
    const tags = [];
    let tag;
    while ((tag = take(/(?<![\p{L}\p{N}_])#[\p{L}\p{N}][\p{L}\p{N}_-]*/iu, 'tag', match => match[0].slice(1).toLocaleLowerCase('ru-RU')))) { if (enabled('tag')) tags.push(tag.value); }
    const base = new Date(now); base.setHours(12, 0, 0, 0);
    const scheduleBase = fallbackDate ? new Date(`${fallbackDate}T12:00:00`) : new Date(base);
    let recurrence = null;
    const repeat = take(bound(`каждый будний день|по будням|каждый день|ежедневно|каждую неделю|еженедельно|каждый месяц|ежемесячно|каждый год|ежегодно|раз в год|раз в месяц|каждые?\\s+[1-9]\\d*\\s+(?:дня|дней|недели|недель)|кажд(?:ый|ую|ое)\\s+(?:${weekday})(?:\\s*(?:и|,)\\s*(?:${weekday}))*|every (?:weekday|day|week|month|year)|every [1-9]\\d* (?:days?|weeks?)|every (?:${weekday})(?:\\s*(?:and|,)\\s*(?:${weekday}))*|daily|weekly|monthly|yearly|annually`), 'repeat');
    if (repeat && enabled('repeat')) {
      const text = repeat.raw.toLocaleLowerCase('ru-RU');
      const interval = text.match(/(?:каждые?|every)\s+(\d+)\s+(дня|дней|недели|недель|days?|weeks?)/u);
      if (/будн|weekday/u.test(text)) recurrence = { type: 'weekly', weekdays: [1, 2, 3, 4, 5] };
      else if (interval) recurrence = { type: /недел|week/u.test(interval[2]) ? 'intervalWeeks' : 'intervalDays', interval: Number(interval[1]) };
      else if (/каждый день|ежедневно|every day|daily/u.test(text)) recurrence = { type: 'daily' };
      else if (/месяц|ежемесячно|every month|monthly/u.test(text)) recurrence = { type: 'monthly', day: scheduleBase.getDate() };
      else if (/год|ежегодно|every year|yearly|annually/u.test(text)) recurrence = { type: 'yearly', day: scheduleBase.getDate(), month: scheduleBase.getMonth() + 1 };
      else recurrence = { type: 'weekly', weekdays: [...text.matchAll(new RegExp(weekday, 'gu'))].map(match => dayMap[match[0]]) };
      recurrence.label = repeat.raw;
      repeat.value = recurrence;
    }
    let date = null;
    const dateToken = take(bound(`послезавтра|завтра|сегодня|(?:на\\s+)?(?:следующ|будущ)(?:ей|ую)\\s+недел[ею]|через\\s+неделю|day after tomorrow|tomorrow|today|next week|in a week|(?:(?:в|к|до|на|on)\\s+)?(?:(?:(?:следующ|будущ)(?:ий|ая|ую|ей|ем)|next)\\s+)?(?:${weekday})|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\.\\d{1,2}(?:\\.\\d{4})?|\\d{1,2}\\s+(?:${months.join('|')})`), 'date');
    if (dateToken && enabled('date')) {
      const text = dateToken.raw.toLocaleLowerCase('ru-RU');
      const relative = { сегодня: 0, завтра: 1, послезавтра: 2, today: 0, tomorrow: 1, 'day after tomorrow': 2 };
      const day = text.match(new RegExp(weekday, 'u'));
      const numeric = text.match(/^(\d{4})-(\d{2})-(\d{2})$|^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/u);
      if (text in relative) { date = new Date(base); date.setDate(date.getDate() + relative[text]); }
      else if (/недел|week/u.test(text)) { date = new Date(base); date.setDate(date.getDate() + (/через|in a week/u.test(text) ? 7 : (8 - date.getDay()) % 7 || 7)); }
      else if (day) { date = new Date(base); let delta = (dayMap[day[0]] - date.getDay() + 7) % 7; if (!delta || /следующ|будущ|next/u.test(text)) delta += 7; date.setDate(date.getDate() + delta); }
      else {
        const named = text.match(/^(\d{1,2})\s+(.+)$/u);
        const year = numeric ? Number(numeric[1] || numeric[6] || base.getFullYear()) : base.getFullYear();
        const month = numeric ? Number(numeric[2] || numeric[5]) - 1 : months.indexOf(named[2]);
        const dayOfMonth = Number(numeric ? numeric[3] || numeric[4] : named[1]);
        date = new Date(year, month, dayOfMonth, 12);
        if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== dayOfMonth) date = null;
      }
      if (date) dateToken.value = iso(date);
      else tokens.splice(tokens.indexOf(dateToken), 1);
    }
    const timeToken = take(bound(`(?:с|from)\\s+${clock}\\s+(?:до|to)\\s+${clock}|(?:at\\s+)?(?:0?[1-9]|1[0-2])(?::[0-5]\\d)?\\s*(?:am|pm)|(?:(?:в|at)\\s+)?${clock}|(?:в|at)\\s+${hour}(?![:\\d])|утром|дн[её]м|вечером|in the morning|in the afternoon|in the evening`), 'time');
    let time = null; let endTime = null;
    if (timeToken && enabled('time')) {
      const values = [...timeToken.raw.matchAll(/(\d{1,2})(?::(\d{2}))?(?:\s*(am|pm))?/giu)].map(([, hour, minute = '00', marker]) => {
        const period = marker?.toLowerCase();
        return `${pad(period ? Number(hour) % 12 + (period === 'pm' ? 12 : 0) : hour)}:${minute}`;
      });
      time = values[0] || (/утром|morning/iu.test(timeToken.raw) ? '09:00' : /дн[её]м|afternoon/iu.test(timeToken.raw) ? '13:00' : '18:00');
      endTime = values[1] || null;
      timeToken.value = time;
      timeToken.endTime = endTime;
    }
    if (!date && (time || recurrence)) date = new Date(scheduleBase);
    if (recurrence && date) {
      if (recurrence.type === 'weekly') {
        if (!recurrence.weekdays.length) recurrence.weekdays = [date.getDay()];
        while (!recurrence.weekdays.includes(date.getDay())) date.setDate(date.getDate() + 1);
      }
      if (recurrence.type === 'monthly') recurrence.day = date.getDate();
      if (recurrence.type === 'yearly') { recurrence.day = date.getDate(); recurrence.month = date.getMonth() + 1; }
    }
    const priorityToken = take(bound('не\\s+срочно|срочно|важно|not\\s+urgent|urgent|important'), 'priority', match => /не\s+срочно|not\s+urgent/iu.test(match[0]) ? 'not-urgent' : /срочно|urgent/iu.test(match[0]) ? 'urgent' : 'important');
    tokens.sort((a, b) => a.start - b.start);
    let cursor = 0; let title = '';
    tokens.forEach(token => { title += raw.slice(cursor, token.start); cursor = token.end; });
    title += raw.slice(cursor);
    return { title: title.replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim(), dueDate: date ? iso(date) : null, dueTime: time, endTime, recurrence, priority: enabled('priority') ? priorityToken?.value || null : null, tags: [...new Set(tags)], tokens };
  }

  // Keep a literal choice attached to its occurrence as surrounding text changes.
  function rebaseIgnored(before, after, ranges) {
    let start = 0;
    while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
    let oldEnd = before.length; let newEnd = after.length;
    while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd -= 1; newEnd -= 1; }
    return ranges.flatMap(range => {
      if (range.end <= start) return [range];
      if (range.start >= oldEnd) return [{ start: range.start + newEnd - oldEnd, end: range.end + newEnd - oldEnd }];
      return [];
    });
  }
  function nextRepeatDate(task) {
    const current = new Date(`${task.dueDate}T12:00:00`);
    const rule = task.recurrence;
    if (!rule) return current;
    if (rule.type === 'monthly' || rule.type === 'yearly') {
      const day = rule.day || current.getDate();
      const month = rule.type === 'yearly' ? (rule.month || current.getMonth() + 1) - 1 : current.getMonth() + 1;
      const year = current.getFullYear() + (rule.type === 'yearly' ? 1 : 0);
      current.setDate(1); current.setFullYear(year, month, 1);
      const last = new Date(current.getFullYear(), current.getMonth() + 1, 0).getDate();
      current.setDate(Math.min(day, last));
    } else if (rule.type === 'weekly') {
      current.setDate(current.getDate() + 1);
      for (let offset = 0; offset < 7 && !rule.weekdays.includes(current.getDay()); offset++) current.setDate(current.getDate() + 1);
    } else current.setDate(current.getDate() + (rule.type === 'intervalWeeks' ? 7 * (rule.interval || 1) : rule.type === 'intervalDays' ? rule.interval || 1 : 1));
    return current;
  }
  const api = { parse, rebaseIgnored, nextRepeatDate };
  if (typeof module !== 'undefined') module.exports = api;
  else window.letsTodoTaskLanguage = api;
})();
