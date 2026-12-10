// Run with: node scripts/task-description-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-description-')));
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
    console.log(await run(`(() => {
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const title = document.getElementById('task-title');
      const input = document.getElementById('task-draft-description');
      const tab = options => title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, ...options }));
      assert(input.hidden && tab(), 'Empty title keeps native Tab behavior');
      title.focus(); title.click(); title.textContent = 'Позвонить сегодня'; title.dispatchEvent(new Event('input', { bubbles: true }));
      assert(tab({ shiftKey: true }) && input.hidden, 'Focus keeps description hidden; Shift Tab keeps normal navigation');
      assert(!tab() && !input.hidden && document.activeElement === input, 'Tab reveals and focuses description');
      input.value = 'Обсудить большой проект\\nПодготовить вопросы'; input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }));
      assert(!JSON.parse(localStorage.getItem('lets-todo.tasks.v1') || '[]').length, 'Shift Enter does not submit');
      return 'PASS: click keeps description hidden, explicit Tab navigation and Shift Enter does not submit';
    })()`));
    if (process.argv.includes('--screenshots')) {
      fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
      for (const width of [1100, 390]) {
        win.setSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 250));
        fs.writeFileSync(path.join(__dirname, '../build/task-draft-description-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
      }
      win.setSize(1100, 900);
    }
    console.log(await run(`(() => {
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const tasks = () => JSON.parse(localStorage.getItem('lets-todo.tasks.v1'));
      const input = document.getElementById('task-draft-description');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assert(tasks().length === 1 && tasks()[0].description.includes('Подготовить вопросы'), 'Enter creates task with multiline description');
      assert(tasks()[0].title === 'Позвонить' && tasks()[0].dueDate, 'Title date parsing preserved');
      assert(input.hidden && !input.value && document.activeElement.id === 'task-title', 'Composer clears and keeps description hidden after creation');
      const title = document.getElementById('task-title'); title.textContent = 'Следующая задача'; title.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('quick-add').requestSubmit();
      assert(tasks()[1].description === '', 'Description does not leak to next task');
      document.getElementById('quick-add').requestSubmit();
      const quick = document.getElementById('quick-task-title');
      document.getElementById('quick-add-modal').classList.add('is-open');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      assert(!document.getElementById('quick-add-modal').classList.contains('is-open'), 'Escape closes task creation');
      document.getElementById('quick-add-modal').classList.add('is-open');

      const createBounds = document.getElementById('quick-add-modal').getBoundingClientRect();
      assert(createBounds.left === 0 && createBounds.top === 38 && createBounds.right === innerWidth && createBounds.bottom === innerHeight, 'Task creation fills work area');

      quick.textContent = 'Задача из формы'; quick.dispatchEvent(new Event('input', { bubbles: true }));
      quick.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      const quickDescription = document.getElementById('quick-task-description');
      assert(!quickDescription.hidden && document.activeElement === quickDescription, 'Full form supports Tab');
      quickDescription.value = 'Описание из формы';
      document.getElementById('quick-add-modal-form').requestSubmit();
      assert(tasks()[2].description === 'Описание из формы' && quickDescription.hidden && !quickDescription.value, 'Full form saves and clears description');
      return 'PASS: Enter submission, date parsing, draft reset and full creation form';
    })()`));
    await run(`(() => {
      const tasks = [{ id: 'legacy', title: 'Большая задача', inputParsed: true, subtasks: [] }, { id: 'other', title: 'Без описания', inputParsed: true, subtasks: [] }];
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(tasks));
    })()`);
    await load();
    console.log(await run(`(() => {
      const assert = (value, message) => { if (!value) throw new Error(message); };
      assert(!document.querySelector('.task-description'), 'Legacy tasks have no empty subtitle');
      document.querySelector('#task-list [data-id="legacy"]').click();
      const input = document.getElementById('task-detail-description');
      assert(input.value === '', 'Legacy task opens with empty description');
      const name = document.getElementById('task-detail-name');
      const detailBounds = document.getElementById('task-detail-modal').getBoundingClientRect();
      assert(detailBounds.left === 0 && detailBounds.top === 38 && detailBounds.right === innerWidth && detailBounds.bottom === innerHeight, 'Task detail fills work area');
      assert(getComputedStyle(document.querySelector('.task-detail-sheet')).borderRadius === '0px', 'Task detail has no floating card corners');
      const taskBack = document.querySelector('#task-detail-close');
      assert(taskBack.getBoundingClientRect().bottom <= name.getBoundingClientRect().top && taskBack.querySelector('[data-icon="arrow-left"], .icon--arrow-left'), 'Task back arrow occupies the row above heading');


      assert(name.closest('header') && name.isContentEditable, 'Title edits directly in header');
      assert(getComputedStyle(input).resize === 'none' && input.getBoundingClientRect().height <= 64, 'Description is compact and cannot be stretched');
      const subtasks = document.querySelector('.task-detail-sheet .subtasks');
      const properties = document.querySelector('.task-detail-sheet .task-properties');
      assert(subtasks.compareDocumentPosition(properties) & Node.DOCUMENT_POSITION_FOLLOWING, 'Subtasks precede properties');
      const tags = document.getElementById('task-detail-tag-picker');
      assert(properties.contains(tags) && !tags.open && tags.querySelector('summary.task-property'), 'Tags share property row style and picker starts closed');
      assert(document.getElementById('subtask-add-form').hidden && !document.getElementById('subtask-add-toggle').hidden && !subtasks.querySelector('h3'), 'Empty subtasks use a single add link');
      document.getElementById('subtask-add-toggle').click();
      const step = document.getElementById('subtask-title');
      assert(document.activeElement === step, 'Add link focuses inline subtask entry');
      step.value = 'Первый шаг'; step.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].subtasks[0].title === 'Первый шаг', 'Inline subtask saves on Enter');
      step.blur();
      assert(document.getElementById('subtask-add-form').hidden && !document.getElementById('subtask-add-toggle').hidden, 'Leaving entry restores add link');
      const repeat = document.getElementById('task-repeat-label');
      repeat.value = 'каждый день'; repeat.dispatchEvent(new Event('change', { bubbles: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].recurrence.type === 'daily', 'Repeat selection saves rule');
      repeat.value = ''; repeat.dispatchEvent(new Event('change', { bubbles: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].recurrence === null && repeat.value === '', 'No repeat clears rule');
      const reminder = document.getElementById('task-reminder');
      reminder.value = '30'; reminder.dispatchEvent(new Event('change', { bubbles: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].reminderMinutes === 30, 'Reminder saves');
      assert(getComputedStyle(reminder).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(repeat).backgroundColor === 'rgba(0, 0, 0, 0)', 'Repeat and reminder have no fill');
      name.textContent = 'Обновлённое название'; name.dispatchEvent(new FocusEvent('blur'));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].title === 'Обновлённое название', 'Header title saves');

      const description = 'Контекст большой задачи\\n<img src=x onerror="window.descriptionInjected=true">\\nОжидаемый результат: готовый макет';
      input.focus(); input.value = description; input.dispatchEvent(new Event('input', { bubbles: true }));
      assert(document.activeElement === input, 'Autosave preserves editor focus');
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].description === description, 'Saved while typing');
      document.getElementById('task-detail-close').click();
      const preview = document.querySelector('#task-list [data-id="legacy"] .task-description');
      assert(preview.textContent === description && !preview.querySelector('img') && !window.descriptionInjected, 'Preview escapes markup and preserves newlines');
      assert(!document.querySelector('#task-list [data-id="other"] .task-description'), 'Other task unchanged');
      document.querySelector('[data-task-view="running"]').click();
      assert(document.querySelector('#running-list [data-id="legacy"] .task-description').textContent === description, 'Running list includes description');
      document.querySelector('[data-task-view="list"]').click();
      return 'PASS: legacy tasks, autosave, focus, multiline text, safe rendering and both list views';
    })()`));
    await load();
    console.log(await run(`(() => {
      const row = document.querySelector('#task-list [data-id="legacy"]');
      if (!row.querySelector('.task-description').textContent.includes('готовый макет')) throw new Error('Description lost after reload');
      row.click();
      const input = document.getElementById('task-detail-description');
      if (!input.value.includes('готовый макет')) throw new Error('Editor lost full description');
      input.value += '\\n' + 'Подробности '.repeat(400);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return 'PASS: persistence after reload and editing a long description';
    })()`));
    if (process.argv.includes('--screenshots')) {
      fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
      for (const width of [1100, 390]) {
        win.setSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 200));
        await run(`(() => { if (!document.getElementById('task-detail-modal').classList.contains('is-open')) document.querySelector('#task-list [data-id="legacy"]').click(); })()`);
        await new Promise(resolve => setTimeout(resolve, 300));
        await run(`(() => { const sheet = document.querySelector('.task-detail-sheet'); if (sheet.scrollWidth > sheet.clientWidth) throw new Error('Description editor overflows: ' + sheet.scrollWidth + '/' + sheet.clientWidth); })()`);
        await win.webContents.capturePage();
        await new Promise(resolve => setTimeout(resolve, 150));
        fs.writeFileSync(path.join(__dirname, '../build/task-description-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
      }
    }
    console.log(await run(`(() => {
      const input = document.getElementById('task-detail-description');
      input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('task-detail-close').click();
      if (document.querySelector('#task-list [data-id="legacy"] .task-description')) throw new Error('Cleared description still visible');
      if (JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].description !== '') throw new Error('Clearing not saved');

      document.querySelector('#task-list [data-id="legacy"]').click();
      document.getElementById('task-detail-tag-picker').open = true;
      const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      esc();
      if (document.getElementById('task-detail-tag-picker').open || !document.getElementById('task-detail-modal').classList.contains('is-open')) throw new Error('Escape must first close tag picker');
      esc();
      if (document.getElementById('task-detail-modal').classList.contains('is-open')) throw new Error('Escape must leave task detail');
      return 'PASS: description can be removed';
    })()`));
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
