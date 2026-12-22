// Run with: node scripts/upcoming-tasks-ui.test.cjs
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-upcoming-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 1000, webPreferences: { partition: `upcoming-${Date.now()}`, offscreen: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon|ERR_/i.test(event.message)) errors.push(event.message); });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (error) { return { uiTestError: error.stack || String(error) }; } })()`, true);
    if (result?.uiTestError) throw new Error(result.uiTestError);
    return result;
  };
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    await run(`(() => {
      const NativeDate = Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [2026, 11, 28, 12])); }
        static now() { return new NativeDate(2026, 11, 28, 12).getTime(); }
      };
      window.dayKey = offset => { const date = new Date(); date.setDate(date.getDate() + offset); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); };
      const task = (id, offset, dueTime, extra = {}) => ({ id, title: id, dueDate: offset === null ? null : dayKey(offset), dueTime, inputParsed: true, tags: [], subtasks: [], ...extra });
      const fixture = [
        task('Сегодняшняя задача', 0, '10:00'), task('Просроченная задача', -1, null), task('Без срока', null, null),
        task('Позвонить клиенту', 1, '18:00', { tags: ['работа'] }),
        task('Подготовить отчёт', 1, '09:00', { priority: 'urgent', tags: ['работа'], subtasks: [{ id: 'step', title: 'Проверить данные', completed: false }] }),
        task('Прочитать статью', 1, null), task('Обсудить дизайн', 2, '12:00', { priority: 'important', tags: ['дизайн'] }),
        task('Купить билеты', 3, '11:00'), task('Еженедельный обзор', 5, '10:00', { recurrence: { type: 'weekly', weekdays: [6], label: 'Каждую неделю' } }),
        task('Проверить план', 7, '08:00', { priority: 'urgent' }), task('За пределами недели', 8, '08:00'),
        task('Завершённая будущая', 1, '07:00', { completed: true, completedAt: Date.now() - 86400000 * 2 }),
        task('Очищенная', 1, '06:00', { archiveClearedAt: Date.now() }),
        ...Array.from({ length: 12 }, (_, index) => task('Запись на один день ' + (index + 1), 10, String(index + 8).padStart(2, '0') + ':00')),
        ...Array.from({ length: 12 }, (_, index) => task('Дальний план ' + (index + 1), 30 + index * 15, '12:00')),
      ];
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(fixture));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(fixture) }));
      document.getElementById('task-go-today').click();
    })()`);
    console.log(await run(`(async () => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const click = selector => { const element = $(selector); assert(element, 'Missing ' + selector); element.click(); };
      const rows = () => [...document.querySelectorAll('.upcoming-tasks .task')].map(row => row.dataset.id);
      const waitFor = async predicate => {
        const started = performance.now();
        while (!predicate()) { if (performance.now() - started > 3000) throw new Error('Timed out waiting for scroll loading'); await new Promise(resolve => setTimeout(resolve, 25)); }
      };
      const scrollForMore = async () => {
        const previousCount = rows().length;
        $('[data-upcoming-more]').scrollIntoView({ block: 'end' });
        await waitFor(() => rows().length > previousCount);
      };
      assert(rows().join('|') === 'Подготовить отчёт|Позвонить клиенту|Прочитать статью|Обсудить дизайн|Купить билеты', 'Five nearest tasks sorted by date then time, untimed last');
      assert(!$('#upcoming-tasks-heading') && $('.upcoming-tasks').getAttribute('aria-label') === 'Предстоящие задачи', 'Upcoming section has an accessible label without a visible heading');
      assert($('#upcoming-tasks-more').textContent.includes('Показать ещё · 27'), 'Remaining count includes all future tasks');
      assert($('.upcoming-day-label').textContent === 'Завтра · Вторник, 29 Декабря', 'Tomorrow group uses the relative label, weekday and date');
      assert(!$('.upcoming-tasks').textContent.includes('Завершённая будущая') && !$('.upcoming-tasks').textContent.includes('Очищенная'), 'Completed and cleared tasks excluded');
      assert(!$('.upcoming-tasks .due-badge--date'), 'Upcoming tasks use the group heading for the date');
      assert($('#task-list .due-badge--date.overdue'), 'Overdue tasks retain a separate date label');
      assert($('.section-label--overdue').compareDocumentPosition($('.upcoming-tasks')) & Node.DOCUMENT_POSITION_FOLLOWING, 'Upcoming follows current and overdue tasks');
      const firstRow = $('.upcoming-tasks .task');
      firstRow.focus({ preventScroll: true });
      await scrollForMore();
      assert(rows().length === 15, 'Scrolling appends ten more tasks');
      assert($('.upcoming-tasks .task') === firstRow && document.activeElement === firstRow, 'Loading preserves existing DOM rows and keyboard focus');
      assert(rows().includes('За пределами недели'), 'Tasks beyond seven days are reachable');
      assert($('.upcoming-day[data-upcoming-date="2027-01-04"]').textContent.includes('Января'), 'Day labels across month and year boundary');
      assert(!$('#task-detail-modal').classList.contains('is-open'), 'Loading avoids task modal');
      await scrollForMore();
      assert(rows().length === 25, 'Further scrolling loads another page');
      assert(document.querySelectorAll('.upcoming-day[data-upcoming-date="' + dayKey(10) + '"]').length === 1 && $('.upcoming-day[data-upcoming-date="' + dayKey(10) + '"]').querySelectorAll('.task').length === 12, 'A day split across pages retains one heading and all its tasks');
      await scrollForMore();
      assert(rows().length === 32 && !$('#upcoming-tasks-more'), 'Loading stops cleanly after last task');
      assert(new Set(rows()).size === rows().length && rows().at(-1) === 'Дальний план 12', 'No duplicates; distant future tasks remain sorted');
      document.querySelector('.app-shell').scrollTop = 0;
      click('[data-task-date="' + dayKey(1) + '"]');
      assert(!$('.upcoming-tasks'), 'Upcoming hidden on another selected day');
      assert(document.querySelectorAll('#task-list .task').length === 3, 'Selected date only shows that day');
      assert($('.section-label--today > span').textContent === 'Вторник, 29 Декабря', 'Selecting tomorrow uses the same weekday and date without a relative label');
      click('#task-go-today'); assert(rows().length === 5, 'Returning to today resets preview');
      const choosePriority = value => {
        if (!$('#task-filter-panel').matches(':popover-open')) click('#task-filter-button');
        click('#task-filter-priority-trigger');
        click('#task-property-popover [data-choice-value="' + value + '"]');
      };
      choosePriority('urgent');
      assert(rows().join('|') === 'Подготовить отчёт|Проверить план' && !$('#upcoming-tasks-more'), 'Priority filter applies before pagination');
      assert($('#task-filter-summary').textContent.startsWith('Показано 2 из'), 'Filter count includes visible upcoming tasks');
      choosePriority('');
      click('[data-filter-tag="работа"]');
      assert($('[data-filter-tag="работа"]').matches('[aria-pressed="true"]') &&
        !$('[data-filter-tag="работа"] .icon--check'), 'Selected tags use color without checkmarks');
      assert(rows().join('|') === 'Подготовить отчёт|Позвонить клиенту', 'Tag filter applies to upcoming');
      click('[data-filter-tag="работа"]');
      click('[data-filter-tag="дизайн"]'); choosePriority('urgent');
      assert(!$('.upcoming-tasks'), 'Empty upcoming section is omitted');
      click('[data-filter-action="clear"]');
      click('[data-upcoming-more]'); assert(rows().length === 15, 'Keyboard-accessible more button also loads a page');
      click('[data-task-date="' + dayKey(1) + '"]'); click('#task-go-today');
      assert(rows().length === 5, 'Navigating away resets pagination');
      return 'PASS: automatic scroll loading, distant future, paging, stable rows and focus, day boundaries, filters and navigation';
    })()`));
    fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true });
    for (const width of [1100, 390]) {
      win.setSize(width, 1000);
      await new Promise(resolve => setTimeout(resolve, 200));
      await run(`document.querySelector('.upcoming-tasks').scrollIntoView({ block: 'start' })`);
      await new Promise(resolve => setTimeout(resolve, 200));
      await run(`(() => { const section = document.querySelector('.upcoming-tasks'); if (section.getBoundingClientRect().right > innerWidth || section.scrollWidth > section.clientWidth) throw new Error('Upcoming section overflows viewport'); })()`);
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/upcoming-tasks-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
    }
    await run(`(async () => {
      while (document.querySelector('[data-upcoming-more]')) {
        document.querySelector('[data-upcoming-more]').scrollIntoView({ block: 'end' });
        const previousCount = document.querySelectorAll('.upcoming-tasks .task').length;
        const started = performance.now();
        while (document.querySelectorAll('.upcoming-tasks .task').length === previousCount) {
          if (performance.now() - started > 3000) throw new Error('Timed out loading remaining tasks');
          await new Promise(resolve => setTimeout(resolve, 25));
        }
      }
    })()`);
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const click = selector => { const element = $(selector); assert(element, 'Missing ' + selector); element.click(); };
      const row = id => '#task-list [data-id="' + id + '"]';
      const stored = id => JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.id === id);
      const openDate = id => {
        $(row(id)).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        [...document.querySelectorAll('#task-property-popover [role="menuitem"]')].find(item => item.textContent === 'Изменить дату…').click();
      };
      const time = $(row('Позвонить клиенту') + ' .due-badge--time');
      assert(time.matches('span'), 'Upcoming task time is a passive label');
      time.click();
      assert(!$('#task-detail-modal').classList.contains('is-open') && !$('#task-property-popover').matches(':popover-open'), 'Clicking upcoming task time does not open an editor');
      click(row('Позвонить клиенту') + ' .task-title'); click('#task-detail-schedule-toggle');
      const input = $('#task-detail-time'); input.value = '08:00'; input.dispatchEvent(new Event('change', { bubbles: true }));
      assert($('.upcoming-tasks .task').dataset.id === 'Позвонить клиенту' && stored('Позвонить клиенту').dueTime === '08:00', 'Editing time in the card reorders upcoming');
      click('#task-detail-close');
      click(row('Подготовить отчёт') + ' .subtask-check'); assert(stored('Подготовить отчёт').subtasks[0].completed, 'Upcoming subtasks remain interactive');
      openDate('Подготовить отчёт'); click('#task-property-popover [data-date-today]');
      assert(!$('.upcoming-tasks [data-id="Подготовить отчёт"]') && $(row('Подготовить отчёт')), 'Moving date to today moves row to current section');
      openDate('Обсудить дизайн'); click('#task-property-popover [data-property-clear]');
      assert(stored('Обсудить дизайн').dueDate === null && !$('.upcoming-tasks [data-id="Обсудить дизайн"]') && $(row('Обсудить дизайн')), 'Removing future date moves task to undated current section');
      openDate('Проверить план'); click('#task-property-popover [data-date-value="' + dayKey(8) + '"]');
      assert($('.upcoming-day[data-upcoming-date="' + dayKey(8) + '"] [data-id="Проверить план"]') && stored('Проверить план').dueDate === dayKey(8), 'Moving beyond a week keeps the task in its future date group');
      click(row('Купить билеты') + ' .task-title'); assert($('#task-detail-modal').classList.contains('is-open'), 'Upcoming task body opens full editor'); click('#task-detail-close');
      click(row('Купить билеты') + ' .task-check'); assert(stored('Купить билеты').completed && $(row('Купить билеты') + ' .task-check').checked, 'Upcoming task completion stays in place until app focus');
      const tasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')); tasks.find(task => task.id === 'Купить билеты').completedAt = Date.now() - 6000;
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(tasks));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(tasks) }));
      assert($('.upcoming-tasks [data-id="Купить билеты"]') && $('#archive-list [data-id="Купить билеты"]'), 'Completed future task stays visible without a completion timeout and is available in archive');
      window.dispatchEvent(new Event('focus'));
      assert($('.upcoming-tasks [data-id="Купить билеты"]') && $('#archive-list [data-id="Купить билеты"]'), 'App focus preserves completion in its visible day group and archive');
      tasks.forEach(task => { if (task.dueDate > dayKey(0)) { task.completed = true; task.completedAt = Date.now() - 86400000; } });
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(tasks));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(tasks) }));
      window.dispatchEvent(new Event('focus'));
      assert(!$('.upcoming-tasks'), 'No empty heading after last future task completes');
      return 'PASS: inline edits, regrouping, date removal, subtasks, task detail, completion and empty state';
    })()`));
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); if (errors.length) console.error(errors.join('\n')); app.exit(1); }
});
