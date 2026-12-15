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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-archive-tests-')));
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 1180, height: 900, webPreferences: { partition: 'archive-tests', contextIsolation: true, offscreen: true, backgroundThrottling: false } });
  const run = code => window.webContents.executeJavaScript(code, true);
  const load = async () => {
    await window.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    await window.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; }');
  };
  const errors = [];
  window.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
  try {
    await load();
    await run(`
      localStorage.clear();
      const key = offset => { const date = new Date(); date.setDate(date.getDate() + offset); return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-'); };
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([
        { id: 'task-old', title: 'Готовая задача', completed: true, completedAt: Date.now()-86400000*2, dueDate: key(-3), tags: ['работа'], priority: 'important', inputParsed: true, subtasks: [] },
        { id: 'task-new', title: 'Ещё одна готовая задача', completed: true, completedAt: Date.now()-10000, dueDate: null, tags: [], inputParsed: true, subtasks: [] },
        { id: 'task-active', title: 'Активная задача', completed: false, tags: [], inputParsed: true, subtasks: [] },
        { id: 'task-repeat', title: 'Повторяющаяся задача', completed: false, completionHistory: [Date.now()-86400000], dueDate: key(1), recurrence: { type: 'daily' }, tags: [], inputParsed: true, subtasks: [] }
      ]));
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([
        { id: 'habit-old', type: 'habit', name: 'Архивная привычка', color: '#35c78a', goal: 1, createdAt: key(-5), archivedAt: Date.now()-86400000 },
        { id: 'habit-active', type: 'habit', name: 'Активная привычка', color: '#3aa8ff', goal: 1, createdAt: key(-5) },
        { id: 'habit-private', type: 'habit', name: 'Личная привычка', color: '#a879ff', goal: 1, private: true, createdAt: key(-5), archivedAt: Date.now()-86400000 }
      ]));
      localStorage.setItem('lets-todo.habit-history.v1', JSON.stringify({ 'habit-old': { [key(-3)]: 1, [key(-2)]: 1 }, 'habit-private': { [key(-3)]: 1 } }));
    `);
    await load();
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const click = selector => { const node = $(selector); if (!node) throw new Error('Missing ' + selector); node.click(); };
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const rows = () => $('#archive-list').querySelectorAll('.task');
      assert(!$('#tasks-page [data-view="archive"]') && !$('#tasks-page #clear-completed'), 'Archive controls must be absent from home');
      click('[data-filter-priority="important"]');
      click('#open-profile');
      click('[data-profile-page="profile"]');
      assert($('#workspace-dialog').open && !$('#profile-page').hidden, 'Profile must open in dialog');
      click('#open-archive');
      assert($('#workspace-dialog').open && !$('#archive-page').hidden && $('#profile-page').hidden, 'Archive opens from profile in dialog');
      assert($('#workspace-dialog').getAttribute('aria-labelledby') === 'archive-heading', 'Accessible archive heading');
      assert(rows().length === 3 && $('#archive-count').textContent === '3', 'One combined archive independent of home filters and date');
      assert(!$('#clear-completed').disabled && getComputedStyle($('#clear-completed')).display !== 'none', 'Clear button must be visible and enabled');
      assert(!$('#archive-list').textContent.includes('Личная'), 'Private archive remains hidden');
      click('#archive-list [data-id="task-old"]');
      assert(!$('#workspace-dialog').open && $('#task-detail-modal').classList.contains('is-open'), 'Task detail must appear above archive');
      assert($('.app-shell').inert && document.activeElement === $('#task-detail-close'), 'Task detail receives keyboard focus and disables the background');
      click('#task-detail-close');
      assert($('#workspace-dialog').open && !$('#archive-page').hidden, 'Closing task detail returns to archive');
      assert(!$('.app-shell').inert && document.activeElement === $('#archive-list [data-id="task-old"]'), 'Closing task detail restores focus to the reopened archive row');
      $('#archive-list [data-id="task-old"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      [...document.querySelectorAll('#task-property-popover [role="menuitem"]')].find(item => item.textContent === 'Изменить дату…').click();
      assert($('#task-property-popover').matches(':popover-open'), 'Date calendar opens from the archive context menu');
      assert($('#task-property-popover').closest('#workspace-dialog'), 'Date calendar belongs to archive dialog');
      window.letsTodoNavigation.back();
      click('#archive-list [data-entry-id="habit-old"] [data-open-entry]');
      assert(!$('#habit-detail-page').hidden && !$('#workspace-dialog').open, 'Habit detail opens from archive');
      click('#habit-detail-page [data-page="archive"]');
      assert($('#workspace-dialog').open && !$('#archive-page').hidden, 'Habit back button returns to archive');
      click('#archive-list [data-entry-id="habit-old"] [data-restore-entry]');
      assert(rows().length === 2 && $('#today-habit-list [data-entry-id="habit-old"]'), 'Habit restoration updates archive and home');
      click('#archive-list [data-id="task-new"] .task-check');
      assert(rows().length === 1, 'Task restoration updates archive');
      click('#workspace-dialog-close');
      assert(!$('#profile-page').hidden && $('#workspace-dialog').open, 'Back from the archive returns to the profile');
      click('#workspace-dialog-close');
      click('[data-filter-action="clear"]');
      assert($('#task-list [data-id="task-new"]'), 'Restored task appears on home');
      click('#today-habit-list [data-entry-id="habit-old"] [data-open-entry]');
      click('#habit-detail-menu-toggle');
      click('#archive-habit-entry');
      assert($('#workspace-dialog').open && !$('#archive-page').hidden && rows().length === 2, 'Archiving a habit opens profile archive');
      window.__archiveStatsBefore = window.letsTodoExports.statistics().periods;
      window.__archiveHistoryBefore = localStorage.getItem('lets-todo.habit-history.v1');
      assert(window.__archiveStatsBefore.all.completedTasks === 2 && window.__archiveStatsBefore.all.achievedHabitGoals === 2, 'Fixtures must contribute actual task and habit statistics');
      click('#clear-completed');
      assert($('#record-delete-dialog').open && $('#record-delete-heading').textContent === 'Очистить архив?', 'Clear archive uses the shared confirmation dialog');
      click('#record-delete-dialog [value="cancel"]');
      assert(rows().length === 2, 'Cancelled clear leaves archive unchanged');
      click('#clear-completed');
      click('#record-delete-dialog [value="delete"]');
      assert(rows().length === 0 && $('#archive-list').textContent === 'Архив пуст' && $('#archive-count').textContent === '0', 'Clear removes both kinds of archive entries');
      assert($('#clear-completed').disabled, 'Empty archive disables clear button');
      assert(JSON.stringify(window.__archiveStatsBefore) === JSON.stringify(window.letsTodoExports.statistics().periods), 'Clear must preserve all statistics for every period');
      assert(window.__archiveHistoryBefore === localStorage.getItem('lets-todo.habit-history.v1'), 'Clear must preserve complete habit history');
      const tasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1'));
      const habits = JSON.parse(localStorage.getItem('lets-todo.habits.v1'));
      assert(tasks.find(item => item.id === 'task-old').archiveClearedAt && habits.find(item => item.id === 'habit-old').archiveClearedAt, 'Cleared state must be persisted on task and habit');
      assert(!habits.find(item => item.id === 'habit-private').archiveClearedAt, 'Clear leaves locked private entries untouched');
      assert(!tasks.find(item => item.id === 'task-repeat').archiveClearedAt, 'Clear leaves active recurring tasks and their history untouched');
      assert(!$('#archive-page .back-link'), 'Archive uses only the shared back button');
      click('#workspace-dialog-close');
      assert($('#profile-completed-count').textContent === String(window.__archiveStatsBefore.month.completedTasks), 'Profile completion metric remains correct');
      click('#open-statistics');
      const statsHeading = $('#statistics-heading');
      assert(statsHeading.nextElementSibling.matches('.period-switcher') && !$('#statistics-page .back-link'), 'Statistics places periods directly under the title and uses one back button');
      assert($('#stats-tasks-total').textContent === String(window.__archiveStatsBefore.month.completedTasks) && $('#stats-habit-goals').textContent === String(window.__archiveStatsBefore.month.achievedHabitGoals), 'Statistics UI retains task and habit metrics');
      click('[data-period="all"]');
      assert($('#stats-tasks-total').textContent === '2' && $('#stats-habit-goals').textContent === '2', 'All-time statistics UI retains cleared records');
      localStorage.setItem('archive-test-expected-stats', JSON.stringify(window.__archiveStatsBefore));
      click('#workspace-dialog-close');
      assert($('#workspace-dialog').open && !$('#profile-page').hidden, 'Back from statistics returns to the profile');
      click('#workspace-dialog-close');
      assert(!$('#task-filter-show-hidden') && $('#task-filter-panel #open-private-entries'), 'Filters offer private entries without restoring archived tasks');
      assert(!$('#task-list [data-id="task-old"]'), 'Cleared task stays absent from the task list');
      return 'PASS: profile navigation, mixed archive, details, restoration, cancellation, clearing, statistics and privacy';
    })()`));
    await load();
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      if (JSON.stringify(window.letsTodoExports.statistics().periods) !== localStorage.getItem('archive-test-expected-stats')) throw new Error('Statistics changed after reload');
      $('#open-profile').click(); $('[data-profile-page="archive"]').click();
      if ($('#archive-list').textContent !== 'Архив пуст' || !$('#clear-completed').disabled) throw new Error('Cleared archive reappeared after reload');
      if ($('#today-habit-list [data-entry-id="habit-old"]')) throw new Error('Cleared habit reappeared as active');
      return 'PASS: cleared archive and full statistics survive reload';
    })()`));
    for (const width of [1180, 390, 320]) {
      window.setContentSize(width, 900);
      await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      console.log(await run(`(() => {
        const dialog = document.querySelector('#workspace-dialog');
        const clear = document.querySelector('#clear-completed').getBoundingClientRect();
        if (dialog.scrollWidth > dialog.clientWidth || clear.right > ${width} || clear.left < 0) throw new Error('Archive dialog overflow at ${width}px');
        return 'PASS: archive dialog fits at ${width}px';
      })()`));
      if (process.argv.includes('--screenshots') && width !== 320) {
        const output = path.join(__dirname, '..', 'build');
        fs.mkdirSync(output, { recursive: true });
        await run('new Promise(resolve => setTimeout(resolve, 300))');
        fs.writeFileSync(path.join(output, `archive-tests-${width}.png`), (await window.webContents.capturePage()).toPNG());
      }
    }
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
}).catch(error => { console.error(error); app.exit(1); });
