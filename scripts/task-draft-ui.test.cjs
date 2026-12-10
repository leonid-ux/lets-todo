// Run with: node scripts/task-draft-ui.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-draft-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { partition: `draft-${Date.now()}`, backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (error) { return { testError: error.stack }; } })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    console.log(await run(`(async () => {
      const $ = id => document.getElementById(id);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const set = (id, value) => { const input = $(id); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
      const title = value => { $('task-title').textContent = value; $('task-title').dispatchEvent(new InputEvent('input', { bubbles: true })); };
      const stored = () => JSON.parse(localStorage.getItem('lets-todo.tasks.v1') || '[]');
      assert($('task-draft-options').hidden, 'Initially collapsed');
      document.querySelector('#quick-add > .ui-button').click();
      assert(!$('task-draft-options').hidden && $('task-draft-description').hidden, 'Plus reveals options while keeping description hidden');
      assert(!$('quick-add-modal').classList.contains('is-open') && !stored().length, 'Expands inline without creating empty task');
      assert(document.querySelector('[data-draft-option="date"] [data-draft-label]').textContent === 'Дата' && document.querySelector('[data-draft-option="time"] [data-draft-label]').textContent === 'Время' && document.querySelector('[data-draft-option="repeat"] [data-draft-label]').textContent === 'Повтор', 'Compact empty labels');
      assert($('draft-property-editor').hidden, 'Property controls remain hidden until requested');
      title('Обсудить завтра в 18:30 #проект важно');
      assert($('draft-time').value === '18:30' && $('draft-priority').value === 'important' && $('draft-tags').value === '#проект', 'Text parsing updates controls');
      set('draft-date', '2026-12-20'); set('draft-time', '09:15'); set('draft-end-time', '10:00');
      set('draft-priority', 'urgent'); set('draft-repeat', 'каждую неделю'); set('draft-reminder', '30');
      set('draft-tags', '#работа, #проект, #работа'); set('task-draft-description', 'Подготовить вопросы');
      set('draft-subtasks', 'Открыть макет\\nПозвать команду');
      title('Обсудить макет завтра в 18:30 #проект важно');
      assert($('draft-time').value === '09:15', 'Manual values survive further title edits');
      document.querySelector('[data-draft-option="tags"]').click();
      assert($('draft-property-editor').matches(':popover-open') && !$('draft-tags').closest('[data-draft-editor-field]').hidden, 'Tag chip opens only its editor');
      $('task-title').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 30));
      assert(!$('task-draft-options').hidden && $('task-title').textContent, 'Moving between controls preserves draft');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert($('draft-property-editor').hidden && $('task-title').textContent, 'Escape closes editor and preserves draft');
      assert(document.querySelector('[data-draft-option="time"]').textContent.includes('09:15'), 'Chip shows current value');
      document.querySelector('#quick-add > .ui-button').click();
      const task = stored().at(-1);
      assert(task.title === 'Обсудить макет' && task.description === 'Подготовить вопросы', 'Clean title and description saved');
      assert(task.dueDate === '2026-12-20' && task.dueTime === '09:15' && task.endTime === '10:00', 'Explicit schedule overrides title');
      assert(task.priority === 'urgent' && task.reminderMinutes === 30 && task.recurrence.type === 'weekly', 'Priority, reminder and repeat saved');
      assert(task.tags.join(',') === 'работа,проект' && task.subtasks.length === 2 && !task.subtasks[0].completed, 'Tags deduplicated and subtasks created');
      assert(!$('task-title').textContent && !$('draft-time').value && !$('draft-subtasks').value, 'Fields clear after creation');
      title('Следующий черновик'); set('draft-tags', '#новый');
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      assert($('task-draft-options').hidden && $('task-draft-description').hidden && !$('task-title').textContent && !$('draft-tags').value, 'Outside click resets and collapses');
      $('task-title').click(); title('Ещё черновик');
      $('header-settings').focus(); $('task-title').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 30));
      assert($('task-draft-options').hidden && !$('task-title').textContent, 'Leaving by keyboard resets and collapses');
      $('task-title').click(); title('Проверить форму');
      return 'PASS: inline expansion, parsing, explicit properties, subtasks, creation and reset';
    })()`));
    console.log(await run(`(() => {
      const assert = (value, message) => { if (!value) throw new Error(message); };
      assert(!document.getElementById('draft-tag-list'), 'No duplicate checkbox list below expanded creation');
      document.querySelector('[data-draft-option="tags"]').click();
      const choices = document.getElementById('draft-editor-tag-choices');
      assert(document.getElementById('draft-property-editor').matches(':popover-open') && [...choices.querySelectorAll('input')].some(input => input.dataset.pickTag === 'работа'), 'Existing tags available inside tag picker');
      assert(getComputedStyle(choices).display === 'grid' && getComputedStyle(choices).gridTemplateColumns.split(' ').length === 1, 'Tag choices form a single table column');
      const pick = [...choices.querySelectorAll('input')].find(input => input.dataset.pickTag === 'работа'); pick.click();
      assert(!document.getElementById('task-draft-options').hidden && document.getElementById('draft-tags').value.includes('работа'), 'Selection updates draft without closing it');
      document.getElementById('quick-add').requestSubmit();
      const task = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1);
      assert(task.tags.join() === 'работа', 'Tag picker selection saved with task');
      document.getElementById('task-title').click();
      return 'PASS: tag table opens on demand and selection persists';
    })()`));
    for (const width of [1100, 390]) {
      win.setSize(width, 900);
      await new Promise(resolve => setTimeout(resolve, 200));
      await run(`(() => {
        const form = document.getElementById('quick-add');
        if (form.scrollWidth > form.clientWidth || document.documentElement.scrollWidth > innerWidth) throw new Error('Composer overflows');
        const buttons = [...document.querySelectorAll('[data-draft-option]')];
        if (buttons.some(button => Math.abs(button.getBoundingClientRect().top - buttons[0].getBoundingClientRect().top) > 1)) throw new Error('Options wrap to multiple rows');
        if (form.getBoundingClientRect().height > 160) throw new Error('Composer is too tall');
        document.getElementById('task-title').focus(); buttons.at(-1).focus();
        if (buttons.at(-1).getBoundingClientRect().right > document.getElementById('task-draft-options').getBoundingClientRect().right + 1) throw new Error('Keyboard cannot reach last chip');
      })()`);
    }
    console.log('PASS: desktop and mobile layout');
    if (process.argv.includes('--screenshots')) {
      await run(`document.getElementById('task-title').focus()`);
      await new Promise(resolve => setTimeout(resolve, 400));
      await win.webContents.capturePage();
      await new Promise(resolve => setTimeout(resolve, 100));
      fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, '../build/task-creation-tags-390.png'), (await win.webContents.capturePage()).toPNG());
    }
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
