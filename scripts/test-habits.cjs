const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  if (result.signal) console.error(`Electron exited with signal ${result.signal}`);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-habit-tests-')));
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 1180, height: 900, webPreferences: { contextIsolation: true } });
  const run = async code => {
    const result = await window.webContents.executeJavaScript(`(async () => {
      try { return await eval(${JSON.stringify(code)}); } catch (error) { return { testError: error.stack || String(error) }; }
    })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  const load = async () => {
    await window.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    await run(`(() => {
      const NativeDate = Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [2026, 10, 30, 12])); }
        static now() { return new NativeDate(2026, 10, 30, 12).getTime(); }
      };
    })()`);
  };
  try {
    await load();
    await run(`
      localStorage.clear();
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([
        { id: 'legacy-single', type: 'habit', name: 'Старая привычка', goal: 1, color: '#35c78a' },
        { id: 'legacy-count', type: 'habit', name: 'Старый счётчик', goal: 3, color: '#3aa8ff' }
      ]));
    `);
    await load();
    console.log(await run(`(() => {
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const $ = selector => document.querySelector(selector);
      const row = id => $('[data-entry-id="' + id + '"]');
      const change = (id, delta) => row(id).querySelector('[data-count-change="' + delta + '"]').click();
      const setDate = date => window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: date }));
      setDate('2026-11-30');
      assert(row('legacy-single').classList.contains('habit-single'), 'Legacy single habit');
      assert(!row('legacy-count').classList.contains('habit-single'), 'Legacy counted habit');
      const firstHabit = row('legacy-single');
      const nextHabit = row('legacy-count');
      const habitPadding = getComputedStyle(firstHabit);
      assert(habitPadding.paddingTop === habitPadding.paddingBottom && habitPadding.paddingTop === habitPadding.paddingRight, 'Habit cards retain their top, bottom and right padding');
      const cardBounds = firstHabit.getBoundingClientRect();
      const iconBounds = firstHabit.querySelector('.habit-entry-icon').getBoundingClientRect();
      assert(Math.abs(iconBounds.left - cardBounds.left - (iconBounds.top - cardBounds.top)) < 1, 'Habit icon is inset equally from the left and top of the hover surface');
      const divider = getComputedStyle(nextHabit, '::before');
      assert(getComputedStyle(firstHabit, '::before').content === 'none' && divider.content !== 'none', 'There is a divider only between habit rows');
      assert(divider.backgroundColor === 'rgba(240, 244, 249, 0.04)', 'The divider is faint');
      assert(Math.abs(nextHabit.getBoundingClientRect().top + parseFloat(divider.top) - firstHabit.getBoundingClientRect().bottom - 4) < 1, 'Four pixels above the divider');
      assert(Math.abs(-parseFloat(divider.top) - parseFloat(divider.height) - 4) < 1, 'Four pixels below the divider');
      const title = nextHabit.querySelector('.habit-name').getBoundingClientRect();
      assert(Math.abs(nextHabit.getBoundingClientRect().left + parseFloat(divider.left) - title.left) < 1, 'The divider starts at the text');
      const caption = nextHabit.querySelector('.habit-card-caption').getBoundingClientRect();
      assert(Math.abs(caption.top - title.bottom + 2) < 1, 'The caption sits two pixels closer to the title');
      const addSurface = getComputedStyle($('#add-habit-entry'), '::before');
      assert(parseFloat(addSurface.borderRadius) >= parseFloat(addSurface.height) / 2 && addSurface.backgroundImage.startsWith('linear-gradient'),
        'Add habit uses the rounded secondary action surface');
      change('legacy-single', 1);
      assert(row('legacy-single').textContent.includes('Цель достигнута'), 'Single completion status');
      assert($('#today-habits-summary').textContent === '1/2', 'Daily summary');
      change('legacy-single', -1);
      assert(!row('legacy-single').classList.contains('completed'), 'Undo single completion');
      change('legacy-count', 1);
      change('legacy-count', 1);
      assert(row('legacy-count').textContent.includes('2/3'), 'Counted partial progress');
      change('legacy-count', 1);
      change('legacy-count', 1);
      assert(row('legacy-count').textContent.includes('3/3'), 'Progress capped at goal');
      assert(row('legacy-count').querySelector('[data-count-change="1"]').disabled, 'Completed counter disabled');
      change('legacy-count', -1);
      assert(!row('legacy-count').classList.contains('completed'), 'Undo counted completion');
      change('legacy-count', 1);
      setDate('2026-12-01');
      assert(row('legacy-count').textContent.includes('0/3'), 'Daily progress isolated');
      setDate('2026-11-30');
      row('legacy-count').querySelector('[data-open-entry]').click();
      assert($('.habit-detail-progress').textContent === '3/3', 'Detail completion status');
      const detailBounds = $('#habit-detail-page').getBoundingClientRect();
      assert(Math.abs(detailBounds.left) <= 1 && Math.abs(detailBounds.top) <= 1 && Math.abs(detailBounds.right - innerWidth) <= 1 && Math.abs(detailBounds.bottom - innerHeight) <= 1, 'Habit detail background reaches the upper bar');

      $('#habit-detail-minus').click();
      assert(JSON.parse(localStorage.getItem('lets-todo.habit-history.v1'))['legacy-count']['2026-11-30'] === 2 && $('.habit-detail-progress').textContent === '2/3', 'Detail decrement');
      $('#habit-detail-plus').click();
      $('#habit-detail-menu-toggle').click();
      $('#edit-habit-entry').click();
      assert($('[name="habit-goal-mode"]:checked').value === 'count', 'Edit legacy counter');
      assert($('#habit-goal').value === '3', 'Edit restores goal');
      $('[data-editor-close]').click();
      document.querySelector('[data-page="tasks"]').click();

      const create = (name, mode, goal) => {
        $('#add-habit-entry').click();
        $('#habit-name').value = name;
        const appearance = $('#habit-editor-form .habit-icon-edit');
        assert(appearance.querySelector('.icon--habit-dot'), 'New entries preview the default dot');
        assert(!$('#habit-editor-subtasks'), 'Subtasks are added after opening the saved entry');
        if (mode === 'count') {
          const before = localStorage.getItem('lets-todo.habits.v1');
          appearance.click();
          assert($('#habit-property-popover').matches(':popover-open'), 'The header uses the detail appearance picker');
          $('[data-habit-color="#3aa8ff"]').click();
          $('[data-habit-icon="habit-water"]').click();
          assert(appearance.querySelector('.icon--habit-water') && $('#habit-editor-modal').style.getPropertyValue('--habit-theme-color') === '#3aa8ff', 'Color and icon update the draft preview');
          assert(localStorage.getItem('lets-todo.habits.v1') === before, 'Draft appearance has not saved yet');
          document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          assert(!$('#habit-property-popover').matches(':popover-open') && document.activeElement === appearance, 'Escape closes only the picker and returns focus to the icon');
        }
        $('[name="habit-goal-mode"][value="' + mode + '"]').click();
        assert($('#habit-goal').disabled === (mode === 'single'), 'Goal input enabled only for count');
        if (goal !== undefined) $('#habit-goal').value = goal;
        $('#habit-editor-form').requestSubmit();
        assert(!$('#habit-editor-modal').classList.contains('is-open'), 'Valid habit saved');
        return JSON.parse(localStorage.getItem('lets-todo.habits.v1')).find(entry => entry.name === name);
      };
      const single = create('Одно выполнение', 'single');
      assert(single.goalMode === 'single' && single.goal === 1, 'Save single mode');
      change(single.id, 1);
      row(single.id).querySelector('[data-open-entry]').click();
      assert($('#habit-detail-completion').textContent.includes('Выполнено'), 'Single detail status');
      $('#habit-detail-minus').click();
      assert($('#habit-detail-plus').textContent.includes('Выполнить'), 'Single detail undo');
      $('#habit-detail-plus').click();
      document.querySelector('[data-page="tasks"]').click();
      const counted = create('Вода', 'count', 4);
      assert(counted.goalMode === 'count' && counted.goal === 4, 'Save counted mode');
      assert(counted.color === '#3aa8ff' && counted.icon === 'habit-water', 'Saving also stores the selected color and icon');
      change(counted.id, 1);
      $('#add-habit-entry').click();
      $('[name="habit-goal-mode"][value="count"]').click();
      $('#habit-goal').value = '1.5';
      assert(!$('#habit-goal').checkValidity(), 'Reject fractional goal');
      $('#habit-goal').value = '';
      $('[data-entry-type="event"]').click();
      assert($('#habit-goal').disabled, 'Hidden invalid goal cannot block events');
      $('#habit-name').value = 'Событие';
      $('#habit-editor-form').requestSubmit();
      assert(JSON.parse(localStorage.getItem('lets-todo.events.v1')).length === 1, 'Save event');
      return 'PASS: legacy habits, both modes, completion, undo, daily history, editing, validation and events';
    })()`));
    await load();
    console.log(await run(`(() => {
      const habits = JSON.parse(localStorage.getItem('lets-todo.habits.v1'));
      const single = habits.find(entry => entry.name === 'Одно выполнение');
      const counted = habits.find(entry => entry.name === 'Вода');
      window.dispatchEvent(new CustomEvent('lets-todo:task-date-changed', { detail: '2026-11-30' }));
      if (!document.querySelector('[data-entry-id="' + single.id + '"]').classList.contains('completed')) throw new Error('Single completion lost after reload');
      if (!document.querySelector('[data-entry-id="' + counted.id + '"]').textContent.includes('1/4')) throw new Error('Counted progress lost after reload');
      return 'PASS: definitions and progress survive reload';
    })()`));
    console.log(await run(`(() => {
      const $ = selector => document.querySelector(selector);
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const entry = name => JSON.parse(localStorage.getItem('lets-todo.habits.v1')).find(item => item.name === name);
      const open = part => $( '[data-edit-habit-part="' + part + '"]').click();
      const popover = $('#habit-property-popover');
      const row = entry('Вода');
      const rowButton = $('[data-entry-id="' + row.id + '"] [data-open-entry]');
      rowButton.focus();
      rowButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
      const context = $('#task-property-popover');
      assert(context.matches(':popover-open') && context.textContent.includes('Пропустить сегодня') && context.textContent.includes('Пауза'), 'Keyboard opens habit actions from the list');
      assert(window.letsTodoNavigation.back() && document.activeElement === rowButton, 'Closing a habit context menu restores focus');
      $('[data-entry-id="' + row.id + '"] [data-open-entry]').click();
      open('icon');
      assert(popover.matches(':popover-open') && !$('#habit-editor-modal').classList.contains('is-open'), 'Icon opens the contextual palette');
      $('[data-habit-color="#718dff"]').click();
      $('[data-habit-icon="habit-water"]').click();
      assert(entry('Вода').color === '#718dff' && entry('Вода').icon === 'habit-water' && popover.matches(':popover-open'), 'Color and icon save independently while the palette stays open');
      assert(window.letsTodoNavigation.back() && !popover.matches(':popover-open'), 'Back closes the context menu');
      open('goal');
      popover.querySelector('[name="amount"]').value = '6';
      popover.querySelector('form').requestSubmit();
      assert(entry('Вода').goal === 6 && !popover.matches(':popover-open'), 'Goal updates from the chip');
      open('schedule');
      const schedule = popover.querySelector('form');
      schedule.elements.mode.value = 'weekly'; schedule.elements.mode.dispatchEvent(new Event('change', { bubbles: true }));
      schedule.elements.target.value = '3';
      schedule.requestSubmit();
      assert(entry('Вода').scheduleHistory.at(-1).target === 3, 'Schedule chip saves the weekly target');
      assert($('#habit-detail-kind').matches('button[data-entry-type-info]') && !$('#habit-detail-kind').hasAttribute('data-edit-habit-part'), 'Saved types are informational');
      $('#habit-detail-kind').click();
      assert($('#edit-notice').textContent.includes('Тип записи закреплён'), 'Pressing the saved type explains why it cannot be edited');
      $('#habit-detail-page .record-back').click();
      const emptyEvent = JSON.parse(localStorage.getItem('lets-todo.events.v1')).find(item => item.name === 'Событие');
      $('[data-entry-id="' + emptyEvent.id + '"] [data-open-entry]').click();
      $('#habit-detail-menu-toggle').click(); $('#edit-habit-entry').click();
      assert($('#habit-editor-form .habit-type-badge').textContent === 'Событие' && !$('#habit-editor-type'), 'Even a record without history keeps its type while editing');
      $('[data-editor-close]').click();
      $('#habit-detail-page .record-back').click();
      return 'PASS: contextual color, icon, goal, schedule and fixed types';
    })()`));
    if (process.argv.includes('--screenshots')) await window.webContents.insertCSS('* { transition: none !important; animation: none !important; }');
    for (const width of [1180, 680, 390, 320]) {
      window.setContentSize(width, 900);
      await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      console.log(await run(`(() => {
        const content = document.querySelector('#tasks-page').getBoundingClientRect();
        const input = document.querySelector('.quick-add-bar').getBoundingClientRect();
        if (Math.abs(content.left - input.left) > 1 || Math.abs(content.width - input.width) > 1) throw new Error('Composer width mismatch at ${width}px');
        if (document.querySelector('.app-shell').scrollWidth > ${width}) throw new Error('Horizontal overflow at ${width}px');
        document.querySelector('#add-habit-entry').click();
        document.querySelector('[name="habit-goal-mode"][value="count"]').click();
        const sheet = document.querySelector('#habit-editor-form');
        if (sheet.scrollWidth > sheet.clientWidth) throw new Error('Editor overflow at ${width}px');
        const screen = document.querySelector('#habit-editor-modal').getBoundingClientRect();
        const recordTop = parseFloat(getComputedStyle(document.body).getPropertyValue('--record-top'));
        if (Math.abs(screen.left) > 1 || Math.abs(screen.right - innerWidth) > 1 || Math.abs(screen.top - recordTop) > 1 || Math.abs(screen.bottom - innerHeight) > 1) throw new Error('Habit editor is not fullscreen');
        if (Math.abs(sheet.getBoundingClientRect().width - sheet.closest('.record-screen').clientWidth) > 1 || getComputedStyle(sheet).borderRadius !== '0px') throw new Error('Habit panel has floating card geometry');
        const types = [...sheet.querySelectorAll('[data-entry-type]')];
        if (types.length !== 4 || new Set(types.map(button => button.getBoundingClientRect().top)).size !== 1) throw new Error('Record types must stay in one row');
        if (types.some(button => { const name = button.querySelector('span'); return name.offsetHeight > Math.ceil(parseFloat(getComputedStyle(name).lineHeight)); })) throw new Error('Record type labels must fit without wrapping');
        const save = sheet.querySelector('.habit-editor-save').getBoundingClientRect();
        if (save.height < 38 || save.height > 44 || save.top < screen.top || save.bottom > screen.bottom + 1) throw new Error('Save must stay visible at the standard height');
        const editorTitle = sheet.querySelector('.habit-editor-title').getBoundingClientRect();
        const caption = sheet.querySelector('#habit-editor-description').getBoundingClientRect();
        if (caption.top < editorTitle.bottom || caption.bottom > types[0].getBoundingClientRect().top) throw new Error('Caption must follow the title before the settings');
        sheet.querySelector('.habit-icon-edit').click();
        const appearance = document.querySelector('#habit-property-popover');
        const popup = appearance.getBoundingClientRect();
        if (!appearance.matches(':popover-open') || popup.left < 0 || popup.right > innerWidth + 1 || popup.top < 0 || popup.bottom > innerHeight + 1) throw new Error('Appearance picker overflows the screen');
        if (!window.letsTodoNavigation.back() || appearance.matches(':popover-open') || !sheet.closest('.record-screen').classList.contains('is-open')) throw new Error('Back must close only the appearance picker');

        const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const checkBack = header => {
          const back = header.querySelector('.record-back');
          const bounds = back.getBoundingClientRect();
          const title = (header.querySelector('.habit-editor-title') || header.querySelector('h1, h2')).getBoundingClientRect();
          if (bounds.left < 0 || bounds.right > innerWidth || bounds.bottom > title.top + 1 || Math.abs(bounds.left - title.left) > 1 || back.textContent.trim() !== 'Назад') throw new Error('Back button must occupy its own row above the heading without overflowing');
          if (getComputedStyle(back).backgroundColor === 'rgba(0, 0, 0, 0)') throw new Error('Back button needs a visible background');
          if (parseFloat(getComputedStyle(back).borderRadius) < bounds.height / 2) throw new Error('Back button is not rounded');
        };
        checkBack(sheet.querySelector('header'));
        esc();
        if (document.querySelector('#habit-editor-modal').classList.contains('is-open')) throw new Error('Escape did not close habit creation');
        document.querySelector('#today-habit-list [data-open-entry]').click();
        const detail = document.querySelector('#habit-detail-page');
        checkBack(detail.querySelector('header'));
        const actions = detail.querySelector('.habit-detail-header-actions').getBoundingClientRect();
        if (detail.scrollWidth > detail.clientWidth || actions.right > innerWidth || actions.left < 0) throw new Error('Habit header actions overflow');
        const title = document.querySelector('#habit-detail-title');
        const geometry = () => {
          const text = title.querySelector('button.habit-inline-name:not([hidden]), .inline-record-editor');
          const style = getComputedStyle(text);
          const bounds = node => { const { left, top, width, height } = node.getBoundingClientRect(); return [left, top, width, height]; };
          return [bounds(text), bounds(title.querySelector('.habit-icon-edit')), bounds(document.querySelector('#habit-detail-date-label')),
            style.fontSize, style.fontWeight, style.lineHeight, style.letterSpacing, style.padding, style.borderWidth];
        };
        const checkInlineTitle = () => {
          const before = geometry();
          title.querySelector('.habit-inline-name').click();
          const editor = title.querySelector('.inline-record-editor');
          const after = geometry();
          if (!editor || JSON.stringify(after) !== JSON.stringify(before)) {
            throw new Error('Habit title shifts when entering edit mode at ${width}px ' + JSON.stringify({ before, after, value: editor?.value, clientWidth: editor?.clientWidth, scrollWidth: editor?.scrollWidth }));
          }
          editor.blur();
          if (editor.isConnected) editor.dispatchEvent(new FocusEvent('blur'));
          if (JSON.stringify(geometry()) !== JSON.stringify(before)) throw new Error('Habit title shifts when leaving edit mode at ${width}px');
        };
        checkInlineTitle();
        if (${width} === 320) {
          const setTitle = value => {
            title.querySelector('.habit-inline-name').click();
            const editor = title.querySelector('.inline-record-editor');
            editor.value = value;
            editor.dispatchEvent(new Event('input'));
            editor.blur();
            if (editor.isConnected) editor.dispatchEvent(new FocusEvent('blur'));
          };
          const originalTitle = title.querySelector('.habit-inline-name').firstChild.textContent;
          setTitle('Длинное название привычки с переносом строки в мобильной версии');
          const multiline = geometry();
          if (multiline[0][3] + 1 < 2 * parseFloat(multiline[5])) throw new Error('The title should wrap at ${width}px');
          checkInlineTitle();
          setTitle(originalTitle);
        }
        document.querySelector('#habit-detail-menu-toggle').click();
        document.querySelector('#edit-habit-entry').click();
        esc();
        if (document.querySelector('#habit-editor-modal').classList.contains('is-open') || detail.hidden) throw new Error('Escape must close only the nested editor');
        esc();
        if (!detail.hidden) throw new Error('Escape did not leave habit detail');
        document.querySelector('#open-profile').click();
        document.querySelector('[data-profile-page="profile"]').click();
        document.querySelector('#open-settings').click();
        const settings = document.querySelector('#workspace-dialog');
        const bounds = settings.getBoundingClientRect();
        if (!settings.open || bounds.left !== 0 || bounds.top !== 38 || bounds.right !== innerWidth || bounds.bottom !== innerHeight) throw new Error('Settings must fill work area');
        checkBack(document.querySelector('#settings-page > header'));
        if (settings.scrollWidth > settings.clientWidth) throw new Error('Settings overflow');
        esc();
        if (document.querySelector('#profile-page').hidden) throw new Error('Escape did not return to profile');
        esc();
        if (settings.open) throw new Error('Escape did not leave settings');
        return 'PASS: fullscreen screens, back arrows above headings and Escape navigation at ${width}px';
      })()`));
      if (process.argv.includes('--screenshots') && [1180, 390].includes(width)) {
        const output = path.join(__dirname, '..', 'build');
        fs.mkdirSync(output, { recursive: true });
        await run('new Promise(resolve => setTimeout(resolve, 300))');
        fs.writeFileSync(path.join(output, `habit-tests-${width}.png`), (await window.webContents.capturePage()).toPNG());
        await run(`document.querySelector('#add-habit-entry').click(); document.querySelector('[name="habit-goal-mode"][value="count"]').click()`);
        await run('new Promise(resolve => setTimeout(resolve, 300))');
        fs.writeFileSync(path.join(output, `habit-editor-tests-${width}.png`), (await window.webContents.capturePage()).toPNG());
        await run(`document.querySelector('[data-editor-close]').click()`);
        await run(`document.querySelector('#open-profile').click(); document.querySelector('[data-profile-page="profile"]').click(); document.querySelector('#open-settings').click()`);
        await run('new Promise(resolve => setTimeout(resolve, 200))');
        await window.webContents.capturePage();
        fs.writeFileSync(path.join(output, `settings-tests-${width}.png`), (await window.webContents.capturePage()).toPNG());
        await run(`document.querySelector('#workspace-dialog-close').click(); document.querySelector('#workspace-dialog-close').click(); document.querySelector('#today-habit-list [data-open-entry]').click()`);
        await run('new Promise(resolve => setTimeout(resolve, 200))');
        await window.webContents.capturePage();
        fs.writeFileSync(path.join(output, `habit-detail-tests-${width}.png`), (await window.webContents.capturePage()).toPNG());
        await run(`document.querySelector('#habit-detail-page .record-back').click()`);

      }
    }
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
}).catch(error => { console.error(error); app.exit(1); });
