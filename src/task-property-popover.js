(() => {
  const t = window.letsTodoUi.t;
  const icon = window.letsTodoIcons.render;
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const priorities = { urgent: t('Срочно'), important: t('Важно'), 'not-urgent': t('Не срочно') };
  const labels = { date: t('Дата'), time: t('Время'), priority: t('Срочность') };
  const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const monthFormat = window.letsTodoUi.calendarFormat({ month: 'long', year: 'numeric' });
  const dayFormat = window.letsTodoUi.calendarFormat({ day: 'numeric', month: 'long', year: 'numeric' });
  const repeatSelectIds = new Set(['task-repeat-label', 'draft-repeat', 'quick-add-repeat']);
  const reminderSelectIds = new Set(['draft-reminder', 'quick-add-reminder', 'task-reminder']);
  const repeatDays = [
    [1, 'Пн', 'понедельник'], [2, 'Вт', 'вторник'], [3, 'Ср', 'среду'],
    [4, 'Чт', 'четверг'], [5, 'Пт', 'пятницу'], [6, 'Сб', 'субботу'], [0, 'Вс', 'воскресенье'],
  ];
  function mountTimePicker(root, value, onSelect) {
    const initial = /^\d{2}:\d{2}$/.test(value || '') ? value : '09:00';
    const [hour, minute] = initial.split(':').map(Number);
    const column = (part, selected, label) => `<div class="time-picker-stepper"><span class="time-picker-part-label">${escape(label)}</span><button type="button" data-time-step="1" data-time-target="${part}" aria-label="${escape(t`Увеличить: ${label}`)}">${icon('chevron-up')}</button><input type="text" inputmode="numeric" pattern="[0-9]{1,2}" maxlength="2" data-time-part="${part}" aria-label="${escape(label)}" value="${String(selected).padStart(2, '0')}" required><button type="button" data-time-step="-1" data-time-target="${part}" aria-label="${escape(t`Уменьшить: ${label}`)}">${icon('chevron-down')}</button></div>`;
    root.innerHTML = t.html`<form class="time-picker" data-time-picker><div class="time-picker-digits">${column('hour', hour, t('Часы'))}<span class="time-picker-colon" aria-hidden="true">:</span>${column('minute', minute, t('Минуты'))}</div><input type="hidden" name="time" value="${initial}"><button type="submit" class="ui-button ui-button--secondary menu-option">${icon('check')}<span>Готово</span></button><button type="button" class="task-property-option" data-time-clear>${icon('clock')}<span>Без времени</span></button></form>`;
    const form = root.querySelector('[data-time-picker]');
    const fields = [...form.querySelectorAll('[data-time-part]')];
    const sync = () => {
      for (const input of fields) {
        const max = input.dataset.timePart === 'hour' ? 23 : 59;
        input.setCustomValidity(/^\d{1,2}$/.test(input.value) && Number(input.value) <= max ? '' : t('Проверьте время'));
      }
      form.elements.time.value = fields.map(input => input.value.padStart(2, '0')).join(':');
    };
    const step = (input, direction) => {
      const count = input.dataset.timePart === 'hour' ? 24 : 60;
      const current = /^\d{1,2}$/.test(input.value) ? Number(input.value) : 0;
      input.value = String(((current + direction) % count + count) % count).padStart(2, '0');
      sync();
    };
    form.addEventListener('click', event => {
      const button = event.target.closest('[data-time-step]');
      if (button) step(form.querySelector(`[data-time-part="${button.dataset.timeTarget}"]`), Number(button.dataset.timeStep));
      if (event.target.closest('[data-time-clear]')) onSelect(null);
    });
    form.addEventListener('input', sync);
    fields.forEach(input => {
      input.addEventListener('focus', () => input.select());
      input.addEventListener('blur', () => { if (input.validity.valid) input.value = input.value.padStart(2, '0'); });
      input.addEventListener('wheel', event => { event.preventDefault(); if (event.deltaY) step(input, event.deltaY < 0 ? 1 : -1); }, { passive: false });
    });
    form.addEventListener('keydown', event => {
      const input = event.target.closest('[data-time-part]');
      if (!input || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      step(input, event.key === 'ArrowUp' ? 1 : -1);
    });
    form.addEventListener('submit', event => { event.preventDefault(); event.stopPropagation(); sync(); if (form.reportValidity()) onSelect(form.elements.time.value); });
  }
  function focusTimePicker(root) {
    root.querySelector('[data-time-part="hour"]')?.focus({ preventScroll: true });
  }
  function calendarDayOffset(date, key, vertical) {
    const weekday = (date.getDay() + 6) % 7;
    return {
      ArrowLeft: -1, ArrowRight: 1,
      ArrowUp: vertical ? -7 : undefined, ArrowDown: vertical ? 7 : undefined,
      Home: -weekday, End: 6 - weekday,
    }[key];
  }

  function create({ onSave }) {
    const menu = document.createElement('section');
    menu.id = 'task-property-popover';
    menu.className = 'composer-token-menu task-property-popover property-surface';
    menu.hidden = true;
    menu.setAttribute('popover', 'manual');
    menu.setAttribute('role', 'dialog');
    document.body.append(menu);
    let active = null;

    const restoreFocus = state => {
      if (state.focusTarget) return state.focusTarget()?.focus({ preventScroll: true });
      if (!state.task) return state.anchor.focus({ preventScroll: true });
      const row = state.list?.querySelector(`[data-id="${CSS.escape(state.task.id)}"]`);
      const trigger = row?.querySelector(`[data-action="${state.field}"]`);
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
      const left = active.point?.x ?? (active.alignToValue ? rect.right - menu.offsetWidth : rect.left);
      const below = (active.point?.y ?? rect.bottom) + 6;
      const above = (active.point?.y ?? rect.top) - menu.offsetHeight - 6;
      menu.style.left = `${Math.max(8, Math.min(left, innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.top = `${Math.max(8, Math.min(below + menu.offsetHeight <= innerHeight - 8 ? below : above, innerHeight - menu.offsetHeight - 8))}px`;
    };
    const commit = value => {
      if (!active) return;
      const state = active;
      close();
      if (state.onSelect) state.onSelect(value);
      else onSave(state.task.id, state.field, value);
      restoreFocus(state);
    };
    const renderCalendar = () => {
      const { task, month, date: selectedDate, manual } = active;
      const start = new Date(month);
      start.setDate(start.getDate() - (start.getDay() + 6) % 7);
      const currentDay = dateKey(new Date());
      const firstDay = dateKey(month);
      const inMonth = key => key?.slice(0, 7) === firstDay.slice(0, 7);
      const focusDate = active.focusDate || [selectedDate, currentDay].find(inMonth) || firstDay;
      menu.querySelector('[data-property-content]').innerHTML = t.html`<div class="task-property-month"><button type="button" data-month="-1" aria-label="Предыдущий месяц">${icon('chevron-left')}</button><strong aria-live="polite">${escape(monthFormat.format(month))}</strong><button type="button" data-month="1" aria-label="Следующий месяц">${icon('chevron-right')}</button></div><div class="calendar-weekdays" aria-hidden="true">${[t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Вс')].map(day => `<span>${day}</span>`).join('')}</div><div class="task-property-calendar" role="group" aria-label="Дни месяца">${Array.from({ length: 42 }, (_, index) => {
        const date = new Date(start); date.setDate(start.getDate() + index);
        const key = dateKey(date);
        return `<button type="button" data-date-value="${key}" tabindex="${key === focusDate ? 0 : -1}" class="${date.getMonth() !== month.getMonth() ? 'outside' : ''}" aria-label="${escape(dayFormat.format(date))}" aria-pressed="${key === selectedDate}" ${key === currentDay ? 'aria-current="date"' : ''}>${date.getDate()}</button>`;
      }).join('')}</div>
        <button type="button" class="task-property-option" data-date-today>${icon('calendar')}<span>Сегодня</span></button>
        <button type="button" class="task-property-option" data-date-offset="1">${icon('calendar')}<span>Завтра</span></button>
        <button type="button" class="task-property-option" data-date-offset="7">${icon('calendar')}<span>Через неделю</span></button>
        ${task || manual ? t.html`<button type="button" class="task-property-option" data-property-clear>${icon('trash-2')}<span>Удалить дату</span></button>` : ''}`;
    };
    const renderRepeat = () => {
      const select = active.select;
      const current = select.value === 'custom' || select.value === 'text' ? select.selectedOptions[0]?.textContent : select.value;
      const recurrence = current ? window.letsTodoTaskLanguage.parse(current).recurrence : null;
      active.repeatWeekdays = new Set(recurrence?.type === 'weekly' ? recurrence.weekdays : []);
      const presets = [
        ['', t('Без повтора'), 'minus'], ['каждый день', t('Каждый день'), 'repeat'],
        ['по будням', t('По будням'), 'calendar'], ['каждую неделю', t('Каждую неделю'), 'repeat'],
        ['каждый месяц', t('Каждый месяц'), 'calendar'], ['каждый год', t('Каждый год'), 'calendar'],
      ];
      menu.querySelector('[data-property-content]').innerHTML = presets.map(([value, label, symbol]) =>
        `<button type="button" class="task-property-option" data-choice-value="${escape(value)}" aria-pressed="${select.value === value}">${icon(symbol)}<span>${escape(label)}</span>${select.value === value ? icon('check') : ''}</button>`
      ).join('') + t.html`<fieldset class="task-repeat-days"><legend>По дням недели</legend><div class="task-repeat-weekdays">${repeatDays.map(([day, label, name]) => `<button type="button" data-repeat-day="${day}" aria-label="${escape(t(name))}" aria-pressed="${active.repeatWeekdays.has(day)}">${escape(t(label))}</button>`).join('')}</div></fieldset><button type="button" class="ui-button ui-button--secondary menu-option" data-repeat-apply ${active.repeatWeekdays.size ? '' : 'disabled'}>${icon('check')}<span>Готово</span></button>`;
    };
    const openMenu = state => {
      const { task, field, anchor } = state;
      if (active?.anchor === anchor && !state.actions && !active.actions) return close(true);
      close();
      // Keep focus and top-layer content within the screen that opened the picker.
      (anchor.closest('dialog, #task-detail-modal, #quick-add-modal, #task-filter-panel') || document.body).append(menu);
      window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: menu }));
      active = state;
      const label = state.label || labels[field];
      menu.setAttribute('aria-label', label);
      menu.setAttribute('role', state.actions ? 'menu' : 'dialog');
      menu.classList.toggle('record-actions-menu', Boolean(state.actions));
      menu.classList.toggle('settings-value-popover', Boolean(state.alignToValue));
      menu.innerHTML = '<div data-property-content></div>';
      const content = menu.querySelector('[data-property-content]');
      if (state.actions) {
        content.innerHTML = state.actions.map((action, index) => `<button type="button" role="menuitem" class="menu-option${action.danger ? ' habit-detail-menu-danger' : ''}" data-menu-action="${index}" tabindex="-1"${action.description ? ` title="${escape(action.description)}" aria-description="${escape(action.description)}"` : ''}${action.disabled ? ' disabled' : ''}>${icon(action.icon)}<span>${escape(action.label)}</span></button>`).join('');
      }
      if (field === 'date') {
        active.month = new Date(`${active.date || active.fallbackDate || dateKey(new Date())}T12:00:00`);
        active.month.setDate(1);
        renderCalendar();
      }
      if (field === 'time') mountTimePicker(content, state.time ?? task?.dueTime, commit);
      if (field === 'time' && state.onMore) {
        const more = document.createElement('button');
        more.type = 'button'; more.className = 'task-property-option';
        more.dataset.timeMore = '';
        more.textContent = t('Окончание и напоминание…');
        more.addEventListener('click', () => { const callback = active?.onMore; close(); callback?.(); });
        content.append(more);
      }
      if (field === 'priority') content.innerHTML = Object.entries(priorities).map(([value, label]) => `<button type="button" class="task-property-option priority-badge--${value}" data-priority-value="${value}" aria-pressed="${task.priority === value}">${icon(value === 'not-urgent' ? 'clock' : 'flag')}<span>${label}</span>${task.priority === value ? icon('check') : ''}</button>`).join('') + t.html`<button type="button" class="task-property-option" data-property-clear>${icon('minus')}<span>Без приоритета</span></button>`;
      if (state.select) content.innerHTML = [...state.select.options].filter(option => !option.disabled && !option.hidden).map(option => {
        const choiceIcon = option.dataset.choiceIcon;
        return `<button type="button" class="task-property-option" data-choice-value="${escape(option.value)}" aria-pressed="${option.selected}">${choiceIcon ? icon(choiceIcon) : ''}<span>${escape(option.textContent)}</span>${option.selected ? icon('check') : ''}</button>`;
      }).join('');
      if (state.select && repeatSelectIds.has(state.select.id)) renderRepeat();
      if (state.select && reminderSelectIds.has(state.select.id)) {
        const select = state.select;
        const selected = select.value === 'auto' ? '10' : select.value;
        const choice = (value, label, symbol) => `<button type="button" class="task-property-option" data-choice-value="${escape(value)}" aria-pressed="${selected === value}">${icon(symbol)}<span>${escape(label)}</span>${selected === value ? icon('check') : ''}</button>`;
        const presets = ['10', '30', '60'];
        const custom = Number(select.value) > 0 && !presets.includes(select.value);
        content.innerHTML = `${presets.map(value => choice(value, [...select.options].find(option => option.value === value).textContent, 'clock')).join('')}<hr class="task-reminder-divider"><button type="button" class="task-property-option" data-reminder-custom aria-pressed="${custom}">${icon('calendar')}<span>${escape(custom ? select.selectedOptions[0].textContent : t('Другое время…'))}</span>${icon(custom ? 'check' : 'chevron-right')}</button><hr class="task-reminder-divider">${choice('0', t('Не напоминать'), 'bell-off')}`;
      }
      anchor.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
      menu.showPopover({ source: anchor });
      position();
      if (field === 'time') { focusTimePicker(menu); return; }
      (menu.querySelector('[data-date-value][tabindex="0"]') || menu.querySelector('input[type="time"], [aria-pressed="true"]') || menu.querySelector('input, button:not(:disabled)'))?.focus({ preventScroll: true });
    };
    const open = (task, field, anchor, focusTarget) => openMenu({
      task, field, anchor, focusTarget, date: task.dueDate,
      list: anchor.closest('#task-list, #archive-list'),
    });
    const openActions = (anchor, label, actions, point, focusTarget) => openMenu({ anchor, label, actions, point, focusTarget });
    const openDatePicker = (date, anchor, onSelect, options = {}) => openMenu({ field: 'date', date, anchor, onSelect, ...options });
    const openTimePicker = (time, anchor, onSelect, options = {}) => openMenu({ field: 'time', time, anchor, onSelect, ...options });
    const openChoices = (select, anchor, { alignToValue = false } = {}) => openMenu({
      field: 'choice', label: select.getAttribute('aria-label'), select, anchor, alignToValue,
      onSelect: value => {
        if (repeatSelectIds.has(select.id) && ![...select.options].some(option => option.value === value)) {
          select.add(new Option(value, value));
        }
        if (reminderSelectIds.has(select.id) && ![...select.options].some(option => option.value === value)) select.add(new Option(t`За ${value} мин`, value));
        select.value = value;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
    menu.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !active) return;
      if (button.hasAttribute('data-reminder-custom')) {
        const current = Number(active.select.value) > 0 ? Number(active.select.value) : 10;
        menu.querySelector('[data-property-content]').innerHTML = t.html`<form class="task-reminder-custom-form" data-reminder-custom-form><div class="task-reminder-duration"><label>Часы<input name="hours" type="number" inputmode="numeric" min="0" max="8760" step="1" value="${Math.floor(current / 60)}" required></label><label>Минуты<input name="minutes" type="number" inputmode="numeric" min="0" max="59" step="1" value="${current % 60}" required></label></div><button type="submit" class="task-property-option">${icon('check')}<span>Готово</span></button></form>`;
        position();
        menu.querySelector('input').focus({ preventScroll: true });
        menu.querySelector('input').select();
        return;
      }
      if (button.hasAttribute('data-menu-action')) {
        const state = active;
        const action = state.actions[Number(button.dataset.menuAction)];
        if (!action || action.disabled) return;
        close();
        restoreFocus(state);
        action.run();
        return;
      }
      if (button.hasAttribute('data-property-clear')) return commit(null);
      if (button.dataset.month) {
        active.month.setMonth(active.month.getMonth() + Number(button.dataset.month));
        active.focusDate = null;
        renderCalendar(); position();
        menu.querySelector(`[data-month="${button.dataset.month}"]`).focus();
        return;
      }
      if (button.hasAttribute('data-date-today')) return commit(dateKey(new Date()));
      if (button.hasAttribute('data-date-offset')) {
        const date = new Date();
        date.setDate(date.getDate() + Number(button.dataset.dateOffset));
        return commit(dateKey(date));
      }
      if (button.hasAttribute('data-repeat-day')) {
        const day = Number(button.dataset.repeatDay);
        if (active.repeatWeekdays.has(day)) active.repeatWeekdays.delete(day);
        else active.repeatWeekdays.add(day);
        button.setAttribute('aria-pressed', String(active.repeatWeekdays.has(day)));
        menu.querySelector('[data-repeat-apply]').disabled = !active.repeatWeekdays.size;
        return;
      }
      if (button.hasAttribute('data-repeat-apply') && active.repeatWeekdays.size) {
        const selected = repeatDays.filter(([day]) => active.repeatWeekdays.has(day));
        const prefix = selected[0][0] === 0 ? 'каждое' : [3, 5, 6].includes(selected[0][0]) ? 'каждую' : 'каждый';
        return commit(`${prefix} ${selected.map(([, , name]) => name).join(', ')}`);
      }
      if (button.dataset.dateValue) return commit(button.dataset.dateValue);
      if (button.dataset.priorityValue) return commit(button.dataset.priorityValue);
      if (button.hasAttribute('data-choice-value')) return commit(button.dataset.choiceValue);
    });
    menu.addEventListener('keydown', event => {
      if (active?.actions && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const items = [...menu.querySelectorAll('button:not(:disabled)')];
        const index = items.indexOf(document.activeElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus({ preventScroll: true });
        return;
      }
      const day = event.target.closest('[data-date-value]');
      if (!active || !day) return;
      const date = new Date(`${day.dataset.dateValue}T12:00:00`);
      const offset = calendarDayOffset(date, event.key, true);
      if (offset === undefined) return;
      event.preventDefault();
      date.setDate(date.getDate() + offset);
      if (date.getFullYear() < 1 || date.getFullYear() > 9999) return;
      const key = dateKey(date);
      let next = menu.querySelector(`[data-date-value="${key}"]`);
      if (!next) {
        active.focusDate = key;
        date.setDate(1);
        active.month = date;
        renderCalendar();
        position();
        next = menu.querySelector(`[data-date-value="${key}"]`);
      }
      if (!next) return;
      menu.querySelector('[data-date-value][tabindex="0"]').tabIndex = -1;
      next.tabIndex = 0;
      next.focus({ preventScroll: true });
    });
    menu.addEventListener('change', event => { if (event.target.matches('input[type="time"]') && event.target.validity.valid) commit(event.target.value || null); });
    menu.addEventListener('input', event => { if (event.target.closest('[data-reminder-custom-form]')) event.target.form.elements.minutes.setCustomValidity(''); });
    menu.addEventListener('submit', event => {
      event.preventDefault();
      const form = event.target;
      if (form.matches('[data-reminder-custom-form]')) {
        const minutes = Number(form.elements.hours.value) * 60 + Number(form.elements.minutes.value);
        form.elements.minutes.setCustomValidity(minutes > 0 && minutes <= 525600 ? '' : t('Укажите интервал от 1 минуты до 365 дней'));
        if (form.reportValidity()) commit(String(minutes));
        return;
      }
      const input = form.querySelector('input'); if (input?.validity.valid) commit(input.value || null);
    });
    document.addEventListener('pointerdown', event => { if (active && !menu.contains(event.target) && !active.anchor.contains(event.target)) { const focusTarget = active.focusTarget; close(); if (focusTarget && !event.target.closest('button, input, textarea, select, [contenteditable="true"], a')) setTimeout(() => focusTarget()?.focus({ preventScroll: true }), 0); } }, true);
    document.addEventListener('click', event => { if (active && !menu.contains(event.target) && !active.anchor.contains(event.target)) close(); }, true);
    document.addEventListener('keydown', event => {
      if (!active) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(true); }
      if (event.key === 'Tab') {
        if (active.actions) { event.preventDefault(); close(true); return; }
        const buttons = [...menu.querySelectorAll('button, input')].filter(control => control.tabIndex >= 0 && !control.disabled);
        if ((event.shiftKey && event.target === buttons[0]) || (!event.shiftKey && event.target === buttons.at(-1))) {
          const withinDetail = Boolean(active.anchor.closest('#task-detail-modal'));
          if (withinDetail) event.preventDefault();
          close(withinDetail);
        }
      }
    }, true);
    document.addEventListener('scroll', event => { if (active && !menu.contains(event.target)) close(); }, true);
    window.addEventListener('resize', position);
    window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== menu) close(); });
    return { open, openActions, openDatePicker, openTimePicker, openChoices, close, owns: (node, root) => Boolean(active && root.contains(active.anchor) && menu.contains(node)) };
  }
  window.letsTodoTaskProperties = { create, priorities, calendarDayOffset, mountTimePicker, focusTimePicker };
})();
