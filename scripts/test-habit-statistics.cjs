const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-habit-statistics-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, frame: false, width: 1180, height: 1000, webPreferences: { contextIsolation: true, offscreen: true, backgroundThrottling: false } });
  const run = async code => {
    const source = code.trimStart().startsWith('(')
      ? `(async () => { try { return await ${code}; } catch (error) { return { failure: error.stack }; } })()`
      : code;
    const result = await window.webContents.executeJavaScript(source, true);
    if (result?.failure) throw new Error(result.failure);
    return result;
  };
  const load = () => window.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  const errors = [];
  window.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
  try {
    await load();
    await run(`
      localStorage.clear();
      window.testKey = offset => { const date = new Date(); date.setDate(date.getDate() + offset); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); };
      const key = window.testKey;
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([
        { id: 'counted', type: 'habit', name: 'Пить воду каждый день', goal: 4, goalMode: 'count', color: '#3aa8ff', createdAt: key(-800) },
        { id: 'single', type: 'habit', name: 'Прогулка', goal: 1, color: '#35c78a' },
        { id: 'weekly', type: 'habit', name: 'Тренировка', goal: 2, goalMode: 'count', createdAt: key(-30), scheduleHistory: [{ from: key(-30), mode: 'weekly', target: 3 }] },
        { id: 'empty', type: 'habit', name: 'Новая привычка', goal: 1, color: '#a879ff' },
        { id: 'archived', type: 'habit', name: 'Архивная привычка', goal: 1, color: '#35c78a', archivedAt: Date.now() },
        { id: 'private', type: 'habit', name: 'Личная привычка', goal: 1, color: '#35c78a', private: true }
      ]));
      localStorage.setItem('lets-todo.events.v1', JSON.stringify([{ id: 'event', type: 'event', name: 'Событие', color: '#ff9f43', createdAt: key(-60) }, { id: 'empty-event', type: 'event', name: 'Новое событие', color: '#ff9f43' }, { id: 'private-event', type: 'event', name: 'Личное событие', color: '#ff9f43', private: true }]));
      localStorage.setItem('lets-todo.timers.v1', JSON.stringify([{ id: 'timer', type: 'timer', name: 'Таймер', color: '#35c78a', createdAt: key(-60) }, { id: 'empty-timer', type: 'timer', name: 'Новый таймер', color: '#35c78a' }, { id: 'private-timer', type: 'timer', name: 'Личный таймер', color: '#35c78a', private: true }]));
      localStorage.setItem('lets-todo.habit-history.v1', JSON.stringify({
        counted: { [key(-800)]: 4, [key(-400)]: 2, [key(-30)]: 4, [key(-29)]: 1, [key(-6)]: 4, [key(-1)]: 2, [key(0)]: 3, '2030-02-31': 90, invalid: 50, [key(-5)]: -1 },
        single: { [key(-3)]: 8, [key(0)]: 1 }, weekly: { [key(-1)]: 1 }, archived: { [key(-2)]: 1 }, private: { [key(0)]: 1 },
        event: { [key(-30)]: 11, [key(-29)]: 2, [key(-6)]: 5, [key(0)]: 3, invalid: 50, [key(-5)]: -2 }
      }));
      const stamp = (offset, time) => new Date(key(offset) + 'T' + time + ':00').getTime();
      localStorage.setItem('lets-todo.timer-sessions.v1', JSON.stringify([
        { id: 'cross-midnight', timerId: 'timer', startedAt: stamp(-2, '23:30'), endedAt: stamp(-1, '00:30') },
        { id: 'same-day', timerId: 'timer', startedAt: stamp(-1, '10:00'), endedAt: stamp(-1, '10:45') },
        { id: 'week-start', timerId: 'timer', startedAt: stamp(-6, '09:00'), endedAt: stamp(-6, '09:15') },
        { id: 'outside-month', timerId: 'timer', startedAt: stamp(-30, '09:00'), endedAt: stamp(-30, '09:20') },
        { id: 'other', timerId: 'other-timer', startedAt: stamp(-1, '00:00'), endedAt: stamp(-1, '23:00') },
        { id: 'invalid', timerId: 'timer', startedAt: 'bad', endedAt: stamp(-1, '09:00') },
        { id: 'reversed', timerId: 'timer', startedAt: stamp(-1, '10:00'), endedAt: stamp(-1, '09:00') }
      ]));
    `);
    await load();
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => { const node = $(selector); if (!node) throw new Error('Missing ' + selector); node.click(); };
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const total = () => Number($('#habit-stats-total').textContent);
      const bars = () => [...document.querySelectorAll('[data-chart-count]')];
      const chartTotal = () => bars().reduce((sum, bar) => sum + Number(bar.dataset.chartCount), 0);
      click('[data-entry-id="empty"] [data-count-change="1"]');
      assert($('#habit-detail-page').hidden, 'Completion button must not open detail');
      click('[data-entry-id="empty"] [data-count-change="-1"]');
      click('[data-entry-id="counted"] .habit-count');
      assert(!$('#habit-detail-page').hidden && !$('#habit-statistics').hidden, 'Card click opens statistics');
      assert(getComputedStyle($('[data-calendar="detail"]')).display === 'none', 'Habit calendar removed from view');
      assert($('#habit-detail-content').hidden && !$('#habit-detail-content').textContent, 'No separate progress panel or quantity');
      assert(!!$('.habit-detail-header #habit-detail-plus') && !!$('.habit-detail-header #habit-detail-minus'), 'Compact completion controls in header');
      assert($('.habit-detail-progress').textContent === '3/4', 'Numeric completion counter in header');
      assert(!$('#habit-statistics-overview').textContent.includes('4 в день'), 'Statistics do not duplicate the header goal');
      assert($('.habit-created-at').textContent.includes('Дата создания') && !$('.habit-created-at').textContent.includes('Не указана'), 'Creation date shown');
      assert(total() === 10 && $('#habit-stats-active-days').textContent === '4' && $('#habit-stats-goal-days').textContent === '1', 'Default summary uses the same 30 days as the chart');
      assert($('.habit-regularity-summary').textContent.includes('1 из 29 завершённых дней') && $('.habit-regularity-track').value === 3, 'Regularity counts completed days and excludes the open day');
      assert(document.querySelectorAll('[data-recent-date]').length === 30 && !$('.habit-activity-history').open, 'Recent days are shown and year history starts collapsed');
      assert(bars().length === 30 && chartTotal() === 10, '30-day chart includes zeros and exact boundary');
      click('[data-habit-period="week"]');
      assert(bars().length === 7 && chartTotal() === 9, '7-day boundary');
      assert(document.activeElement.dataset.habitPeriod === 'week', 'Period switch retains keyboard focus');
      assert(total() === 9, 'Changing the period also changes the summary');
      click('[data-habit-period="all"]');
      assert(total() === 20 && $('#habit-stats-active-days').textContent === '7' && $('#habit-stats-goal-days').textContent === '3', 'All-time summary ignores invalid dates and negative counts');
      assert(bars().length <= 30 && chartTotal() === 20, 'Long history aggregates without losing counts');
      assert($('#habit-statistics').textContent.includes('сумма за'), 'Aggregation explained');
      click('#habit-detail-plus');
      assert(total() === 21 && chartTotal() === 21 && $('#habit-stats-goal-days').textContent === '4', 'Completion updates totals, goals and chart');
      click('#habit-detail-minus');
      assert(total() === 20 && chartTotal() === 20, 'Undo updates statistics');
      click('[data-habit-period="month"]');
      window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: bars()[0].dataset.chartStart }));
      click('#habit-detail-plus');
      assert(total() === 11 && chartTotal() === 11, 'Historical completion updates corresponding chart day');
      click('#habit-detail-minus');
      window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: bars().at(-1).dataset.chartEnd }));
      click('#habit-detail-page .back-link');
      click('[data-entry-id="single"] [data-open-entry]');
      assert(total() === 2, 'Legacy single counts capped consistently with daily progress');
      assert($('.habit-created-at').textContent.includes('Не указана'), 'Missing creation date has honest fallback');
      click('#habit-detail-minus');
      assert(total() === 1 && $('#habit-stats-goal-days').textContent === '1', 'Single habit undo updates statistics');
      click('#habit-detail-page .back-link');
      click('[data-entry-id="weekly"] [data-open-entry]');
      assert($('.habit-regularity-summary').textContent.includes('завершённых недель') && $('#habit-statistics-overview').textContent.includes('Текущая неделя'), 'Weekly targets use weeks');
      assert($('.habit-chart-column[data-chart-count="1"] .habit-chart-bar').style.height === '50%', 'Partial days are drawn relative to the daily target');
      click('#habit-detail-page .back-link');
      click('[data-entry-id="empty"] [data-open-entry]');
      assert(total() === 0 && !!$('.habit-chart-empty'), 'Empty history guidance');
      click('[data-habit-period="all"]');
      assert(bars().length === 1 && bars()[0].style.height !== 'NaN%', 'Empty all-time chart remains valid');
      click('#habit-detail-page .back-link');
      for (const id of ['event', 'timer']) {
        click('[data-entry-id="' + id + '"] [data-open-entry]');
        assert(!$('#habit-statistics').hidden && $('#habit-statistics').dataset.entryType === id, 'Statistics available for ' + id);
        assert($('[data-calendar="detail"]').hidden && !$('#habit-detail-completion').hidden, 'Unified header controls and no calendar for ' + id);
        assert(!$('#habit-stats-goal-days') && !$('.habit-chart-empty'), 'Type-specific metrics replace habit metrics for ' + id);
        click('#habit-detail-page .back-link');
      }
      assert(!$('[data-entry-id="private"]'), 'Private habits remain hidden');
      click('#open-profile'); click('[data-profile-page="archive"]');
      click('#archive-list [data-entry-id="archived"] [data-open-entry]');
      assert(total() === 1 && $('#habit-statistics-overview').textContent.includes('В архиве'), 'Archived history visible');
      assert($('#habit-detail-completion button').disabled, 'Archived habit remains read-only');
      click('#habit-detail-page .back-link');
      click('#workspace-dialog-close');
      click('[data-entry-id="counted"] [data-open-entry]');
      click('[data-habit-period="month"]');
      return 'PASS: metadata, totals, partial and single goals, periods, sparse history, undo, historical edits, empty, archive and entry isolation';
    })()`));
    console.log(await run(`(async () => {
      const $ = selector => document.querySelector(selector);
      const click = selector => { const node = $(selector); if (!node) throw new Error('Missing ' + selector); node.click(); };
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const total = () => $('#habit-stats-total').textContent;
      const bars = () => [...document.querySelectorAll('[data-chart-count]')];
      const chartTotal = () => bars().reduce((sum, bar) => sum + Number(bar.dataset.chartCount), 0);
      const open = id => { if (!$('#habit-detail-page').hidden) click('#habit-detail-page .back-link'); click('[data-entry-id="' + id + '"] [data-open-entry]'); };
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      open('event');
      click('[data-habit-period="all"]');
      assert(total() === '21' && $('#event-stats-max-day').textContent === '11' && $('#habit-stats-active-days').textContent === '4', 'Event totals are uncapped and isolated');
      click('[data-habit-period="month"]');
      assert(total() === '10' && chartTotal() === 10 && bars().length === 30, 'Event 30-day boundary');
      click('[data-habit-period="week"]'); assert(chartTotal() === 8, 'Event 7-day boundary');
      click('[data-habit-period="all"]'); assert(chartTotal() === 21, 'Event all-time history');
      click('#habit-detail-plus'); assert(total() === '22' && chartTotal() === 22, 'Header increments event and chart');
      click('#habit-detail-minus'); assert(total() === '21' && chartTotal() === 21, 'Header undoes event');
      click('#habit-detail-menu-toggle'); click('#edit-habit-entry');
      assert($('#habit-editor-modal .habit-type-badge').textContent === 'Событие' && $('#habit-goal').disabled, 'Event editing keeps its type and hides goal');
      click('[data-editor-close]');
      open('timer');
      click('[data-habit-period="all"]');
      assert(total() === '02:20:00' && $('#timer-stats-sessions').textContent === '4' && $('#habit-stats-active-days').textContent === '4', 'Timer totals, valid sessions and active days');
      click('[data-timer-view="period"]');
      click('[data-habit-period="month"]');
      assert(total() === '02:00:00' && chartTotal() === 120 * 60000 && $('#timer-stats-sessions').textContent === '3', 'Timer 30-day boundary includes each session once');
      assert(bars().filter(bar => Number(bar.dataset.chartCount) > 0).length === 3, 'Cross-midnight session split into both days');
      assert(bars().some(bar => Number(bar.dataset.chartCount) === 75 * 60000), 'Same-day sessions accumulate');
      click('[data-habit-period="week"]'); assert(chartTotal() === 120 * 60000, 'Timer 7-day boundary');
      click('[data-habit-period="all"]'); assert(chartTotal() === 140 * 60000, 'Timer all-time chart preserves duration');
      assert(!!$('.habit-detail-header #habit-detail-timer-toggle'), 'Timer control in common header');
      const timerButton = $('#habit-detail-timer-toggle');
      const cardButton = $('[data-entry-id="timer"] .timer-control');
      click('#habit-detail-timer-toggle');
      assert(timerButton.classList.contains('is-running') && $('#timer-stats-sessions').textContent === '5', 'Active session included immediately');
      click('[data-habit-period="week"]'); const firstDay = bars()[0].dataset.chartStart; bars()[0].focus();
      await wait(2200);
      assert($('#habit-detail-timer-toggle') === timerButton && $('[data-entry-id="timer"] .timer-control') === cardButton, 'Timer animation controls stay mounted');
      assert(document.activeElement.dataset.chartStart === firstDay, 'Live timer preserves chart keyboard focus');
      assert(chartTotal() > 120 * 60000 && total() !== '02:20:00', 'Active time and chart update live');
      click('#habit-detail-timer-toggle');
      assert(!timerButton.classList.contains('is-running') && $('#timer-stats-sessions').textContent === '4', 'Stop retains the session in the selected period');
      const stoppedTotal = total(); await wait(400); assert(total() === stoppedTotal, 'Stopped time remains stable');
      click('#habit-detail-menu-toggle'); click('#edit-habit-entry'); assert($('#habit-goal').disabled && $('#habit-editor-modal .habit-type-badge').textContent === 'Таймер', 'Timer editing keeps its type'); click('[data-editor-close]');
      for (const id of ['empty-event', 'empty-timer']) {
        open(id);
        if (id === 'empty-timer') click('[data-timer-view="period"]');
        assert(!!$('.habit-chart-empty') && chartTotal() === 0, 'Empty state for ' + id);
        assert(total() === (id === 'empty-timer' ? '00:00:00' : '0'), 'Empty metric for ' + id);
        assert(!$('#habit-statistics').textContent.includes('NaN'), 'Finite empty statistics');
      }
      for (const id of ['event', 'timer']) {
        open(id);
        if (id === 'timer') { click('#habit-detail-timer-toggle'); await wait(400); }
        const before = total();
        click('#habit-detail-menu-toggle'); click('#archive-habit-entry');
        assert($('#workspace-dialog').open && !!$('#archive-list [data-entry-id="' + id + '"]'), 'Shared archive for ' + id);
        if (id === 'timer') assert(JSON.parse(localStorage.getItem('lets-todo.timer-sessions.v1')).filter(session => session.timerId === id).every(session => session.endedAt != null), 'Archiving stops active timer');
        click('#archive-list [data-entry-id="' + id + '"] [data-open-entry]');
        const overview = id === 'timer' ? $('#habit-statistics-overview') : $('#habit-statistics');
        assert(overview.textContent.includes('В архиве') && (id === 'timer' ? $('#habit-detail-timer-toggle').disabled : $('#habit-detail-plus').disabled), 'Archived statistics and read-only action for ' + id);
        if (id === 'event') assert(total() === before, 'Archived event retains history');
        click('#habit-detail-menu-toggle'); click('#archive-habit-entry');
        assert(!!$('[data-entry-id="' + id + '"]'), 'Restore returns card for ' + id);
      }
      assert(!$('[data-entry-id="private-event"]') && !$('[data-entry-id="private-timer"]'), 'Private event and timer cards stay hidden');
      open('counted'); click('[data-habit-period="month"]');
      return 'PASS: unified event and timer statistics, exact period boundaries, midnight split, active session updates, stable controls, edit and archive/restore';
    })()`));
    console.log(await run(`(async () => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const tick = () => new Promise(resolve => setTimeout(resolve, 50));
      const menu = $('#habit-detail-menu'); const toggle = $('#habit-detail-menu-toggle');
      assert(!$('#habit-detail-footer'), 'No footer actions');
      assert(!!menu.querySelector('#edit-habit-entry') && !!menu.querySelector('#archive-habit-entry') && !!menu.querySelector('#delete-habit-entry'), 'All entry actions belong to the overflow menu');
      assert(!menu.matches(':popover-open') && !$('#delete-habit-entry').getClientRects().length, 'Dangerous actions hidden initially');
      toggle.click(); await tick();
      assert(menu.matches(':popover-open') && toggle.getAttribute('aria-expanded') === 'true', 'Overflow menu opens');
      assert(document.activeElement.id === 'edit-habit-entry', 'Menu keyboard focus');
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      assert(document.activeElement === menu.querySelectorAll('[role="menuitem"]')[1], 'Menu arrow navigation');
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assert(!menu.matches(':popover-open') && document.activeElement === toggle, 'Escape closes menu and restores focus');
      toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })); await tick();
      assert(document.activeElement.id === 'delete-habit-entry', 'ArrowUp opens menu on last action');
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      const history = localStorage.getItem('lets-todo.habit-history.v1');
      const deletion = $('#record-delete-dialog');
      toggle.click(); $('#delete-habit-entry').click();
      assert(deletion.open && !menu.matches(':popover-open'), 'Habit deletion opens the shared confirmation');
      assert($('#record-delete-description').textContent.includes('вся её история') && document.activeElement?.value === 'cancel', 'History warning is shown with Cancel in focus');
      assert(getComputedStyle(deletion, '::backdrop').backdropFilter.includes('blur'), 'Habit deletion blurs the background');
      assert(window.letsTodoNavigation.back() && !deletion.open && !$('#habit-detail-page').hidden && document.activeElement === toggle, 'Android Back cancels deletion and restores focus');
      assert(localStorage.getItem('lets-todo.habit-history.v1') === history, 'Cancelled deletion preserves history');
      toggle.click(); $('#edit-habit-entry').click(); await tick();
      const modal = $('#habit-editor-modal');
      const backdrop = getComputedStyle(modal).backgroundColor.match(/[\\d.]+/g).map(Number);
      assert(backdrop.length === 3 || (backdrop.length === 4 && backdrop[3] >= .5), 'Editor has an opaque fullscreen surface');
      assert(modal.querySelector('.habit-type-badge').textContent === 'Привычка', 'Editor displays the saved type');
      assert($('#habit-name').value === 'Пить воду каждый день' && $('#habit-goal').value === '4', 'Editable name and goal restored');
      const last = modal.querySelector('[type="submit"]'); last.focus();
      last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      assert(document.activeElement === modal.querySelector('[data-editor-close]'), 'Focus stays in editor');
      $('#habit-name').value = 'Вода'; $('#habit-goal').value = '5';
      modal.querySelector('.habit-icon-edit').click(); $('[data-habit-color="#35c78a"]').click();
      $('#habit-editor-form').requestSubmit();
      const saved = JSON.parse(localStorage.getItem('lets-todo.habits.v1')).find(entry => entry.id === 'counted');
      assert(saved.name === 'Вода' && saved.goal === 5 && saved.color === '#35c78a' && saved.type === 'habit', 'Save editable properties without changing type');
      assert(localStorage.getItem('lets-todo.habit-history.v1') === history, 'Editing preserves original history');
      assert(!modal.classList.contains('is-open') && document.activeElement === toggle, 'Save closes editor and restores focus');
      toggle.click(); $('#edit-habit-entry').click(); $('#habit-name').value = 'Пить воду каждый день'; $('#habit-goal').value = '4';
      modal.querySelector('.habit-icon-edit').click(); $('[data-habit-color="#3aa8ff"]').click(); $('#habit-editor-form').requestSubmit();
      toggle.click(); $('#edit-habit-entry').click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assert(!modal.classList.contains('is-open'), 'Escape closes editor');
      $('#habit-detail-page .back-link').click();
      document.querySelector('[data-entry-id="empty"] [data-open-entry]').click();
      $('#habit-detail-plus').click();
      assert(JSON.parse(localStorage.getItem('lets-todo.habit-history.v1')).empty, 'The fixture has a completion to delete');
      toggle.click(); $('#delete-habit-entry').click();
      deletion.querySelector('[value="delete"]').click();
      assert($('#habit-detail-page').hidden && !document.querySelector('[data-entry-id="empty"]'), 'Confirmed menu deletion removes entry and returns to list');
      assert(!JSON.parse(localStorage.getItem('lets-todo.habit-history.v1')).empty, 'Confirmed deletion removes the habit history');
      document.querySelector('[data-entry-id="counted"] [data-open-entry]').click();
      return 'PASS: header menu, keyboard navigation, delete confirmation, fullscreen editing and preserving history';
    })()`));
    window.webContents.debugger.attach();
    for (const [width, height] of [[1920, 1080], [1366, 768], [1180, 820], [900, 700], [768, 1024], [680, 900], [390, 844], [320, 640]]) {
      window.setContentSize(width, height);
      await window.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await window.webContents.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: width <= 390 });
      await run(`document.documentElement.classList.toggle('platform-android', ${width <= 390}); document.documentElement.dataset.theme = '${[1366, 320].includes(width) ? 'light' : 'dark'}'`);
      await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      console.log(await run(`(() => {
        const root = document.querySelector('#habit-statistics');
        const calendar = root.querySelector('.habit-recent').getBoundingClientRect();
        const chart = root.querySelector('.habit-progress-chart').getBoundingClientRect();
        if (innerWidth !== ${width} || innerHeight !== ${height}) throw new Error('Unexpected viewport ' + innerWidth + '×' + innerHeight);
        const content = root.getBoundingClientRect();
        const recordWidth = parseFloat(getComputedStyle(document.body).getPropertyValue('--record-width'));
        if (content.width > recordWidth + 1) throw new Error('Habit statistics exceed the record width at ${width}px');
        if (chart.top < calendar.bottom) throw new Error('Chart must follow the calendar at ${width}px');
        for (const bounds of [calendar, chart]) {
          if (Math.abs(bounds.left - content.left) > 1 || Math.abs(bounds.right - content.right) > 1) throw new Error('Statistics block does not fill the content width at ${width}px');
        }
        if (root.scrollWidth > root.clientWidth + 1 || document.querySelector('.app-shell').scrollWidth > ${width}) throw new Error('Statistics overflow at ${width}px');
        const header = document.querySelector('.habit-detail-header');
        if (header.scrollWidth > header.clientWidth + 1) throw new Error('Header overflow at ${width}px');
        const back = header.querySelector('.record-back').getBoundingClientRect();
        const actions = document.querySelector('#habit-detail-header-actions').getBoundingClientRect();
        if (actions.left < back.right || Math.abs((actions.top + actions.bottom) - (back.top + back.bottom)) > 2) throw new Error('Actions must align to the right of Back at ${width}px');
        if (document.querySelector('#habit-detail-completion').offsetHeight > 38) throw new Error('Completion control is not compact at ${width}px');
        const statistics = document.querySelector('#habit-statistics');
        const created = statistics.lastElementChild;
        if (statistics.textContent.includes('Активна') || [...document.querySelectorAll('#habit-statistics-overview dt')].some(label => label.textContent === 'Дневная цель')) throw new Error('Statistics omit the duplicate goal and active status');
        if (!created.matches('.habit-created-at') || !created.textContent.includes('Дата создания') || !created.querySelector('.icon') || !document.querySelector('#habit-detail-kind .icon')) throw new Error('Creation date appears last with a calendar icon');
        for (const selector of ['.habit-chart-column:first-child', '.habit-chart-column:last-child']) {
          const bar = root.querySelector(selector); bar.focus();
          const tooltip = bar.querySelector('.habit-chart-tooltip').getBoundingClientRect();
          if (tooltip.left < 0 || tooltip.right > ${width}) throw new Error('Tooltip overflow at ${width}px');
        }
        document.querySelector('[data-habit-period="month"]').focus();
        return 'PASS: statistics and keyboard tooltips fit at ${width}px';
      })()`));
      if (process.argv.includes('--screenshots') && [1920, 390].includes(width)) {
        await run('document.querySelector("[data-dismiss-undo]")?.click(); document.querySelector("#habit-detail-page").scrollTop = 0; document.activeElement.blur(); new Promise(resolve => setTimeout(resolve, 150))');
        const output = path.join(__dirname, '..', 'test-artifacts');
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(path.join(output, `habit-progress-${width}.png`), (await window.webContents.capturePage()).toPNG());
      }
      await run('document.querySelector(".app-shell").scrollTop = 0; document.querySelector("#habit-detail-menu-toggle").click(); new Promise(resolve => setTimeout(resolve, 50))');
      console.log(await run(`(() => {
        const bounds = document.querySelector('#habit-detail-menu').getBoundingClientRect();
        if (bounds.left < 0 || bounds.right > ${width} || bounds.top < 0 || bounds.bottom > innerHeight) throw new Error('Overflow menu does not fit at ${width}px');
        return 'PASS: header overflow menu fits at ${width}px';
      })()`));
      if (process.argv.includes('--screenshots') && [1180, 390].includes(width)) {
        await run('new Promise(resolve => setTimeout(resolve, 200))');
        const output = path.join(__dirname, '..', 'test-artifacts'); fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(path.join(output, `habit-statistics-${width}.png`), (await window.webContents.capturePage()).toPNG());
      }
      await run('document.querySelector("#delete-habit-entry").click()');
      const dialogCentered = await run(`(() => {
        const dialog = document.querySelector('#record-delete-dialog');
        const bounds = dialog.getBoundingClientRect();
        const top = parseFloat(getComputedStyle(document.body).getPropertyValue('--record-top'));
        return dialog.open && Math.abs(bounds.left + bounds.width / 2 - innerWidth / 2) < 1 && Math.abs(bounds.top + bounds.height / 2 - (innerHeight + top) / 2) < 1;
      })()`);
      if (!dialogCentered) throw new Error(`Habit confirmation is not centered at ${width}px`);
      if (process.argv.includes('--screenshots') && [1180, 390].includes(width)) {
        await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        await window.webContents.capturePage();
        fs.writeFileSync(path.join(__dirname, '..', 'test-artifacts', `habit-delete-${width}.png`), (await window.webContents.capturePage()).toPNG());
      }
      await run('document.querySelector("#record-delete-dialog [value=cancel]").click()');
      await run('document.querySelector("#habit-detail-menu-toggle").click(); document.querySelector("#edit-habit-entry").click(); new Promise(resolve => setTimeout(resolve, 200))');
      console.log(await run(`(() => {
        const sheet = document.querySelector('#habit-editor-form');
        if (sheet.scrollWidth > sheet.clientWidth) throw new Error('Edit form overflows at ${width}px');
        return 'PASS: habit edit form fits at ${width}px';
      })()`));
      if (process.argv.includes('--screenshots') && [1180, 390].includes(width)) {
        fs.writeFileSync(path.join(__dirname, '..', 'test-artifacts', `habit-edit-${width}.png`), (await window.webContents.capturePage()).toPNG());
      }
      await run('document.querySelector("[data-editor-close]").click()');
      for (const id of ['event', 'timer']) {
        console.log(await run(`(() => {
          document.querySelector('#habit-detail-page .back-link').click();
          document.querySelector('[data-entry-id="${id}"] [data-open-entry]').click();
          if ('${id}' === 'timer') document.querySelector('[data-timer-view="period"]').click();
          document.querySelector('[data-habit-period="month"]').click();
          const root = document.querySelector('#habit-statistics');
          const header = document.querySelector('.habit-detail-header');
          const metric = document.querySelector('#habit-stats-total');
          if (root.scrollWidth > root.clientWidth + 1 || header.scrollWidth > header.clientWidth + 1 || metric.scrollWidth > metric.clientWidth + 1) throw new Error('${id} statistics overflow at ${width}px');
          document.querySelector('.app-shell').scrollTop = 0;
          return 'PASS: ${id} statistics and header fit at ${width}px';
        })()`));
        if (process.argv.includes('--screenshots') && [1180, 390].includes(width)) {
          await run('new Promise(resolve => setTimeout(resolve, 150))');
          fs.writeFileSync(path.join(__dirname, '..', 'test-artifacts', `${id}-statistics-${width}.png`), (await window.webContents.capturePage()).toPNG());
        }
      }
      await run('document.querySelector("#habit-detail-page .back-link").click(); document.querySelector(\'[data-entry-id="counted"] [data-open-entry]\').click()');
    }
    const savedStatistics = await run(`(() => {
      const result = {};
      for (const id of ['event', 'timer']) {
        document.querySelector('#habit-detail-page .back-link').click();
        document.querySelector('[data-entry-id="' + id + '"] [data-open-entry]').click();
        result[id] = document.querySelector('#habit-stats-total').textContent;
      }
      return result;
    })()`);
    await load();
    console.log(await run(`(() => {
      document.querySelector('[data-entry-id="counted"] [data-open-entry]').click();
      document.querySelector('[data-habit-period="all"]').click();
      if (document.querySelector('#habit-stats-total').textContent !== '20') throw new Error('Statistics changed after reload');
      return 'PASS: statistics survive reload';
    })()`));
    console.log(await run(`(() => {
      const expected = ${JSON.stringify(savedStatistics)};
      for (const id of ['event', 'timer']) {
        document.querySelector('#habit-detail-page .back-link').click();
        document.querySelector('[data-entry-id="' + id + '"] [data-open-entry]').click();
        document.querySelector('[data-habit-period="month"]').click();
        if (document.querySelector('#habit-stats-total').textContent !== expected[id]) throw new Error(id + ' statistics changed after reload');
      }
      return 'PASS: event and timer statistics survive reload';
    })()`));
    console.log(await run(`(() => {
      const history = localStorage.getItem('lets-todo.habit-history.v1');
      const sessions = localStorage.getItem('lets-todo.timer-sessions.v1');
      for (const id of ['empty-event', 'empty-timer']) {
        document.querySelector('#habit-detail-page .back-link').click();
        document.querySelector('[data-entry-id="' + id + '"] [data-open-entry]').click();
        document.querySelector('#habit-detail-menu-toggle').click(); document.querySelector('#archive-habit-entry').click();
        document.querySelector('#workspace-dialog-close').click();
      }
      const entries = window.letsTodoHabitArchive.entries();
      if (!entries.some(entry => entry.id === 'empty-event') || !entries.some(entry => entry.id === 'empty-timer')) throw new Error('Mixed archive missing new types');
      window.letsTodoHabitArchive.clear();
      if (window.letsTodoHabitArchive.entries().length) throw new Error('Mixed archive did not clear');
      if (localStorage.getItem('lets-todo.habit-history.v1') !== history || localStorage.getItem('lets-todo.timer-sessions.v1') !== sessions) throw new Error('Clearing archive changed original statistics data');
      return 'PASS: clearing mixed archive preserves counts and timer sessions';
    })()`));
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
}).catch(error => { console.error(error); app.exit(1); });
