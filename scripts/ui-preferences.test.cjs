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
  const run = async script => {
    const result = await win.webContents.executeJavaScript(`(async () => {
      try { return { value: await eval(${JSON.stringify(script)}) }; }
      catch (error) { return { error: error.message }; }
    })()`);
    if (result.error) throw new Error(result.error);
    return result.value;
  };
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  const change = (id, value, position = 0.1) => run(`(async () => {
    const row = document.getElementById(${JSON.stringify(id)} + "-trigger");
    const workspace = row.closest("dialog");
    await Promise.allSettled(workspace.getAnimations().map(animation => animation.finished));
    row.scrollIntoView({ block: "nearest" });
    const bounds = row.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.left + bounds.width * ${position}, bounds.top + bounds.height / 2);
    if (hit?.closest("button") !== row) throw Error(JSON.stringify({
      message: "The preference button does not cover the row",
      bounds: bounds.toJSON(), viewport: [innerWidth, innerHeight], hit: hit?.outerHTML.slice(0, 170),
      settingsOpen: !document.getElementById("settings-page").hidden,
    }));
    hit.click();
    const choices = document.getElementById("task-property-popover");
    if (!choices.matches(":popover-open")) throw Error("Preference menu did not open");
    [...choices.querySelectorAll("[data-choice-value]")].find(option => option.dataset.choiceValue === ${JSON.stringify(value)}).click();
  })()`);
  const currentTheme = () => run('document.documentElement.dataset.theme');
  const switchLanguage = async language => {
    const ready = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
    await change('app-language', language, 0.9);
    await ready;
  };
  try {
    await load();
    assert.equal(await currentTheme(), 'dark');
    await run(`(async () => {
      const $ = id => document.getElementById(id);
      const openFilters = async () => {
        $("task-filter-button").click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      };
      await openFilters();
      const mode = $("open-private-entries");
      const labelStyle = getComputedStyle(mode.querySelector(".task-filter-choice-label"));
      const priorityStyle = getComputedStyle($("task-filter-priority-label"));
      for (const property of ["fontSize", "fontWeight", "lineHeight", "color"]) {
        if (labelStyle[property] !== priorityStyle[property]) {
          throw Error("Entry mode and Priority typography differ");
        }
      }
      if (!mode.querySelector('[data-icon="chevron-right"]')) throw Error("Entry mode needs a right chevron");
      const surfaces = [getComputedStyle($("quick-add"), "::before"), getComputedStyle($("task-filter-panel"))];
      if (!surfaces.every(style => style.backdropFilter.includes("blur(") && style.backgroundImage === "none")) {
        throw Error("Quick add and Filters should use gradient-free glass");
      }
      const bounds = mode.getBoundingClientRect();
      const hit = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
      if (hit?.closest("button") !== mode) throw Error("The entry mode row is not fully clickable");
      hit.click();
      await new Promise(resolve => requestAnimationFrame(resolve));
      if ($("close-private-entries").hidden) throw Error("Clicking the row did not enter private mode");
      await openFilters();
      $("close-private-entries").click();
      if ($("open-private-entries").hidden) throw Error("Clicking the row did not return to regular mode");
    })()`);
    await run(`document.getElementById('open-profile').click();
      document.querySelector('[data-profile-page="settings"]').click();`);
    await change('app-theme', 'light');
    assert.equal(await currentTheme(), 'light');
    await load();
    assert.equal(await currentTheme(), 'light');
    nativeTheme.themeSource = 'dark';
    await run("document.getElementById('open-profile').click(); document.querySelector('[data-profile-page=settings]').click();");
    await change('app-theme', 'system', 0.5);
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
    win.setContentSize(320, 800);
    await run("document.documentElement.classList.add('platform-android')");
    await change('app-theme', 'dark', 0.5);
    assert.equal(await currentTheme(), 'dark');
    console.log('PASS: full-width appearance rows, matching filter row, private mode, theme persistence, and language switching');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
