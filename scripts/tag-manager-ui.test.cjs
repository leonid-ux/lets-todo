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
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-tag-manager-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { offscreen: true, backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { const $ = id => document.getElementById(id); const assert = (ok, message) => { if (!ok) throw new Error(message); }; ${code} } catch (error) { return { failure: error.stack }; } })()`, true);
    if (result?.failure) throw new Error(result.failure);
    return result;
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 120));
  try {
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }],
    });
    await run(`localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([
      { id: 'active', title: 'Активная', tags: ['работа', 'дом'], inputParsed: true },
      { id: 'done', title: 'Готовая', tags: ['работа'], completed: true, inputParsed: true },
      { id: 'private', title: 'Личная', tags: ['работа'], private: true, inputParsed: true },
      { id: 'untagged', title: 'Без тегов', inputParsed: true }
    ])); localStorage.setItem('lets-todo.task-tags.v1', JSON.stringify([{ id: 'tag:работа', name: 'работа' }, { id: 'tag:дом', name: 'дом' }, { id: 'tag:пустой', name: 'пустой' }]));`);
    await win.reload(); await settle();
    await run(`assert(!$('task-tag-manager').querySelector('input[type="search"]'), 'Manager has no search'); const list = $('task-tag-manager-list'); assert(Boolean(list.compareDocumentPosition($('task-tag-manager-form')) & Node.DOCUMENT_POSITION_FOLLOWING), 'New tag row is after the list');`);
    await run(`$('task-filter-button').click();
      const gear = $('open-tag-manager');
      const heading = gear.parentElement.querySelector('h3');
      const bounds = gear.getBoundingClientRect();
      assert(gear.querySelector('[data-icon="settings"]') && gear.getAttribute('aria-label') && !gear.textContent.trim(), 'Tag editing uses a labelled gear');
      assert(bounds.left >= heading.getBoundingClientRect().right && bounds.right === gear.parentElement.getBoundingClientRect().right,
        'The gear is aligned at the end of the Tags heading');
      $('task-filter-panel').hidePopover();`);
    await run(`assert(!$('task-tag-manager').open && !$('task-tag-manager').getClientRects().length, 'Manager starts hidden'); $('task-filter-button').click(); $('open-tag-manager').click(); assert($('task-tag-manager').open && !$('task-filter-panel').matches(':popover-open'), 'Filters → Tags opens a separate manager'); assert($('task-tag-manager-list').querySelector('[data-managed-tag="работа"] .tag-manager-count').textContent === '2 задачи', 'Counts omit private tasks'); $('task-tag-manager-name').value = 'РАБ'; $('task-tag-manager-name').dispatchEvent(new Event('input', { bubbles: true })); assert($('task-tag-manager-list').querySelectorAll('li').length === 3, 'Typing a new tag does not filter the list'); $('task-tag-manager-name').value = ''; $('task-tag-manager-name').dispatchEvent(new Event('input', { bubbles: true }));`);
    await run(`document.querySelector('[data-tag-actions="работа"]').click(); $('task-property-popover').querySelector('[data-menu-action="0"]').click(); const form = document.querySelector('[data-rename-tag="работа"]'); form.elements.tagName.value = 'дом'; form.requestSubmit(); assert($('task-tag-manager-status').textContent.includes('уже есть'), 'Duplicate rename is rejected'); form.elements.tagName.value = 'проект'; form.requestSubmit(); const tasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')); assert(tasks.filter(task => task.tags?.includes('проект')).length === 3 && tasks.every(task => !task.tags?.includes('работа')), 'Rename updates active, completed and private tasks'); assert(!Object.hasOwn(tasks.find(task => task.id === 'untagged'), 'tags'), 'Unrelated tasks stay intact'); assert(tasks.find(task => task.id === 'active').tags.includes('дом'), 'Other tags stay intact');`);
    await run(`$('task-tag-manager-name').value = 'работа'; $('task-tag-manager-name').dispatchEvent(new Event('input', { bubbles: true })); assert(!$('task-tag-manager-add').hidden, 'Original name can be created again'); $('task-tag-manager-form').requestSubmit(); const catalog = JSON.parse(localStorage.getItem('lets-todo.task-tags.v1')); assert(new Set(catalog.map(tag => tag.id)).size === catalog.length, 'Rename and recreate preserve unique IDs');`);
    await run(`document.querySelector('[data-tag-actions="проект"]').click(); $('task-property-popover').querySelector('[data-menu-action="1"]').click(); assert($('record-delete-dialog').open, 'Removing a used tag explains what happens'); $('record-delete-dialog').querySelector('[value="cancel"]').click(); assert(JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).some(task => task.tags?.includes('проект')), 'Cancel preserves tags'); document.querySelector('[data-tag-actions="проект"]').click(); $('task-property-popover').querySelector('[data-menu-action="1"]').click(); $('record-delete-dialog').querySelector('[value="delete"]').click(); const tasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')); assert(tasks.length === 4 && tasks.every(task => !task.tags?.includes('проект')), 'Delete detaches the tag and preserves all tasks'); assert(!JSON.parse(localStorage.getItem('lets-todo.task-tags.v1')).some(tag => tag.name === 'проект'), 'Deleted tag leaves the catalog'); $('task-tag-manager-back').click();`);
    await settle();
    await run(`assert($('task-filter-panel').matches(':popover-open') && document.activeElement === $('open-tag-manager'), 'Back restores Filters → Tags'); $('task-filter-panel').hidePopover(); $('task-title').focus(); $('task-title').click(); document.querySelector('[data-draft-option="tags"]').click(); const row = $('draft-editor-tag-choices').querySelector('label'); const style = getComputedStyle(row); sessionStorage.setItem('test-inline-tag-style', JSON.stringify([style.fontSize, style.color, style.paddingInline, style.gridTemplateColumns.split(' ').length])); const chipStyle = getComputedStyle(document.querySelector('[data-draft-option="tags"]')); assert(chipStyle.borderLeftWidth === '0px' && chipStyle.paddingInline === '0px', 'Inline property chip is borderless and compact'); const checkbox = row.querySelector('input'); assert(checkbox.getBoundingClientRect().width === 20 && checkbox.getBoundingClientRect().height === 20 && getComputedStyle(checkbox).borderRadius === '6px', 'Large checkboxes use task styling'); assert(checkbox.getBoundingClientRect().left > row.querySelector('.menu-option-label').getBoundingClientRect().right, 'Checkbox is on the right'); const inlinePicker = $('draft-tag-picker'); assert(inlinePicker.className === $('quick-task-tag-picker').className, 'Inline and full screen use the same tag picker styling'); inlinePicker.querySelector('[data-manage-task-tags]').click(); assert($('task-tag-manager').open, 'Inline picker opens tag management'); $('task-tag-manager-back').click();`);
    await settle();
    await run(`const picker = $('draft-tag-picker');
      const manage = picker.querySelector('[data-manage-task-tags]');
      assert(picker.matches(':popover-open') && document.activeElement === manage, 'Tag management restores the inline picker');
      const tag = picker.querySelector('.task-tag-choice');
      assert(getComputedStyle(tag).color === getComputedStyle(manage).color &&
        getComputedStyle(tag).color === getComputedStyle($('task-property-popover')).color,
        'Tags use the main dropdown text color');
      const surface = getComputedStyle(picker);
      assert(surface.backdropFilter.includes('blur(') && surface.backgroundImage === 'none',
        'Tag picker uses gradient-free glass: ' + JSON.stringify({
          blur: surface.backdropFilter, highlight: surface.backgroundImage,
          reduced: matchMedia('(prefers-reduced-transparency: reduce)').matches,
          forced: matchMedia('(forced-colors: active)').matches,
        }));
      picker.hidePopover();`);
    console.log('PASS tag creation, inline rename, collisions, unique IDs, deletion/cancellation, task preservation, return navigation, dropdown styling and checkboxes');
    for (const android of [false, true]) for (const theme of ['light', 'dark']) for (const width of [320, 390, 1180]) {
      win.setContentSize(width, 900); await settle();
      await run(`document.documentElement.dataset.theme = '${theme}'; document.documentElement.classList.toggle('platform-android', ${android}); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); $('task-filter-button').click(); $('open-tag-manager').click(); const dialog = $('task-tag-manager'); assert(dialog.open && dialog.scrollWidth <= dialog.clientWidth, 'Manager fits viewport'); const row = dialog.querySelector('[data-tag-actions]'); row.click(); assert($('task-property-popover').matches(':popover-open'), 'Actions work inside manager'); $('task-property-popover').querySelector('[data-menu-action="0"]').click(); const form = dialog.querySelector('.tag-rename-form:not([hidden])'); assert(form.scrollWidth <= form.clientWidth, 'Inline editing fits'); form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); assert(dialog.open && !dialog.querySelector('.tag-rename-form:not([hidden])'), 'Escape cancels rename without leaving manager'); $('task-tag-manager-back').click();`);
      await settle();
      await run(`$('task-filter-panel').hidePopover();`);
      console.log('PASS '+(android ? 'Android CSS' : 'Desktop')+' '+theme+' '+width);
    }
    await win.reload(); await settle();
    await run(`const tasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')); assert(tasks.length === 4 && tasks.every(task => !task.tags?.includes('проект')), 'Deletion persists after reload'); $('task-filter-button').click(); $('open-tag-manager').click(); assert(!document.querySelector('[data-managed-tag="проект"]') && document.querySelector('[data-managed-tag="работа"]'), 'Catalog persists after reload');`);
    await run(`const action = $('task-tag-manager-list').querySelector('[data-tag-actions]'); const style = getComputedStyle(action); assert(style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.backgroundImage === 'none' && style.boxShadow === 'none', 'Ellipsis has no button decoration'); const counter = action.parentElement.querySelector('.tag-manager-count'); assert(action.getBoundingClientRect().left - counter.getBoundingClientRect().right >= 24, 'Counter is separated from actions'); $('task-tag-manager-name').value = 'строчный'; $('task-tag-manager-name').dispatchEvent(new Event('input', { bubbles: true })); $('task-tag-manager-add').click(); assert(document.querySelector('[data-managed-tag="строчный"]') && document.activeElement === $('task-tag-manager-name') && !$('task-tag-manager-name').value, 'Bottom row creates a tag and stays ready for the next one');`);
    console.log('PASS tag management persists after reload');
    if (process.argv.includes('--capture')) {
      win.setContentSize(390, 900); await settle();
      await run(`document.documentElement.dataset.theme = 'light';`); await settle();
      fs.writeFileSync(path.join(os.tmpdir(), 'lets-todo-tag-manager.png'), (await win.webContents.capturePage()).toPNG());
      await run(`$('task-tag-manager-back').click();`); await settle();
      await run(`$('task-filter-panel').hidePopover(); $('task-title').focus(); $('task-title').click(); document.querySelector('[data-draft-option="tags"]').click();`); await settle();
      fs.writeFileSync(path.join(os.tmpdir(), 'lets-todo-tag-picker.png'), (await win.webContents.capturePage()).toPNG());
    }
    await run(`if ($('task-tag-manager').open) $('task-tag-manager-back').click();`);
    await settle();
    await run(`if ($('task-filter-panel').matches(':popover-open')) $('task-filter-panel').hidePopover();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      $('task-title').click(); $('task-title').textContent = 'Черновик #дом';
      $('task-title').dispatchEvent(new InputEvent('input', { bubbles: true }));
      $('task-draft-expand').click(); $('quick-task-description').value = 'Подпись сохранится';
      $('quick-task-tag-toggle').click();
      const draftMenu = $('quick-task-tag-picker');
      const style = getComputedStyle(draftMenu.querySelector('label:not(:has(input:checked))'));
      assert(JSON.stringify([style.fontSize, style.color, style.paddingInline, style.gridTemplateColumns.split(' ').length]) === sessionStorage.getItem('test-inline-tag-style'), 'Inline and full screen tag rows use the same styles');
      assert(draftMenu.querySelector('[data-pick-tag="дом"]').checked, 'Draft opens with its selected tag');
      draftMenu.querySelector('[data-manage-task-tags]').click();
      assert($('task-tag-manager').open && !draftMenu.matches(':popover-open'), 'Draft tag picker opens manager');
      document.querySelector('[data-tag-actions="дом"]').click(); $('task-property-popover').querySelector('[data-menu-action="0"]').click();
      const form = document.querySelector('[data-rename-tag="дом"]'); form.elements.tagName.value = 'домашнее'; form.requestSubmit();
      $('task-tag-manager-back').click();`);
    await settle();
    await run(`const draftMenu = $('quick-task-tag-picker');
      assert(draftMenu.matches(':popover-open') && draftMenu.querySelector('[data-pick-tag="домашнее"]').checked, 'Back restores picker and renamed selection');
      assert($('quick-task-title').textContent.includes('Черновик') && $('quick-task-description').value === 'Подпись сохранится', 'Draft title and description survive management');
      assert(document.activeElement === draftMenu.querySelector('[data-manage-task-tags]'), 'Focus returns to the same entry point');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); $('quick-add-close').click();
      document.querySelector('#task-list [data-id="active"] .task-title').click(); $('task-detail-tag-toggle').click();
      const savedMenu = $('task-detail-tag-picker');
      savedMenu.querySelector('[data-manage-task-tags]').click();
      assert($('task-tag-manager').open && $('task-detail-modal').classList.contains('is-open'), 'Saved task opens the same manager without closing the card');
      $('task-tag-manager-back').click();`);
    await settle();
    await run(`const savedMenu = $('task-detail-tag-picker');
      assert(savedMenu.matches(':popover-open') && savedMenu.querySelector('[data-pick-tag="домашнее"]').checked && $('task-detail-modal').classList.contains('is-open'), 'Back restores saved task picker and selection');`);
    console.log('PASS tag management from both pickers, return focus and draft preservation');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    await run(`const picker = getComputedStyle($('task-detail-tag-picker'));
      assert(picker.backdropFilter.includes('blur(') && picker.backgroundImage === 'none',
        'The tag picker keeps glass when system transparency is reduced');`);
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
