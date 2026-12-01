// Run with: node scripts/calendar-ui.test.cjs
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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-calendar-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { partition: `calendar-${Date.now()}`, offscreen: true, backgroundThrottling: false } });
  let failed = false;
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return await (${code}); } catch (error) { return { testError: error.stack || String(error) }; } })()`, true);
    if (result?.testError) throw new Error(result.testError);
    return result;
  };
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    await run(`(() => {
      const NativeDate = Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [2026, 11, 15, 12])); }
        static now() { return new NativeDate(2026, 11, 15, 12).getTime(); }
      };
      const tasks = [{ id: 'calendar-task', title: 'Проверить календарь', dueDate: '2026-12-15', completed: false, inputParsed: true, tags: [], subtasks: [] }];
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify(tasks));
      window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.tasks.v1', newValue: JSON.stringify(tasks) }));
      document.getElementById('task-go-today').click();
      window.calendarAssert = (value, message) => { if (!value) throw new Error(message); };
      window.calendarWait = ms => new Promise(resolve => setTimeout(resolve, ms));
      window.calendarSettle = async () => {
        const body = document.getElementById('task-calendar-body');
        for (let count = 0; count < 10 && body.getAnimations().length; count++) {
          await Promise.all(body.getAnimations().map(animation => animation.finished.catch(() => {})));
        }
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        calendarAssert(!body.getAnimations().length && !body.classList.contains('is-animating'), 'Animation cleans up');
      };
      window.calendarSnapshot = () => [...document.querySelectorAll('#task-calendar-weekdays span')].map(label => {
        const rect = label.getBoundingClientRect(); const style = getComputedStyle(label);
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, fontSize: style.fontSize, lineHeight: style.lineHeight, fontWeight: style.fontWeight };
      });
      window.calendarSameLabels = before => {
        calendarSnapshot().forEach((label, index) => {
          for (const key of ['x', 'y', 'width', 'height']) calendarAssert(Math.abs(label[key] - before[index][key]) < .5, 'Weekday ' + index + ' changed ' + key);
          for (const key of ['fontSize', 'lineHeight', 'fontWeight']) calendarAssert(label[key] === before[index][key], 'Weekday typography changed');
        });
      };
    })()`);
    await run(`(async () => {
      calendarAssert(document.getElementById('task-calendar-panel').hidden, 'Calendar hidden by default');
      document.getElementById('task-calendar-toggle').click();
      const panel = document.getElementById('task-calendar-panel');
      await Promise.all(panel.getAnimations().map(animation => animation.finished));
      calendarAssert(!panel.hidden && !panel.inert, 'Calendar opens with its own button');
    })()`);
    for (const width of [1100, 390, 320]) {
      win.setSize(width, 900);
      await new Promise(resolve => setTimeout(resolve, 100));
      console.log(await run(`(async () => {
        const body = document.getElementById('task-calendar-body');
        const grid = document.getElementById('task-week-days');
        const toggle = document.getElementById('task-calendar-mode');
        const labels = calendarSnapshot();
        const originalLabelNodes = [...document.querySelectorAll('#task-calendar-weekdays span')];
        const number = grid.querySelector('.week-number').getBoundingClientRect();
        const numberSizes = [...grid.children].map(cell => cell.querySelector('.week-number').getBoundingClientRect());
        const firstNumberTop = number.top;
        const collapsedHeight = body.getBoundingClientRect().height;
        toggle.click();
        const expansion = body.getAnimations()[0];
        calendarAssert(expansion && expansion.effect.getTiming().duration === 260, 'Expansion animates height');
        const expandedHeight = Number.parseFloat(expansion.effect.getKeyframes().at(-1).height);
        calendarAssert(expandedHeight > collapsedHeight, 'Month is taller than week');
        calendarSameLabels(labels);
        await calendarWait(65);
        const middleHeight = body.getBoundingClientRect().height;
        calendarAssert(middleHeight > collapsedHeight + 1 && middleHeight < expandedHeight - 1, 'Expansion has an intermediate height');
        calendarSameLabels(labels);
        await calendarSettle();
        calendarSameLabels(labels);
        calendarAssert([...document.querySelectorAll('#task-calendar-weekdays span')].every((label, index) => label === originalLabelNodes[index]), 'Weekday nodes persist');
        [...grid.children].forEach((cell, index) => {
          const rect = cell.querySelector('.week-number').getBoundingClientRect();
          const previousSize = numberSizes[index % 7];
          calendarAssert(Math.abs(rect.width - previousSize.width) < .5 && Math.abs(rect.height - previousSize.height) < .5, 'Date size unchanged');
        });
        calendarAssert(Math.abs(grid.querySelector('.week-number').getBoundingClientRect().top - firstNumberTop) < .5, 'First date row stays in place');
        calendarAssert(body.scrollWidth <= body.clientWidth, 'No calendar overflow');
        toggle.click();
        calendarAssert(body.getAnimations().length === 1, 'Collapse animates');
        const outgoing = [...grid.querySelectorAll('[aria-hidden="true"]')];
        calendarAssert(outgoing.length === 28 && outgoing.every(cell => cell.inert && !cell.hasAttribute('data-task-date')), 'Outgoing rows remain visible but cannot be selected or focused');
        await calendarWait(65);
        calendarAssert(body.getBoundingClientRect().height > collapsedHeight + 1 && body.getBoundingClientRect().height < expandedHeight - 1, 'Collapse has an intermediate height');
        calendarSameLabels(labels);
        await calendarSettle();
        calendarSameLabels(labels);
        calendarAssert(grid.children.length === 7 && Math.abs(body.getBoundingClientRect().height - collapsedHeight) < .5, 'Collapse restores exact week height and removes outgoing rows');
        toggle.click(); await calendarWait(45); toggle.click(); await calendarWait(45); toggle.click();
        await calendarSettle();
        calendarAssert(toggle.getAttribute('aria-expanded') === 'true' && grid.children.length === 35, 'Rapid toggles settle in month');
        document.querySelector('[data-task-period="1"]').click();
        calendarAssert(document.getElementById('task-week-label').textContent.includes('январь'), 'Month navigation still works');
        document.getElementById('task-go-today').click();
        toggle.click(); await calendarSettle();
        calendarAssert(grid.children.length === 7 && grid.querySelector('.selected').dataset.taskDate === '2026-12-15', 'Today and selection survive toggles');
        return 'PASS: calendar ' + innerWidth + 'px, stable labels and date sizes, expand/collapse, interrupted animation, navigation';
      })()`));
      fs.mkdirSync(path.join(__dirname, '../build'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, `../build/calendar-stable-week-${width}.png`), (await win.webContents.capturePage()).toPNG());
      await run(`(async () => { document.getElementById('task-calendar-mode').click(); await calendarSettle(); })()`);
      fs.writeFileSync(path.join(__dirname, `../build/calendar-stable-month-${width}.png`), (await win.webContents.capturePage()).toPNG());
      await run(`(async () => { document.getElementById('task-calendar-mode').click(); await calendarSettle(); })()`);
    }
    console.log(await run(`(async () => {
      const body = document.getElementById('task-calendar-body');
      const grid = document.getElementById('task-week-days');
      const toggle = document.getElementById('task-calendar-mode');
      const next = document.querySelector('[data-task-period="1"]');
      toggle.click(); next.click(); next.click();
      await calendarSettle();
      calendarAssert(grid.children.length === 28, 'February 2027 uses four rows');
      const fourRows = body.getBoundingClientRect().height;
      next.click(); next.click(); next.click();
      calendarAssert(grid.children.length === 42, 'May 2027 uses six rows');
      calendarAssert(Math.abs(body.getBoundingClientRect().height - fourRows - 100) < .5, 'Height follows exact row count');
      toggle.click(); await calendarWait(45); toggle.click();
      document.getElementById('task-go-today').click();
      await calendarSettle();
      calendarAssert(grid.children.length === 35, 'Navigation during animation settles to five rows');
      toggle.click(); await calendarSettle();
      calendarAssert(grid.children.length === 7 && !grid.querySelector('[inert]'), 'No stale rows after interrupted navigation');
      return 'PASS: four, five and six month rows, navigation during animation';
    })()`));
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    console.log(await run(`(() => {
      const body = document.getElementById('task-calendar-body');
      const toggle = document.getElementById('task-calendar-mode');
      toggle.click();
      calendarAssert(!body.getAnimations().length && document.querySelectorAll('#task-week-days > button').length === 35, 'Reduced motion expands immediately');
      toggle.click();
      calendarAssert(!body.getAnimations().length && document.querySelectorAll('#task-week-days > button').length === 7, 'Reduced motion collapses immediately');
      return 'PASS: reduced motion';
    })()`));
    win.webContents.debugger.detach();
  } catch (error) { console.error(error); failed = true; }
  finally { win.destroy(); app.exit(failed ? 1 : 0); }
});
