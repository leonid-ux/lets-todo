// Run with: node scripts/task-properties-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-properties-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 850, webPreferences: { partition: `properties-${Date.now()}`, backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`try { ${code} } catch (error) { ({ uiTestError: error.stack || String(error) }); }`, true);
    if (result?.uiTestError) throw new Error(result.uiTestError);
    return result;
  };
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  const errors = [];
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon|ERR_/i.test(event.message)) errors.push(event.message); });
  try {
    await load();
    await run(`localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([
      { id: 'inline', title: 'Проверить inline editing', dueDate: '2024-02-28', dueTime: '13:00', endTime: '14:00', priority: 'urgent', tags: ['dicom', 'работа'], reminderMinutes: 10, reminderSentFor: 'old', inputParsed: true, subtasks: [{ id: 'step', title: 'Проверить шаг', completed: false }] },
      { id: 'other', title: 'Другая задача', dueDate: null, priority: 'important', tags: ['Дизайн', '<unsafe>'], inputParsed: true, subtasks: [] },
      { id: 'remove', title: 'Удалить теги', dueDate: null, tags: ['работа', 'только'], inputParsed: true, subtasks: [] },
      { id: 'archived', title: 'Архивная задача', completed: true, completedAt: Date.now() - 86400000 * 2, dueDate: '2024-02-28', dueTime: '12:00', priority: 'urgent', tags: ['dicom'], inputParsed: true, subtasks: [] }
    ]));`);
    await load();
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const click = selector => { const element = $(selector); assert(element, 'Missing ' + selector); element.click(); };
      const stored = id => JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.id === id);
      const menu = () => $('#task-property-popover');
      const isOpen = () => menu().matches(':popover-open');
      const context = node => node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 210 }));
      const openDate = (selector = '#task-list [data-id="inline"]') => {
        context($(selector));
        [...menu().querySelectorAll('[role="menuitem"]')].find(item => item.textContent === 'Изменить дату…').click();
      };
      const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert(!document.querySelector('[data-action="remove-tag"], .task-tag-remove'), 'No removal controls in task rows');
      for (const badge of document.querySelectorAll('#task-list .due-badge, #task-list .task-tag')) assert(getComputedStyle(badge).backgroundColor === 'rgba(0, 0, 0, 0)', 'Task date, overdue and tag badges have no background');

      const pick = tag => [...document.querySelectorAll('#task-detail-tags input')].find(input => input.dataset.pickTag === tag);
      const row = $('#task-list [data-id="remove"]');
      const tag = row.querySelector('.task-tag');
      tag.click();
      assert(!isOpen() && !$('#task-detail-modal').classList.contains('is-open'), 'Tags on the main screen are read-only');
      assert(getComputedStyle(tag).fontWeight === '400', 'Tag text uses regular weight');
      context(tag);
      assert(isOpen() && menu().getAttribute('role') === 'menu', 'Right-click opens the task actions');
      assert(!$('#task-detail-modal').classList.contains('is-open'), 'Right-click alone leaves the detail closed');
      const actions = [...menu().querySelectorAll('[role="menuitem"]')];
      assert(!actions.some(item => item.textContent === 'Теги…'), 'Tag editing is absent from the task context menu');
      actions.find(item => item.textContent === 'Открыть задачу').click();
      click('#task-detail-tag-toggle');
      assert($('#task-detail-modal').classList.contains('is-open') && $('#task-detail-tag-picker').matches(':popover-open'), 'Tags open inside task detail');
      assert(pick('работа').checked && pick('только').checked, 'Editor shows selected tags');
      pick('работа').click();
      assert(stored('remove').tags.join('|') === 'только' && stored('inline').tags.includes('работа'), 'Deselect removes tag only from edited task');
      pick('только').click();
      assert(!stored('remove').tags.length, 'Last tag can be removed in editor');
      click('#task-detail-close');
      assert(!$('#task-detail-tag-picker').matches(':popover-open') && $('#task-detail-modal').classList.contains('is-open'), 'A click outside the tag picker leaves the task open');
      click('#task-detail-close');
      const date = $('#task-list [data-id="inline"] .due-badge--date');
      assert(date.matches('span.overdue'), 'Overdue date is a passive label');
      date.click();
      assert(!isOpen() && !$('#task-detail-modal').classList.contains('is-open'), 'Date label does not handle left-click');
      const time = $('#task-list [data-id="inline"] .due-badge--time');
      assert(time.matches('span:not([tabindex])') && time.textContent.includes('13:00–14:00'), 'Home time range is a passive label');
      time.click();
      assert(!isOpen() && !$('#task-detail-modal').classList.contains('is-open'), 'Time label does not handle left-click');
      const priorityLabel = $('#task-list [data-id="inline"] .priority-badge');
      assert(priorityLabel.matches('span:not([tabindex])') && getComputedStyle(priorityLabel).cursor === 'default', 'Home priority is a passive label');
      priorityLabel.click();
      assert(!isOpen() && !$('#task-detail-modal').classList.contains('is-open'), 'Priority label does not handle left-click');
      click('#task-list [data-id="inline"] .task-title');
      const priorityButton = $('#task-detail-priority');
      click('#task-detail-priority');
      assert(isOpen() && $('#task-detail-modal').classList.contains('is-open'), 'Priority opens a popover within the task card');
      const rect = menu().getBoundingClientRect();
      assert(rect.left >= 8 && rect.right <= innerWidth - 7 && rect.top >= 8 && rect.bottom <= innerHeight - 7, 'Priority stays inside viewport');
      const before = localStorage.getItem('lets-todo.tasks.v1');
      esc(); assert(!isOpen() && document.activeElement === priorityButton, 'Escape closes and returns focus');
      assert(localStorage.getItem('lets-todo.tasks.v1') === before, 'Dismissal does not save');
      click('#task-detail-priority'); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }));
      assert(!isOpen(), 'Outside pointer closes');
      click('#task-detail-priority'); click('#task-detail-priority'); assert(!isOpen(), 'Same trigger dismisses the popover');
      click('#task-detail-close');
      openDate();
      assert(menu().querySelector('[data-date-value="2024-02-29"]'), 'Leap day available');
      click('#task-property-popover [data-month="1"]');
      assert(menu().querySelector('[data-date-value="2024-03-31"]'), 'Month navigation');
      click('#task-property-popover [data-month="-1"]');
      click('#task-property-popover [data-date-value="2024-02-29"]');
      assert(!isOpen() && stored('inline').dueDate === '2024-02-29', 'Date autosaves and closes');
      assert(stored('inline').dueTime === '13:00' && stored('inline').endTime === '14:00', 'Date preserves time range');
      assert(stored('inline').reminderSentFor === null && stored('inline').reminderMinutes === 10, 'Schedule rearms existing reminder');
      openDate(); click('#task-property-popover [data-property-clear]');
      assert(stored('inline').dueDate === null && stored('inline').dueTime === '13:00', 'Date removal works with time set');
      assert(!$('#task-list [data-id="inline"] .due-badge--date') && !document.querySelector('.due-badge--undated'), 'Undated task has no date badge');
      click('#task-list [data-id="inline"] .task-title'); click('#task-detail-schedule-toggle');
      const input = $('#task-detail-time'); input.value = '15:45'; input.dispatchEvent(new Event('change', { bubbles: true }));
      assert(stored('inline').dueTime === '15:45' && stored('inline').dueDate, 'Time in the card autosaves with existing date fallback');
      input.value = ''; input.dispatchEvent(new Event('change', { bubbles: true }));
      assert(stored('inline').dueTime === null && stored('inline').endTime === null, 'Time removal in the card clears end time');
      for (const priority of ['important', 'not-urgent', 'urgent']) {
        click('#task-detail-priority'); click('#task-property-popover [data-priority-value="' + priority + '"]');
        assert(stored('inline').priority === priority && !isOpen(), 'Priority ' + priority + ' autosaves');
      }
      click('#task-detail-tag-toggle');
      assert(pick('dicom').checked && pick('работа').checked && !pick('Дизайн').checked, 'Editor offers all available tags');
      pick('Дизайн').click();
      assert(stored('inline').tags.includes('Дизайн') && stored('inline').tags.includes('работа'), 'Selecting preserves other tags');
      assert(!document.querySelector('#task-detail-tags unsafe'), 'Tag text escaped');
      pick('dicom').click(); pick('работа').click(); pick('Дизайн').click();
      const tagInput = $('#task-detail-new-tag'); tagInput.value = 'новый';
      click('#task-detail-add-tag');
      assert(stored('inline').tags.join('|') === 'новый' && pick('новый').checked, 'Editor creates and selects new tag');
      pick('новый').click();
      assert(stored('inline').tags.length === 0, 'Editor removes tag');
      click('#task-detail-close');
      click('#task-detail-priority'); click('#task-property-popover [data-property-clear]');
      assert(stored('inline').priority === null, 'Priority removal');
      assert($('#task-detail-modal').classList.contains('is-open'), 'Task body still opens full editor');
      const detailTime = $('#task-detail-time'); detailTime.value = '16:15'; detailTime.dispatchEvent(new Event('change', { bubbles: true }));
      assert(stored('inline').dueTime === '16:15', 'Full editor shares saving logic');
      click('#task-detail-close');
      const subtask = $('#task-list [data-id="inline"] .subtask-check');
      context(subtask);
      assert(isOpen() && menu().getAttribute('role') === 'menu', 'Right-click over a subtask opens actions for its parent');
      esc();
      subtask.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      assert(!$('#task-detail-modal').classList.contains('is-open'), 'Space on subtask never opens modal');
      click('#task-list [data-id="inline"] .subtask-check');
      assert(stored('inline').subtasks[0].completed, 'Subtask completion still works');
      click('#open-profile'); click('[data-profile-page="archive"]');
      openDate('#archive-list [data-id="archived"]');
      assert(isOpen() && menu().closest('#workspace-dialog'), 'Archive popover is interactive above dialog');
      esc(); assert($('#workspace-dialog').open && !isOpen(), 'Escape leaves archive open');
      click('#archive-list [data-id="archived"] [data-action="time"]');
      assert(isOpen() && menu().querySelector('input[type="time"]'), 'Archive time remains editable');
      esc();
      click('#archive-list [data-id="archived"] [data-action="priority"]');
      click('#task-property-popover [data-priority-value="important"]');
      assert(stored('archived').priority === 'important' && $('#workspace-dialog').open, 'Archive edit saves without leaving dialog');
      click('#archive-list [data-id="archived"] .task-title');
      pick('dicom').click(); click('#task-detail-close'); click('#task-detail-close');
      assert(!stored('archived').tags.length && $('#workspace-dialog').open, 'Archive tag editing returns to archive dialog');
      click('#workspace-dialog-close');

      context($('#task-list [data-id="other"] .task-title'));
      const composer = $('#task-title'); composer.textContent = 'Обсудить завтра'; composer.dispatchEvent(new InputEvent('input', { bubbles: true }));
      click('#task-title .composer-highlight--date');
      assert(!isOpen() && $('#composer-token-menu').hidden, 'First click only closes the task property');
      click('#task-title .composer-highlight--date');
      assert(!$('#composer-token-menu').hidden, 'Second click opens the composer menu');
      $('#task-list [data-id="other"] .task-title').click();
      assert(!isOpen() && $('#composer-token-menu').hidden, 'First click dismisses the composer menu');
      composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      context($('#task-list [data-id="other"] .task-title'));
      assert(isOpen() && $('#composer-token-menu').hidden, 'Property closes composer popover');
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: localStorage.getItem('lets-todo.tasks.v1') }));
      assert(!isOpen(), 'External rerender closes stale popover');
      return 'PASS: inline properties, autosave, dismissal, search, archive, keyboard, full editor, and popover exclusivity';
    })()`));
    await load();
    await run(`if (JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.id === 'remove').tags.length) throw new Error('Removed tags returned after reload');`);
    await run(`if (JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).find(task => task.id === 'inline').dueTime !== '16:15') throw new Error('Inline edit lost after reload');`);
    await run(`document.querySelector('#task-list [data-id="other"] .task-title').click(); document.querySelector('#task-detail-priority').focus();`);
    // CDP drives native keyboard defaults without showing or focusing a desktop window.
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await run(`if (!document.querySelector('#task-property-popover').matches(':popover-open') || !document.querySelector('#task-detail-modal').classList.contains('is-open')) throw new Error('Native Enter did not open the priority popover within the card');`);
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await run(`if (document.querySelector('#task-property-popover').matches(':popover-open') || document.activeElement.id !== 'task-detail-priority') throw new Error('Native Escape did not close and restore focus');`);
    win.webContents.debugger.detach();
    // Check placement in a compact viewport.
    win.setSize(420, 800);
    await run(`document.querySelector('#task-detail-priority').click()`);
    await new Promise(resolve => setTimeout(resolve, 200));
    await run(`(() => { const rect = document.querySelector('#task-property-popover').getBoundingClientRect(); if (rect.left < 8 || rect.right > innerWidth - 7 || rect.top < 8 || rect.bottom > innerHeight - 7) throw new Error('Compact viewport overflow'); })()`);
    if (process.argv.includes('--screenshots')) {
      fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, '../build/task-properties-preview.png'), (await win.webContents.capturePage()).toPNG());
    }
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS: persistence after reload, native keyboard activation and compact viewport');
    app.exit(0);
  } catch (error) { console.error(error); if (errors.length) console.error(errors.join('\n')); app.exit(1); }
});
