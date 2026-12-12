const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-android-layout-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1000, height: 850, webPreferences: { offscreen: true, backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { ${code} } catch (error) { return { failure: error.stack }; } })()`, true);
    if (result?.failure) throw new Error(result.failure);
    return result;
  };
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    const helpers = `const $ = id => document.getElementById(id); const assert = (ok, message) => { if (!ok) throw new Error(message); }; const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); const navigate = page => window.dispatchEvent(new CustomEvent('lets-todo:navigate', {detail:page}));`;
    for (const width of [1000, 390, 320]) {
      win.setContentSize(width, 850);
      console.log(await run(`${helpers}
        const dialog = $('pair-request-dialog'); $('pair-device-name').textContent = 'Xiaomi 24129PN74G'; dialog.showModal(); await frame();
        assert(dialog.scrollWidth <= dialog.clientWidth + 1, 'Pairing dialog overflows at ${width}px');
        const button = $('pair-accept').getBoundingClientRect(), bounds = dialog.getBoundingClientRect();
        assert(button.right <= bounds.right && button.left >= bounds.left, 'Confirmation button clipped');
        if (${width} === 1000) assert(bounds.width >= 580, 'Desktop dialog not widened');
        dialog.close(); return 'PASS: pairing dialog and actions fit at ${width}px';`));
    }
    for (const width of [1000, 390, 320]) {
      win.setContentSize(width, 850);
      console.log(await run(`${helpers}
        const calendar = $('task-calendar-toggle').getBoundingClientRect(), today = $('task-go-today').getBoundingClientRect(), filter = $('task-filter-button').getBoundingClientRect();
        assert(Math.abs(calendar.top - filter.top) < 3 && filter.left >= today.right, 'Filters should follow Today in the calendar row at ${width}px');
        assert(calendar.height === today.height && filter.height === calendar.height, 'Calendar, Today and filters have equal height');
        assert(filter.right <= innerWidth, 'Calendar row overflows');
        const account = document.querySelector('.task-date-header .page-header-actions').getBoundingClientRect();
        const greeting = document.querySelector('.task-date-title').getBoundingClientRect();
        const header = document.querySelector('.task-date-header').getBoundingClientRect();
        assert(account.bottom <= greeting.top && Math.abs(account.right - header.right) < 1 && Math.abs(greeting.left - header.left) < 1, 'Privacy switch and profile are above the greeting at the right edge');
        const avatar = $('profile-badge-emoji').getBoundingClientRect();
        const avatarControl = $('open-profile').getBoundingClientRect();
        assert(avatar.width === 36 && avatar.height === 36 && avatar.left > avatarControl.left && avatar.right < avatarControl.right, 'Avatar fits inside the control');
        assert(Math.abs(avatar.left + avatar.right - avatarControl.left - avatarControl.right) < 1
          && Math.abs(avatar.top + avatar.bottom - avatarControl.top - avatarControl.bottom) < 1, 'Avatar is centered in its circle');
        assert(Math.abs($('open-private-entries').getBoundingClientRect().top - account.top) < 1, 'Privacy switch aligns with the top of the account row');
        const avatarStyle = getComputedStyle($('open-profile'));
        assert(avatarControl.width === 50 && avatarControl.height === 50 && avatarStyle.borderRadius === '50%' && avatarStyle.overflow === 'hidden', 'Avatar sits inside a 50px circle without overflow');
        assert(!document.querySelector('.day-overview'), 'The day summary is absent');
        assert(getComputedStyle($('home-light')).top === '0px', 'Gradient reaches the top of the viewport');
        assert($('task-filter-panel').contains(document.querySelector('[data-task-view]')), 'View selector must live in filters');
        $('task-filter-button').click(); document.querySelector('[data-task-view="running"]').click();
        assert(!$('running-list').hidden && $('task-list').hidden, 'Running mode cannot be selected through filters');
        document.querySelector('[data-filter-action="clear"]').click(); assert(!$('running-list').hidden, 'Reset data filters should preserve the selected view');
        document.querySelector('[data-task-view="list"]').click(); assert(!$('task-list').hidden, 'Cannot restore ordinary list');
        $('task-filter-button').click(); navigate('profile'); await frame();
        const bounds = $('workspace-dialog').getBoundingClientRect();
        assert(bounds.left === 0 && Math.abs(bounds.width - innerWidth) < 1, 'Profile must fill the app width at ${width}px');
        assert($('workspace-dialog').scrollWidth <= $('workspace-dialog').clientWidth + 1, 'Profile overflows');
        window.letsTodoNavigation.back();
        return 'PASS: unified filter controls and fullscreen profile at ${width}px';`));
    }
    win.setContentSize(390, 850);
    console.log(await run(`${helpers}
      for (const emoji of ['🦊', '🎯', '🚀']) {
        $('open-profile').click(); $('edit-profile').click();
        document.querySelector('[data-profile-emoji="' + emoji + '"]').click();
        const form = $('profile-editor-form');
        form.requestSubmit(form.querySelector('[value="save"]'));
        window.letsTodoNavigation.back();
        const canvas = $('profile-badge-emoji');
        const { width, height } = canvas;
        assert(canvas.dataset.emoji === emoji, 'Saving a profile repaints the header avatar');
        const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
        const columns = [], rows = [];
        for (let i = 0; i < width * height; i++) {
          if (data[i * 4 + 3] < 8) continue;
          columns.push(i % width);
          rows.push(Math.floor(i / width));
        }
        assert(columns.length > 100, 'The emoji is visible');
        assert(Math.abs(Math.min(...columns) + Math.max(...columns) + 1 - width) <= 2, 'The visible emoji is centered horizontally');
        assert(Math.abs(Math.min(...rows) + Math.max(...rows) + 1 - height) <= 2, 'The visible emoji is centered vertically');
      }
      return 'PASS: visible pixels of fox, target and rocket avatars are centered';`));
    console.log(await run(`${helpers}
      document.documentElement.classList.add('platform-android'); navigate('profile'); $('open-settings').click(); await frame();
      assert(getComputedStyle(document.querySelector('.window-titlebar')).display === 'none', 'Desktop titlebar visible on Android');
      const workspace = $('workspace-dialog'), header = $('settings-page').querySelector(':scope > header');
      assert(workspace.getBoundingClientRect().top === 0, 'Main interface leaks above settings');
      assert(getComputedStyle(document.body).getPropertyValue('--record-top').trim() === '0px', 'Desktop screen offset retained');
      const top = header.getBoundingClientRect().top; workspace.scrollTop = 500; await frame();
      assert(Math.abs(header.getBoundingClientRect().top - top) < 1, 'Settings header scrolls away');
      assert($('workspace-dialog-close').getBoundingClientRect().top >= 0, 'Back button off screen');
      assert(window.letsTodoNavigation.back() && workspace.open && !$('profile-page').hidden, 'Android back returns from settings to the profile');
      $('edit-profile').click();
      assert($('profile-editor-dialog').open, 'Profile editor not open');
      assert(window.letsTodoNavigation.back() && !$('profile-editor-dialog').open && workspace.open, 'Back must close nested dialog first');
      window.letsTodoNavigation.back();
      assert(!workspace.open, 'Second back should close profile');
      return 'PASS: Android fullscreen settings, sticky header, nested back navigation';`));
    console.log(await run(`${helpers}
      window.pinSaved = null; window.letsTodo = {...window.letsTodo, privacy: {get:async()=>({hasPin:false}),setPin:async pin => { window.pinSaved = pin; return {ok:true}; }}};
      navigate('settings'); $('privacy-pin-action').click(); await frame();
      assert($('privacy-modal').classList.contains('is-open'), 'PIN editor did not open');
      $('privacy-pin').value = '1234'; $('privacy-pin-confirm').value = '1234'; $('privacy-form').requestSubmit(); await frame();
      assert(window.pinSaved === '1234' && !$('privacy-modal').classList.contains('is-open'), 'PIN save did not complete');
      assert($('workspace-dialog').open && !$('settings-page').hidden, 'PIN save should return to settings');
      $('privacy-pin-action').click(); await frame();
      assert(window.letsTodoNavigation.back(), 'PIN editor back not handled');
      assert(!$('privacy-modal').classList.contains('is-open') && $('workspace-dialog').open, 'PIN back should restore settings');
      return 'PASS: PIN save/cancel returns to Android settings';`));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
