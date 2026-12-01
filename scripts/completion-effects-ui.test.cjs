// Run with: node scripts/completion-effects-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-effects-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 1000, webPreferences: { partition: `effects-${Date.now()}`, offscreen: true, backgroundThrottling: false } });
  let failed = false;
  const errors = [];
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon|ERR_/i.test(event.message)) errors.push(event.message); });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (error) { return { testError: error.stack || String(error) }; } })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    await run(`(() => {
      window.effectAssert = (value, message) => { if (!value) throw new Error(message); };
      window.effectWait = ms => new Promise(resolve => setTimeout(resolve, ms));
      window.effectToday = (() => { const date = new Date(); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); })();
      const task = (id, title, extra = {}) => ({ id, title, dueDate: effectToday, completed: false, inputParsed: true, tags: [], subtasks: [], ...extra });
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([
        task('plain', 'Проверить плавное зачёркивание'),
        task('wrapped', 'Подготовить длинное название задачи для проверки аккуратного зачёркивания нескольких строк'),
        task('static', 'Завершённая ранее', { completed: true, completedAt: Date.now() }),
      ]));
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([
        { id: 'single', type: 'habit', name: 'Зарядка', goalMode: 'single', goal: 1, color: '#7fd6a1', createdAt: effectToday },
        { id: 'count', type: 'habit', name: 'Выпить воду', goalMode: 'count', goal: 3, color: '#67b7ff', createdAt: effectToday },
        { id: 'settled', type: 'habit', name: 'Выполненная ранее привычка', goalMode: 'single', goal: 1, color: '#d88b62', createdAt: effectToday },
      ]));
      localStorage.setItem('lets-todo.habit-history.v1', JSON.stringify({ settled: { [effectToday]: 1 } }));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: localStorage.getItem('lets-todo.tasks.v1') }));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.habits.v1' }));
      window.taskEffectRow = id => document.querySelector('#task-list .task[data-id="' + id + '"]');
      window.habitEffectRow = id => document.querySelector('#today-habit-list [data-entry-id="' + id + '"]');
    })()`);
    console.log(await run(`(async () => {
      await effectWait(50);
      effectAssert(!document.querySelector('.completion-effect-layer'), 'No effects for already completed records');
      const bounds = taskEffectRow('wrapped').getBoundingClientRect();
      taskEffectRow('plain').querySelector('.task-check').click();
      await effectWait(70);
      const title = taskEffectRow('plain').querySelector('.task-title');
      const line = title.querySelector('.completion-strike-line');
      effectAssert(line, 'Completion creates a drawn strike');
      const transform = new DOMMatrix(getComputedStyle(line).transform);
      effectAssert(transform.a > 0 && transform.a < 1, 'Strike has an intermediate progress');
      effectAssert(getComputedStyle(title).textDecorationLine === 'none', 'Native strike waits until animation ends');
      effectAssert(getComputedStyle(line.parentElement).pointerEvents === 'none', 'Effect does not capture clicks');
      effectAssert(Math.abs(taskEffectRow('wrapped').getBoundingClientRect().top - bounds.top) < .5, 'Completion keeps other task positions stable');
      const time = line.getAnimations()[0].currentTime;
      window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
      await effectWait(35);
      const resumed = taskEffectRow('plain').querySelector('.completion-strike-line');
      effectAssert(resumed && resumed.getAnimations()[0].currentTime > time, 'Rerender resumes instead of restarting strike');
      await effectWait(400);
      effectAssert(!document.querySelector('.completion-strike-layer') && getComputedStyle(taskEffectRow('plain').querySelector('.task-title')).textDecorationLine.includes('line-through'), 'Animation cleans up into permanent strike');
      taskEffectRow('plain').querySelector('.task-check').click();
      taskEffectRow('plain').querySelector('.task-check').click(); await effectWait(35);
      taskEffectRow('plain').querySelector('.task-check').click(); await effectWait(35);
      effectAssert(!document.querySelector('.completion-strike-layer') && !taskEffectRow('plain').classList.contains('completed'), 'Rapid undo cancels strike');
      habitEffectRow('count').querySelector('.habit-check').click();
      habitEffectRow('count').querySelector('.habit-check').click(); await effectWait(35);
      effectAssert(!document.querySelector('.habit-goal-effect'), 'Partial progress does not celebrate');
      const card = habitEffectRow('count').getBoundingClientRect();
      habitEffectRow('count').querySelector('.habit-check').click(); await effectWait(65);
      const halo = habitEffectRow('count').querySelector('.habit-goal-effect');
      effectAssert(halo && halo.querySelectorAll('.habit-goal-particle').length === 8, 'Goal adds halo and particles');
      effectAssert(getComputedStyle(halo).color === 'rgb(103, 183, 255)', 'Effect uses card color');
      effectAssert(Math.abs(habitEffectRow('count').getBoundingClientRect().height - card.height) < .5, 'Habit effect does not change layout');
      window.dispatchEvent(new CustomEvent('lets-todo:data-changed')); await effectWait(30);
      effectAssert(document.querySelectorAll('.habit-goal-effect').length === 1, 'Rerender does not duplicate celebration');
      habitEffectRow('count').querySelector('.habit-minus').click();
      effectAssert(!document.querySelector('.habit-goal-effect'), 'Undo goal cancels particles immediately');
      return 'PASS: progressive strike, rerender continuation, undo, goal threshold, color, stable layout and cleanup';
    })()`));
    win.setSize(390, 1000); await new Promise(resolve => setTimeout(resolve, 100));
    console.log(await run(`(async () => {
      document.querySelector('[data-task-view="running"]').click();
      const row = () => document.querySelector('.running-task[data-id="wrapped"]');
      row().querySelector('[data-running-date="' + effectToday + '"]').click(); await effectWait(70);
      const lines = [...row().querySelectorAll('.completion-strike-line')];
      effectAssert(lines.length > 1, 'Wrapped running-list title strikes each line');
      const editor = row().querySelector('textarea').getBoundingClientRect();
      effectAssert(lines.every(line => line.getBoundingClientRect().left >= editor.left - 1 && Number.parseFloat(line.style.width) <= editor.width + 1), 'Strike stays inside editable title');
      const cell = () => document.querySelector('[data-running-habit="single"] [data-running-habit-date="' + effectToday + '"]');
      cell().click(); await effectWait(60);
      effectAssert(cell().querySelector('.habit-goal-effect') && getComputedStyle(cell().querySelector('.habit-goal-effect')).color === 'rgb(127, 214, 161)', 'Running-list cell celebrates in habit color');
      cell().click(); effectAssert(!document.querySelector('.habit-goal-effect'), 'Running-list undo cancels effect');
      await effectWait(400);
      effectAssert(!document.querySelector('.completion-effect-layer'), 'All layers cleaned up');
      return 'PASS: wrapped running-list strikes and colored habit-cell effects';
    })()`));
    win.setSize(1100, 1000); await new Promise(resolve => setTimeout(resolve, 100));
    await run(`(async () => {
      document.querySelector('[data-task-view="list"]').click();
      document.querySelector('.app-shell').scrollTop = 0;
      taskEffectRow('plain').querySelector('.task-check').click();
      habitEffectRow('count').querySelector('.habit-check').click();
      await effectWait(90);
    })()`);
    fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, '../build/completion-effects-1100.png'), (await win.webContents.capturePage()).toPNG());
    console.log(await run(`(async () => {
      await effectWait(650);
      taskEffectRow('plain').querySelector('.task-check').click();
      habitEffectRow('count').querySelector('.habit-minus').click();
      habitEffectRow('count').querySelector('.habit-name').click();
      document.getElementById('habit-detail-plus').click(); await effectWait(60);
      effectAssert(document.querySelector('#habit-detail-completion .habit-goal-effect'), 'Detail view celebrates goal');
      window.dispatchEvent(new CustomEvent('lets-todo:page-shown', { detail: 'habit-detail' })); await effectWait(30);
      effectAssert(document.querySelector('#habit-detail-completion .habit-goal-effect'), 'Detail rerender keeps active effect');
      document.getElementById('habit-detail-minus').click();
      effectAssert(!document.querySelector('.habit-goal-effect'), 'Detail undo cancels effect');
      document.querySelector('#habit-detail-page .back-link').click();
      document.querySelector('[data-task-view="running"]').click();
      return 'PASS: detail goal effects, rerender continuation and undo';
    })()`));
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    console.log(await run(`(async () => {
      document.querySelector('.running-task[data-id="plain"] [data-running-date="' + effectToday + '"]').click();
      document.querySelector('[data-running-habit="count"] [data-running-habit-date="' + effectToday + '"]').click();
      await effectWait(40);
      effectAssert(!document.querySelector('.completion-effect-layer'), 'Reduced motion skips effects');
      effectAssert(getComputedStyle(document.querySelector('.running-task[data-id="plain"] textarea')).textDecorationLine.includes('line-through'), 'Reduced motion keeps completion feedback');
      return 'PASS: reduced motion preserves static completion';
    })()`));
    win.webContents.debugger.detach();
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    console.log(await run(`(async () => { await new Promise(resolve => setTimeout(resolve, 50)); if (document.querySelector('.completion-effect-layer')) throw new Error('Effect replayed after reload'); return 'PASS: no effect replay after reload'; })()`));
    if (errors.length) throw new Error(errors.join('\n'));
  } catch (error) { console.error(error); failed = true; }
  finally { win.destroy(); app.exit(failed ? 1 : 0); }
});
