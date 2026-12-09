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
  const run = code => window.webContents.executeJavaScript(code, true);
  const load = () => window.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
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
      assert($('#habit-detail-completion').textContent.includes('Выполнено'), 'Detail completion status');
      const detailBounds = $('#habit-detail-page').getBoundingClientRect();
      assert(detailBounds.left === 0 && detailBounds.top === 38 && detailBounds.right === innerWidth && detailBounds.bottom === innerHeight, 'Habit detail fills work area');

      $('#habit-detail-minus').click();
      assert(JSON.parse(localStorage.getItem('lets-todo.habit-history.v1'))['legacy-count']['2026-11-30'] === 2, 'Detail decrement');
      $('#habit-detail-plus').click();
      $('#edit-habit-entry').click();
      assert($('[name="habit-goal-mode"]:checked').value === 'count', 'Edit legacy counter');
      assert($('#habit-goal').value === '3', 'Edit restores goal');
      $('[data-editor-close]').click();
      document.querySelector('[data-page="tasks"]').click();

      const create = (name, mode, goal) => {
        $('#add-habit-entry').click();
        $('#habit-name').value = name;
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
    if (process.argv.includes('--screenshots')) await window.webContents.insertCSS('* { transition: none !important; animation: none !important; }');
    for (const width of [1180, 680, 390, 320]) {
      window.setContentSize(width, 900);
      await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      console.log(await run(`(() => {
        const content = document.querySelector('#tasks-page').getBoundingClientRect();
        const input = document.querySelector('#quick-add').getBoundingClientRect();
        if (Math.abs(content.left - input.left) > 1 || Math.abs(content.width - input.width) > 1) throw new Error('Composer width mismatch at ${width}px');
        if (document.querySelector('.app-shell').scrollWidth > ${width}) throw new Error('Horizontal overflow at ${width}px');
        document.querySelector('#add-habit-entry').click();
        document.querySelector('[name="habit-goal-mode"][value="count"]').click();
        const sheet = document.querySelector('#habit-editor-form');
        if (sheet.scrollWidth > sheet.clientWidth) throw new Error('Editor overflow at ${width}px');
        const screen = document.querySelector('#habit-editor-modal').getBoundingClientRect();
        if (screen.left !== 0 || screen.right !== innerWidth || screen.top !== 38 || screen.bottom !== innerHeight) throw new Error('Habit editor is not fullscreen');
        if (Math.abs(sheet.getBoundingClientRect().width - innerWidth) > 1 || getComputedStyle(sheet).borderRadius !== '0px') throw new Error('Habit panel has floating card geometry');

        const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        const checkBack = header => {
          const back = header.querySelector('.record-back');
          const bounds = back.getBoundingClientRect();
          const title = header.querySelector('h1, h2').getBoundingClientRect();
          if (bounds.left < 0 || bounds.right > innerWidth || bounds.bottom > title.top + 1 || Math.abs(bounds.left - title.left) > 1 || back.textContent.trim() !== 'Назад') throw new Error('Back button must occupy its own row above the heading without overflowing');
          if (getComputedStyle(back).backgroundColor === 'rgba(0, 0, 0, 0)') throw new Error('Back button needs a visible background');
        };
        checkBack(sheet.querySelector('header'));
        esc();
        if (document.querySelector('#habit-editor-modal').classList.contains('is-open')) throw new Error('Escape did not close habit creation');
        document.querySelector('#today-habit-list [data-open-entry]').click();
        const detail = document.querySelector('#habit-detail-page');
        checkBack(detail.querySelector('header'));
        const actions = detail.querySelector('.habit-detail-header-actions').getBoundingClientRect();
        if (detail.scrollWidth > detail.clientWidth || actions.right > innerWidth || actions.left < 0) throw new Error('Habit header actions overflow');
        document.querySelector('#edit-habit-entry').click();
        esc();
        if (document.querySelector('#habit-editor-modal').classList.contains('is-open') || detail.hidden) throw new Error('Escape must close only the nested editor');
        esc();
        if (!detail.hidden) throw new Error('Escape did not leave habit detail');
        document.querySelector('#header-settings').click();
        const settings = document.querySelector('#workspace-dialog');
        const bounds = settings.getBoundingClientRect();
        if (!settings.open || bounds.left !== 0 || bounds.top !== 38 || bounds.right !== innerWidth || bounds.bottom !== innerHeight) throw new Error('Settings must fill work area');
        checkBack(document.querySelector('#settings-page > header'));
        if (settings.scrollWidth > settings.clientWidth) throw new Error('Settings overflow');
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
        await run(`document.querySelector('#header-settings').click()`);
        await run('new Promise(resolve => setTimeout(resolve, 200))');
        await window.webContents.capturePage();
        fs.writeFileSync(path.join(output, `settings-tests-${width}.png`), (await window.webContents.capturePage()).toPNG());
        await run(`document.querySelector('#workspace-dialog-close').click(); document.querySelector('#today-habit-list [data-open-entry]').click()`);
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
