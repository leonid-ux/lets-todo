const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
    env, stdio: 'inherit', windowsHide: true,
  });
  if (result.error) console.error(result.error);
  if (result.signal) console.error('Electron exited with', result.signal);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'lets-todo-subtasks-')));
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 390, height: 900, webPreferences: { backgroundThrottling: false } });
  const run = async (fn, ...args) => {
    const result = await win.webContents.executeJavaScript(`try { (${fn})(${args.map(arg => JSON.stringify(arg)).join(',')}) } catch (error) { ({ failure: error.stack }) }`);
    if (result?.failure) throw new Error(result.failure);
    return result;
  };
  const load = () => win.loadFile(path.join(__dirname, '../src/index.html'));
  const click = selector => run(s => document.querySelector(s).click(), selector);
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const count = selector => run(s => document.querySelectorAll(s).length, selector);
  const text = selector => run(s => document.querySelector(s).textContent.trim(), selector);
  const assertUnderline = async selector => {
    const appearance = await run(s => {
      const input = document.querySelector(s);
      const style = getComputedStyle(input);
      const label = input.closest('label');
      const check = getComputedStyle(label, '::before');
      const checklist = input.form.parentElement;
      const stepText = checklist.querySelector('.subtask-content > span');
      const nameStart = stepText.getBoundingClientRect().left;
      const typography = ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing'];
      const stepStyle = getComputedStyle(stepText);
      const placeholder = getComputedStyle(input, '::placeholder');
      return {
        focused: document.activeElement === input, offset: input.getBoundingClientRect().left - nameStart,
        checkbox: check.width, sides: [style.borderTopWidth, style.borderLeftWidth, style.borderRightWidth],
        bottom: style.borderBottomWidth, underline: style.borderBottomColor, focusStyle: label.matches(':focus-within'), outline: style.outlineStyle,
        rowOutline: getComputedStyle(label).outlineStyle, sectionOutline: getComputedStyle(checklist).outlineStyle,
        shadow: style.boxShadow, hasButton: Boolean(input.form.querySelector('button')),
        stepFont: typography.map(property => stepStyle[property]),
        inputFont: typography.map(property => style[property]),
        placeholderFont: typography.map(property => placeholder[property]),
        lineHeight: style.lineHeight, stepLineHeight: stepStyle.lineHeight,
      };
    }, selector);
    assert.ok(appearance.focused, 'Clicking the row focuses the entry');
    assert.ok(Math.abs(appearance.offset) < 1, 'Entry lines up with the task names');
    assert.equal(appearance.checkbox, '18px');
    assert.deepEqual(appearance.sides, ['0px', '0px', '0px']);
    assert.ok(parseFloat(appearance.bottom) > 0 && parseFloat(appearance.bottom) <= 1);
    assert.equal(appearance.underline !== 'rgba(0, 0, 0, 0)', appearance.focusStyle);
    assert.equal(appearance.outline, 'none');
    assert.equal(appearance.rowOutline, 'none');
    assert.equal(appearance.sectionOutline, 'none');
    assert.equal(appearance.shadow, 'none');
    assert.equal(appearance.hasButton, false);
    assert.deepEqual(appearance.inputFont, appearance.stepFont, 'Typed text uses the same typography as the checklist items');
    assert.deepEqual(appearance.placeholderFont, appearance.stepFont, 'The placeholder uses the same typography as the checklist items');
    assert.equal(appearance.lineHeight, appearance.stepLineHeight, 'The input uses the same line height as the checklist items');
  };
  function swipe(row, dx, dy = 0, cancel = false) {
    return run((selector, distance, vertical, cancelled) => {
      const target = document.querySelector(selector).querySelector('.subtask-text');
      const send = (type, x, y) => target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, isPrimary: true, pointerType: 'touch', pointerId: 7, clientX: x, clientY: y,
      }));
      send('pointerdown', 210, 390);
      send('pointermove', 210 + distance / 3, 390 + vertical / 3);
      send('pointermove', 210 + distance, 390 + vertical);
      send(cancelled ? 'pointercancel' : 'pointerup', 210 + distance, 390 + vertical);
    }, row, dx, dy, cancel);
  }
  try {
    await load();
    await run(() => {
      localStorage.setItem('lets-todo.tasks.v1', JSON.stringify([{
        id: 'task', title: 'Проверить подзадачи', inputParsed: true,
        subtasks: [
          { id: 'a', title: 'Длинная подзадача, которая переносится на несколько строк на узком экране', completed: false },
          { id: 'b', title: 'Вторая подзадача', completed: false },
        ],
      }, {
        id: 'repeat', title: 'Повторяющаяся задача с длинным названием для проверки выравнивания', inputParsed: true,
        recurrence: { type: 'daily', label: 'каждый день' }, subtasks: [{ id: 'repeat-step', title: 'Шаг', completed: true }],
      }]));
      localStorage.setItem('lets-todo.habits.v1', JSON.stringify([{ id: 'old', name: 'Старая привычка', type: 'habit', goal: 1, color: '#35c78a' }]));
    });
    await load();
    await run(() => document.documentElement.classList.add('platform-android'));

    const inline = '#task-list [data-subtask-id="a"]';
    await click(inline + ' .subtask-text');
    assert.equal(await count('#task-list .inline-record-editor'), 0, 'Subtask titles are editable only on the task detail page');
    win.webContents.debugger.attach();
    try {
      const moveMouse = async selector => {
        const point = await run(s => {
          const { left, top, width, height } = document.querySelector(s).getBoundingClientRect();
          return { x: left + width / 2, y: top + height / 2 };
        }, selector);
        await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
        await run(() => new Promise(requestAnimationFrame));
      };
      const parentHover = () => run(() => {
        const { backgroundImage, boxShadow } = getComputedStyle(document.querySelector('#task-list [data-id="task"]'));
        return { backgroundImage, boxShadow };
      });
      await moveMouse('[data-entry-id="old"] .habit-name');
      assert.match(await run(() => getComputedStyle(document.querySelector('[data-entry-id="old"]')).boxShadow), /inset/);
      await moveMouse('#task-list [data-id="task"] .task-title');
      const hover = await parentHover();
      assert.match(hover.backgroundImage, /linear-gradient/);
      assert.match(hover.boxShadow, /inset/);
      await moveMouse(inline + ' .subtask-text');
      await moveMouse(inline + ' .subtask-delete');
      assert.ok(await run(s => document.querySelector(s).matches(':hover'), inline + ' .subtask-delete'));
      assert.deepEqual(await parentHover(), hover, 'The task keeps its hover while the pointer is over the nested delete button');
    } finally {
      win.webContents.debugger.detach();
    }
    await swipe(inline, -32);
    await swipe(inline, 100);
    await swipe(inline, -110, 0, true);
    await swipe(inline, -20, -90);
    assert.equal(await count(inline), 1, 'Short, rightward, cancelled and vertical gestures leave the row intact');
    await swipe(inline, -110);
    assert.equal(await count(inline), 0);
    assert.equal(await count('#task-detail-modal.is-open'), 0, 'Swipe in the list does not open the parent task');
    await click('.undo-notice [data-undo]');
    assert.equal(await count(inline), 1);
    const deleteControl = inline + ' .subtask-delete';
    assert.ok(await run(s => {
      const button = document.querySelector(s);
      button.focus();
      return document.activeElement === button && getComputedStyle(button).opacity === '1';
    }, deleteControl), 'The delete button is visible when reached by keyboard');

    await click('#task-list [data-id="task"] .task-title');
    await delay(155);
    assert.equal(await run(() => {
      const style = getComputedStyle(document.getElementById('task-detail-schedule-toggle'));
      return parseFloat(style.paddingInlineEnd) - parseFloat(style.paddingInlineStart);
    }), 2);
    assert.equal(await count('#task-detail-start'), 0);
    assert.ok(await run(() => document.getElementById('task-detail-pause').hidden));
    const longRow = '#subtask-list [data-subtask-id="a"]';
    assert.equal(await run(s => getComputedStyle(document.querySelector(s)).touchAction, longRow), 'pan-y pinch-zoom');
    assert.ok(await run(s => {
      const row = document.querySelector(s);
      const check = row.querySelector('input').getBoundingClientRect();
      const title = row.querySelector('.subtask-text').getBoundingClientRect();
      return check.left < title.left && check.top < title.top + 6 && title.height > check.height * 2;
    }, longRow), 'Multiline titles keep the checkbox in the upper left');
    await swipe(longRow, -110);
    assert.equal(await count(longRow), 0);
    assert.equal(await count('#task-detail-modal.is-open'), 1);
    assert.ok(await run(() => {
      const button = document.getElementById('task-detail-complete');
      const hint = document.getElementById('task-detail-complete-hint');
      const style = getComputedStyle(button);
      return button.disabled && button.previousElementSibling === hint && !hint.hidden
        && button.getAttribute('aria-describedby') === hint.id
        && style.backgroundImage === 'none' && style.boxShadow === 'none';
    }), 'Incomplete subtasks keep the action disabled and show the reason above a button without glow');
    await click('#subtask-list [data-subtask-id="b"] input');
    assert.equal(await text('#task-detail-progress strong'), '1/1');
    assert.ok(await run(() => {
      const button = document.getElementById('task-detail-complete');
      return !button.disabled && document.getElementById('task-detail-complete-hint').hidden
        && getComputedStyle(button).backgroundImage.startsWith('linear-gradient');
    }), 'Completing the last subtask restores the primary action and hides the hint');
    await click('#subtask-add-form label');
    await assertUnderline('#subtask-title');
    assert.ok(await run(() => {
      const input = document.getElementById('subtask-title');
      input.value = 'Не сохранять';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      if (!input.value || !document.getElementById('edit-notice').textContent.includes('ещё раз')) return false;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      return !input.value && !input.form.hidden && document.querySelectorAll('#subtask-list .subtask-row').length === 1;
    }), 'The first Escape warns and the second discards the draft');
    assert.ok(await run(() => {
      const line = document.querySelector('#subtask-list [data-subtask-edit]');
      line.click();
      const editor = document.activeElement;
      if (!editor.matches('textarea.inline-record-editor')) return false;
      editor.value = 'Название из черновика';
      window.letsTodoNavigation.back();
      if (editor.value !== 'Название из черновика') return false;
      window.letsTodoNavigation.back();
      if (document.querySelector('#subtask-list').textContent.includes('Название из черновика')) return false;
      const card = document.getElementById('task-detail-modal');
      if (!card.classList.contains('is-open')) return false;
      window.letsTodoNavigation.back();
      if (card.classList.contains('is-open')) return false;
      document.querySelector('#task-list [data-id="task"] .task-title').click();
      return card.classList.contains('is-open');
    }), 'Android Back confirms cancellation and leaves the task open');
    assert.ok(await run(() => {
      const line = document.querySelector('#subtask-list [data-subtask-edit]');
      line.click();
      const input = document.activeElement;
      input.value = 'Макет https://figma.com/design/пример';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      const text = document.querySelector('#subtask-list .subtask-text');
      const clipboardData = new DataTransfer();
      text.focus();
      text.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
      return text.querySelector('.task-link-tag')?.textContent === 'figma.com' && clipboardData.getData('text/plain') === '- Макет https://figma.com/design/пример';
    }), 'Edited subtasks show a compact link and copy the original URL in a list');
    await click('#task-detail-complete');
    await click('#task-detail-close');
    const finished = '#task-list [data-id="task"]';
    const repeat = '#task-list [data-id="repeat"]';
    const isCollapsed = selector => run(s => document.querySelector(s + ' .inline-subtasks').hidden, selector);
    assert.ok(await isCollapsed(finished), 'Completing the task collapses its subtasks');
    await click(finished + ' [data-task-subtasks-toggle]');
    assert.equal(await isCollapsed(finished), false, 'The completed subtask list can be expanded');
    assert.equal(await count('#task-detail-modal.is-open'), 0, 'Expanding the checklist does not open the task');
    await click(finished + ' [data-task-subtasks-toggle]');
    assert.ok(await isCollapsed(finished));
    assert.ok(await run(selector => {
      const row = document.querySelector(selector);
      const bounds = name => row.querySelector(name).getBoundingClientRect();
      const heading = bounds('.task-heading');
      const meta = bounds('.task-heading-meta');
      const title = bounds('.task-title');
      return Math.abs(heading.right - meta.right) < 1 && title.right < meta.left
        && bounds('.task-repeat').left < bounds('.subtask-status').left;
    }, repeat), 'Both icons align at the right without overlapping a long title');
    await click(repeat + ' .task-check');
    assert.ok(await isCollapsed(repeat), 'A completed recurring occurrence also collapses');
    console.log('PASS: touch swipe, cancellation, undo, checkbox alignment and parent completion');

    await click('[data-entry-id="old"] [data-open-entry]');
    assert.equal(await count('#habit-subtask-list .swipe-subtask'), 0);
    await click('#habit-detail-page .back-link');
    await click('#add-habit-entry');
    await run(() => {
      document.getElementById('habit-name').value = 'Вечерняя прогулка';
      document.getElementById('habit-editor-description').value = 'Взять воду';
      document.getElementById('habit-editor-form').requestSubmit();
    });
    const habitId = await run(() => JSON.parse(localStorage.getItem('lets-todo.habits.v1')).find(entry => entry.id !== 'old').id);
    const habitCard = `[data-entry-id="${habitId}"]`;
    const open = habitCard + ' [data-open-entry]';
    await click(open);
    assert.equal(await count('#habit-subtask-list input'), 0, 'A newly created habit starts without subtasks');
    assert.ok(await run(() => document.getElementById('habit-subtasks-body').hidden));
    await click('#habit-detail-menu-toggle');
    await click('#add-habit-subtask');
    assert.ok(await run(() => document.activeElement === document.getElementById('habit-subtask-form').elements.title));
    await run(() => {
      const form = document.getElementById('habit-subtask-form');
      for (const title of ['Собрать вещи', 'Надеть кроссовки']) {
        form.elements.title.value = title;
        form.requestSubmit();
      }
    });
    assert.equal(await count('#habit-subtask-list input'), 2);
    assert.equal(await run(() => document.getElementById('habit-detail-description').value), 'Взять воду');
    assert.equal(await text('#habit-detail-checklist .subtask-section-header h2'), 'Подзадачи');
    assert.equal(await text('#habit-detail-checklist .subtask-section-header strong'), '2');
    assert.ok(await run(() => {
      const label = document.querySelector('#habit-subtasks-toggle .section-toggle-label');
      const count = document.querySelector('#habit-detail-checklist .section-toggle-count');
      const row = getComputedStyle(document.querySelector('#habit-subtask-list .subtask-row'));
      return label.querySelector('.section-toggle-arrow') && getComputedStyle(label).fontSize === getComputedStyle(count).fontSize
        && count.getBoundingClientRect().left > label.getBoundingClientRect().right && row.paddingInlineStart === '8px';
    }));
    await click('#habit-subtasks-toggle');
    assert.ok(await run(() => document.getElementById('habit-subtasks-body').hidden
      && !document.getElementById('habit-detail-description').closest('label').hidden
      && document.getElementById('habit-subtasks-toggle').getAttribute('aria-expanded') === 'false'));
    await click('#habit-subtasks-toggle');
    assert.ok(await run(() => document.querySelector('#habit-detail-header, .habit-detail-header').nextElementSibling.id === 'habit-detail-checklist'
      && document.querySelector('#habit-detail-checklist').compareDocumentPosition(document.getElementById('habit-statistics')) & Node.DOCUMENT_POSITION_FOLLOWING));
    await click('#habit-subtask-form label');
    await assertUnderline('#habit-subtask-form textarea');
    assert.ok(await run(() => {
      const input = document.activeElement;
      input.value = 'Проверить погоду';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      return document.activeElement === input && !input.value && !input.form.hidden;
    }));
    await run(() => {
      const input = document.getElementById('habit-detail-description');
      input.focus();
      input.value = 'Взять воду и ключи';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      if (!document.hasFocus()) input.dispatchEvent(new FocusEvent('blur'));
    });
    const firstHabitStep = '#habit-subtask-list .swipe-subtask:first-child';
    const completedGroup = '#habit-subtasks-completed';
    const completedStep = '#habit-subtasks-completed-list input';
    await click(firstHabitStep + ' input');
    assert.ok(await run(s => document.querySelector(s).checked, firstHabitStep + ' input'));
    assert.ok(await run(s => document.querySelector(s).hidden, completedGroup), 'Checking a step keeps it in the active list during this visit');
    assert.equal(await text('#habit-detail-checklist .subtask-summary strong'), '2');
    assert.equal(await text('#habit-stats-subtask-count'), '2');
    assert.equal(await text(habitCard + ' .subtask-status'), '2');
    await run(() => {
      document.querySelector('.habit-activity-history').open = true;
      const today = document.querySelector('#habit-statistics [data-activity-date][aria-current="date"]');
      today.focus();
      today.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    });
    assert.ok(await run(s => document.querySelector(s).checked, completedStep), 'A completed subtask stays completed when selecting another day');
    assert.equal(await count('#habit-subtask-list input'), 2);
    assert.equal(await text('#habit-detail-checklist .subtask-summary strong'), '2');
    assert.equal(await text('#habit-stats-subtask-count'), '2');
    await click('#habit-statistics [aria-current="date"]');
    assert.ok(await run(s => document.querySelector(s).checked, completedStep), 'Revisiting a date groups its saved completions');
    assert.equal(await text('#habit-subtasks-completed-count'), '1');
    await click(completedGroup + ' summary');
    await swipe('#habit-subtasks-completed-list .swipe-subtask:first-child', -110);
    assert.equal(await count('#habit-subtask-list input'), 2);
    assert.equal(await count(completedStep), 0);
    assert.equal(await text('#habit-stats-subtask-count'), '2');
    await click('.undo-notice [data-undo]');
    assert.equal(await count(completedStep), 1);
    assert.equal(await text('#habit-stats-subtask-count'), '2');
    await click('#habit-detail-page .back-link');
    await click(open);
    assert.equal(await count('#habit-subtask-list input'), 2, 'The completed step moves after leaving for the main screen');
    assert.ok(await run(s => {
      const group = document.querySelector(s);
      return !group.hidden && !group.open && group.querySelector('input').checked;
    }, completedGroup), 'The completed group starts collapsed after reopening');
    await click(completedGroup + ' summary');
    assert.ok(await run(s => document.querySelector(s).open, completedGroup));
    await run(() => {
      document.querySelector('.habit-activity-history').open = true;
      const today = document.querySelector('#habit-statistics [data-activity-date][aria-current="date"]');
      today.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    });
    await click(completedStep);
    assert.equal(await count('#habit-subtask-list input'), 3, 'Unchecking reopens the step even when viewing another day');
    assert.ok(await run(s => document.querySelector(s).hidden, completedGroup));
    await click('#habit-subtask-list .swipe-subtask:last-child input');
    assert.equal(await count('#habit-subtask-list input'), 3, 'Rechecking leaves the step in place until the next visit');
    await load();
    await click(open);
    assert.ok(await run(s => document.querySelector(s).checked, completedStep));
    assert.equal(await run(() => document.getElementById('habit-detail-description').value), 'Взять воду и ключи');
    await run(() => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const completedOn = [yesterday.toLocaleDateString('sv-SE')];
      yesterday.setDate(yesterday.getDate() - 1);
      const oldCompletion = yesterday.toLocaleDateString('sv-SE');
      const key = 'lets-todo.habits.v1';
      const habits = JSON.parse(localStorage.getItem(key));
      habits.push({ id: 'history', name: 'История привычки', type: 'habit', goal: 1, color: '#35c78a',
        subtasks: Array.from({ length: 23 }, (_, index) => ({ id: `step-${index}`, title: `Шаг ${index + 1}`, completedOn: index === 22 ? [oldCompletion, ...completedOn] : completedOn })),
      });
      localStorage.setItem(key, JSON.stringify(habits));
    });
    await load();
    await click('[data-entry-id="history"] [data-open-entry]');
    const yesterday = await run(() => {
      const date = new Date();
      date.setDate(date.getDate() - 1);
      return date.toLocaleDateString('sv-SE');
    });
    const yesterdayCell = `#habit-statistics [data-activity-date="${yesterday}"]`;
    await click(yesterdayCell);
    await click(completedGroup + ' summary');
    assert.equal(await count('#habit-subtask-list input'), 0);
    assert.equal(await text('#habit-subtasks-completed-count'), '23');
    assert.equal(await text('#habit-subtasks-page'), '1 / 3');
    assert.equal(await count(completedStep), 10);
    assert.equal(await text('#habit-subtasks-completed-list .subtask-text'), 'Шаг 23');
    assert.ok(await run(() => document.getElementById('habit-subtasks-newer').disabled));
    await click('#habit-subtasks-older');
    assert.equal(await text('#habit-subtasks-page'), '2 / 3');
    assert.equal(await count(completedStep), 10);
    await click('#habit-subtasks-older');
    assert.equal(await count(completedStep), 3);
    assert.equal(await text('#habit-subtasks-page'), '3 / 3');
    assert.ok(await run(() => document.getElementById('habit-subtasks-older').disabled));
    await click('#habit-subtasks-newer');
    assert.equal(await text('#habit-subtasks-page'), '2 / 3');
    await click('#habit-statistics [aria-current="date"]');
    assert.equal(await count('#habit-subtask-list input'), 0);
    assert.equal(await text('#habit-subtasks-completed-count'), '23');
    await click(yesterdayCell);
    assert.equal(await text('#habit-subtasks-page'), '2 / 3');
    assert.equal(await count('#habit-subtask-list input'), 0);
    await click('#habit-subtasks-newer');
    await click('#habit-subtasks-completed-list [data-subtask-id="step-22"] input');
    assert.equal(await count('#habit-subtask-list [data-subtask-id="step-22"]'), 1);
    const reopened = await run(() => JSON.parse(localStorage.getItem('lets-todo.habits.v1')).find(entry => entry.id === 'history').subtasks.at(-1));
    assert.equal(reopened.completed, false);
    assert.equal(reopened.completedOn.length, 1, 'Reopening preserves older entries from the historical calendar');
    await load();
    await click('[data-entry-id="history"] [data-open-entry]');
    assert.equal(await count('#habit-subtask-list [data-subtask-id="step-22"]'), 1, 'The reopened state survives reload despite older checkmarks');
    console.log('PASS: old habits, batch creation, continuous input, global completion, historical checkmarks, completed paging, deletion, undo and persistence');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
