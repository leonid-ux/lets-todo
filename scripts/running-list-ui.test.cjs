// Run with: node scripts/running-list-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-running-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { partition: `running-${Date.now()}`, offscreen: true, backgroundThrottling: false } });
  let failed = false;
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon|ERR_/i.test(event.message)) console.error(event.message); });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (error) { return { testError: error.stack || String(error) }; } })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    await run(`(() => {
      const NativeDate = Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [2026, 11, 1, 12])); }
        static now() { return new NativeDate(2026, 11, 1, 12).getTime(); }
      };
      const task = (id, title, dueDate, extra = {}) => ({ id, title, dueDate, completed: false, inputParsed: true, tags: [], subtasks: [], ...extra });
      const tasks = [
        task('today', 'Обсудить новый интерфейс', '2026-12-01', { priority: 'urgent', tags: ['работа'], subtasks: [{ id: 'step', title: 'Собрать референсы', completed: false }, { id: 'step-2', title: 'Подготовить варианты', completed: false }] }),
        task('later', 'Подготовить материалы к встрече', '2026-12-03', { tags: ['работа'] }),
        task('undated', 'Записать идеи для следующей недели', null),
        task('overdue', 'Ответить на письмо', '2026-11-27'),
        task('next', 'План следующей недели', '2026-12-08'),
        task('hidden', 'Скрытая завершённая', '2026-11-30', { completed: true, completedAt: new Date(2026, 10, 30, 12).getTime() }),
        task('cleared', 'Очищенная', '2026-12-02', { archiveClearedAt: Date.now() }),
        task('repeat', 'Ежедневный обзор', '2026-12-01', { recurrence: { type: 'daily', label: 'Каждый день' } }),
      ];
      const habits = [
        { id: 'habit-single', type: 'habit', name: 'Зарядка', goalMode: 'single', goal: 1, color: '#7fd6a1', createdAt: '2026-11-25' },
        { id: 'habit-count', type: 'habit', name: 'Выпить воду', goalMode: 'count', goal: 3, color: '#67b7ff', createdAt: '2026-12-01' },
        { id: 'habit-private', type: 'habit', name: 'Личная привычка', goal: 1, private: true, createdAt: '2026-11-25' },
        { id: 'habit-archived', type: 'habit', name: 'Архивная привычка', goal: 1, archivedAt: Date.now(), createdAt: '2026-11-25' },
      ];
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify(habits));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.habits.v1' }));
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(tasks));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(tasks) }));
      document.getElementById('task-go-today').click();
      window.assertRunning = (ok, message) => { if (!ok) throw new Error(message); };
      window.runningWait = ms => new Promise(resolve => setTimeout(resolve, ms));
      window.runningSettlePanel = async () => {
        const panel = document.getElementById('task-calendar-panel');
        await Promise.all(panel.getAnimations().map(animation => animation.finished.catch(() => {})));
        await Promise.resolve();
      };
      window.runningRow = id => document.querySelector('#running-list [data-id="' + id + '"]');
      window.runningCell = (id, date) => runningRow(id).querySelector('[data-running-date="' + date + '"]');
      window.runningStored = id => JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.id === id);
      window.habitCell = (id, date) => document.querySelector('[data-running-habit="' + id + '"] [data-running-habit-date="' + date + '"]');
      window.habitCount = (id, date) => JSON.parse(localStorage.getItem('lets-todo.habit-history.v1') || '{}')[id]?.[date] || 0;
      window.editRunning = async (selector, text, key = 'Enter') => {
        const field = document.querySelector(selector); field.focus(); field.value = text;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await runningWait(30);
      };
    })()`);
    console.log(await run(`(async () => {
      const panel = document.getElementById('task-calendar-panel');
      const toggle = document.getElementById('task-week-label');
      assertRunning(panel.hidden && toggle.getAttribute('aria-expanded') === 'false', 'Calendar initially hidden');
      assertRunning(document.querySelector('[data-task-view="list"]').getAttribute('aria-pressed') === 'true', 'Ordinary list default');
      toggle.click(); await runningSettlePanel();
      assertRunning(!panel.hidden && !panel.inert && panel.querySelectorAll('[data-task-date]').length === 7, 'Button reveals week');
      document.getElementById('task-calendar-mode').click(); await runningWait(300);
      assertRunning(panel.querySelectorAll('[data-task-date]').length === 35, 'Month expansion retained');
      toggle.click(); assertRunning(panel.inert, 'Closing calendar becomes inert immediately'); await runningSettlePanel();
      assertRunning(panel.hidden, 'Button hides calendar');
      toggle.click(); await runningSettlePanel();
      assertRunning(panel.querySelectorAll('[data-task-date]').length === 7, 'Reopening starts with week');
      toggle.click(); await runningWait(45); toggle.click(); await runningWait(45); toggle.click(); await runningSettlePanel();
      assertRunning(panel.hidden && !panel.getAnimations().length, 'Rapid visibility toggles settle correctly');
      document.querySelector('[data-task-view="running"]').click();
      assertRunning(document.getElementById('task-list').hidden && !document.getElementById('running-list').hidden && panel.hidden, 'Weekly view independent of calendar');
      assertRunning(document.querySelectorAll('#running-list thead th').length === 8 && document.querySelectorAll('[data-running-select]').length === 7, 'Task column and seven date columns');
      assertRunning(runningRow('today') && runningRow('later') && runningRow('undated') && runningRow('overdue') && runningRow('repeat'), 'Week, unscheduled and overdue tasks');
      assertRunning(!runningRow('next') && !runningRow('cleared') && runningRow('hidden'), 'Other weeks and cleared excluded, completed week tasks stay visible');
      assertRunning([...document.querySelectorAll('.running-task')].map(row => row.dataset.id).join('|') === 'today|repeat|later|overdue|undated|hidden', 'Nearest dated tasks first, then overdue and undated, settled completed last');
      assertRunning(document.querySelector('#running-list tbody > tr').classList.contains('running-habit') && !document.querySelector('.running-group-row'), 'Habits lead the common table without a separate group');
      assertRunning(!document.querySelector('[data-running-habit="habit-private"]') && !document.querySelector('[data-running-habit="habit-archived"]'), 'Private and archived habits excluded');
      runningCell('undated', '2026-12-02').click();
      assertRunning(runningStored('undated').completed && runningStored('undated').dueDate === null && new Date(runningStored('undated').completedAt).getDate() === 2 && runningCell('undated', '2026-12-02').classList.contains('is-completed'), 'First click completes on chosen day without assigning a due date');
      runningCell('undated', '2026-12-02').click();
      assertRunning(!runningStored('undated').completed, 'Click completed day restores task');
      runningCell('later', '2026-12-04').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      assertRunning(runningStored('later').dueDate === '2026-12-04' && runningCell('later', '2026-12-03').classList.contains('is-moved') && runningCell('later', '2026-12-04').classList.contains('is-planned'), 'Shift click moves a task and keeps transfer marker');
      document.querySelector('[data-running-move]').click();
      runningCell('later', '2026-12-05').click();
      assertRunning(runningStored('later').dueDate === '2026-12-05' && !runningStored('later').completed && document.querySelector('[data-running-move]').getAttribute('aria-pressed') === 'false', 'Move control transfers with an ordinary tap and exits move mode');
      runningCell('later', '2026-12-04').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      assertRunning(document.activeElement === runningCell('later', '2026-12-04'), 'Scheduling preserves keyboard focus');
      runningCell('later', '2026-12-02').click();
      assertRunning(runningCell('later', '2026-12-02').classList.contains('is-completed') && runningCell('later', '2026-12-04').classList.contains('is-moved'), 'Off-plan completion marks original planned day as transferred');
      runningCell('later', '2026-12-02').click();
      const subcell = date => document.querySelector('[data-subtask-id="step"] [data-running-date="' + date + '"]');
      subcell('2026-12-02').click();
      assertRunning(runningStored('today').subtasks[0].completed && !runningStored('today').completed && subcell('2026-12-02').classList.contains('is-completed'), 'Subtask completion is independent of parent');
      subcell('2026-12-02').click();
      assertRunning(!runningStored('today').subtasks[0].completed, 'Subtask undo');
      await editRunning('.running-task[data-id="today"] [data-running-edit]', 'Обсудить обновлённый интерфейс');
      assertRunning(runningStored('today').title === 'Обсудить обновлённый интерфейс', 'Task text edits inline');
      await editRunning('[data-subtask-id="step"] [data-running-edit]', 'Собрать новые референсы');
      assertRunning(runningStored('today').subtasks[0].title === 'Собрать новые референсы', 'Subtask text edits inline');
      await editRunning('.running-task[data-id="today"] [data-running-edit]', 'Отменённая правка', 'Escape');
      assertRunning(runningStored('today').title === 'Обсудить обновлённый интерфейс', 'Escape cancels inline edit');
      await editRunning('.running-task[data-id="today"] [data-running-edit]', '   ');
      assertRunning(runningStored('today').title === 'Обсудить обновлённый интерфейс', 'Empty inline edit keeps existing title');
      const nameField = runningRow('today').querySelector('[data-running-edit]');
      nameField.focus(); nameField.value = 'Согласовать интерфейс'; nameField.dispatchEvent(new Event('input', { bubbles: true }));
      nameField.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      const target = runningCell('today', '2026-12-01'); target.focus(); target.click(); await runningWait(30);
      assertRunning(!runningStored('today').completed && runningStored('today').title === 'Согласовать интерфейс' && document.querySelector('[data-running-feedback]').textContent.includes('подзадачи'), 'Editing commits text but unfinished subtasks block completing on a day');
      assertRunning(document.activeElement === runningCell('today', '2026-12-01'), 'Inline rename preserves focused day');
      assertRunning(runningRow('today').querySelector('.task-check').getAttribute('aria-disabled') === 'true', 'Unfinished subtasks mark the parent checkbox unavailable');
      for (const id of ['step', 'step-2']) document.querySelector('.running-subtask[data-subtask-id="' + id + '"] [data-running-date="2026-12-01"]').click();
      runningCell('today', '2026-12-01').click();
      assertRunning(runningStored('today').completed, 'Parent can be completed after all subtasks');
      runningCell('today', '2026-12-01').click();
      habitCell('habit-single', '2026-12-01').click();
      assertRunning(habitCount('habit-single', '2026-12-01') === 1, 'Habit cell writes existing history');
      habitCell('habit-single', '2026-12-01').click();
      assertRunning(habitCount('habit-single', '2026-12-01') === 0, 'Single habit undo');
      habitCell('habit-single', '2026-12-02').click();
      assertRunning(habitCount('habit-single', '2026-12-02') === 1 && habitCount('habit-single', '2026-12-01') === 0, 'Habit days independent');
      habitCell('habit-count', '2026-12-01').click(); habitCell('habit-count', '2026-12-01').click(); habitCell('habit-count', '2026-12-01').click();
      assertRunning(habitCount('habit-count', '2026-12-01') === 3 && habitCell('habit-count', '2026-12-01').classList.contains('is-completed'), 'Count habit reaches daily goal');
      habitCell('habit-count', '2026-12-01').click();
      assertRunning(habitCount('habit-count', '2026-12-01') === 0, 'Count habit undo');
      habitCell('habit-count', '2026-12-01').click(); habitCell('habit-count', '2026-12-01').click();
      habitCell('habit-count', '2026-12-01').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      assertRunning(habitCount('habit-count', '2026-12-01') === 1 && habitCell('habit-count', '2026-11-30').disabled, 'Count decrement and creation-date guard');
      window.letsTodoHabitRunningList.change('habit-private', '2026-12-01');
      assertRunning(habitCount('habit-private', '2026-12-01') === 0, 'Private habit mutation remains locked');
      await editRunning('[data-running-habit="habit-single"] [data-running-edit]', 'Утренняя зарядка');
      assertRunning(JSON.parse(localStorage.getItem('lets-todo.habits.v1')).find(habit => habit.id === 'habit-single').name === 'Утренняя зарядка', 'Habit text edits inline');
      runningCell('repeat', '2026-12-01').click();
      assertRunning(runningStored('repeat').dueDate === '2026-12-02' && runningStored('repeat').completionHistory.length === 1 && runningCell('repeat', '2026-12-01').classList.contains('is-completed'), 'Recurring completion uses existing recurrence logic');
      runningCell('repeat', '2026-12-01').click();
      assertRunning(runningStored('repeat').dueDate === '2026-12-01' && runningStored('repeat').completionHistory.length === 0, 'Recurring completion can be undone');
      runningRow('today').querySelector('.task-check').click();
      assertRunning(runningStored('today').completed, 'Checkbox completes task');
      runningRow('today').querySelector('.task-check').click();
      runningRow('today').querySelector('[data-running-open]').click();
      assertRunning(document.getElementById('task-detail-modal').classList.contains('is-open'), 'Task title opens editor');
      document.getElementById('task-detail-close').click();
      document.querySelector('[data-filter-priority="urgent"]').click();
      assertRunning(document.querySelectorAll('.running-task').length === 1 && runningRow('today'), 'Priority filter');
      document.querySelector('[data-filter-action="clear"]').click();
      document.querySelector('[data-filter-tag="работа"]').click();
      assertRunning(document.querySelectorAll('.running-task').length === 2 && runningRow('today') && runningRow('later'), 'Tag filter');
      document.querySelector('[data-filter-action="clear"]').click();
      assertRunning(runningRow('hidden'), 'Show hidden includes completed week tasks');
      document.getElementById('task-week-label').click(); await runningSettlePanel();
      document.querySelector('[data-task-period="1"]').click();
      assertRunning(runningRow('next') && !runningRow('today'), 'Navigation shows next week');
      document.getElementById('task-week-label').click(); await runningSettlePanel();
      document.getElementById('task-go-today').click();
      document.querySelector('[data-running-select="2026-12-04"]').click();
      assertRunning(document.querySelector('[data-running-select="2026-12-04"]').getAttribute('aria-pressed') === 'true', 'Column heading selects day');
      assertRunning(getComputedStyle(document.querySelector('.today-habits')).display === 'none', 'Weekly view focuses on tasks');
      document.querySelector('[data-task-view="list"]').click();
      assertRunning(!document.getElementById('task-list').hidden && document.getElementById('running-list').hidden && document.querySelector('#task-list [data-id="later"]'), 'Return to ordinary selected-day list');
      assertRunning(getComputedStyle(document.querySelector('.today-habits')).display !== 'none', 'Ordinary list restores habits');
      document.getElementById('task-go-today').click();
      document.querySelector('[data-task-view="running"]').click();
      const before = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).length;
      const draft = document.getElementById('running-task-input'); draft.focus(); draft.value = 'Новая задача из строки'; draft.dispatchEvent(new Event('input', { bubbles: true }));
      window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
      assertRunning(document.getElementById('running-task-input').value === 'Новая задача из строки' && document.activeElement.id === 'running-task-input', 'Draft survives background renders');
      document.getElementById('running-task-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true }));
      assertRunning(JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).length === before, 'IME Enter does not submit');
      document.getElementById('running-task-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      assertRunning(JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).length === before + 1 && document.getElementById('running-task-input').value === '', 'Enter creates task and restores empty bottom row');
      const nextDraft = document.getElementById('running-task-input'); nextDraft.value = 'Выполнить из пустой строки'; nextDraft.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-running-create="2026-12-04"]').click();
      const created = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.title === 'Выполнить из пустой строки');
      assertRunning(created.completed && new Date(created.completedAt).getDate() === 4 && runningCell(created.id, '2026-12-04').classList.contains('is-completed'), 'Draft day creates and completes task on chosen date');
      runningCell('repeat', '2026-12-01').click(); runningCell('repeat', '2026-12-02').click();
      assertRunning(runningStored('repeat').completionHistory.length === 2 && runningCell('repeat', '2026-12-01').classList.contains('is-completed') && runningCell('repeat', '2026-12-02').classList.contains('is-completed'), 'Recurring task supports multiple completed days');
      runningCell('repeat', '2026-12-01').click();
      assertRunning(runningStored('repeat').completionHistory.length === 1 && runningStored('repeat').dueDate === '2026-12-03', 'Undo older occurrence preserves next due date');
      assertRunning(document.querySelector('#running-list tbody > tr').classList.contains('running-habit') && document.querySelector('#running-list tbody > tr:last-child').classList.contains('running-draft-row'), 'Habits first, draft last');
      return 'PASS: day completion, transfers, subtasks, habit history, inline edits, new row, recurrence, filters and navigation';
    })()`));
    for (const width of [1100, 390, 320]) {
      win.setSize(width, 900); await new Promise(resolve => setTimeout(resolve, 100));
      console.log(await run(`(() => {
        document.querySelector('.app-shell').scrollTop = 0;
        const list = document.getElementById('running-list');
        const scroll = list.querySelector('.running-list-scroll');
        assertRunning(list.getBoundingClientRect().right <= innerWidth && list.scrollWidth <= list.clientWidth, 'No page overflow');
        document.querySelectorAll('.running-title-editor').forEach(field => assertRunning(field.scrollHeight <= field.clientHeight + 1, 'Row text fits after resizing'));
        const cal = document.querySelector('.task-day-navigation').getBoundingClientRect();
        const today = document.getElementById('task-go-today');
        if (!today.hidden) assertRunning(cal.right <= today.getBoundingClientRect().left, 'Calendar before Today');
        assertRunning(getComputedStyle(document.getElementById('task-filter-button')).backgroundColor !== 'rgba(0, 0, 0, 0)', 'Filters have background');
        assertRunning(document.getElementById('task-filter-panel').contains(document.querySelector('.task-view-switcher')), 'View selector belongs to filters');
        const filter = document.getElementById('task-filter-button').getBoundingClientRect();
        const composer = document.getElementById('quick-add').getBoundingClientRect();
        assertRunning(filter.right <= composer.left && Math.abs(filter.top - composer.top) < 1, 'Filter precedes the task composer in the same row');
        if (innerWidth < 500) { scroll.scrollLeft = scroll.scrollWidth; assertRunning(scroll.scrollLeft > 0, 'Table scrolls on mobile'); scroll.scrollLeft = 0; }
        return 'PASS: weekly table at ' + innerWidth + 'px';
      })()`));
      fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true });
      await run(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/running-list-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
    }
    await win.reload();
    await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
    console.log(await run(`(() => {
      const NativeDate = Date;
      window.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [2026, 11, 1, 12])); } static now() { return new NativeDate(2026, 11, 1, 12).getTime(); } };
      // Refresh the Today button after replacing the real date with the fixture date.
      window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
      document.getElementById('task-go-today').click();
      if (document.getElementById('running-list').hidden || !document.getElementById('task-calendar-panel').hidden) throw new Error('View persistence or calendar default');
      const tasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1'));
      const task = tasks.find(item => item.id === 'today');
      if (task.title !== 'Согласовать интерфейс' || task.subtasks[0].title !== 'Собрать новые референсы') throw new Error('Inline edit persistence');
      const moved = document.querySelector('.running-task[data-id="later"] [data-running-date="2026-12-03"]');
      if (!moved.classList.contains('is-moved')) throw new Error('Transfer persistence');
      const history = JSON.parse(localStorage.getItem('lets-todo.habit-history.v1'));
      if (history['habit-single']['2026-12-02'] !== 1 || history['habit-count']['2026-12-01'] !== 1) throw new Error('Habit history persistence');
      const created = tasks.find(item => item.title === 'Выполнить из пустой строки');
      if (!created.completed || new Date(created.completedAt).getDate() !== 4) throw new Error('New row completion persistence');
      const repeat = document.querySelector('.running-task[data-id="repeat"] [data-running-date="2026-12-02"]');
      if (!repeat.classList.contains('is-completed')) throw new Error('Recurring history persistence');
      repeat.click();
      const restored = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(item => item.id === 'repeat');
      if (restored.completionHistory.length || restored.dueDate !== '2026-12-02') throw new Error('Recurring undo after reload');
      return 'PASS: edits, transfers, habits and completion persist; recurring undo after reload';
    })()`));
  } catch (error) { console.error(error); failed = true; }
  finally { win.destroy(); app.exit(failed ? 1 : 0); }
});
