const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-habit-actions-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 390, height: 800, webPreferences: { backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(() => { try { return eval(${JSON.stringify(code)}); } catch (error) { return { failure: error.stack }; } })()`, true);
    if (result?.failure) throw new Error(result.failure);
    return result;
  };
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  try {
    await load();
    await run(`localStorage.setItem('lets-todo.habits.v1', JSON.stringify([{ id: 'wash', type: 'habit', name: 'Умывание', goalMode: 'count', goal: 2, color: '#3aa8ff' }]));`);
    await load();
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true });
    for (const width of [320, 390]) for (const theme of ['dark', 'light']) {
      await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true });
      await run(`document.documentElement.classList.add('platform-android'); document.documentElement.dataset.theme = '${theme}';`);
      for (const enabled of [false, true]) {
        await run(`(() => {
          const date = new Date(); const key = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
          const value = JSON.stringify({ wash: { [key]: ${enabled ? 1 : 0} } });
          localStorage.setItem('lets-todo.habit-history.v1', value); window.dispatchEvent(new StorageEvent('storage', { key: 'lets-todo.habit-history.v1', newValue: value }));
        })()`);
        await new Promise(resolve => setTimeout(resolve, 120));
        await run(`(() => {
          const row = document.querySelector('[data-entry-id="wash"]'); const minus = row.querySelector('.habit-minus');
          if (minus.disabled === ${enabled}) throw new Error('Wrong minus enabled state');
          for (const button of row.querySelectorAll('.habit-card-actions button')) {
            const rect = button.getBoundingClientRect(); const glyph = button.querySelector('.icon').getBoundingClientRect(); const style = getComputedStyle(button); const circle = getComputedStyle(button, '::before');
            if (style.appearance !== 'none' || style.overflowX !== 'visible' || style.overflowY !== 'visible') throw new Error('Custom touch button must not use native clipping');
            if (button.disabled && (style.opacity !== '1' || circle.opacity !== '0.45' || getComputedStyle(button.querySelector('.icon')).opacity !== '0.45')) throw new Error('Disabled minus must dim its surface and icon separately');
            if (rect.width < 44 || rect.height < 44 || Math.abs(rect.width - rect.height) > .5) throw new Error('Touch target must stay square');
            if (Math.abs(glyph.left + glyph.width / 2 - rect.left - rect.width / 2) > 1 || Math.abs(glyph.top + glyph.height / 2 - rect.top - rect.height / 2) > 1) throw new Error('Icon must remain centered');
            if (parseFloat(circle.width) > rect.width || parseFloat(circle.height) > rect.height || glyph.top < rect.top || glyph.bottom > rect.bottom) throw new Error('Icon or circle is clipped');
          }
        })()`);
        if (process.argv.includes('--screenshots')) {
          fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true }); await win.webContents.capturePage();
          fs.writeFileSync(path.join(__dirname, '../test-artifacts/habit-actions-' + width + '-' + theme + '-' + String(enabled) + '.png'), (await win.webContents.capturePage()).toPNG());
        }
      }
    }
    win.webContents.debugger.detach();
    console.log('PASS: Android touch targets, enabled/disabled minus, centered icons and surfaces at 320/390px in both themes');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
