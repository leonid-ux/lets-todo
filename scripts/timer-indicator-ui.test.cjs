// Run with: node scripts/timer-indicator-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-timer-indicator-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { partition: `timer-indicator-${Date.now()}`, offscreen: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon|ERR_/i.test(event.message)) errors.push(event.message); });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (error) { return { uiTestError: error.stack || String(error) }; } })()`, true);
    if (result?.uiTestError) throw new Error(result.uiTestError);
    return result;
  };
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    await run(`(() => {
      const timers = [
        { id: 'work', type: 'timer', name: 'Работа DICOM с очень длинным названием для проверки выравнивания', color: '#f04444' },
        { id: 'other', type: 'timer', name: 'Чтение', color: '#35c78a' },
        { id: 'private', type: 'timer', name: 'Секретное название', color: '#3aa8ff', private: true }
      ];
      localStorage.setItem('lets-todo.timers.v1', JSON.stringify(timers));
      const now = Date.now();
      localStorage.setItem('lets-todo.timer-sessions.v1', JSON.stringify([
        { id: 'earlier-session', timerId: 'work', startedAt: now - 60 * 60000, endedAt: now - 30 * 60000 },
        { id: 'first-session', timerId: 'work', startedAt: now - 59000, endedAt: null },
      ]));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.timer-sessions.v1' }));
    })()`);
    fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true });
    for (const width of [1100, 390]) {
      win.setSize(width, 900);
      await new Promise(resolve => setTimeout(resolve, 200));
      console.log(await run(`(async () => {
        const assert = (value, message) => { if (!value) throw new Error(message); };
        const badge = document.getElementById('active-timer-indicator');
        const form = document.getElementById('quick-add');
        const button = document.getElementById('active-timer-toggle');
        const clock = document.getElementById('active-timer-clock');
        form.scrollIntoView({ block: 'end' });
        button.focus({ preventScroll: true });
        const rect = badge.getBoundingClientRect(); const formRect = form.getBoundingClientRect();
        const clockWidth = clock.getBoundingClientRect().width;
        assert(!badge.hidden && rect.bottom < formRect.top && Math.abs(rect.right - formRect.right) <= 2, 'Timer sits above composer aligned to its right edge');
        assert(rect.left >= 0 && rect.right <= innerWidth, 'Long timer name fits viewport');
        assert(button.offsetWidth === button.offsetHeight && getComputedStyle(button).borderRadius === '50%', 'The timer stop target is circular');
        assert(getComputedStyle(clock).fontVariantNumeric.includes('tabular-nums'), 'Timer digits use tabular spacing');
        const before = clock.textContent;
        const elapsed = before.split(':').reduce((total, part) => total * 60 + Number(part), 0);
        assert(elapsed >= 59 && elapsed < 90, 'Badge shows the current session independently of earlier time');
        const tickStarted = performance.now();
        while (clock.textContent === before && performance.now() - tickStarted < 3500) await new Promise(resolve => setTimeout(resolve, 50));
        const next = badge.getBoundingClientRect(); const nextForm = form.getBoundingClientRect();
        assert(clock.textContent !== before, 'Live time updates: ' + before + ' -> ' + clock.textContent + ', sessions=' + localStorage.getItem('lets-todo.timer-sessions.v1'));
        assert(Math.abs(next.width - rect.width) < 0.1 && Math.abs(next.right - rect.right) < 0.1 && Math.abs(clock.getBoundingClientRect().width - clockWidth) < 0.1, 'Badge and clock retain their width on tick');
        assert(Math.abs(nextForm.top - formRect.top) < 0.1 && Math.abs(nextForm.height - formRect.height) < 0.1, 'Composer stays still on tick');
        assert(document.getElementById('active-timer-toggle') === button && document.activeElement === button, 'Timer control and keyboard focus survive ticks');
        return 'PASS: timer placement, stable time and composer, long names and focus at ' + innerWidth + 'px';
      })()`));
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/timer-indicator-' + width + '.png'), (await win.webContents.capturePage()).toPNG());
    }
    console.log(await run(`(async () => {
      const $ = id => document.getElementById(id);
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const sessions = () => JSON.parse(localStorage.getItem('lets-todo.timer-sessions.v1'));
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const seconds = value => value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
      const badge = $('active-timer-indicator');
      const formRect = $('quick-add').getBoundingClientRect();
      $('active-timer-toggle').click();
      assert(sessions().every(session => session.endedAt != null) && badge.dataset.state === 'paused' && !badge.hidden, 'Badge stop pauses existing timer and remains visible');
      assert($('active-timer-toggle').querySelector('.icon--play') && $('active-timer-toggle').getAttribute('aria-pressed') === 'false', 'Paused badge has a resume control');
      assert(!$('quick-add-modal').classList.contains('is-open'), 'Timer control never submits task form');
      const pausedTime = $('active-timer-clock').textContent;
      await wait(1000);
      assert(!badge.hidden && $('active-timer-clock').textContent === pausedTime, 'Paused time is frozen before hide deadline');
      $('active-timer-toggle').click();
      assert(badge.dataset.state === 'running' && sessions().filter(session => session.endedAt == null).length === 1, 'Resume starts one active session');
      assert(seconds($('active-timer-clock').textContent) <= 1, 'Starting a new session restarts the badge at zero');
      await wait(4300);
      assert(!badge.hidden && badge.dataset.state === 'running', 'Resume cancels previous five-second hide');
      $('active-timer-toggle').focus({ preventScroll: true }); $('active-timer-toggle').click();
      await wait(4700);
      assert(!badge.hidden, 'Paused badge remains for the first five seconds');
      await wait(450);
      assert(badge.hidden, 'Paused badge disappears after five seconds');
      assert(document.activeElement === $('task-title'), 'Hidden timer returns focus to task input');
      const after = $('quick-add').getBoundingClientRect();
      assert(Math.abs(after.top - formRect.top) < 0.1 && Math.abs(after.height - formRect.height) < 0.1, 'Pause, resume and hide never move composer');
      document.querySelector('[data-entry-id="work"] [data-timer-toggle]').click();
      assert(!badge.hidden && badge.dataset.state === 'running', 'Starting from timer card shows badge again');
      $('active-timer-open').click();
      assert(!$('habit-detail-page').hidden && $('habit-detail-title').textContent.includes('DICOM'), 'Timer name opens its detail');
      document.querySelector('#habit-detail-page .back-link').click();
      await wait(400);
      document.querySelector('[data-entry-id="other"] [data-timer-toggle]').click();
      assert($('active-timer-name').textContent === 'Чтение' && sessions().filter(session => session.endedAt == null).length === 1, 'Switching timer updates badge and keeps one active session');
      return 'PASS: pause, resume, five-second hide, canceled hide, stable composer, restart and switching timers';
    })()`));
    console.log(await run(`(() => {
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const badge = document.getElementById('active-timer-indicator');
      const sessions = [{ id: 'private-session', timerId: 'private', startedAt: Date.now() - 10000, endedAt: null }];
      localStorage.setItem('lets-todo.timer-sessions.v1', JSON.stringify(sessions));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.timer-sessions.v1' }));
      assert(!badge.hidden && badge.textContent.includes('Личный таймер активен') && !badge.textContent.includes('Секретное'), 'Locked timer does not disclose name');
      assert(!badge.dataset.timerId && document.getElementById('active-timer-toggle').disabled && !document.getElementById('active-timer-clock').textContent, 'Private controls and elapsed time stay protected');
      localStorage.setItem('lets-todo.timers.v1', '[]');
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.timers.v1' }));
      assert(badge.hidden && JSON.parse(localStorage.getItem('lets-todo.timer-sessions.v1')).every(session => session.endedAt != null), 'Removed timer hides badge and closes orphan session');
      return 'PASS: timer privacy and removed-session cleanup';
    })()`));
    if (errors.length) throw new Error(errors.join('\n'));
    app.exit(0);
  } catch (error) { console.error(error); if (errors.length) console.error(errors.join('\n')); app.exit(1); }
});
