// Run with: node scripts/undo-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-undo-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { partition: `description-${Date.now()}`, backgroundThrottling: false } });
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
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([{ id: 'one', title: 'Проверить отмену', tags: ['работа', 'личное'], subtasks: [], inputParsed: true }, { id: 'two', title: 'Другая задача', tags: ['работа'], subtasks: [], inputParsed: true }]));
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([{ id: 'habit', name: 'Читать', type: 'habit', goalMode: 'single', goal: 1, color: '#35c78a', createdAt: '2026-01-01' }]));
    })()`);
    await load();
    if (process.argv.includes('--screenshots')) {
      await run(`(() => { document.querySelector('#task-list [data-id="one"] .task-title').click(); [...document.querySelectorAll('#task-detail-tags input')].find(input => input.dataset.pickTag === 'личное').click(); })()`);
      fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true });
      for (const width of [1100, 390]) {
        win.setSize(width, 900); await new Promise(resolve => setTimeout(resolve, 350));
        fs.writeFileSync(path.join(__dirname, '../test-artifacts/tag-editor-undo-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
      }
      await run(`(() => { document.querySelector('[data-undo]').click(); document.getElementById('task-detail-close').click(); document.getElementById('task-title').focus(); })()`);
      await new Promise(resolve => setTimeout(resolve, 250));
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/tag-creation-390.png'), (await win.webContents.capturePage()).toPNG());
      await run(`document.getElementById('task-title').blur()`);
    }
    console.log(await run(`(async () => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const tasks = () => JSON.parse(localStorage.getItem('lets-todo.tasks.v1'));
      const settle = () => new Promise(resolve => setTimeout(resolve, 0));
      const silent = message => assert($('.undo-notice').hidden, message);
      $('#task-list [data-id="one"] .task-title').click();
      $('#task-detail-description').value = 'Новое описание'; $('#task-detail-description').dispatchEvent(new FocusEvent('blur')); await settle();
      silent('Description saves without a notice when leaving the editor');
      $('#task-detail-tag-toggle').click();
      [...document.querySelectorAll('#task-detail-tags input')].find(input => input.dataset.pickTag === 'личное').click(); await settle();
      assert(!$('.undo-notice').hidden && $('.undo-message').textContent.includes('Тег'), 'Tag removal offers undo');
      $('#task-detail-description').value = 'Правка после удаления'; $('#task-detail-description').dispatchEvent(new FocusEvent('blur')); await settle();
      const external = tasks(); external.find(task => task.id === 'two').title = 'Изменено на другом устройстве';
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(external));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(external) }));
      $('[data-undo]').click();
      assert(tasks()[0].tags.includes('личное') && tasks()[0].description === 'Правка после удаления' && tasks()[1].title.includes('другом'), 'Undo restores only deletion and preserves subsequent local and external edits');
      silent('No remaining notice after undo');
      $('#task-detail-delete').click();
      const deletion = $('#record-delete-dialog');
      assert(deletion.open, 'Deleting a task opens a custom confirmation');
      const bounds = deletion.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(document.body).getPropertyValue('--record-top'));
      assert(Math.abs(bounds.left + bounds.width / 2 - innerWidth / 2) < 1 && Math.abs(bounds.top + bounds.height / 2 - (innerHeight + top) / 2) < 1, 'Confirmation is centered within the app');
      assert(getComputedStyle(deletion, '::backdrop').backdropFilter.includes('blur'), 'Confirmation blurs the background');
      assert(window.letsTodoNavigation.back() && !deletion.open, 'Back cancels confirmation');
      await settle();
      $('#task-detail-delete').click();
      deletion.querySelector('[value="delete"]').click(); await settle();
      assert(tasks().length === 1 && !$('.undo-notice').hidden, 'Task deletion offers undo');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
      assert(tasks().length === 2, 'Ctrl Z restores deleted task');
      const title = document.getElementById('task-title'); title.focus(); title.textContent = 'Созданная задача'; title.dispatchEvent(new Event('input', { bubbles: true }));
      $('#quick-add').requestSubmit(); await settle();
      assert(tasks().length === 3, 'Task created'); silent('Creation has no notice');
      $('#task-list [data-id="one"] .task-check').click(); await settle();
      assert(tasks().find(task => task.id === 'one').completed, 'Task completed'); silent('Completion has no notice');
      $('#task-list [data-id="one"] .task-check').click(); await settle(); silent('Unchecking has no notice');
      document.querySelector('#today-habit-list [data-entry-id="habit"] .habit-check').click(); await settle(); silent('Habit mark has no notice');
      $('#task-list [data-id="one"] .task-title').click();
      $('#subtask-title').value = 'Шаг'; $('#subtask-add-form').requestSubmit(); await settle();
      silent('Adding a subtask has no notice');
      document.querySelector('#subtask-list [data-subtask-action="delete"]').click(); await settle();
      assert($('.undo-message').textContent === 'Подзадача удалена', 'Subtask deletion offers undo');
      $('[data-undo]').click(); assert(tasks().find(task => task.id === 'one').subtasks.length === 1, 'Subtask restored');
      $('#task-detail-delete').click();
      $('#record-delete-dialog [value="delete"]').click(); await settle();
      const originalNow = Date.now; Date.now = () => originalNow() + 11000;
      $('[data-undo]').click(); Date.now = originalNow;
      assert(tasks().length === 2 && $('.undo-notice').hidden, 'Undo expires after ten seconds');
      return 'PASS: notices only for deletions, isolated undo, keyboard restore, silent edits and timeout';
    })()`));
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
