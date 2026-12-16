const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-android-layout-'));
app.setPath('userData', profile);
const preload = path.join(profile, 'mock.cjs');
fs.writeFileSync(preload, 'window.letsTodo = { privacy: { get: async () => ({ hasPin: false }), setPin: async pin => { window.pinSaved = pin; return { ok: true }; } } };');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1000, height: 850, webPreferences: { preload, contextIsolation: false, sandbox: false, offscreen: true, backgroundThrottling: false } });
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
        assert(!$('task-go-today').hidden, 'Today remains available on the current date');
        document.querySelector('[data-task-period="1"]').click();
        const calendar = document.querySelector('.task-day-navigation').getBoundingClientRect(), today = $('task-go-today').getBoundingClientRect(), filter = $('task-filter-button').getBoundingClientRect();
        const composer = $('quick-add').getBoundingClientRect();
        assert(calendar.right <= today.left && calendar.height === today.height, 'Calendar and Today are aligned at ${width}px');
        assert(filter.right <= composer.left && Math.abs(filter.top - composer.top) < 1 && filter.height === composer.height, 'Filter matches the height of the task composer to its right');
        assert(filter.width === filter.height && parseFloat(getComputedStyle($('task-filter-button')).borderRadius) >= filter.width / 2, 'The filter button is round');
        assert(filter.left >= 0 && today.right <= innerWidth, 'Calendar row fits the viewport');
        $('task-go-today').click();
        $('task-title').click();
        assert(getComputedStyle($('task-filter-button')).display === 'none', 'Filter is hidden when the task composer expands');
        $('open-profile').click();
        assert(!$('profile-menu').matches(':popover-open') && getComputedStyle($('task-filter-button')).display !== 'none', 'First outside click collapses the composer without opening the account menu');
        const account = document.querySelector('.task-date-header .page-header-actions').getBoundingClientRect();
        const dateHeading = document.querySelector('.task-date-title').getBoundingClientRect();
        const header = document.querySelector('.task-date-header').getBoundingClientRect();
        assert(Math.abs(account.top - dateHeading.top) < 1 && Math.abs(account.right - header.right) < 1 && dateHeading.right <= account.left, 'Profile sits to the right of the date heading in the same row');
        assert(dateHeading.top - header.top >= 24, 'The header has extra space above the date and profile');
        const avatar = $('profile-badge-emoji').getBoundingClientRect();
        const avatarCircle = $('profile-badge-emoji').closest('.profile-badge-avatar').getBoundingClientRect();
        const avatarControl = $('open-profile').getBoundingClientRect();
        assert(avatar.width === 24 && avatar.height === 24 && avatar.left > avatarCircle.left && avatar.right < avatarCircle.right, 'Compact avatar fits inside its circle');
        assert(Math.abs(avatar.left + avatar.right - avatarCircle.left - avatarCircle.right) < 1
          && Math.abs(avatar.top + avatar.bottom - avatarCircle.top - avatarCircle.bottom) < 1, 'Avatar is centered in its circle');
        assert($('profile-badge-name').textContent && $('open-profile').querySelector('.profile-badge-chevron .icon'), 'The profile button includes a name and a dropdown chevron');
        assert($('task-private-indicator').hidden && $('task-filter-panel').contains($('open-private-entries')), 'The entry mode selector lives in filters and the inactive indicator is hidden');
        $('open-profile').click(); await frame();
        const accountMenu = $('profile-menu');
        const menuBounds = accountMenu.getBoundingClientRect();
        assert(accountMenu.matches(':popover-open') && menuBounds.left >= 0 && menuBounds.right <= innerWidth, 'Account menu fits the viewport');
        accountMenu.querySelector('[data-profile-page="settings"]').click();
        assert($('workspace-dialog').open && !$('settings-page').hidden, 'The account menu opens settings directly');
        $('workspace-dialog-close').click();
        assert(!$('workspace-dialog').open, 'Back from the direct settings link returns to the main page');
        const avatarStyle = getComputedStyle($('open-profile'));
        assert(avatarControl.width > avatarControl.height && avatarControl.height === 38 && parseFloat(avatarStyle.borderRadius) >= avatarControl.height / 2, 'The profile button is a compact pill');
        assert(!document.querySelector('.day-overview'), 'The day summary is absent');
        assert(getComputedStyle($('home-light')).top === '0px', 'Gradient reaches the top of the viewport');
        assert($('task-filter-panel').contains(document.querySelector('[data-task-view]')), 'View selector must live in filters');
        $('task-filter-button').click(); await frame();
        const filters = $('task-filter-panel'), filterBounds = filters.getBoundingClientRect();
        assert(filterBounds.left >= 0 && filterBounds.right <= innerWidth && filterBounds.bottom <= innerHeight
          && filters.scrollWidth <= filters.clientWidth + 1, 'Filters fit the viewport without horizontal scrolling');
        const regular = $('close-private-entries').getBoundingClientRect(), privateEntries = $('open-private-entries').getBoundingClientRect();
        assert(regular.top === privateEntries.top && Math.abs(regular.width - privateEntries.width) < 1, 'Entry modes are equal segments on one line');
        const priorities = [...filters.querySelectorAll('[data-filter-priority]')];
        const priorityBounds = priorities.map(button => button.getBoundingClientRect());
        assert(priorityBounds.every(bounds => bounds.top === priorityBounds[0].top
          && Math.abs(bounds.width - priorityBounds[0].width) < 1), 'Priorities are equal segments on one line');
        priorities[0].click(); priorities[1].click();
        assert(priorities[0].getAttribute('aria-pressed') === 'false' && priorities[1].getAttribute('aria-pressed') === 'true',
          'Selecting a priority moves selection to that segment');
        const reset = filters.querySelector('[data-filter-action="clear"]'), resetStyle = getComputedStyle(reset);
        assert(resetStyle.borderTopWidth === '0px' && resetStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && resetStyle.backgroundImage === 'none',
          'Reset is a text action without a border or fill');
        document.querySelector('[data-task-view="running"]').click();
        assert(!$('running-list').hidden && $('task-list').hidden, 'Running mode cannot be selected through filters');
        reset.click(); assert(!$('running-list').hidden && priorities.every(button => button.getAttribute('aria-pressed') === 'false'),
          'Reset clears priority and preserves the selected view');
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
        $('open-profile').click(); document.querySelector('[data-profile-page="profile"]').click(); $('edit-profile').click();
        document.querySelector('[data-profile-emoji="' + emoji + '"]').click();
        $('profile-name-input').value = 'Леонид Петров с длинным именем';
        const form = $('profile-editor-form');
        form.requestSubmit(form.querySelector('[value="save"]'));
        window.letsTodoNavigation.back();
        const canvas = $('profile-badge-emoji');
        const { width, height } = canvas;
        assert(canvas.dataset.emoji === emoji, 'Saving a profile repaints the header avatar');
        assert($('profile-badge-name').textContent === $('profile-name-input').value && $('profile-menu-name').textContent === $('profile-badge-name').textContent, 'Saving a profile updates the name in both places');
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
      window.pinSaved = null;
      navigate('settings'); $('privacy-pin-action').click(); await frame();
      assert($('privacy-modal').classList.contains('is-open'), 'PIN editor did not open');
      $('privacy-pin').value = '1234'; $('privacy-pin-confirm').value = '1234'; $('privacy-form').requestSubmit(); await frame();
      assert(window.pinSaved === '1234' && !$('privacy-modal').classList.contains('is-open'), 'PIN save did not complete');
      assert($('workspace-dialog').open && !$('settings-page').hidden, 'PIN save should return to settings');
      $('privacy-pin-action').click(); await frame();
      assert(window.letsTodoNavigation.back(), 'PIN editor back not handled');
      assert(!$('privacy-modal').classList.contains('is-open') && $('workspace-dialog').open, 'PIN back should restore settings');
      return 'PASS: PIN save/cancel returns to Android settings';`));
    console.log(await run(`${helpers}
      navigate('tasks');
      document.body.style.setProperty('--record-top', '24px');
      $('add-habit-entry').click();
      const editor = $('habit-editor-modal');
      const panel = $('habit-editor-form');
      assert(editor.getBoundingClientRect().top === 0, 'Habit creation owns the Android status-bar background');
      assert(parseFloat(getComputedStyle(panel).paddingBlockStart) >= 40, 'Habit editor clears the Android status bar');
      assert(panel.querySelector('[data-editor-close]').textContent.includes('Назад'), 'Back has a visible label');
      window.letsTodoNavigation.back();
      document.body.style.removeProperty('--record-top');
      assert(!editor.classList.contains('is-open'), 'Back closes habit creation');
      return 'PASS: Android habit editor spans the status area and keeps a labeled Back button';`));
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
