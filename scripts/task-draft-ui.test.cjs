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
      const originalTheme = document.documentElement.dataset.theme;
      document.documentElement.dataset.theme = 'light';
      const addButton = document.querySelector('#quick-add > .ui-button');
      const buttonStyle = getComputedStyle(addButton);
      assert(buttonStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && buttonStyle.backgroundImage === 'none'
        && buttonStyle.borderTopColor === 'rgba(0, 0, 0, 0)' && buttonStyle.color === 'rgb(187, 37, 57)',
        'In the light theme only the red plus is visible');
      const initialBorder = getComputedStyle($('quick-add')).borderTopColor;
      const filterButton = $('task-filter-button');
      filterButton.click();
      const activeFilterBorder = getComputedStyle(filterButton).borderTopColor;
      $('task-filter-panel').hidePopover();
      addButton.click();
      assert(!$('task-draft-options').hidden && $('task-draft-description').hidden, 'Plus reveals options while keeping description hidden');
      assert($('task-draft-discard').hidden && getComputedStyle(document.querySelector('.quick-add-plus')).display !== 'none',
        'An empty composer keeps the plus and hides discard');
      assert(getComputedStyle($('quick-add')).borderTopColor !== initialBorder, 'The expanded composer highlights its border');
      assert(getComputedStyle($('quick-add')).borderTopColor === activeFilterBorder, 'The filter and composer share an active border');
      const emptyHeight = $('quick-add').getBoundingClientRect().height;
      title('Длинное название задачи '.repeat(24) + 'завтра в 18:30');
      assert($('quick-add').getBoundingClientRect().height === emptyHeight, 'Typing a long title does not resize the composer');
      assert(buttonStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && buttonStyle.backgroundImage === 'none'
        && buttonStyle.borderTopColor === 'rgba(0, 0, 0, 0)' && buttonStyle.color === 'rgb(187, 37, 57)',
        'The send icon has the same red foreground and transparent surface as the plus');
      assert(!$('task-draft-discard').querySelector('.icon'), 'Discard is available as text without a cross');
      title('');
      document.documentElement.dataset.theme = originalTheme;
      assert(!document.querySelector('[data-draft-option="subtasks"]') && !$('draft-subtasks'), 'Draft has no subtask entry');
      assert(!$('quick-add-modal').classList.contains('is-open') && !stored().length, 'Expands inline without creating empty task');
      assert(document.querySelector('[data-draft-option="date"] [data-draft-label]').textContent === 'Дата' && document.querySelector('[data-draft-option="time"] [data-draft-label]').textContent === 'Время' && document.querySelector('[data-draft-option="repeat"] [data-draft-label]').textContent === 'Повтор', 'Compact empty labels');
      assert($('draft-property-editor').hidden, 'Property controls remain hidden until requested');
      title('Обсудить завтра в 18:30 #проект важно');
      assert(!$('task-draft-discard').hidden && getComputedStyle(document.querySelector('.quick-add-send')).display !== 'none',
        'Entering a title enables submit and discard');
      assert($('draft-time').value === '18:30' && $('draft-priority').value === 'important' && $('draft-tags').value === '#проект', 'Text parsing updates controls');
      set('draft-date', '2026-12-20'); set('draft-time', '09:15'); set('draft-end-time', '10:00');
      set('draft-priority', 'urgent'); set('draft-repeat', 'каждую неделю'); set('draft-reminder', '30');
      set('draft-tags', '#работа, #проект, #работа'); set('task-draft-description', 'Подготовить вопросы');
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
      assert(task.tags.join(',') === 'работа,проект' && task.subtasks.length === 0, 'Tags deduplicated and the new task has an empty checklist');
      assert(!$('task-title').textContent && !$('draft-time').value, 'Fields clear after creation');
      title('Следующий черновик'); set('draft-tags', '#новый'); set('task-draft-description', 'Подпись черновика');
      $('task-week-label').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true }));
      $('task-week-label').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      assert($('task-week-label').getAttribute('aria-expanded') === 'false', 'First outside tap does not open the calendar');
      assert($('task-draft-options').hidden && $('task-draft-description').hidden && $('task-title').textContent === 'Следующий черновик' && $('draft-tags').value === '#новый', 'Outside tap collapses and preserves the draft');
      $('task-week-label').click();
      assert($('task-week-label').getAttribute('aria-expanded') === 'true', 'Second tap opens the calendar');
      $('task-week-label').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      $('task-title').click();
      assert(!$('task-draft-description').hidden && $('task-draft-description').value === 'Подпись черновика', 'Reopening reveals the saved description');
      $('task-title').click(); title('Ещё черновик');
      $('open-profile').focus(); $('task-title').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 30));
      assert($('task-draft-options').hidden && $('task-title').textContent === 'Ещё черновик', 'Leaving by keyboard preserves the draft');
      $('task-title').click(); $('task-draft-discard').click();
      assert($('task-draft-options').hidden && !$('task-title').textContent && !$('task-draft-description').value && !$('draft-tags').value, 'Discard explicitly clears the draft');
      $('task-title').click(); title('Проверить форму');
      return 'PASS: inline expansion, parsing, explicit properties, creation and reset';
    })()`));
    console.log(await run(`(async () => {
      const assert = (value, message) => { if (!value) throw new Error(message); };
      assert(!document.getElementById('draft-tag-list'), 'No duplicate checkbox list below expanded creation');
      document.querySelector('[data-draft-option="tags"]').click();
      const choices = document.getElementById('draft-editor-tag-choices');
      assert(document.getElementById('draft-property-editor').matches(':popover-open') && [...choices.querySelectorAll('input')].some(input => input.dataset.pickTag === 'работа'), 'Existing tags available inside tag picker');
      assert(getComputedStyle(choices).display === 'grid' && getComputedStyle(choices).gridTemplateColumns.split(' ').length === 1, 'Tag choices form a single table column');
      const tags = document.getElementById('draft-tags');
      const label = choices.querySelector('label');
      label.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      tags.blur();
      tags.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 30));
      assert(document.getElementById('draft-property-editor').matches(':popover-open'), 'A touch on the tag label keeps the picker open before the checkbox receives focus');
      const pick = [...choices.querySelectorAll('input')].find(input => input.dataset.pickTag === 'работа'); pick.click();
      await new Promise(resolve => setTimeout(resolve, 30));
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
        const composer = document.getElementById('task-title');
        composer.focus();
        const height = form.getBoundingClientRect().height;
        const originalTitle = composer.textContent;
        composer.textContent = 'Длинное название задачи '.repeat(24);
        composer.dispatchEvent(new InputEvent('input', { bubbles: true }));
        if (form.getBoundingClientRect().height !== height) throw new Error('Composer height changes while typing at ' + innerWidth + 'px');
        composer.textContent = originalTitle;
        composer.dispatchEvent(new InputEvent('input', { bubbles: true }));
        if (form.scrollWidth > form.clientWidth || document.documentElement.scrollWidth > innerWidth) throw new Error('Composer overflows');
        const shell = document.querySelector('.app-shell');
        const bottom = parseFloat(getComputedStyle(shell).paddingBottom);
        const composerGap = shell.getBoundingClientRect().bottom - form.getBoundingClientRect().bottom;
        if (Math.abs(composerGap - bottom) > 2) throw new Error('Composer gap: ' + composerGap + ', layout gutter: ' + bottom + ', width: ' + innerWidth);
        const buttons = [...document.querySelectorAll('[data-draft-option]')];
        if (buttons.some(button => Math.abs(button.getBoundingClientRect().top - buttons[0].getBoundingClientRect().top) > 1)) throw new Error('Options wrap to multiple rows');
        if (form.getBoundingClientRect().height > 160) throw new Error('Composer is too tall');
        document.getElementById('task-title').focus(); buttons.at(-1).focus();
        if (buttons.at(-1).getBoundingClientRect().right > document.getElementById('task-draft-options').getBoundingClientRect().right + 1) throw new Error('Keyboard cannot reach last chip');
      })()`);
    }
    console.log('PASS: desktop and mobile layout');
    console.log(await run(`(() => {
      const $ = id => document.getElementById(id);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      $('task-title').click();
      const dateChip = document.querySelector('[data-draft-option="date"]');
      dateChip.click();
      const calendar = $('task-property-popover');
      assert(calendar.matches(':popover-open') && calendar.querySelectorAll('[data-date-value]').length === 42, 'The draft date opens a month');
      const handEntry = calendar.querySelector('input[type="date"]');
      handEntry.value = '2026-12-23';
      handEntry.form.requestSubmit();
      assert($('draft-date').value === '2026-12-23' && !$('task-draft-options').hidden, 'The typed date is kept in the open draft');
      $('task-draft-discard').click();
      $('task-filter-button').click();
      $('open-tag-manager').click();
      const field = $('task-tag-manager-name');
      field.value = 'заготовка';
      field.form.requestSubmit();
      assert($('task-tag-manager-list').textContent.includes('0 задач'), 'A tag can exist before a task uses it');
      assert($('task-tag-manager').open, 'Tags are managed on a separate screen');
      document.querySelector('[data-tag-actions="заготовка"]').click();
      $('task-property-popover').querySelector('[data-menu-action="1"]').click();
      assert(!JSON.parse(localStorage.getItem('lets-todo.task-tags.v1')).some(tag => tag.name === 'заготовка'), 'An unused tag can be deleted');
      document.querySelector('[data-tag-actions="работа"]').click();
      $('task-property-popover').querySelector('[data-menu-action="2"]').click();
      assert($('task-list').textContent.includes('Задачи с тегом #работа'), 'The tag manager opens all matching tasks');
      const light = document.querySelector('.home-light');
      const NativeDate = Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [2026, 11, 12, 12])); }
      };
      document.dispatchEvent(new Event('visibilitychange'));
      $('task-go-today').click();
      assert(light.style.getPropertyValue('--home-light-x') === '50vw' && $('current-date-heading').textContent === 'Суббота', 'Local noon places the glow in the middle and the heading shows Saturday');
      const profile = JSON.stringify([{ id: 'profile', name: 'леонид петров', emoji: '🙂' }]);
      localStorage.setItem('lets-todo.profile.v1', profile);
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.profile.v1', newValue: profile }));
      assert($('current-date-heading').textContent === 'Суббота', 'Changing the profile name leaves the weekday heading intact');
      window.Date = NativeDate;
      return 'PASS: shared month picker, independent tag management and the weekday heading';
    })()`));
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
