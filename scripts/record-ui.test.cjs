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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-ui-refinement-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1180, height: 900, webPreferences: { offscreen: true, backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { const assert = (ok, text) => { if (!ok) throw new Error(text); }; const $ = selector => document.querySelector(selector); ${code} } catch(error) { return { testError: error.stack }; } })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  const settle = async () => {
    await new Promise(resolve => setTimeout(resolve, 350));
    await run(`await Promise.all(['task-calendar-panel', 'task-calendar-body'].flatMap(id => document.getElementById(id).getAnimations()).map(animation => animation.finished.catch(() => {})));`);
  };
  const capture = async name => {
    fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
    await win.webContents.capturePage(); await settle();
    fs.writeFileSync(path.join(__dirname, "../build", `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  try {
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    if (process.argv.includes('--editor-variants')) {
      await run(`$('#add-habit-entry').click(); $('[name="habit-goal-mode"][value="count"]').click(); $('#habit-schedule-mode').value = 'weekly'; $('#habit-schedule-mode').dispatchEvent(new Event('change', { bubbles: true })); $('#habit-schedule-time').value = '09:30'; $('#habit-schedule-time').dispatchEvent(new Event('input', { bubbles: true }));`);
      for (const width of [320, 390, 1180]) for (const theme of ['dark', 'light']) {
        win.setContentSize(width, 900); await settle();
        await run(`document.documentElement.dataset.theme = '${theme}'; const form = $('#habit-editor-form'); assert(form.scrollWidth <= form.clientWidth, 'Count and weekly fields fit'); assert(!$('#habit-schedule-week').hidden && !$('#habit-goal-field').hidden, 'Both targets are visible'); assert(!$('#habit-schedule-week').closest('fieldset'), 'Weekly target is a separate row'); const timeRow = $('#habit-schedule-time').closest('.ui-setting-row'); assert(timeRow.scrollWidth <= timeRow.clientWidth, 'Time and clear button fit');`);
      }
      console.log('PASS counted habits, weekly target and time with clear button');
      app.exit(0); return;
    }
    if (process.argv.includes('--preview')) {
      for (const width of [390, 1180]) for (const theme of ['dark', 'light']) {
        win.setContentSize(width, 900); await settle();
        await run(`document.documentElement.dataset.theme = '${theme}'; $('.app-shell').scrollTop = 0;`); await settle();
        await capture(`refined-header-${theme}-${width}`);
        await run(`$('#task-date-toggle').click()`); await settle();
        await capture(`refined-week-${theme}-${width}`);
        await run(`$('#task-calendar-mode').click()`); await settle();
        await capture(`refined-month-${theme}-${width}`);
        await run(`$('#task-date-toggle').click()`); await settle();
      }
      app.exit(0); return;
    }
    await run(`localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ id: 'check-'+i, title: 'Проверка прокрутки '+i, completed: false, inputParsed: true, subtasks: i === 0 ? [{ id: 'sub', title: 'Подзадача', completed: false }] : [] }))));`);
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    if (process.argv.includes('--hover')) {
      for (const theme of ['dark', 'light']) {
        await run(`document.documentElement.dataset.theme = '${theme}'`);
        const row = await run(`const row = $('#task-list .task'); row.scrollIntoView({ block: 'center' }); const rect = row.getBoundingClientRect(); return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };`);
        win.webContents.sendInputEvent({ type: 'mouseMove', ...row }); await settle();
        await run(`const row = $('#task-list .task'); assert(row.matches(':hover'), 'Real task hover'); assert(getComputedStyle(row).backgroundImage === 'none', 'Task hover is flat'); assert(getComputedStyle(row).backgroundColor.startsWith('rgba('), 'Task hover is translucent'); $('.app-shell').scrollTop = 0;`); await settle();
        const profile = await run(`const rect = $('#open-profile').getBoundingClientRect(); return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };`);
        win.webContents.sendInputEvent({ type: 'mouseMove', ...profile }); await settle();
        await run(`const button = $('#open-profile'); assert(button.matches(':hover'), 'Real button hover'); assert(getComputedStyle(button).backgroundImage.split(',').every(layer => layer.trim() === 'none'), 'Button hover is flat '+getComputedStyle(button).backgroundImage+' hover='+matchMedia('(hover: hover)').matches); assert(getComputedStyle(button).backgroundColor.startsWith('rgba('), 'Button hover is translucent');`);
        console.log('PASS flat translucent hovers '+theme);
      }
      app.exit(0); return;
    }
    for (const android of [false, true]) for (const theme of ['dark', 'light']) for (const width of [320, 390, 1180]) {
      win.setContentSize(width, 900); await settle();
      await run(`document.documentElement.dataset.theme = '${theme}'; document.documentElement.classList.toggle('platform-android', ${android}); if (${android}) document.body.style.setProperty('--record-top', '24px'); else document.body.style.removeProperty('--record-top');`);
      await run(`assert($('#task-calendar-panel').hidden, 'Calendar starts collapsed'); assert($('.task-date-header .task-day-navigation'), 'Navigation is in the header'); assert(!$('#task-go-today').hidden, 'Today remains available'); $('#task-date-toggle').click();`);
      await settle();
      await run(`assert(!$('#task-calendar-panel').hidden && $('#task-week-days').children.length === 7, 'Header opens week'); assert($('#task-date-toggle').getAttribute('aria-expanded') === 'true', 'Header announces expansion'); $('#task-calendar-mode').click();`);
      await settle();
      await run(`assert($('#task-week-days').children.length >= 28, 'Week expands to month'); $('#task-date-toggle').click();`);
      await settle();
      await run(`assert($('#task-calendar-panel').hidden, 'Header collapses calendar'); $('#task-date-toggle').click();`);
      await settle();
      await run(`assert($('#task-week-days').children.length === 7, 'Reopens in week mode'); $('#task-date-toggle').click();`);
      await settle();
      if (!android && width === 390) await capture(`refined-home-${theme}`);
      await run(`$('.app-shell').scrollTop = 320;`); await settle();
      await run(`window.savedHomeScroll = $('.app-shell').scrollTop; $('#add-habit-entry').click();`); await settle();
      await run(`
        assert($('.app-shell').inert && getComputedStyle($('.app-shell')).visibility === 'hidden', 'Background is hidden and inert');
        assert($('#habit-editor-modal').scrollTop === 0, 'Editor opens at top');
        assert($('#habit-editor-modal').getBoundingClientRect().top >= parseFloat(getComputedStyle(document.body).getPropertyValue('--record-top')) - 1, 'Editor scrollbar starts below the titlebar');
        const time = $('#habit-schedule-time');
        assert(time.getBoundingClientRect().width > 0 && !time.closest('details'), 'Time is always displayed');
        time.value = '09:30'; time.dispatchEvent(new Event('input', { bubbles: true }));
        assert(!$('[data-clear-habit-time]').hidden, 'Time can be cleared');
        $('[data-clear-habit-time]').click(); assert(!time.value, 'Time clears');
        const goalOptions = $('#habit-editor-form .habit-goal-options');
        assert(goalOptions.querySelectorAll('[name="habit-goal-mode"]').length === 2, 'Single and counted goals remain available');
        assert($('#habit-editor-form [data-editor-schedule-preset="monthly"]') && $('#habit-editor-form [data-editor-schedule-preset="yearly"]'), 'Monthly and yearly presets are available in the shared editor');
        assert($('#habit-editor-form').scrollWidth <= $('#habit-editor-form').clientWidth, 'No editor overflow');
        const reference = getComputedStyle($('.settings-toggle-row strong'));
        const heading = getComputedStyle($('#habit-goal-mode-label'));
        assert(reference.fontSize === heading.fontSize && reference.fontWeight === heading.fontWeight, 'Row typography matches settings');
        $('#habit-schedule-mode').value = 'days'; $('#habit-schedule-mode').dispatchEvent(new Event('change', { bubbles: true }));
        const weekdays = $('#habit-schedule-days');
        assert(weekdays.querySelectorAll('input').length === 7 && weekdays.scrollWidth <= weekdays.clientWidth, 'Seven weekdays fit');
        assert(!weekdays.hidden, 'Selected weekdays are displayed');
        $('#habit-schedule-mode').value = 'daily'; $('#habit-schedule-mode').dispatchEvent(new Event('change', { bubbles: true }));
        for (const button of $('#habit-editor-form').querySelectorAll('[data-entry-type]')) {
          button.click(); assert(!$('#habit-editor-details').hidden, 'Description for '+button.dataset.entryType);
        }
        $('[data-entry-type="habit"]').click();
        const check = $('.task-progress-check');
        assert(getComputedStyle(check, '::before').boxShadow === 'none', 'No checkbox inset rim');
      `);
      if (!android && (width === 390 || width === 1180)) await capture(`refined-editor-${theme}-${width}`);
      await run(`window.letsTodoPropertyRows.closeWithin($('#habit-editor-modal')); $('#habit-editor-modal [data-editor-close]').click();`); await settle();
      await run(`assert(!$('.app-shell').inert && getComputedStyle($('.app-shell')).visibility === 'visible', 'Background restored'); assert($('.app-shell').scrollTop === window.savedHomeScroll, 'Home scroll preserved');`);
      console.log(`PASS ${android ? 'Android CSS' : 'Desktop'} ${theme} ${width}`);
    }
    for (const type of ['habit', 'event', 'timer', 'scale']) {
      await run(`$('#add-habit-entry').click(); $('[data-entry-type="${type}"]').click(); $('#habit-name').value = 'Подпись ${type}'; $('#habit-editor-description').value = 'Текст ${type}'; $('#habit-editor-form').requestSubmit(); const key = '${type}' === 'habit' ? 'habits' : '${type}' === 'timer' ? 'timers' : 'events'; assert(JSON.parse(localStorage.getItem('lets-todo.'+key+'.v1')).some(entry => entry.name === 'Подпись ${type}' && entry.description === 'Текст ${type}'), 'Saved description ${type}');`);
    }
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    await run(`const events = JSON.parse(localStorage.getItem('lets-todo.events.v1')); const entry = events.find(entry => entry.type === 'event'); $('[data-entry-id="'+entry.id+'"] [data-open-entry]').click(); assert($('#habit-detail-description').value === 'Текст event' && !$('#habit-detail-description').closest('label').hidden, 'Event detail shows description'); $('#habit-detail-description').value = 'Изменённая подпись'; $('#habit-detail-description').dispatchEvent(new Event('blur')); assert(JSON.parse(localStorage.getItem('lets-todo.events.v1')).find(item => item.id === entry.id).description === 'Изменённая подпись', 'Event detail saves description');`);
    console.log('PASS descriptions for all entry types and inline editing');
    await run(`$('#habit-detail-page [data-page="tasks"]').click(); $('#task-list .task').click(); $('#task-detail-schedule-toggle').click();`);
    for (const width of [320, 390, 1180]) {
      win.setContentSize(width, 900); await settle();
      await run(`const panel = $('#task-property-popover'), bounds = panel.getBoundingClientRect(); assert(!panel.hidden && bounds.left >= 0 && bounds.right <= innerWidth && panel.scrollWidth <= panel.clientWidth, 'Task calendar fits the viewport'); assert(panel.querySelectorAll('[data-date-value]').length >= 28, 'Task calendar shows month days');`);
    }
    await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); window.letsTodoNavigation.back(); window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'settings' }));`);
    win.setContentSize(320, 900); await settle();
    await run(`assert($('#workspace-dialog').open, 'Settings open'); const settings = $('#settings-page'); assert(settings.scrollWidth <= settings.clientWidth, 'Settings fit narrow screen'); assert([...settings.querySelectorAll('.settings-segment')].every(segment => segment.scrollWidth <= segment.clientWidth), 'Settings segments fit');`);
    console.log('PASS shared rows in task editing and settings');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
