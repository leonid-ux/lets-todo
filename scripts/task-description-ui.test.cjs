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
      assert(tab({ shiftKey: true }) && !input.hidden, 'Focus reveals description; Shift Tab keeps normal navigation');
      assert(!tab() && !input.hidden && document.activeElement === input, 'Tab reveals and focuses description');
      input.value = 'Обсудить большой проект\\nПодготовить вопросы'; input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }));
      assert(!JSON.parse(localStorage.getItem('lets-todo.tasks.v1') || '[]').length, 'Shift Enter does not submit');
      return 'PASS: click reveals description, Tab navigation and Shift Enter does not submit';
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
      assert(!input.hidden && !input.value && document.activeElement.id === 'task-title', 'Composer clears and stays ready after creation');
      const title = document.getElementById('task-title'); title.textContent = 'Следующая задача'; title.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('quick-add').requestSubmit();
      assert(tasks()[1].description === '', 'Description does not leak to next task');
      document.getElementById('quick-add').requestSubmit();
      const quick = document.getElementById('quick-task-title');
      document.getElementById('quick-add-modal').classList.add('is-open');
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
        fs.writeFileSync(path.join(__dirname, '../build/task-description-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
      }
    }
    console.log(await run(`(() => {
      const input = document.getElementById('task-detail-description');
      input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('task-detail-close').click();
      if (document.querySelector('#task-list [data-id="legacy"] .task-description')) throw new Error('Cleared description still visible');
      if (JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].description !== '') throw new Error('Clearing not saved');
      return 'PASS: description can be removed';
    })()`));
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
