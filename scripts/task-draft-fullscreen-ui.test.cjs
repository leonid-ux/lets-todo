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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-draft-fullscreen-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 390, height: 900, webPreferences: { offscreen: true, backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(() => { try {
      const $ = id => document.getElementById(id);
      const assert = (ok, message) => { if (!ok) throw new Error(message); };
      const source = input => [...input.childNodes].map(node => node.dataset?.raw || node.textContent).join('');
      ${code}
    } catch (error) { return { failure: error.stack }; } })()`, true);
    if (result?.failure) throw new Error(result.failure);
  };
  try {
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    await run(`const title = $('task-title');
      const collapsedForm = $('quick-add').getBoundingClientRect();
      const collapsedPlus = $('quick-add').querySelector(':scope > button').getBoundingClientRect();
      const collapsedRight = collapsedForm.right - collapsedPlus.right;
      const collapsedBottom = collapsedForm.bottom - collapsedPlus.bottom;
      title.click();
      assert($('quick-add').classList.contains('is-expanded'), 'Composer expands');
      assert(getComputedStyle($('task-draft-expand')).display !== 'none', 'Full screen action is visible');
      assert(getComputedStyle(document.querySelector('.quick-add-plus')).display !== 'none', 'Plus remains visible');
      const expand = $('task-draft-expand').getBoundingClientRect();
      const submit = $('quick-add').querySelector(':scope > button').getBoundingClientRect();
      assert(expand.bottom <= submit.top + 1, 'Expand is above plus');
      const expandedForm = $('quick-add').getBoundingClientRect();
      assert(Math.abs(expandedForm.right - submit.right - collapsedRight) <= 1 && Math.abs(expandedForm.bottom - submit.bottom - collapsedBottom) <= 1, 'Plus keeps its right and bottom inset');
      title.textContent = 'Купить https://example.com завтра в 09:15 #дом';
      title.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
      $('task-draft-description').value = 'Подпись';
      $('draft-priority').value = 'urgent'; $('draft-priority').dispatchEvent(new Event('input', { bubbles: true }));
      $('draft-reminder').value = '30'; $('draft-reminder').dispatchEvent(new Event('input', { bubbles: true }));
      $('task-draft-expand').click();
      assert($('quick-add-modal').classList.contains('is-open'), 'Full screen opens');
      assert(source($('quick-task-title')).includes('https://example.com'), 'Full title and link transfer');
      assert($('quick-task-description').value === 'Подпись', 'Description transfers');
      assert($('quick-add-priority').value === 'urgent' && $('quick-add-reminder').value === '30', 'Manual options transfer');
      assert($('quick-task-tags').querySelector('[data-pick-tag="дом"]')?.checked, 'Tags transfer');
      $('quick-task-description').value = 'Изменённая подпись';
      $('quick-add-time').value = '10:20'; $('quick-add-time').dispatchEvent(new Event('input', { bubbles: true }));
      $('quick-add-priority').value = 'important'; $('quick-add-priority').dispatchEvent(new Event('input', { bubbles: true }));
      $('quick-task-tags').querySelector('[data-pick-tag="дом"]').click();
      $('quick-add-close').click();
      assert(!$('quick-add-modal').classList.contains('is-open'), 'Back closes full screen');
      assert(source($('task-title')).includes('https://example.com') && $('task-draft-description').value === 'Изменённая подпись', 'Back preserves edits');
      assert($('draft-time').value === '10:20' && $('draft-priority').value === 'important' && !$('draft-tags').value, 'Back preserves changed properties');
      assert($('quick-add').classList.contains('is-expanded'), 'Inline draft reopens');
      $('task-draft-expand').click(); $('quick-add-modal-form').requestSubmit();
      const task = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1);
      assert(task.title.includes('https://example.com') && task.dueTime === '10:20' && !task.tags.includes('дом'), 'Title, link, time and edited tags save');
      assert(task.priority === 'important' && task.reminderMinutes === 30 && task.description === 'Изменённая подпись', 'Manual values save');
      assert(!source($('task-title')) && !$('quick-add-modal').classList.contains('is-open'), 'Draft clears after creation');`);
    for (const width of [320, 390, 1180]) for (const android of [false, true]) {
      win.setContentSize(width, 900);
      await new Promise(resolve => setTimeout(resolve, 100));
      await run(`document.documentElement.classList.toggle('platform-android', ${android});
        document.activeElement?.blur(); $('quick-add').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const collapsedForm = $('quick-add').getBoundingClientRect();
        const collapsedPlus = $('quick-add').querySelector(':scope > button').getBoundingClientRect();
        $('task-title').click();
        const form = $('quick-add').getBoundingClientRect();
        const plus = $('quick-add').querySelector(':scope > button').getBoundingClientRect();
        const expand = $('task-draft-expand').getBoundingClientRect();
        assert(plus.right <= form.right + 1 && expand.right <= form.right + 1, 'Actions fit at ${width}px');
        assert(expand.bottom <= plus.top + 1, 'Actions occupy separate rows at ${width}px');
        assert(Math.abs((form.right - plus.right) - (collapsedForm.right - collapsedPlus.right)) <= 1 && Math.abs((form.bottom - plus.bottom) - (collapsedForm.bottom - collapsedPlus.bottom)) <= 1, 'Plus keeps inset at ${width}px');
        $('task-draft-expand').click();
        const full = $('quick-add-modal');
        assert(full.classList.contains('is-open') && full.scrollWidth <= full.clientWidth + 1, 'Full screen fits at ${width}px');`);
      if (process.argv.includes('--capture') && width === 390 && !android) {
        await new Promise(resolve => setTimeout(resolve, 350));
        fs.writeFileSync(path.resolve(__dirname, '../build/task-draft-fullscreen.png'), (await win.webContents.capturePage()).toPNG());
      }
      await run(`$('quick-add-close').click();`);
    }
    console.log('PASS inline/full screen creation, draft transfer and return, Desktop/Android layouts');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
