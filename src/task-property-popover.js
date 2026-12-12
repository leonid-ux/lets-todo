(() => {
  const icon = window.letsTodoIcons.render;
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const priorities = { urgent: 'Срочно', important: 'Важно', 'not-urgent': 'Не срочно' };
  const labels = { date: 'Дата', time: 'Время', priority: 'Срочность', tag: 'Тег' };
  const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' });
  const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

  function create({ getTags, onSave }) {
    const menu = document.createElement('section');
    menu.id = 'task-property-popover';
    menu.className = 'composer-token-menu task-property-popover property-surface';
    menu.hidden = true;
    menu.setAttribute('popover', 'manual');
    menu.setAttribute('role', 'dialog');
    document.body.append(menu);
    let active = null;

    const restoreFocus = state => {
      if (!state.task) return state.anchor.focus({ preventScroll: true });
      const row = state.list?.querySelector(`[data-id="${CSS.escape(state.task.id)}"]`);
      const trigger = row?.querySelector(`[data-action="${state.field}"]${state.field === 'tag' ? `[data-tag-index="${state.tagIndex}"]` : ''}`);
      (trigger || row || state.list || state.anchor)?.focus({ preventScroll: true });
    };
    const close = (focus = false) => {
      const previous = active;
      active = null;
      if (menu.matches(':popover-open')) menu.hidePopover();
      menu.hidden = true;
      previous?.anchor.setAttribute('aria-expanded', 'false');
      if (focus && previous) restoreFocus(previous);
    };
    const position = () => {
      if (!active) return;
      if (!active.anchor.isConnected) return close();
      const rect = active.anchor.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - menu.offsetWidth - 8))}px`;
      const below = rect.bottom + 6;
      menu.style.top = `${Math.max(8, Math.min(below + menu.offsetHeight <= innerHeight - 8 ? below : rect.top - menu.offsetHeight - 6, innerHeight - menu.offsetHeight - 8))}px`;
    };
    const commit = value => {
      if (!active) return;
      const state = active;
      close();
      if (state.onSelect) state.onSelect(value);
      else onSave(state.task.id, state.field, value, state.tagIndex);
      restoreFocus(state);
    };
    const renderCalendar = () => {
      const { task, month, date: selectedDate, manual } = active;
      const start = new Date(month.getFullYear(), month.getMonth(), 1);
      start.setDate(start.getDate() - (start.getDay() + 6) % 7);
      const currentDay = dateKey(new Date());
      menu.querySelector('[data-property-content]').innerHTML = `<div class="task-property-month"><button type="button" data-month="-1" aria-label="Предыдущий месяц">${icon('chevron-left')}</button><strong aria-live="polite">${escape(monthFormat.format(month))}</strong><button type="button" data-month="1" aria-label="Следующий месяц">${icon('chevron-right')}</button></div><div class="calendar-weekdays" aria-hidden="true">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(day => `<span>${day}</span>`).join('')}</div><div class="task-property-calendar" role="group" aria-label="Дни месяца">${Array.from({ length: 42 }, (_, index) => {
        const date = new Date(start); date.setDate(start.getDate() + index);
        const key = dateKey(date);
        return `<button type="button" data-date-value="${key}" class="${date.getMonth() !== month.getMonth() ? 'outside' : ''}" aria-label="${escape(dayFormat.format(date))}" aria-pressed="${key === selectedDate}" ${key === currentDay ? 'aria-current="date"' : ''}>${date.getDate()}</button>`;
      }).join('')}</div>${manual ? `<form class="task-property-date-form"><label>Ввести дату<input class="task-property-input" type="date" min="0001-01-01" max="9999-12-31" value="${escape(selectedDate || '')}" required></label><button class="task-property-option" type="submit">${icon('check')}<span>Готово</span></button></form>` : ''}
        <button type="button" class="task-property-option" data-date-today>${icon('calendar')}<span>Сегодня</span></button>
        ${task || manual ? `<button type="button" class="task-property-option" data-property-clear>${icon('trash-2')}<span>Удалить дату</span></button>` : ''}`;
    };
    const renderTags = () => {
      const query = menu.querySelector('[data-tag-search]').value.trim().replace(/^#+/, '');
      const tags = [...new Set([...getTags(), ...(active.task.tags || [])])].sort((a, b) => a.localeCompare(b, 'ru'));
      const selected = active.task.tags?.[active.tagIndex];
      const matches = tags.filter(tag => tag.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
      menu.querySelector('[data-tag-options]').innerHTML = matches.map(tag => `<button type="button" class="task-property-option" data-tag-value="${escape(tag)}" aria-pressed="${tag === selected}">${icon('hash')}<span>${escape(tag)}</span>${tag === selected ? icon('check') : ''}</button>`).join('') + (query && !tags.some(tag => tag.toLocaleLowerCase() === query.toLocaleLowerCase()) ? `<button type="button" class="task-property-option" data-tag-value="${escape(query)}">${icon('plus')}<span>Использовать «${escape(query)}»</span></button>` : '');
      position();
    };
    const openMenu = state => {
      const { task, field, anchor } = state;
      if (active?.anchor === anchor) return close(true);
      close();
      window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: menu }));
      // Popovers opened from the archive must belong to its modal dialog.
      (anchor.closest('dialog') || document.body).append(menu);
      active = state;
      const label = state.label || labels[field];
      menu.setAttribute('aria-label', label);
      menu.innerHTML = '<div data-property-content></div>';
      const content = menu.querySelector('[data-property-content]');
      if (field === 'date') {
        active.month = new Date(`${active.date || active.fallbackDate || dateKey(new Date())}T12:00:00`);
        active.month.setDate(1);
        renderCalendar();
      }
      if (field === 'time') content.innerHTML = `<form><label>Время начала<input class="task-property-input" type="time" aria-label="Время начала" value="${escape(task.dueTime || '')}"></label></form><button type="button" class="task-property-option" data-property-clear>${icon('trash-2')}<span>Удалить время</span></button>`;
      if (field === 'priority') content.innerHTML = Object.entries(priorities).map(([value, label]) => `<button type="button" class="task-property-option priority-badge--${value}" data-priority-value="${value}" aria-pressed="${task.priority === value}">${icon(value === 'not-urgent' ? 'clock' : 'flag')}<span>${label}</span>${task.priority === value ? icon('check') : ''}</button>`).join('') + `<button type="button" class="task-property-option" data-property-clear>${icon('minus')}<span>Без приоритета</span></button>`;
      if (field === 'tag') {
        content.innerHTML = `<input type="search" data-tag-search aria-label="Поиск тегов" placeholder="Найти или добавить тег" maxlength="80" autocomplete="off"><div data-tag-options class="task-property-tags"></div><button type="button" class="task-property-option" data-property-clear>${icon('x')}<span>Удалить тег</span></button>`;
        renderTags();
      }
      if (state.select) content.innerHTML = [...state.select.options].filter(option => !option.disabled && !option.hidden).map(option => {
        const choiceIcon = option.dataset.choiceIcon;
        return `<button type="button" class="task-property-option" data-choice-value="${escape(option.value)}" aria-pressed="${option.selected}">${choiceIcon ? icon(choiceIcon) : ''}<span>${escape(option.textContent)}</span>${option.selected ? icon('check') : ''}</button>`;
      }).join('');
      anchor.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
      menu.showPopover();
      position();
      (menu.querySelector('input[type="search"], input[type="time"], [aria-pressed="true"]') || menu.querySelector('[aria-current="date"]') || menu.querySelector('[data-date-value], input, button'))?.focus({ preventScroll: true });
    };
    const open = (task, field, anchor) => openMenu({
      task, field, anchor, date: task.dueDate,
      tagIndex: Number(anchor.dataset.tagIndex), list: anchor.closest('#task-list, #archive-list'),
    });
    const openDatePicker = (date, anchor, onSelect, options = {}) => openMenu({ field: 'date', date, anchor, onSelect, ...options });
    const openChoices = (select, anchor) => openMenu({
      field: 'choice', label: select.getAttribute('aria-label'), select, anchor,
      onSelect: value => {
        select.value = value;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
    menu.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !active) return;
      if (button.hasAttribute('data-property-clear')) return commit(null);
      if (button.dataset.month) {
        active.month.setMonth(active.month.getMonth() + Number(button.dataset.month));
        renderCalendar(); position();
        menu.querySelector(`[data-month="${button.dataset.month}"]`).focus();
        return;
      }
      if (button.hasAttribute('data-date-today')) return commit(dateKey(new Date()));
      if (button.dataset.dateValue) return commit(button.dataset.dateValue);
      if (button.dataset.priorityValue) return commit(button.dataset.priorityValue);
      if (button.hasAttribute('data-choice-value')) return commit(button.dataset.choiceValue);
      if (button.dataset.tagValue) commit(button.dataset.tagValue);
    });
    menu.addEventListener('input', event => { if (event.target.matches('[data-tag-search]')) renderTags(); });
    menu.addEventListener('change', event => { if (event.target.matches('input[type="time"]') && event.target.validity.valid) commit(event.target.value || null); });
    menu.addEventListener('submit', event => { event.preventDefault(); const input = event.target.querySelector('input'); if (input?.validity.valid) commit(input.value || null); });
    document.addEventListener('pointerdown', event => { if (active && !menu.contains(event.target) && !active.anchor.contains(event.target)) close(); }, true);
    document.addEventListener('click', event => { if (active && !menu.contains(event.target) && !active.anchor.contains(event.target)) close(); }, true);
    document.addEventListener('keydown', event => {
      if (!active) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(true); }
      if (event.key === 'Tab') {
        const buttons = [...menu.querySelectorAll('button, input')];
        if ((event.shiftKey && event.target === buttons[0]) || (!event.shiftKey && event.target === buttons.at(-1))) close();
      }
    }, true);
    document.addEventListener('scroll', event => { if (active && !menu.contains(event.target)) close(); }, true);
    window.addEventListener('resize', position);
    window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== menu) close(); });
    return { open, openDatePicker, openChoices, close, owns: (node, root) => Boolean(active && root.contains(active.anchor) && menu.contains(node)) };
  }
  window.letsTodoTaskProperties = { create, priorities };
})();
