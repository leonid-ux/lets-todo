(() => {
  const t = window.letsTodoUi.t;
  const icon = window.letsTodoIcons.render;
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const create = title => ({ id: crypto.randomUUID(), title, completed: false });
  const completedCount = items => items.filter(item => item.completed).length;
  const notice = document.getElementById('edit-notice');
  let activeEdit, noticeTimer;

  function positionNotice(element) {
    const modal = [...document.querySelectorAll('.quick-add-modal.is-open')].at(-1);
    const workspace = document.querySelector('#workspace-dialog[open] .app-page:not([hidden])');
    const detail = document.querySelector('#habit-detail-page:not([hidden])');
    const screen = modal || workspace || detail;
    const toolbar = screen
      ? screen.querySelector('.record-back, .dialog-close') || screen.querySelector('.record-header')
      : document.querySelector('#tasks-page .task-date-header');
    const actions = toolbar?.closest('.record-header')?.querySelector('.habit-detail-header-actions, .task-detail-menu');
    const bottom = Math.max(toolbar?.getBoundingClientRect().bottom || 0, actions?.getBoundingClientRect().bottom || 0);
    const base = (parseFloat(getComputedStyle(document.body).getPropertyValue('--record-top')) || 0) + 10;
    element.style.setProperty('--flash-top', `${Math.max(base, Math.min(bottom + 10, innerHeight * .42))}px`);
  }

  function hideEditNotice() {
    clearTimeout(noticeTimer);
    notice.hidden = true;
  }
  window.addEventListener('lets-todo:page-shown', hideEditNotice);
  window.letsTodoNotices.enableSwipe(notice, hideEditNotice);

  function announce(message) {
    clearTimeout(noticeTimer);
    const surface = [...document.querySelectorAll('dialog:modal')].at(-1) || document.body;
    if (notice.parentElement !== surface) surface.append(notice);
    positionNotice(notice);
    notice.hidden = false;
    notice.textContent = message;
    noticeTimer = setTimeout(hideEditNotice, 4500);
  }

  function watchEdit(field, { read = () => field.value, restore = value => { field.value = value; } } = {}) {
    const begin = () => {
      if (activeEdit?.field === field) return;
      if (!field.readOnly) activeEdit = { field, original: read(), read, restore, warned: false };
    };
    field.addEventListener('focus', begin);
    field.addEventListener('input', () => {
      if (activeEdit?.field !== field || !activeEdit.warned) return;
      activeEdit.warned = false;
      hideEditNotice();
    });
    field.addEventListener('blur', () => { if (activeEdit?.field === field) activeEdit = null; });
    return begin;
  }

  function backFromEdit() {
    const edit = activeEdit;
    if (!edit?.field.isConnected || document.activeElement !== edit.field) return false;
    const changed = edit.read() !== edit.original;
    if (changed && !edit.warned) {
      edit.warned = true;
      announce(t('Несохранённые правки будут удалены. Нажмите ещё раз, чтобы отменить редактирование.'));
      return true;
    }
    edit.restore(edit.original);
    edit.field.blur();
    activeEdit = null;
    if (changed) announce(t('Редактирование отменено'));
    return true;
  }

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing && (event.repeat || backFromEdit())) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  const recordBack = '#task-detail-close, #habit-detail-page .record-back, #habit-editor-modal [data-editor-close]';
  document.addEventListener('pointerdown', event => {
    if (activeEdit?.field === document.activeElement && event.target.closest(recordBack)) event.preventDefault();
  }, true);
  document.addEventListener('click', event => {
    if (event.target.closest(recordBack) && backFromEdit()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  function editText(display, initial, commit, maxLength = 240) {
    if (display.hidden) return;
    const field = document.createElement('textarea');
    field.className = 'inline-record-editor';
    field.rows = 1;
    field.maxLength = maxLength;
    field.setAttribute('aria-label', display.getAttribute('aria-label') || t('Редактировать текст'));
    field.value = initial;
    display.hidden = true;
    display.after(field);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      field.remove();
      display.hidden = false;
      const value = field.value.trim();
      if (value && value !== initial) commit(value);
    };
    const begin = watchEdit(field, { restore: value => { field.value = value; finish(); display.focus({ preventScroll: true }); } });
    sizeEditor(field);
    field.addEventListener('input', () => sizeEditor(field));
    field.addEventListener('blur', finish, { once: true });
    field.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        field.blur();
        finish();
      }
    });
    field.focus({ preventScroll: true });
    begin();
    field.setSelectionRange(field.value.length, field.value.length);
  }

  function sizeEditor(field) {
    if (CSS.supports('field-sizing', 'content')) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
  }

  function editRows(root, lookup, commit) {
    enableRowCopy(root, lookup);
    root.addEventListener('click', event => {
      const display = event.target.closest('[data-subtask-edit]');
      if (!display || event.target.closest('a')) return;
      const selection = getSelection();
      if (event.detail && selection?.rangeCount && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(display)) return;
      const row = display.closest('[data-subtask-id]');
      const item = lookup(row);
      if (item) editText(display, item.title, value => commit(row, value));
    });
    root.addEventListener('keydown', event => {
      const display = event.target.closest('[data-subtask-edit]');
      if (display === event.target && ['Enter', ' '].includes(event.key)) {
        event.preventDefault();
        display.click();
      }
    });
  }
  function enableRowCopy(root, lookup) {
    document.addEventListener('copy', event => {
      const selection = getSelection();
      if (!event.clipboardData || event.target.closest('textarea, input, [contenteditable="true"]')) return;
      const focused = document.activeElement?.closest('.subtask-text');
      const items = selection?.rangeCount && !selection.isCollapsed
        ? [...root.querySelectorAll('.subtask-text')].filter(node => selection.getRangeAt(0).intersectsNode(node))
        : focused && root.contains(focused) ? [focused] : [];
      if (!items.length) return;
      event.clipboardData.setData('text/plain', items.map(node => {
        const title = lookup(node.closest('[data-subtask-id]'))?.title || node.textContent;
        return `- ${title.replace(/\n/g, '\n  ')}`;
      }).join('\n'));
      event.preventDefault();
    });
  }

  function status(done, total, expanded) {
    if (!total) return '';
    const label = t`Выполнено подзадач: ${done} из ${total}`;
    const content = `${icon('list-checks')}${done}/${total}`;
    return expanded === undefined
      ? `<span class="subtask-status" role="img" aria-label="${label}" title="${label}">${content}</span>`
      : t.html`<button class="subtask-status subtask-status-toggle" type="button" data-task-subtasks-toggle aria-expanded="${expanded}" aria-label="${label}" title="Показать или скрыть подзадачи">${content}</button>`;
  }

  function row(subtask, { inline = false, checksDisabled = false, readOnly = false } = {}) {
    const title = escape(subtask.title);
    const style = inline ? 'inline-subtask' : 'subtask-row';
    const disabled = readOnly || checksDisabled;
    const text = window.letsTodoRenderLinks?.(subtask.title) ?? title;
    const body = inline ? `<span class="list-strike-text">${text}</span>` : text;
    return t.html`<div class="swipe-subtask" data-subtask-id="${escape(subtask.id)}">
      <div class="${style} subtask-content${subtask.completed ? ' is-completed' : ''}">
        <input class="subtask-check" type="checkbox" ${subtask.completed ? 'checked' : ''} ${disabled ? 'disabled' : ''} aria-label="Выполнить подзадачу: ${title}">
        <span class="subtask-text" ${readOnly || inline ? '' : `data-subtask-edit tabindex="0" aria-label="Редактировать подзадачу: ${title}"`}>${body}</span>
      </div>
      ${readOnly || inline ? '' : t.html`<button class="subtask-delete" type="button" data-subtask-action="delete" aria-label="Удалить подзадачу: ${title}" title="Удалить подзадачу">${icon('x')}</button>`}
    </div>`;
  }

  function inlineList(items, { expanded = true, readOnly = false } = {}) {
    return items.length ? `<div class="inline-subtasks" ${expanded ? '' : 'hidden'}>${items.map(item => row(item, { inline: true, readOnly })).join('')}</div>` : '';
  }
  const pendingRows = new WeakMap();
  function renderRows(lists, animate = false) {
    const root = lists[0][0];
    const editor = document.activeElement;
    if (editor?.matches('.inline-record-editor') && lists.some(([list]) => list.contains(editor))) {
      if (pendingRows.get(root)?.editor !== editor) editor.addEventListener('blur', () => queueMicrotask(() => {
        const pending = pendingRows.get(root);
        if (pending?.editor === editor) renderRows(pending.lists, pending.animate);
      }), { once: true });
      pendingRows.set(root, { editor, lists, animate: animate || pendingRows.get(root)?.animate });
      return;
    }
    pendingRows.delete(root);
    const animated = [];
    for (const [list, html] of lists) {
      const current = new Map([...list.children].map(node => [node.dataset.subtaskId, node]));
      const template = document.createElement('template');
      template.innerHTML = html.trim();
      [...template.content.children].forEach((next, index) => {
        const previous = current.get(next.dataset.subtaskId);
        current.delete(next.dataset.subtaskId);
        const node = previous?.isEqualNode(next) ? previous : next;
        if (node !== previous) {
          const focused = previous?.contains(document.activeElement) ? document.activeElement : null;
          previous?.replaceWith(node);
          if (focused) node.querySelector(`.${focused.classList[0]}`)?.focus({ preventScroll: true });
          animated.push(node);
        }
        if (list.children[index] !== node) list.insertBefore(node, list.children[index] || null);
      });
      current.forEach(node => node.remove());
    }
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      animated.forEach((node, index) => node.animate(
        [{ opacity: .46, translate: '0 3px' }, { opacity: 1, translate: '0 0' }],
        { duration: 210, delay: Math.min(index, 6) * 35, easing: 'ease-out', fill: 'backwards' }
      ));
    }
  }

  function composer(root, add, onFocus) {
    const form = root.querySelector('.subtask-add-form');
    const input = form.elements.title;
    const progress = root.querySelector('.subtask-summary');
    const progressValue = progress.querySelector('strong');
    const progressLabel = progress.querySelector('.visually-hidden');
    function submit() {
      if (form.hidden) return;
      const title = input.value.trim();
      reset();
      if (title) add(create(title));
    }
    function reset() {
      input.value = '';
      sizeEditor(input);
    }
    const begin = watchEdit(input);
    if (onFocus) input.addEventListener('focus', onFocus);
    input.closest('label').addEventListener('click', event => {
      if (event.target === input) return;
      onFocus?.();
      input.focus();
      begin();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      submit();
    });
    input.addEventListener('input', () => sizeEditor(input));
    input.addEventListener('blur', submit);
    input.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
    return {
      reset,
      setProgress(items, activeOnly = false) {
        const done = completedCount(items);
        const remaining = items.length - done;
        progressValue.textContent = activeOnly ? String(remaining) : items.length ? `${done}/${items.length}` : '';
        progressLabel.textContent = activeOnly ? t`Активных подзадач: ${remaining}` : items.length ? t`Выполнено подзадач: ${done} из ${items.length}` : '';
        progress.hidden = activeOnly ? !remaining : !items.length;
      },
    };
  }

  let gesture;
  let suppressClick = false;
  function clearSwipe() {
    if (!gesture) return;
    gesture.row.classList.remove('is-swiping');
    gesture.row.style.removeProperty('--subtask-swipe-offset');
    gesture = null;
  }
  document.addEventListener('pointerdown', event => {
    if (!event.isPrimary) return;
    clearSwipe();
    suppressClick = false;
    if (event.pointerType === 'mouse') return;
    const row = event.target.closest('.swipe-subtask');
    if (row?.querySelector('.subtask-delete') && !event.target.closest('.subtask-delete, textarea, a')) {
      gesture = { row, id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
    }
  });
  document.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.dragging) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (dx >= 0 || -dx < Math.abs(dy) * 1.4) return clearSwipe();
      gesture.dragging = true;
      gesture.row.classList.add('is-swiping');
    }
    gesture.row.style.setProperty('--subtask-swipe-offset', `${Math.max(-92, Math.min(0, dx))}px`);
  });
  document.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const { row, x, y, dragging } = gesture;
    clearSwipe();
    if (!dragging) return;
    suppressClick = true;
    const distance = x - event.clientX;
    if (distance >= 72 && distance >= Math.abs(event.clientY - y) * 1.4) row.querySelector('.subtask-delete')?.click();
  });
  document.addEventListener('pointercancel', event => {
    if (gesture?.id === event.pointerId) clearSwipe();
  });
  document.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  window.letsTodoSubtasks = { row, inlineList, renderRows, composer, status, completedCount, editRows, enableRowCopy, editText, watchEdit, backFromEdit, positionNotice, hideEditNotice, announce };
})();
