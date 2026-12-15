const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
if (!process.versions.electron) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-link-input-')));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 900, webPreferences: { offscreen: true, backgroundThrottling: false } });
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try {
      const $ = id => document.getElementById(id);
      const assert = (ok, message) => { if (!ok) throw new Error(message); };
      const end = input => { const range = document.createRange(); range.selectNodeContents(input); range.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(range); };
      const set = (input, text, inputType = 'insertFromPaste') => { input.focus(); input.click(); input.textContent = text; end(input); input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data: text.at(-1) })); };
      const source = input => [...input.childNodes].map(node => node.dataset?.raw || node.textContent).join('');
      ${code}
    } catch (error) { return { failure: error.stack }; } })()`, true);
    if (result?.failure) throw new Error(result.failure);
    return result;
  };
  try {
    await win.loadFile(path.resolve(__dirname, '../src/index.html'));
    await run(`const input = $('task-title'); const url = 'https://example.com/long/path?when=tomorrow&at=11:00#work';
      set(input, 'Открыть '+url, 'insertText');
      assert(!input.querySelector('.composer-chip--link'), 'Typing a URL stays editable until a delimiter');
      input.append(document.createTextNode(' ')); end(input); input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
      const chip = input.querySelector('.composer-chip--link');
      assert(chip && chip.dataset.raw === url && chip.textContent === 'example.com', 'Completed URL becomes the existing compact link chip');
      const reference = document.createElement('span'); reference.innerHTML = window.letsTodoRenderLinks(url); const cardLink = reference.firstElementChild; input.append(cardLink);
      const actualStyle = getComputedStyle(chip), cardStyle = getComputedStyle(cardLink);
      for (const property of ['backgroundColor', 'backgroundImage', 'boxShadow', 'borderTopWidth', 'borderRadius', 'color', 'fontSize', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'gap', 'verticalAlign']) assert(actualStyle[property] === cardStyle[property], 'Link style matches card: '+property);
      assert(getComputedStyle(chip.querySelector('img')).width === getComputedStyle(cardLink.querySelector('img')).width, 'Link icons have the same size'); cardLink.remove();
      assert(!input.querySelector('.composer-highlight'), 'URL content does not become task parameters');
      assert(source(input) === 'Открыть '+url+' ', 'Source preserves the full URL');
      assert(getSelection().anchorNode === input.lastChild && getSelection().anchorOffset === 1, 'Caret follows the chip and delimiter: '+getSelection().anchorNode?.textContent+' / '+getSelection().anchorOffset+' / '+getComputedStyle(input).whiteSpace+' / '+$('quick-add').className);
      document.execCommand('insertText', false, 'завтра в 14:30');
      assert(input.querySelector('.composer-highlight--date') && input.querySelector('.composer-highlight--time'), 'Recognition continues after a link');
      input.querySelector('.composer-highlight--date').click(); document.querySelector('[data-token-literal]').click();
      const range = document.createRange(); range.setStart(input.firstChild, 0); range.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(range); input.focus();
      document.execCommand('insertText', false, 'План: ');
      assert(input.querySelector('.composer-highlight--literal')?.textContent === 'завтра', 'Literal ranges retain raw offsets after link rendering');
      assert(getSelection().anchorNode === input.firstChild && getSelection().anchorOffset === 6, 'Caret stays before the link');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assert(!source(input).startsWith('План:') && source(input).includes(url), 'Undo preserves the URL');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
      assert(source(input).startsWith('План:') && source(input).includes(url), 'Redo preserves the URL');
      const selection = document.createRange(); selection.selectNode(input.querySelector('.composer-chip--link')); getSelection().removeAllRanges(); getSelection().addRange(selection);
      const clipboard = new DataTransfer(); input.dispatchEvent(new ClipboardEvent('copy', { clipboardData: clipboard, bubbles: true, cancelable: true }));
      assert(clipboard.getData('text/plain') === url, 'Copy returns the full URL');
      input.dispatchEvent(new ClipboardEvent('cut', { clipboardData: clipboard, bubbles: true, cancelable: true }));
      assert(!input.querySelector('.composer-chip--link') && !source(input).includes(url), 'Cut removes the whole link');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      assert(input.querySelector('.composer-chip--link')?.dataset.raw === url, 'Undo restores a cut link');
      $('quick-add').requestSubmit();
      const task = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1);
      assert(task.title.includes(url) && task.title.includes('завтра') && task.dueTime === '14:30', 'Saving retains full URL, literal text and time');`);
    await run(`const input = $('task-title'); input.focus(); end(input); const clipboard = new DataTransfer(); clipboard.setData('text/plain', 'https://www.example.org/resource?q=1'); input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true })); await Promise.resolve(); assert(input.querySelector('.composer-chip--link')?.textContent === 'example.org', 'Paste converts a URL immediately'); $('quick-add').requestSubmit();`);
    await run(`window.letsTodoTaskBridge.add(); const input = $('quick-task-title'); const raw = 'Изучить [Документацию](https://example.net/docs?x=1&y=2) завтра в 09:15'; set(input, raw); assert(input.querySelector('.composer-chip--link')?.dataset.raw === '[Документацию](https://example.net/docs?x=1&y=2)', 'Full composer renders Markdown links'); end(input); document.execCommand('insertText', false, ' спокойно'); $('quick-add-modal-form').requestSubmit(); const task = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')).at(-1); assert(task.title.includes('[Документацию](https://example.net/docs?x=1&y=2)') && task.title.endsWith('спокойно') && task.dueTime === '09:15', 'Full composer saves Markdown and edits after a link');`);
    console.log('PASS URL typing/paste, link chips, full source, caret, recognition, literals, undo/redo, copy/cut, Markdown and both task composers');
    for (const android of [false, true]) for (const theme of ['light', 'dark']) for (const width of [320, 390, 1180]) {
      win.setContentSize(width, 900); await new Promise(resolve => setTimeout(resolve, 120));
      await run(`document.documentElement.dataset.theme = '${theme}'; document.documentElement.classList.toggle('platform-android', ${android}); const input = $('task-title'); set(input, 'Проверить задачу завтра'); const baseline = $('quick-add').scrollWidth; set(input, 'Проверить https://example.com/a/very/long/path?value=123 и https://example.org завтра'); assert(input.querySelectorAll('.composer-chip--link').length === 2, 'Multiple links remain compact'); assert($('quick-add').scrollWidth <= baseline + 1 && input.scrollWidth <= input.clientWidth + 1, 'Link chips do not widen the composer at ${width}px');`);
      await run(`set($('task-title'), 'https://' + ('a'.repeat(40) + '.').repeat(3) + 'example.com/path'); const input = $('task-title'); assert(input.querySelector('.composer-chip--link').getBoundingClientRect().width <= input.clientWidth, 'Long domains fit the input');`);
    }
    await win.reload();
    await run(`const tasks = JSON.parse(localStorage.getItem('lets-todo.tasks.v1')); assert(tasks.some(task => task.title.includes('https://example.com/long/path?when=tomorrow&at=11:00#work')), 'Full URL persists after reload'); assert(document.querySelector('.task-title .task-link-tag'), 'Saved task uses the existing link display');`);
    console.log('PASS desktop/mobile layout in both themes and full URLs after reload');
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
});
