// Run with: node scripts/task-input-ui.test.cjs
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-task-input-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 850, webPreferences: { partition: `task-input-test-${Date.now()}` } });
  const errors = [];
  win.webContents.on('console-message', event => { if ((event.level === 'error' || event.level === 3) && !/Content Security Policy|favicon|ERR_/i.test(event.message)) errors.push(event.message); });
  try {
    await win.loadFile(path.join(__dirname, '../src/index.html'));
    const result = await win.webContents.executeJavaScript(`(async () => {
      const assert = (value, message) => { if (!value) throw new Error(message); };
      const input = document.getElementById('task-title');
      const set = (target, text) => { target.focus(); target.textContent = text; target.dispatchEvent(new InputEvent('input', { bubbles: true })); };
      const click = selector => { const node = document.querySelector(selector); assert(node, 'Missing: ' + selector); node.click(); };
      const stored = () => JSON.parse(localStorage.getItem('lets-todo.tasks.v1'));
      set(input, 'Обсудить завтра в 18:30');
      assert(input.querySelectorAll('.composer-highlight').length === 2, 'Immediate highlights');
      click('#task-title .composer-highlight--date'); click('[data-token-literal]');
      assert(input.querySelectorAll('.composer-highlight--date').length === 0, 'Literal choice');
      // Add text before the ignored occurrence with a real contenteditable edit.
      const range = document.createRange(); range.selectNodeContents(input); range.collapse(true);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.execCommand('insertText', false, 'Важно обсудить: ');
      assert(input.querySelector('.composer-highlight--literal')?.textContent === 'завтра', 'Literal survives surrounding edit');
      const beforeCaret = document.createRange(); beforeCaret.selectNodeContents(input); beforeCaret.setEnd(sel.anchorNode, sel.anchorOffset);
      assert(beforeCaret.toString() === 'Важно обсудить: ', 'Caret remains in the middle');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assert(input.textContent === 'Обсудить завтра в 18:30', 'Undo');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
      assert(input.textContent.startsWith('Важно обсудить: '), 'Redo');
      click('#task-title .composer-highlight--time');
      const time = document.querySelector('#composer-token-menu input'); time.value = '19:45';
      document.querySelector('#composer-token-menu form').requestSubmit();
      assert(input.textContent.includes('в 19:45'), 'Time replacement');
      document.getElementById('quick-add').requestSubmit();
      const saved = stored().at(-1);
      assert(saved.title.includes('завтра'), 'Literal word saved'); assert(saved.dueTime === '19:45', 'Edited time saved');
      assert(saved.inputParsed, 'Literal protected on reload');
      set(input, 'Узнать завтра'); click('#task-title .composer-highlight--date'); click('[data-token-delete]');
      assert(input.textContent.trim() === 'Узнать', 'Delete removes source text');
      set(input, 'Читать «Завтра»'); assert(input.querySelectorAll('.composer-highlight').length === 0, 'Quotes remain literal');
      document.getElementById('quick-add').requestSubmit();
      document.getElementById('quick-add').requestSubmit();
      const quick = document.getElementById('quick-task-title');
      document.getElementById('quick-add-modal').classList.add('is-open');
      set(quick, 'Купить молоко завтра в 8');
      click('#quick-task-title .composer-highlight--date');
      document.querySelector('#composer-token-menu input').value = '2026-12-20';
      document.querySelector('#composer-token-menu form').requestSubmit();
      click('#quick-task-title .composer-highlight--time'); click('[data-token-literal]');
      document.getElementById('quick-add-modal-form').requestSubmit();
      const quickSaved = stored().at(-1);
      assert(quickSaved.dueDate === '2026-12-20', 'Quick form respects inline date');
      assert(quickSaved.dueTime === null && quickSaved.title === 'Купить молоко в 8', 'Quick form respects literal time');
      return { count: stored().length, literalTitle: quickSaved.title };
    })()`);
    await win.reload();
    await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
    const persisted = await win.webContents.executeJavaScript(`JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1)`);
    if (persisted.title !== result.literalTitle || persisted.dueTime !== null) throw new Error('Literal choice lost on reload');
    await win.webContents.executeJavaScript(`(() => { const input = document.getElementById('task-title'); input.textContent = 'Купить молоко завтра в 18:30'; input.dispatchEvent(new InputEvent('input', { bubbles: true })); input.querySelector('.composer-highlight--date').click(); })()`);
    if (process.argv.includes('--screenshots')) {
      fs.mkdirSync(path.join(__dirname, '../test-artifacts'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, '../test-artifacts/task-input-preview.png'), (await win.webContents.capturePage()).toPNG());
    }
    await win.loadFile(path.join(__dirname, '../src/index.html'), { hash: 'quick-add' });
    await win.webContents.executeJavaScript(`(() => {
      const input = document.getElementById('quick-task-title');
      input.textContent = 'Обсудить завтра'; input.dispatchEvent(new InputEvent('input', { bubbles: true }));
      input.querySelector('.composer-highlight--date').click();
      document.querySelector('[data-token-literal]').click();
      input.querySelector('.composer-highlight--literal').click();
      document.querySelector('[data-token-literal]').click();
      if (!input.querySelector('.composer-highlight--date')) throw new Error('Restore recognition');
      input.querySelector('.composer-highlight--date').click();
      document.querySelector('[data-token-literal]').click();
      document.getElementById('quick-add-modal-form').requestSubmit();
      const task = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1);
      if (task.title !== 'Обсудить завтра' || task.dueDate !== null) throw new Error('Standalone quick window invented a date');
    })()`);
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS: highlights, caret, undo/redo, literal ranges, deletion, date/time edits, both forms and reload');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
