const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-habit-properties-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 800, webPreferences: { backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(() => { try { return eval(${JSON.stringify(code)}); } catch (error) { return { testError: error.stack }; } })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  try {
    await load();
    await run(`localStorage.setItem('lets-todo.habits.v1', JSON.stringify([{ id: 'properties', type: 'habit', name: 'Чтение', goal: 1, color: '#35c78a' }]));`);
    await run(`localStorage.setItem('lets-todo.events.v1', JSON.stringify([{ id: 'birthday', type: 'event', name: 'День рождения Анны', createdAt: '2020-01-01', color: '#718dff' }])); localStorage.setItem('lets-todo.habit-history.v1', JSON.stringify({ birthday: { '2025-05-12': 1 } }));`);
    await load();
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const entry = () => JSON.parse(localStorage.getItem('lets-todo.habits.v1'))[0];
      const open = part => $('#habit-detail-properties [data-edit-habit-part="' + part + '"]').click();
      const menu = $('#habit-property-popover');
      $('[data-entry-id="properties"] [data-open-entry]').click();
      open('goal');
      assert(menu.querySelectorAll('[data-habit-goal-mode]').length === 2 && !menu.querySelector('select[name="mode"]'), 'Habit counting mode uses two icon choices');
      menu.querySelector('[data-habit-goal-mode="count"]').click();
      assert(!menu.querySelector('[data-habit-goal-amount]').hidden, 'Count choice reveals the goal');
      menu.querySelector('[data-habit-goal-mode="single"]').click(); menu.querySelector('form').requestSubmit();
      open('schedule');
      let form = menu.querySelector('form');
      assert(form.querySelectorAll('[data-habit-schedule-preset]').length === 6 && !form.querySelector('select[name="mode"]'), 'Schedule includes monthly and yearly presets');
      assert(getComputedStyle(form).borderBottomWidth === '0px', 'No trailing divider');
      form.querySelector('[data-habit-schedule-preset="weekdays"]').click();
      assert(form.querySelectorAll('[name="day"]:checked').length === 5, 'Weekdays preset selects Monday to Friday');
      assert(!form.querySelector('[data-habit-schedule-days]').hidden && form.querySelector('[data-habit-schedule-target]').hidden, 'Weekdays are visible without a submenu');
      form.querySelectorAll('[name="day"]').forEach(input => { input.checked = ['1', '3'].includes(input.value); });
      form.dispatchEvent(new Event('change', { bubbles: true }));
      form.requestSubmit();
      assert(entry().scheduleHistory.at(-1).days.join(',') === '1,3', 'Selected weekdays save');
      open('schedule'); form = menu.querySelector('form');
      form.querySelector('[data-habit-schedule-preset="weekly"]').click(); form.elements.target.value = '3'; form.requestSubmit();
      assert(entry().scheduleHistory.at(-1).target === 3, 'Weekly target saves');
      open('time');
      assert(menu.querySelectorAll('[data-time-part="hour"]').length === 1 && menu.querySelectorAll('[data-time-part="minute"]').length === 1, 'Hour/minute picker opens immediately');
      menu.querySelector('[data-time-part="hour"]').value = '07'; menu.querySelector('[data-time-part="minute"]').value = '17';
      assert(!entry().habitTime, 'Draft does not save before confirmation');
      menu.querySelector('form').requestSubmit();
      assert(entry().habitTime === '07:17', 'Exact minutes save');
      open('time');
      assert(menu.querySelector('[data-time-part="hour"]').value === '07' && menu.querySelector('[data-time-part="minute"]').value === '17', 'Saved time is restored');
      menu.querySelector('[data-time-clear]').click();
      assert(!entry().habitTime && $('#habit-detail-properties [data-edit-habit-part="time"]').textContent.includes('Без времени'), 'Clear restores No time placeholder');
      return 'PASS: schedule presets, weekday and weekly target persistence, direct time picker and clearing';
    })()`));
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const menu = $('#habit-property-popover');
      const habits = () => JSON.parse(localStorage.getItem('lets-todo.habits.v1'));
      const events = () => JSON.parse(localStorage.getItem('lets-todo.events.v1'));
      const open = part => $('#habit-detail-properties [data-edit-habit-part="' + part + '"]').click();
      open('schedule');
      menu.querySelector('[data-habit-schedule-preset="monthly"]').click();
      menu.querySelector('[name="calendarDay"]').value = '31'; menu.querySelector('form').requestSubmit();
      assert(habits()[0].scheduleHistory.at(-1).mode === 'monthly' && window.letsTodoHabitSchedule.isPlanned(habits()[0], '2027-02-28'), 'Monthly habit uses the last day of a short month');
      open('schedule'); menu.querySelector('[data-habit-schedule-preset="yearly"]').click();
      menu.querySelector('[name="calendarDay"]').value = '29'; menu.querySelector('[name="calendarMonth"]').value = '2'; menu.querySelector('[name="calendarMonth"]').dispatchEvent(new Event('change', { bubbles: true })); menu.querySelector('form').requestSubmit();
      assert(window.letsTodoHabitSchedule.isPlanned(habits()[0], '2028-02-29') && !window.letsTodoHabitSchedule.isPlanned(habits()[0], '2028-03-01'), 'Annual habit retains February 29');
      $('#habit-detail-page .record-back').click();
      $('[data-entry-id="birthday"] [data-open-entry]').click();
      assert($('#habit-detail-properties [data-edit-habit-part="date"]').textContent.includes('Без даты'), 'Legacy event has no imposed date');
      open('date'); $('#task-property-popover [data-date-today]').click();
      assert(events()[0].scheduleHistory.at(-1).mode === 'once', 'Picking an event date creates a one-off plan');
      open('schedule');
      assert(!menu.querySelector('[data-habit-schedule-preset="weekly"]'), 'Event has no habit completion quota');
      menu.querySelector('[data-habit-schedule-preset="yearly"]').click(); menu.querySelector('[name="calendarDay"]').value = '12'; menu.querySelector('[name="calendarMonth"]').value = '5'; menu.querySelector('form').requestSubmit();
      assert(events()[0].scheduleHistory.at(-1).mode === 'yearly', 'Birthday saves an annual schedule');
      const planned = date => window.letsTodoHabitSchedule.isPlanned(events()[0], date);
      assert(planned('2027-05-12') && !planned('2027-05-13'), 'Birthday is planned only on its date');
      assert(JSON.parse(localStorage.getItem('lets-todo.habit-history.v1')).birthday['2025-05-12'] === 1, 'Existing event history is unchanged');
      $('#habit-detail-page .record-back').click();
      assert($('#upcoming-task-groups [data-entry-id="birthday"]'), 'Future event remains accessible outside the plan');
      $('#add-habit-entry').click();
      $('#habit-editor-type [data-entry-type="event"]').click();
      assert($('#habit-schedule-mode').value === 'once' && !$('#habit-schedule-date').value, 'New events start without forced daily repetition: ' + JSON.stringify({mode: $('#habit-schedule-mode').value, date: $('#habit-schedule-date').value, type: document.querySelector('[data-entry-type].active')?.dataset.entryType, popup: document.querySelector(':popover-open')?.id}));
      $('#habit-name').value = 'Годовщина'; $('#habit-schedule-mode').value = 'yearly'; $('#habit-schedule-mode').dispatchEvent(new Event('change', { bubbles: true }));
      $('#habit-schedule-day-of-month').value = '12'; $('#habit-schedule-month').value = '5'; $('#habit-editor-form').requestSubmit();
      assert(events().some(entry => entry.name === 'Годовщина' && entry.scheduleHistory.at(-1).mode === 'yearly'), 'Creation form saves dated annual events');
      $('#task-list [data-entry-id="properties"] [data-open-entry]').click();
      return 'PASS: monthly/yearly habits, dated annual events, creation, out-of-plan access and preserved history';
    })()`));
    for (const width of [1100, 390]) for (const theme of ['light', 'dark']) for (const part of ['schedule', 'time']) {
      win.setSize(width, 800);
      await run(`document.documentElement.dataset.theme = '${theme}'; document.querySelector('#habit-detail-properties [data-edit-habit-part="${part}"]').click();`);
      await new Promise(resolve => setTimeout(resolve, 120));
      await run(`(() => { const menu = document.querySelector('#habit-property-popover'); const r = menu.getBoundingClientRect(); if (!menu.matches(':popover-open') || r.left < 8 || r.right > innerWidth - 7 || r.top < 8 || r.bottom > innerHeight - 7) throw new Error('Popover overflows ${width}px'); })()`);
      await run(`if (!document.querySelector('#habit-property-popover ${part === 'time' ? '[data-time-picker]' : '.habit-schedule-presets'}')) throw new Error('Wrong picker content');`);
      if (process.argv.includes('--screenshots')) {
        fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true });
        await win.webContents.capturePage();
        await new Promise(resolve => setTimeout(resolve, 120));
        fs.writeFileSync(path.join(__dirname, '../test-artifacts/habit-' + part + '-' + theme + '-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
      }
      await run(`document.querySelector('#habit-property-popover').hidePopover()`);
    }
    console.log('PASS: schedule and time fit desktop/mobile in light and dark themes');
    await load();
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const assert = (ok, message) => { if (!ok) throw new Error(message); };
      const stored = () => JSON.parse(localStorage.getItem('lets-todo.timers.v1'));
      const now = new Date();
      const plusDays = n => { const date = new Date(now); date.setDate(date.getDate() + n); return [date.getFullYear(), String(date.getMonth()+1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); };
      $('#add-habit-entry').click();
      $('#habit-editor-type [data-entry-type="timer"]').click();
      assert(!$('#habit-schedule-section').hidden && $('#habit-schedule-mode').value === 'daily', 'Timer defaults to every day');
      const presets = (scope, key) => [...scope.querySelectorAll('[' + key + ']')].filter(el => !el.hidden).map(el => el.getAttribute(key)).join(',');
      assert(presets($('#habit-schedule-section'), 'data-editor-schedule-preset') === 'daily,weekdays,days' && $('#habit-schedule-date-field').hidden, 'Timer has no one-off, monthly, yearly or date controls');
      $('#habit-name').value = 'Тест повторов';
      $('#habit-editor-form').requestSubmit();
      const id = stored().at(-1).id;
      const timerRow = '#today-habit-list [data-entry-id="' + id + '"]';
      assert($(timerRow) && window.letsTodoHabitSchedule.scheduleOn(stored().at(-1), plusDays(0)).mode === 'daily', 'Default daily timer enters the day list');
      $(timerRow + ' [data-open-entry]').click();
      $('#habit-detail-properties [data-edit-habit-part="schedule"]').click();
      const form = $('#habit-property-popover form');
      assert(presets(form, 'data-habit-schedule-preset') === 'daily,weekdays,days' && form.querySelector('[data-habit-schedule-date]').hidden, 'Timer details use same options');
      form.querySelector('[data-habit-schedule-preset="weekdays"]').click();
      form.requestSubmit();
      assert(stored().at(-1).scheduleHistory.at(-1).days.join(',') === '0,1,2,3,4', 'Timer weekdays save in details');
      $('#habit-detail-page .record-back').click();
      const weekday = plusDays((8 - now.getDay()) % 7);
      const weekend = plusDays((6 - now.getDay() + 7) % 7 || 7);
      const select = date => window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: date }));
      select(weekday); assert($(timerRow), 'Timer is on plan on Monday');
      select(weekend);
      assert(!$(timerRow) && !$('#today-habits-off'), 'Timer is absent from Saturday and there is no Off plan section');
      select(weekday); $(timerRow + ' [data-open-entry]').click();
      $('#habit-detail-properties [data-edit-habit-part="schedule"]').click();
      const custom = $('#habit-property-popover form');
      custom.querySelector('[data-habit-schedule-preset="days"]').click();
      custom.querySelectorAll('[name="day"]').forEach(input => { input.checked = ['1', '3'].includes(input.value); });
      custom.querySelector('[name="day"]').dispatchEvent(new Event('change', { bubbles: true }));
      custom.requestSubmit();
      assert(stored().at(-1).scheduleHistory.at(-1).days.join(',') === '1,3', 'Custom weekdays save');
      const legacy = { type: 'timer', scheduleHistory: [{ mode: 'once', from: plusDays(0), date: plusDays(4) }] };
      assert(window.letsTodoHabitSchedule.scheduleOn(legacy, plusDays(0)).mode === 'daily' && legacy.scheduleHistory[0].mode === 'once', 'Legacy modes fall back without mutating stored schedules');
      return 'PASS: timer daily default, weekdays, custom days and off-plan placement';
    })()`));
    await load();
    await run(`(() => {
      const event = JSON.parse(localStorage.getItem('lets-todo.events.v1')).find(entry => entry.id === 'birthday');
      if (event.scheduleHistory.at(-1).mode !== 'yearly' || !window.letsTodoHabitSchedule.isPlanned(event, '2027-05-12')) throw new Error('Annual event lost after reload');
      if (JSON.parse(localStorage.getItem('lets-todo.habit-history.v1')).birthday['2025-05-12'] !== 1) throw new Error('History lost after reload');
      document.querySelector('#upcoming-task-groups [data-entry-id="birthday"] [data-open-entry]').click();
      document.querySelector('#habit-detail-properties [data-edit-habit-part="date"]').click();
      const menu = document.querySelector('#habit-property-popover');
      if (menu.querySelector('[name="calendarDay"]').value !== '12' || menu.querySelector('[name="calendarMonth"]').value !== '5') throw new Error('Annual date chip does not restore day/month controls');
    })()`);
    console.log('PASS: event schedule and history persist after reload, day/month controls restore');
    await run(`document.querySelector('#habit-property-popover').hidePopover(); document.querySelector('#habit-detail-page .record-back').click(); document.querySelector('#add-habit-entry').click(); document.querySelector('#habit-name').value = 'Единое меню'; document.querySelector('#habit-schedule-fields').closest('details').querySelector('summary').click();`);
    await new Promise(resolve => setTimeout(resolve, 120));
    await run(`(() => {
      const field = document.querySelector('#habit-schedule-fields').closest('details');
      const menu = field.querySelector('[popover]');
      if (!menu.matches(':popover-open') || !document.querySelector('#habit-schedule-mode').hidden || menu.querySelectorAll('[data-editor-schedule-preset]').length !== 6) throw new Error('Creation must use the shared preset list instead of a native dropdown');
      menu.querySelector('[data-editor-schedule-preset="once"]').click();
      if (menu.querySelector('[data-editor-schedule-preset="once"]').getAttribute('aria-pressed') !== 'true') throw new Error('No repeat is not selected');
      menu.querySelector('[data-editor-schedule-preset="yearly"]').click();
      document.querySelector('#habit-schedule-day-of-month').value = '12'; document.querySelector('#habit-schedule-month').value = '5'; document.querySelector('#habit-schedule-month').dispatchEvent(new Event('change', { bubbles: true }));
      const r = menu.getBoundingClientRect(); if (r.left < 8 || r.right > innerWidth - 7 || r.top < 8 || r.bottom > innerHeight - 7) throw new Error('Creation repeat menu overflows');
      if (!menu.querySelector('[data-property-done] .icon--check')) throw new Error('Done must use the habit button with its check icon');
      if (JSON.parse(localStorage.getItem('lets-todo.habits.v1')).some(entry => entry.name === 'Единое меню')) throw new Error('Draft saved prematurely');
    })()`);
    if (process.argv.includes('--screenshots')) {
      await win.webContents.capturePage();
      await new Promise(resolve => setTimeout(resolve, 120));
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/habit-editor-repeat.png'), (await win.webContents.capturePage()).toPNG());
    }
    await run(`document.querySelector('#habit-schedule-fields').closest('details').querySelector('[data-property-done]').click(); document.querySelector('#habit-schedule-fields').closest('details').querySelector('summary').click();`);
    await new Promise(resolve => setTimeout(resolve, 120));
    await run(`(() => {
      const field = document.querySelector('#habit-schedule-fields').closest('details');
      if (!field.querySelector('[popover]').matches(':popover-open') || field.querySelector('[data-editor-schedule-preset="yearly"]').getAttribute('aria-pressed') !== 'true') throw new Error('Draft selection lost on reopen');
      field.querySelector('[data-property-done]').click(); document.querySelector('#habit-editor-form').requestSubmit();
      const entry = JSON.parse(localStorage.getItem('lets-todo.habits.v1')).find(entry => entry.name === 'Единое меню');
      if (!entry || entry.scheduleHistory.at(-1).mode !== 'yearly' || !window.letsTodoHabitSchedule.isPlanned(entry, '2027-05-12')) throw new Error('Shared menu failed to save annual schedule');
    })()`);
    console.log('PASS: creation uses the same repeat list, selected states, Done, draft preservation and saving');
    await run(`document.querySelector('#add-habit-entry').click(); document.querySelector('#habit-editor-type [data-entry-type="timer"]').click();`);
    await run(`(() => {
      const field = document.querySelector('#habit-timer-goal-field');
      if (field.hidden || field.closest('.record-property-field') || !document.querySelector('#habit-timer-goal').getBoundingClientRect().width) throw new Error('Timer duration must be visible outside tags');
      document.querySelector('#habit-name').value = 'Таймер напрямую'; document.querySelector('#habit-timer-goal').value = '45';
    })()`);
    if (process.argv.includes('--screenshots')) {
      await win.webContents.capturePage();
      await new Promise(resolve => setTimeout(resolve, 120));
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/habit-editor-timer.png'), (await win.webContents.capturePage()).toPNG());
    }
    await run(`document.querySelector('#habit-editor-form').requestSubmit(); if (!JSON.parse(localStorage.getItem('lets-todo.timers.v1')).some(entry => entry.name === 'Таймер напрямую' && entry.goalMinutes === 45)) throw new Error('Standalone duration did not save'); document.querySelector('#add-habit-entry').click(); document.querySelector('#habit-editor-type [data-entry-type="scale"]').click();`);
    await run(`(() => {
      const field = document.querySelector('#scale-editor');
      if (field.hidden || field.closest('.record-property-field') || !document.querySelector('#scale-level-list').getBoundingClientRect().width) throw new Error('State list must be visible outside tags');
      document.querySelector('#habit-name').value = 'Состояние напрямую'; document.querySelector('[data-level-name]').value = 'Спокойно';
    })()`);
    if (process.argv.includes('--screenshots')) {
      await win.webContents.capturePage();
      await new Promise(resolve => setTimeout(resolve, 120));
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/habit-editor-state.png'), (await win.webContents.capturePage()).toPNG());
    }
    await run(`document.querySelector('#habit-editor-form').requestSubmit(); if (!JSON.parse(localStorage.getItem('lets-todo.events.v1')).some(entry => entry.name === 'Состояние напрямую' && entry.levels[0].name === 'Спокойно')) throw new Error('Standalone state levels did not save');`);
    console.log('PASS: standalone state list and timer duration remain visible and save');
    await run(`localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([{ id: 'monday-task', title: 'План на понедельник', dueDate: '2026-12-21', inputParsed: true }]));
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([{ id: 'daily-habit', type: 'habit', name: 'Чтение', goal: 1 }, { id: 'weekday-habit', type: 'habit', name: 'Утренние страницы', goal: 1, scheduleHistory: [{ mode: 'days', days: [0,1,2,3,4], from: '2026-12-01' }] }]));
      localStorage.setItem('lets-todo.timers.v1', JSON.stringify([{ id: 'weekday-timer', type: 'timer', name: 'Будни', scheduleHistory: [{ mode: 'days', days: [0,1,2,3,4], from: '2026-12-01' }] }, { id: 'daily-timer', type: 'timer', name: 'Ежедневный' }]));
      localStorage.setItem('lets-todo.timer-sessions.v1', '[]');`);
    await load();
    console.log(await run(`(() => {
      const NativeDate = Date, start = new NativeDate(2026, 11, 19, 12).getTime(), startTick = performance.now();
      window.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [Date.now()])); } static now() { return start + performance.now() - startTick; } };
      const $ = selector => document.querySelector(selector);
      const assert = (ok, message) => { if (!ok) throw new Error(message); };
      const monday = '[data-upcoming-date="2026-12-21"]';
      $('#task-go-today').click();
      assert($(monday + ' [data-id="monday-task"]') && $(monday + ' [data-upcoming-timer][data-entry-id="weekday-timer"]'), 'Saturday lists the weekday timer with Monday tasks');
      assert(document.querySelectorAll('#task-list [data-entry-id="weekday-timer"]').length === 1 && !document.querySelector('[data-upcoming-date="2026-12-20"]'), 'One card with no empty Sunday section');
      const plannedHabit = monday + ' [data-upcoming-habit][data-entry-id="weekday-habit"]';
      assert($(plannedHabit) && !$('#today-habits-off'), 'Regular planned habit is under Monday, not Off plan');
      const edge = selector => $(selector).getBoundingClientRect().left;
      assert(Math.abs(edge(monday + ' .task-check') - edge(plannedHabit + ' .habit-entry-icon')) <= 1, 'Upcoming habit and task share the icon column');
      assert(getComputedStyle($(plannedHabit + ' .habit-name')).lineHeight === getComputedStyle($(monday + ' .task-title')).lineHeight, 'Upcoming titles use the day list typography');
      $(plannedHabit + ' [data-count-change]').click();
      assert(JSON.parse(localStorage.getItem('lets-todo.habit-history.v1'))['weekday-habit']['2026-12-19'] === 1 && $(plannedHabit), 'Early habit completion writes Saturday and stays planned for Monday');
      $(monday + ' [data-timer-toggle]').click();
      assert($('#today-habit-list [data-entry-id="weekday-timer"] [data-timer-toggle].is-running'), 'Play from Monday makes the active timer available today');
      assert(new Date(JSON.parse(localStorage.getItem('lets-todo.timer-sessions.v1')).at(-1).startedAt).getDay() === 6, 'Early play creates a Saturday session');
      window.finishUpcomingTimerTest = () => {
        $('#today-habit-list [data-entry-id="weekday-timer"] [data-timer-toggle]').click();
        assert($(monday + ' [data-upcoming-timer]'), 'Stopping preserves Monday plan');
        const skip = id => {
          $('#today-habit-list [data-entry-id="' + id + '"] [data-open-entry]').click();
          $('#habit-detail-menu-toggle').click(); $('[id="skip-habit-today"]').click();
          $('#habit-detail-page .record-back').click();
        };
        skip('daily-timer');
        assert(!$('#today-habit-list [data-entry-id="daily-timer"]') && $('[data-upcoming-date="2026-12-20"] [data-entry-id="daily-timer"]'), 'A skipped daily timer moves to tomorrow');
        $('[data-upcoming-date="2026-12-20"] [data-entry-id="daily-timer"] [data-open-entry]').click();
        $('#habit-detail-menu-toggle').click(); $('[id="resume-habit"]').click();
        $('#habit-detail-page .record-back').click();
        assert($('#today-habit-list [data-entry-id="daily-timer"]'), 'Undo restores skipped timer to today');
        skip('daily-habit'); assert(!$('#today-habit-list [data-entry-id="daily-habit"]'), 'Skipping a regular habit removes it from the active day list');
        const profileInset = getComputedStyle($('#profile-menu')).padding;
        assert(profileInset === '6px' && getComputedStyle($('#task-property-popover')).padding === profileInset && getComputedStyle($('#habit-property-popover')).padding === profileInset, 'Chip popover outer padding matches profile');
      };
      return 'PASS: Saturday shows weekday timer with Monday tasks; early start records today';
    })()`));
    await new Promise(resolve => setTimeout(resolve, 400));
    await run('window.finishUpcomingTimerTest()');
    console.log('PASS: upcoming plan survives stop, skip/undo and popover outer padding');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
