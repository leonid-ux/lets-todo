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
  const load = async () => {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    await win.webContents.insertCSS('*, *::before, *::after { animation: none !important; transition: none !important; }');
  };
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
      assert(createBounds.left === 0 && createBounds.top === 38 && Math.abs(createBounds.right - innerWidth) <= 1 && Math.abs(createBounds.bottom - innerHeight) <= 1, 'Task creation fills work area');

      quick.textContent = 'Задача из формы'; quick.dispatchEvent(new Event('input', { bubbles: true }));
      quick.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      const quickDescription = document.getElementById('quick-task-description');
      assert(!quickDescription.hidden && document.activeElement === quickDescription, 'Full form supports Tab');
      quickDescription.value = 'Описание из формы';
      assert(!document.getElementById('quick-add-subtasks'), 'Full creation form has no subtask field');
      document.getElementById('quick-add-modal-form').requestSubmit();
      assert(tasks()[2].description === 'Описание из формы' && quickDescription.hidden && !quickDescription.value, 'Full form saves and clears description');
      assert(tasks()[2].subtasks.length === 0, 'Full form creates a task with an empty checklist');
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
      assert(detailBounds.left === 0 && detailBounds.top === 0 && Math.abs(detailBounds.right - innerWidth) <= 1 && Math.abs(detailBounds.bottom - innerHeight) <= 1, 'Task detail background reaches the upper bar');
      assert(getComputedStyle(document.querySelector('.task-detail-sheet')).borderRadius === '0px', 'Task detail has no floating card corners');
      const taskBack = document.querySelector('#task-detail-close');
      assert(taskBack.getBoundingClientRect().bottom <= name.getBoundingClientRect().top && taskBack.querySelector('[data-icon="arrow-left"], .icon--arrow-left'), 'Task back arrow occupies the row above heading');


      assert(name.closest('header') && name.isContentEditable, 'Title edits directly in header');
      assert(getComputedStyle(input).resize === 'none' && input.getBoundingClientRect().height <= 64, 'Description is compact and cannot be stretched');
      const subtasks = document.querySelector('.task-detail-sheet .subtasks');
      const properties = document.querySelector('.task-detail-sheet .task-detail-quick-properties');
      assert(input.compareDocumentPosition(properties) & Node.DOCUMENT_POSITION_FOLLOWING, 'Properties follow the description');
      assert(properties.compareDocumentPosition(subtasks) & Node.DOCUMENT_POSITION_FOLLOWING, 'Subtask list follows the property chips');
      assert(properties.querySelectorAll(':scope > .record-property-row:not([hidden])').length === 6 && !document.getElementById('task-detail-additional'), 'Task properties share one chip group');
      const scheduleToggle = document.getElementById('task-detail-schedule-toggle');
      const schedule = document.getElementById('task-detail-schedule');
      assert(properties.contains(scheduleToggle), 'Schedule belongs to the property chips');
      scheduleToggle.click();
      const calendar = document.getElementById('task-property-popover');
      assert(!calendar.hidden && calendar.querySelector('[data-date-value]'), 'Date property opens the shared calendar');
      const tags = document.getElementById('task-detail-tag-picker');
      const tagToggle = document.getElementById('task-detail-tag-toggle');
      assert(properties.contains(tagToggle) && tags.hidden, 'Tags picker starts closed');
      tagToggle.click();
      assert(!tags.hidden && tags.matches(':popover-open') && schedule.hidden, 'Tags use the same anchored menu as other properties');
      const step = document.getElementById('subtask-title');
      assert(!step.form.hidden && subtasks.contains(step) && !subtasks.querySelector('button') && subtasks.querySelector('h3').textContent === 'Подзадачи', 'The checklist has one inline entry and no add button');
      const addRow = step.closest('label');
      const before = addRow.getBoundingClientRect();
      step.closest('label').click();
      assert(document.activeElement === step && tags.hidden, 'Clicking the row focuses the entry directly');
      assert(Math.abs(addRow.getBoundingClientRect().height - before.height) < .5, 'Focusing the entry does not resize it');
      const beforeSubmit = addRow.getBoundingClientRect().top;
      step.value = 'Первый шаг'; step.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].subtasks[0].title === 'Первый шаг', 'Inline subtask saves on Enter');
      const savedHeight = document.querySelector('#subtask-list .subtask-row').getBoundingClientRect().height;
      assert(Math.abs(savedHeight - before.height) < .5 && Math.abs(addRow.getBoundingClientRect().top - beforeSubmit - savedHeight) < .5, 'The saved row matches the entry height without adding extra spacing');
      assert(document.activeElement === step && !step.value && !step.form.hidden, 'Enter leaves an empty focused input for the next subtask');
      tagToggle.focus();
      if (!document.hasFocus()) step.dispatchEvent(new FocusEvent('blur'));
      assert(!step.form.hidden && !step.value, 'Leaving the entry keeps the empty row visible');
      const progress = document.getElementById('task-detail-progress');
      const complete = document.getElementById('task-detail-complete');
      const completionHint = document.getElementById('task-detail-complete-hint');
      assert(progress.closest('header').nextElementSibling.id === 'subtask-list' && progress.querySelector('strong').textContent === '0/1', 'Progress appears in the heading above the checklist');
      assert(complete.closest('footer') && complete.disabled && !completionHint.hidden, 'Completion and its blocking reason appear together');
      document.querySelector('#subtask-list input').click();
      assert(!complete.disabled && completionHint.hidden, 'Completing the last subtask enables the main action');
      complete.click();
      assert(document.getElementById('task-detail-complete-label').textContent === 'Выполнено' && !document.getElementById('task-detail-complete-icon').hidden, 'Completion shows its state in the same button');
      complete.click();
      const repeat = document.getElementById('task-repeat-label');
      const repeatChip = repeat.closest('.task-detail-select-chip');
      const emptyRepeatWidth = repeatChip.getBoundingClientRect().width;
      assert(emptyRepeatWidth <= properties.clientWidth && repeatChip.querySelector('.task-detail-chip-label').textContent === repeat.selectedOptions[0].textContent, 'Repeat chip shows its current value');
      repeat.value = 'каждый день'; repeat.dispatchEvent(new Event('change', { bubbles: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].recurrence.type === 'daily', 'Repeat selection saves rule');
      assert(repeatChip.querySelector('.task-detail-chip-label').textContent === 'Каждый день' && repeatChip.classList.contains('has-value'), 'Selected repeat shows its current value');
      repeat.value = ''; repeat.dispatchEvent(new Event('change', { bubbles: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].recurrence === null && repeat.value === '', 'No repeat clears rule');
      assert(repeatChip.getBoundingClientRect().width === emptyRepeatWidth, 'Clearing repeat restores compact width');
      const reminder = document.getElementById('task-reminder');
      reminder.value = '30'; reminder.dispatchEvent(new Event('change', { bubbles: true }));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].reminderMinutes === 30, 'Reminder saves');
      assert(reminder.closest('.task-detail-select-chip').classList.contains('has-value'), 'Selected reminder uses its filled color');
      name.textContent = 'Обновлённое название завтра #Дизайн #дизайн #работа'; name.dispatchEvent(new FocusEvent('blur'));
      const renamed = JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0];
      assert(renamed.title === 'Обновлённое название завтра' && renamed.tags.join(',') === 'дизайн,работа', 'Header title parses hashtags and keeps other text');

      const description = 'Контекст большой задачи\\n<img src=x onerror="window.descriptionInjected=true">\\nОжидаемый результат: готовый макет';
      const emptyHeight = input.getBoundingClientRect().height;
      const initialTagsTop = properties.getBoundingClientRect().top;
      input.focus(); input.value = description; input.dispatchEvent(new Event('input', { bubbles: true }));
      assert(document.activeElement === input, 'Typing preserves editor focus');
      const grown = input.getBoundingClientRect();
      assert(grown.height > emptyHeight && properties.getBoundingClientRect().top - initialTagsTop >= grown.height - emptyHeight - 1, 'Adding lines grows the description and moves the property chips below it');
      input.blur();
      if (!document.hasFocus()) input.dispatchEvent(new FocusEvent('blur'));
      assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].description === description, 'Leaving the editor saves the description');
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
      if (input.scrollHeight > input.clientHeight + 1) throw new Error('Long descriptions still scroll inside the editor');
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
    win.setContentSize(320, 900);
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    console.log(await run(`(() => {
      const input = document.getElementById('task-detail-description');
      const properties = document.querySelector('.task-detail-sheet .task-detail-quick-properties');
      const initialHeight = input.getBoundingClientRect().height;
      const previousTagsTop = properties.getBoundingClientRect().top;
      input.value = 'Короткая подпись'; input.dispatchEvent(new Event('input', { bubbles: true }));
      const shortHeight = input.getBoundingClientRect().height;
      if (shortHeight >= initialHeight || properties.getBoundingClientRect().top >= previousTagsTop) throw new Error('Shortening the description does not move the chips up');
      const multiline = 'Проверить, как подпись переносится на узком экране и сдвигает теги. '.repeat(3).trim();
      input.value = multiline; input.dispatchEvent(new Event('input', { bubbles: true }));
      if (input.getBoundingClientRect().height <= shortHeight || properties.getBoundingClientRect().top < input.getBoundingClientRect().bottom) throw new Error('Soft wrapping does not push the property chips down at 320px');
      input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
      if (input.getBoundingClientRect().height > shortHeight + 1) throw new Error('An empty description is taller than one row');
      input.dispatchEvent(new FocusEvent('blur'));
      document.getElementById('task-detail-close').click();
      if (document.querySelector('#task-list [data-id="legacy"] .task-description')) throw new Error('Cleared description still visible');
      if (JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].description !== '') throw new Error('Clearing not saved');

      document.querySelector('#task-list [data-id="legacy"]').click();
      document.getElementById('task-detail-tag-toggle').click();
      const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      esc();
      if (!document.getElementById('task-detail-tag-picker').hidden || !document.getElementById('task-detail-modal').classList.contains('is-open')) throw new Error('Escape must first close tag picker');
      esc();
      if (document.getElementById('task-detail-modal').classList.contains('is-open')) throw new Error('Escape must leave task detail');
      return 'PASS: description can be removed';
    })()`));
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
