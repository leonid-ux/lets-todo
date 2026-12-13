const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename], {
    env, stdio: 'inherit', windowsHide: true, timeout: 30000,
  });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow, nativeTheme } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-preferences-')));
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  const run = script => win.webContents.executeJavaScript(script);
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  const change = (id, value) => run(`(() => {
    const select = document.getElementById(${JSON.stringify(id)});
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const currentTheme = () => run('document.documentElement.dataset.theme');
  const switchLanguage = async language => {
    const ready = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
    await change('app-language', language);
    await ready;
  };
  try {
    await load();
    assert.equal(await currentTheme(), 'dark');
    await run(`document.getElementById('open-profile').click();
      document.querySelector('[data-profile-page="settings"]').click();`);
    await change('app-theme', 'light');
    assert.equal(await currentTheme(), 'light');
    await load();
    assert.equal(await currentTheme(), 'light');
    nativeTheme.themeSource = 'dark';
    await change('app-theme', 'system');
    assert.equal(await currentTheme(), 'dark');
    nativeTheme.themeSource = 'light';
    for (let attempt = 0; await currentTheme() !== 'light' && attempt < 30; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(await currentTheme(), 'light');

    await run(`localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([
      { id: 'my-task', title: 'Настройки', completed: false, dueDate: null, subtasks: [] },
    ]));`);
    await switchLanguage('en');
    assert.equal(await run('document.documentElement.lang'), 'en');
    assert.equal(await run("document.getElementById('settings-heading').textContent"), 'Settings');
    assert.equal(await run("document.getElementById('settings-page').hidden"), false);
    assert.equal(await run("JSON.parse(localStorage.getItem('lets-todo.tasks.v1'))[0].title"), 'Настройки');
    assert.equal(await currentTheme(), 'light');
    await switchLanguage('ru');
    assert.equal(await run('document.documentElement.lang'), 'ru');
    assert.equal(await run("document.getElementById('settings-heading').textContent"), 'Настройки');
    console.log('PASS: theme persistence, system theme changes, language switching, and preservation of task text');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
