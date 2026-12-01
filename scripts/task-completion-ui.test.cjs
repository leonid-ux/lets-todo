// Run with: node scripts/task-completion-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-completion-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { partition: `completion-${Date.now()}`, offscreen: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon|ERR_/i.test(event.message)) errors.push(event.message); });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (error) { return { uiTestError: error.stack || String(error) }; } })()`, true);
    if (result?.uiTestError) throw new Error(result.uiTestError);
    return result;
  };
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  try {
    await load();
    await run(`(() => {
      const key = offset => { const date = new Date(); date.setDate(date.getDate() + offset); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); };
      const task = (id, offset, dueTime, extra = {}) => ({ id, title: id, dueDate: offset === null ? null : key(offset), dueTime, tags: [], subtasks: [], inputParsed: true, ...extra });
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([
        task('early', 0, '08:00'), task('middle', 0, '10:00'), task('late', 0, '12:00'),
        task('overdue-near', -1, '09:00'), task('overdue-old', -2, '10:00'),
        task('future-early', 1, '09:00'), task('future-late', 1, '12:00'),
        task('repeat', 0, '15:00', { recurrence: { type: 'daily', label: 'Ежедневно' }, completionHistory: [] }),
        task('undated', null, null), task('already-done', 0, '07:00', { completed: true, completedAt: Date.now() })
      ]));
    })()`);
    await load();
    console.log(await run(`(async () => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const allIds = () => [...document.querySelectorAll('#task-list .task')].map(row => row.dataset.id).join('|');
      const quickIds = () => [...document.querySelectorAll('#quick-task-list .quick-task-row')].map(row => row.dataset.quickTaskId).join('|');
      const row = id => $('#task-list [data-id="' + id + '"]');
      const toggle = id => row(id).querySelector('.task-check').click();
      const stored = id => JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.id === id);
      const group = key => { const ids = []; let node = $('.section-label--' + key).nextElementSibling; while (node?.classList.contains('task')) { ids.push(node.dataset.id); node = node.nextElementSibling; } return ids.join('|'); };
      const future = () => [...document.querySelectorAll('.upcoming-tasks .task')].map(row => row.dataset.id).join('|');
      const before = allIds(); const quickBefore = quickIds();
      const earlyRect = row('early').getBoundingClientRect();
      assert(group('today') === 'early|middle|late|repeat|undated|already-done', 'Existing completions start below active tasks: ' + group('today'));
      for (const id of ['early', 'overdue-near', 'future-early']) {
        toggle(id);
        assert(stored(id).completed && row(id).querySelector('.task-check').checked, 'Completion saves immediately: ' + id);
        assert(allIds() === before, 'Completing task preserves every row position: ' + id);
      }
      assert(quickIds() === quickBefore, 'Quick task list also retains completed rows in place');
      assert(Math.abs(row('early').getBoundingClientRect().top - earlyRect.top) < 0.1, 'Completion does not shift row geometry');
      await new Promise(resolve => setTimeout(resolve, 5250));
      assert(allIds() === before && quickIds() === quickBefore, 'Rows remain after former five-second timeout');
      assert($('#archive-list [data-id="early"]') && $('#archive-list [data-id="future-early"]'), 'Completion is immediately available in archive while rows stay in place');
      window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
      document.getElementById('task-title').focus();
      assert(allIds() === before, 'Unrelated rerenders and input focus do not reorder tasks');
      window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus'));
      assert(group('today') === 'middle|late|repeat|undated|already-done|early', 'App refocus sorts completed current tasks below active tasks');
      assert(group('overdue') === 'overdue-old|overdue-near', 'Completed overdue task stays in its section and sorts down on focus');
      assert(future() === 'future-late|future-early', 'Completed future task sorts down within its day on focus');
      assert($('#archive-list [data-id="early"]') && $('#archive-list [data-id="future-early"]'), 'Refocus preserves completed archive entries');
      const settled = allIds(); toggle('middle');
      assert(allIds() === settled, 'Next completion is deferred again after refocus');
      const beforeRepeat = allIds();
      const repeatDate = stored('repeat').dueDate;
      toggle('repeat');
      assert(allIds() === beforeRepeat && row('repeat').querySelector('.task-check').checked, 'Recurring occurrence remains checked in place');
      assert(stored('repeat').dueDate !== repeatDate && stored('repeat').completionHistory.length === 1 && !stored('repeat').completed, 'Recurring next date and history save immediately');
      toggle('repeat');
      assert(!row('repeat').querySelector('.task-check').checked && stored('repeat').dueDate === repeatDate && stored('repeat').completionHistory.length === 0, 'Undo restores recurring occurrence and removes its completion');
      toggle('repeat'); window.dispatchEvent(new Event('focus'));
      assert(!group('today').split('|').includes('repeat') && future() === 'future-late|repeat|future-early', 'Refocus reveals next recurring occurrence on its scheduled day');
      const beforeUndo = allIds(); const quickBeforeUndo = quickIds();
      for (const id of ['early', 'overdue-near', 'future-early']) {
        toggle(id);
        assert(!stored(id).completed && !row(id).querySelector('.task-check').checked, 'Undo saves immediately: ' + id);
        assert(allIds() === beforeUndo && quickIds() === quickBeforeUndo, 'Undo preserves row position in main and quick lists: ' + id);
      }
      window.dispatchEvent(new CustomEvent('lets-todo:data-changed')); document.getElementById('task-title').focus();
      assert(allIds() === beforeUndo, 'Rerender and input focus preserve undone row positions');
      window.dispatchEvent(new Event('focus'));
      assert(group('today') === 'early|late|undated|already-done|middle', 'Undone task moves among active tasks only on app refocus');
      assert(group('overdue') === 'overdue-near|overdue-old' && future() === 'future-early|future-late|repeat', 'Refocus restores undone overdue and future tasks to active ordering');
      const beforeRecomplete = allIds();
      for (const id of ['early', 'overdue-near', 'future-early']) { toggle(id); assert(allIds() === beforeRecomplete, 'Recompletion is deferred after undo: ' + id); }
      const syncedTasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1'));
      const synced = syncedTasks.find(task => task.id === 'late'); synced.completed = true; synced.completedAt = Date.now();
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(syncedTasks));
      const beforeSync = allIds();
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(syncedTasks) }));
      assert(allIds() === beforeSync, 'Synchronized completion also stays in place until app focus');
      window.dispatchEvent(new Event('focus'));
      assert(group('today') === 'undated|already-done|early|middle|late', 'Refocus consistently sorts all newly completed tasks');
      const beforeSyncedUndo = allIds();
      synced.completed = false; synced.completedAt = null;
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(syncedTasks));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(syncedTasks) }));
      assert(allIds() === beforeSyncedUndo, 'Synchronized undo stays in place until app refocus');
      window.dispatchEvent(new Event('focus'));
      assert(group('today') === 'late|undated|already-done|early|middle', 'Synchronized undo reorders on refocus');
      toggle('late'); window.dispatchEvent(new Event('focus'));
      return 'PASS: stable completion and undo positions, no timeout movement, app-only focus sorting, overdue and future groups, quick list, recurring undo and synchronized changes';
    })()`));
    await load();
    await run(`(() => {
      const rows = [...document.querySelectorAll('#task-list > .task')];
      if (!rows[0] || rows[0].dataset.id !== 'undated') throw new Error('Reload does not apply settled completion order');
      if (!JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.id === 'early').completed) throw new Error('Completion did not persist');
    })()`);
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS: completion persistence and settled order after reload');
    app.exit(0);
  } catch (error) { console.error(error); if (errors.length) console.error(errors.join('\n')); app.exit(1); }
});
