(() => {
  const t = window.letsTodoUi.t;
  const icon = name => window.letsTodoIcons.render(name);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  let active = null;
  function position() {
    if (!active) return;
    const { details, editor } = active;
    if (!details.isConnected || details.hidden) return closeWithin(details);
    const rect = details.querySelector('summary').getBoundingClientRect();
    editor.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - editor.offsetWidth - 8))}px`;
    editor.style.top = `${Math.max(8, Math.min(rect.bottom + editor.offsetHeight + 8 <= innerHeight ? rect.bottom + 6 : rect.top - editor.offsetHeight - 6, innerHeight - editor.offsetHeight - 8))}px`;
  }
  function closeWithin(root, focus = false) {
    if (!active || !root.contains(active.details)) return;
    const { details, editor } = active;
    active = null;
    if (editor.matches(':popover-open')) editor.hidePopover();
    details.open = false;
    if (focus) details.querySelector('summary').focus({ preventScroll: true });
  }
  function popover(details) {
    const editor = details.querySelector(':scope > .record-property-editor');
    if (!details.classList.contains('has-dropdown')) {
      const done = document.createElement('button');
      done.type = 'button'; done.className = 'ui-button ui-button--secondary';
      done.dataset.propertyDone = ''; done.textContent = t('Готово');
      done.addEventListener('click', () => closeWithin(details, true));
      editor.append(done);
    }
    editor.setAttribute('popover', 'auto');
    editor.setAttribute('role', 'dialog');
    editor.setAttribute('aria-label', details.querySelector('.record-property-label')?.textContent || '');
    details.querySelector('summary').setAttribute('aria-haspopup', 'dialog');
    const open = () => {
      const screen = details.closest('.record-screen');
      if (!details.isConnected || details.hidden || (screen && !screen.classList.contains('is-open'))) { details.open = false; return; }
      if (active?.details !== details) closeWithin(document.body);
      active = { details, editor };
      window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: editor }));
      if (!editor.matches(':popover-open')) editor.showPopover();
      position();
      const visible = control => !control.disabled && control.getClientRects().length;
      ([...editor.querySelectorAll('[aria-pressed="true"], input:checked')].find(visible) || [...editor.querySelectorAll('input, select, button')].find(visible))?.focus({ preventScroll: true });
    };
    details.addEventListener('toggle', () => { if (details.open) open(); else if (editor.matches(':popover-open')) closeWithin(details); });
    editor.addEventListener('beforetoggle', event => { if (event.newState === 'closed') { details.open = false; if (active?.details === details) active = null; if (editor.contains(document.activeElement)) details.querySelector('summary').focus({ preventScroll: true }); } });
    editor.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeWithin(details, true); } });
    editor.addEventListener('invalid', () => { details.open = true; open(); }, true);
    return details;
  }
  function decorate(row, label, value, symbol) {
    if (row.classList.contains('record-property-row')) return row;
    const mark = row.querySelector(':scope > [data-icon], :scope > svg');
    const caption = row.querySelector(':scope > .task-property-label') || document.createElement('span');
    caption.className = 'record-property-label'; caption.textContent = label;
    if (mark) mark.after(caption);
    else { row.insertAdjacentHTML('afterbegin', icon(symbol || 'sliders-horizontal')); row.firstElementChild.after(caption); }
    value ||= row.querySelector(':scope > .task-detail-chip-label, :scope > [data-draft-label], :scope > span:not([data-icon], .record-property-label)');
    if (!value) { value = document.createElement('span'); row.append(value); }
    value.classList.add('record-property-value');
    row.insertAdjacentHTML('beforeend', `<span class="record-property-arrow" aria-hidden="true">${icon(row.hasAttribute('data-entry-type-info') ? 'lock-keyhole' : 'chevron-right')}</span>`);
    row.classList.add('record-property-row');
    return row;
  }
  function inline(field, { label, symbol, value, extra = [], dropdown = false, filled = () => true, tooltip = null }) {
    const details = document.createElement('details');
    details.className = `record-property-field${dropdown ? ' has-dropdown' : ''}`;
    details.dataset.propertyType = symbol;
    details.innerHTML = `<summary class="record-property-row">${icon(symbol)}<span class="record-property-label">${escape(label)}</span><span class="record-property-value"></span><span class="record-property-arrow" aria-hidden="true">${icon('chevron-down')}</span></summary><div class="record-property-editor"></div>`;
    field.before(details);
    details.lastElementChild.append(field, ...extra);
    if (field.tagName === 'FIELDSET') {
      field.setAttribute('aria-label', label);
      if (field.querySelector(':scope > legend')) field.querySelector(':scope > legend').hidden = true;
    }
    details.refreshPropertyRow = () => {
      details.hidden = field.hidden;
      const text = value();
      details.querySelector('summary').classList.toggle('has-value', Boolean(filled()));
      details.querySelector('.record-property-value').textContent = text;
      if (tooltip) details.querySelector('summary').title = tooltip;
      else details.querySelector('.record-property-value').title = text;
    };
    details.refreshPropertyRow();
    popover(details);
    return details;
  }
  function creationType(kind, onSelect) {
    const details = document.createElement('details');
    details.className = 'record-property-field has-dropdown creation-kind';
    details.dataset.kind = kind;
    const label = t("Тип записи");
    const summary = document.createElement("summary");
    summary.className = "record-property-row";
    summary.setAttribute("aria-haspopup", "dialog");
    summary.setAttribute("aria-expanded", "false");
    summary.title = label;
    summary.innerHTML = `${icon(kind === "task" ? "list-checks" : "repeat")}<span class="record-property-label">${escape(label)}</span><span class="record-property-value">${escape(t(kind === "task" ? "Задача" : "Привычка"))}</span><span class="record-property-arrow" aria-hidden="true">${icon("chevron-down")}</span>`;
    const select = document.createElement("select");
    select.hidden = true;
    select.setAttribute("aria-label", label);
    for (const [value, name, symbol] of [["task", "Задача", "list-checks"], ["habit", "Привычка", "repeat"]]) {
      const option = new Option(t(name), value, false, value === kind);
      option.dataset.choiceIcon = symbol;
      select.add(option);
    }
    details.append(summary, select);
    select.addEventListener("change", () => { if (select.value !== kind) onSelect(select.value); });
    summary.addEventListener("click", event => {
      event.preventDefault();
      select.value = kind;
      window.letsTodoTaskProperties.picker.openChoices(select, summary);
    });
    return details;
  }
  function refresh(root) {
    root?.querySelectorAll('.record-property-field').forEach(row => row.refreshPropertyRow?.());
    if (active && root?.contains(active.details)) position();
  }
  for (const name of ['input', 'change']) document.addEventListener(name, event => refresh(event.target.closest('.record-properties')));
  document.addEventListener('click', event => { if (event.target.closest('[data-entry-type]') && active) closeWithin(active.details, true); });
  document.addEventListener('scroll', event => { if (active && !active.editor.contains(event.target)) closeWithin(active.details); }, true);
  window.addEventListener('resize', position);
  window.addEventListener('lets-todo:popover-open', event => { if (active && event.detail !== active.editor) closeWithin(active.details); });
  window.letsTodoPropertyRows = { decorate, inline, refresh, popover, closeWithin, creationType };
})();
