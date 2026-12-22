const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-property-rows-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 390, height: 900, webPreferences: { offscreen: true, backgroundThrottling: false } });
  win.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message); });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { const assert = (ok, text) => { if (!ok) throw new Error(text); }; const $ = selector => document.querySelector(selector); ${code} } catch(error) { return { testError: error.stack }; } })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 220));
  const capture = async name => { fs.mkdirSync(path.join(__dirname, "../test-artifacts"), { recursive: true });
    await win.webContents.capturePage(); await settle();
    fs.writeFileSync(path.join(__dirname, "../test-artifacts", `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  try {
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    await run(`localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([{ id: 'existing', title: 'Проверить новый интерфейс', description: 'Подпись задачи', dueDate: new Date().toLocaleDateString('en-CA'), dueTime: '15:30', priority: 'important', tags: ['дизайн'], reminderMinutes: 60, inputParsed: true, subtasks: [{ id: 'child', title: 'Проверить подзадачи', completed: false }] }]));`);
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    await run(`assert(window.letsTodoPropertyRows, 'Shared component loaded'); assert($('#task-list .task'), 'Tasks render'); $('#task-list .task').click(); assert($('#task-detail-modal').classList.contains('is-open'), 'Task detail opens'); assert($('#task-detail-modal .record-property-row').textContent.includes('Дата'), 'Property rows render');`);
    await capture('property-task-dark');
    await run(`$('#task-detail-schedule-toggle').click(); assert($('#task-property-popover').matches(':popover-open') && $('#task-property-popover .task-property-calendar'), 'Date calendar opens'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); $('#task-detail-time-toggle').click(); $('#task-property-popover [data-time-part="hour"]').value = '16'; $('#task-property-popover [data-time-part="minute"]').value = '00'; $('#task-property-popover form').requestSubmit(); assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].dueTime === '16:00', 'Time saves'); $('#task-detail-close').click(); $('#add-habit-entry').click(); assert($('#habit-editor-modal .record-property-field'), 'Habit editor rows'); assert($('#habit-schedule-time').getBoundingClientRect().width > 0, 'Habit time stays visible');`);
    await capture('property-habit-dark');
    await run(`const type = $('#habit-editor-type').closest('details'); assert(type.classList.contains('has-dropdown'), 'Creation type has a dropdown'); type.querySelector('summary').click();`);
    await settle();
    await run(`const type = $('#habit-editor-type').closest('details'); const popup = type.querySelector('[popover]'); assert(popup.matches(':popover-open') && type.querySelector('.icon--chevron-down'), 'Type chip opens its dropdown'); const rect = popup.getBoundingClientRect(); assert(rect.left >= 8 && rect.right <= innerWidth-7 && rect.top >= 8, 'Type dropdown fits'); $('[data-entry-type="timer"]').click();`);
    await settle();
    await run(`const type = $('#habit-editor-type').closest('details'); assert(!type.open && type.querySelector('.record-property-value').textContent === 'Таймер', 'Type choice updates chip and closes dropdown'); type.querySelector('summary').click();`);
    await settle();
    await run(`$('[data-entry-type="habit"]').click();`);
    await settle();
    await run(`$('#habit-editor-type').closest('details').querySelector('summary').click();`);
    await settle();
    await run(`$('[data-entry-type="scale"]').click();`);
    await settle();
    await run(`assert(!$('#scale-editor').closest('details') && !$('#scale-editor').hidden, 'State list is shown directly');`);
    await settle();
    await run(`assert($('#scale-level-list').getBoundingClientRect().width > 0 && $('#scale-level-list').children.length >= 2, 'State levels are visible without a chip'); $('#habit-editor-type').closest('details').querySelector('summary').click();`);
    await settle();
    await run(`assert($('#habit-editor-type').closest('details').querySelector('[popover]').matches(':popover-open'), 'Type menu still opens beside standalone fields'); $('[data-entry-type="habit"]').click();`);
    await settle();
    await run(`$('#habit-goal-mode-field').closest('details').querySelector('summary').click();`);
    await settle();
    await run(`$('[name="habit-goal-mode"][value="count"]').click(); $('#habit-goal').value = ''; $('#habit-name').value = 'Валидация'; $('#habit-goal-mode-field').closest('details').querySelector('[data-property-done]').click(); $('#habit-editor-form').requestSubmit(); assert(!$('#habit-goal').validity.valid && $('#habit-editor-modal').classList.contains('is-open'), 'Invalid goal prevents saving'); assert($('#habit-goal-mode-field').closest('details').querySelector('[popover]').matches(':popover-open'), 'Validation opens the invalid chip editor'); $('#habit-goal').value = '4'; $('#habit-goal').dispatchEvent(new Event('input',{bubbles:true})); $('#habit-goal-mode-field').closest('details').querySelector('[data-property-done]').click();`);
    await run(`$('#habit-goal-mode-field').closest('details').open = true; $('[name="habit-goal-mode"][value="count"]').click(); $('#habit-goal').value = '4'; $('#habit-goal').dispatchEvent(new Event('input', { bubbles: true })); assert($('#habit-goal-mode-field').closest('details').querySelector('.record-property-value').textContent.includes('4'), 'Goal summary updates'); $('#habit-schedule-fields').closest('details').open = true; $('#habit-schedule-mode').value = 'weekly'; $('#habit-schedule-mode').dispatchEvent(new Event('change', { bubbles: true })); $('#habit-schedule-target').value = '3'; $('#habit-schedule-time').value = '09:00'; $('#habit-name').value = 'Вода'; $('#habit-editor-description').value = 'Четыре стакана'; $('#habit-editor-form').requestSubmit(); const entry = JSON.parse(localStorage.getItem('lets-todo.habits.v1'))[0]; assert(entry.goal === 4 && entry.habitTime === '09:00' && entry.scheduleHistory.at(-1).target === 3, 'Habit controls save'); $('[data-entry-id="'+entry.id+'"] [data-open-entry]').click(); assert($('#habit-detail-properties .record-property-row'), 'Habit detail rows');`);
    await capture('property-habit-detail-dark');
    await run(`const kind = $('#habit-detail-kind'); assert(kind.matches('span.record-property-static') && !kind.matches('button, [data-edit-habit-part]'), 'Saved type is a static chip'); kind.click(); assert(!document.querySelector(':popover-open'), 'Saved type does not open an editor');`);
    await run(`$('#habit-detail-properties [data-edit-habit-part="time"]').click(); const form = $('#habit-property-popover form'); form.querySelector('[data-time-part="hour"]').value = '10'; form.querySelector('[data-time-part="minute"]').value = '00'; form.requestSubmit(); assert(JSON.parse(localStorage.getItem('lets-todo.habits.v1'))[0].habitTime === '10:00', 'Habit time edits inline'); $('#habit-detail-page [data-page="tasks"]').click(); window.letsTodoTaskBridge.add(); assert($('#quick-add-modal').classList.contains('is-open'), 'Full task creation opens');`);
    await capture('property-task-create-dark');
    await run(`const input = $('#quick-task-title'); input.textContent = 'Купить продукты завтра в 18:30 #дом важно каждый день'; input.dispatchEvent(new InputEvent('input', { bubbles: true })); assert($('#quick-add-time').value === '18:30', 'Recognized time is visible'); $('#quick-add-time').value = '19:00'; $('#quick-add-time').dispatchEvent(new Event('input', { bubbles: true })); $('#quick-add-priority').value = 'urgent'; $('#quick-add-priority').dispatchEvent(new Event('input', { bubbles: true })); $('#quick-add-reminder').value = '60'; $('#quick-task-description').value = 'Проверка описания'; $('#quick-add-modal-form').requestSubmit(); const task = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1); assert(task.dueTime === '19:00' && task.priority === 'urgent' && task.reminderMinutes === 60 && task.tags.includes('дом') && task.recurrence && task.description === 'Проверка описания', 'Full task preserves manual fields, NLP, tags, recurrence and description');`);
    await run(`window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'tasks' }));`);
    await settle();
    await run(`const input = $('#task-title'); input.focus();input.click(); input.textContent = 'Написать отчёт завтра в 13:15 #работа важно'; input.dispatchEvent(new InputEvent('input', { bubbles: true })); assert($('#task-draft-options').querySelectorAll('.record-property-row').length === 6, 'Main quick input uses the same rows'); $('[data-draft-option="priority"]').click(); $('#task-property-popover [data-choice-value="urgent"]').click(); $('[data-draft-option="reminder"]').click(); $('#task-property-popover [data-choice-value="60"]').click(); assert($('[data-draft-option="reminder"] [data-draft-label]').textContent.includes('1 час'), 'Reminder summary updates'); $('#draft-tags').value = '#работа, #дом'; $('#draft-tags').dispatchEvent(new Event('input', { bubbles: true })); assert($('#quick-add').getBoundingClientRect().height <= innerHeight, 'Expanded quick input fits');`);
    await settle();
    await run(`assert(!document.getElementById("task-draft-options").hidden, "Main parameter rows remain visible ");`);
    await capture('property-main-input-dark');
    await run(`$('#quick-add').requestSubmit(); const task = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1); assert(task.priority === 'urgent' && task.reminderMinutes === 60 && task.dueTime === '13:15' && task.tags.includes('дом'), 'Main quick input saves rows');`);
    for (const android of [false, true]) for (const theme of ['dark', 'light']) for (const width of [320, 390, 1180]) {
      win.setContentSize(width, 900); await settle();
      await run(`document.documentElement.dataset.theme = '${theme}'; document.documentElement.classList.toggle('platform-android', ${android}); if (${android}) document.body.style.setProperty('--record-top','24px'); else document.body.style.removeProperty('--record-top'); window.letsTodoTaskBridge.open('existing');`);
      await settle();
      await run(`const root = $('#task-detail-modal'); assert(root.scrollWidth <= root.clientWidth, 'Task screen fits'); assert([...root.querySelectorAll('.record-property-row')].every(row => row.scrollWidth <= row.clientWidth + 1), 'Task rows fit'); assert(getComputedStyle(root, '::before').position === 'fixed', 'Screen background covers viewport'); const title = $('.window-titlebar'); if (!${android}) assert(document.elementFromPoint(10, 10).closest('.window-titlebar'), 'Window header stays on top'); $('#task-detail-time-toggle').click(); assert($('#task-property-popover [data-time-picker]'), 'Separate time row works'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); $('#task-detail-priority').click(); assert($('#task-property-popover').matches(':popover-open'), 'Priority editor works'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); $('#task-detail-close').click(); $('#add-habit-entry').click(); assert($('#habit-schedule-time').getBoundingClientRect().width > 0, 'Habit time visible');`);
      if (!android) await capture(`property-habit-${theme}-${width}`);
      await run(`assert($('#habit-editor-form').scrollWidth <= $('#habit-editor-form').clientWidth, 'Habit creation fits'); $('#habit-editor-type').closest('details').querySelector('summary').click(); assert($('#habit-editor-type').closest('details').open, 'Type row opens'); $('[data-entry-type="timer"]').click(); assert(!$('#habit-timer-goal-field').hidden && !$('#habit-timer-goal-field').closest('details'), 'Timer time is standalone'); $('[data-entry-type="scale"]').click(); assert(!$('#scale-editor').hidden && $('#scale-level-list').children.length >= 2, 'State levels available directly'); $('[data-entry-type="event"]').click(); assert(!$('#habit-editor-details').hidden, 'Event description available'); $('#habit-editor-modal [data-editor-close]').click(); window.letsTodoTaskBridge.add();`);
      await settle();
      await run(`const root = $('#quick-add-modal'); assert(root.scrollWidth <= root.clientWidth, 'Task creation fits'); assert([...root.querySelectorAll('.record-property-row')].every(row => row.scrollWidth <= row.clientWidth+1), 'Creation rows fit'); assert($('#quick-task-title').getBoundingClientRect().height > 0, 'Task title visible');`);
      if (!android) await capture(`property-task-create-${theme}-${width}`);
      await run(`$('#quick-add-close').click();`);
      console.log('PASS '+(android ? 'Android CSS' : 'Desktop')+' '+theme+' '+width);
    }
    await win.loadFile(path.resolve(__dirname, '../src/index.html'), { hash: 'quick-add', query: { profileTest: 'standalone' } });
    await settle();
    await run(`assert(document.body.classList.contains('quick-window'), 'Quick window mode'); assert($('#quick-add-modal-form').contains($('#quick-task-title')) && $('#quick-task-title').getBoundingClientRect().height > 0, 'Standalone title stays visible'); assert($('#quick-task-tag-toggle').getBoundingClientRect().height > 0, 'Standalone tags are available'); const input = $('#quick-task-title'); input.textContent = 'Простой текст'; input.dispatchEvent(new InputEvent('input', { bubbles: true })); $('#quick-add-modal-form').requestSubmit(); assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1).title === 'Простой текст', 'Standalone task saves');`);
    console.log('PASS task and habit rows, native date/time, counted and weekly habit saving');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
