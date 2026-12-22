(() => {
  const t = window.letsTodoUi.t;
  const icon = window.letsTodoIcons.render;
  const { parse, rebaseIgnored } = window.letsTodoTaskLanguage;
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const labels = { date: t('Дата'), time: t('Время'), repeat: t('Повтор'), priority: t('Приоритет'), tag: t('Тег') };
  const menu = document.createElement('section');
  menu.id = 'composer-token-menu';
  menu.className = 'composer-token-menu property-surface'; menu.hidden = true;
  menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', t('Распознанный текст'));
  document.body.append(menu);
  let active = null;
  const close = (focus = false) => { menu.hidden = true; if (focus) active?.target.focus(); active = null; };
  window.addEventListener('lets-todo:popover-open', event => { if (event.detail !== menu) close(); });
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target) && !event.target.closest('[data-composer-range]')) close(); });
  document.addEventListener('keydown', event => { if (!menu.hidden && event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(true); } }, true);
  window.addEventListener('resize', () => close());
  document.addEventListener('scroll', event => { if (!menu.contains(event.target)) close(); }, true);

  function attach(target, { fallbackDate = () => null, onChange = () => {}, renderText = escape } = {}) {
    target.setAttribute('aria-description', t('Дата и время подсвечиваются. Нажмите на подсветку или Alt + стрелка вниз, чтобы изменить значение или оставить обычным текстом. Текст в кавычках не распознаётся.'));
    let raw = target.textContent || ''; let ignored = []; let result;
    let composing = false; let history = []; let historyIndex = -1;
    let deferTrailingLink = false;
    const sourceText = node => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (node.nodeType === Node.ELEMENT_NODE && node.hasAttribute('data-raw')) return node.dataset.raw;
      return [...node.childNodes].map(sourceText).join('');
    };
    const selection = () => {
      const sel = window.getSelection();
      const offset = (node, at) => { const range = document.createRange(); range.selectNodeContents(target); range.setEnd(node, at); return sourceText(range.cloneContents()).length; };
      return sel?.anchorNode && target.contains(sel.anchorNode) && target.contains(sel.focusNode) ? [offset(sel.anchorNode, sel.anchorOffset), offset(sel.focusNode, sel.focusOffset)] : null;
    };
    const restore = points => {
      if (!points) return;
      const position = wanted => {
        let left = wanted;
        const find = parent => {
          for (const [index, node] of [...parent.childNodes].entries()) {
            if (node.nodeType === Node.TEXT_NODE) {
              if (left <= node.length) return [node, left];
              left -= node.length;
            } else if (node.nodeType === Node.ELEMENT_NODE && node.hasAttribute('data-raw')) {
              if (left === 0) return [parent, index];
              if (left <= node.dataset.raw.length) return [parent, index + 1];
              left -= node.dataset.raw.length;
            } else {
              const found = find(node); if (found) return found;
            }
          }
        };
        const found = find(target); if (found) return found;
        return [target, target.childNodes.length];
      };
      const sel = window.getSelection();
      sel.setBaseAndExtent(...position(points[0]), ...position(points[1]));
    };
    const remember = () => {
      const entry = { raw, ignored: ignored.map(range => ({ ...range })), points: selection() };
      const previous = history[historyIndex];
      if (previous?.raw === raw && JSON.stringify(previous.ignored) === JSON.stringify(ignored)) return;
      history = history.slice(0, historyIndex + 1); history.push(entry);
      if (history.length > 100) history.shift();
      historyIndex = history.length - 1;
    };
    const render = (points = selection()) => {
      result = parse(raw, { fallbackDate: fallbackDate(), ignored, recognition: window.letsTodoSmartInput?.get() });
      const ranges = [...result.tokens, ...ignored.map(range => ({ ...range, kind: 'literal' }))].sort((a, b) => a.start - b.start);
      let html = ''; let cursor = 0;
      ranges.forEach(range => {
        html += renderText(raw.slice(cursor, range.start));
        html += `<span class="composer-highlight composer-highlight--${range.kind}" data-composer-range="${range.start}" title="${range.kind === 'literal' ? t('Обычный текст · нажмите, чтобы распознать') : t`${labels[range.kind]} · нажмите, чтобы изменить`}">${escape(raw.slice(range.start, range.end))}</span>`;
        cursor = range.end;
      });
      html += renderText(raw.slice(cursor), { deferTrailingLink });
      if (target.innerHTML !== html) { target.innerHTML = html; restore(points); }
      onChange(result, raw);
    };
    const update = event => {
      if (composing) return;
      const next = sourceText(target);
      ignored = rebaseIgnored(raw, next, ignored); raw = next;
      deferTrailingLink = event?.inputType === 'insertText' && !/\s/.test(event.data || '') && selection()?.[0] === raw.length;
      close(); render(); remember();
    };
    const replace = (range, text) => {
      const next = raw.slice(0, range.start) + text + raw.slice(range.end);
      ignored = rebaseIgnored(raw, next, ignored).filter(item => item.start !== range.start || item.end !== range.end);
      raw = next; deferTrailingLink = false; close(); target.focus(); render([range.start + text.length, range.start + text.length]); remember();
    };
    const undo = direction => {
      const entry = history[historyIndex + direction]; if (!entry) return;
      historyIndex += direction; raw = entry.raw; ignored = entry.ignored.map(range => ({ ...range })); deferTrailingLink = false;
      close(); render(entry.points);
    };
    window.addEventListener('lets-todo:smart-input-changed', () => { close(); if (!composing) render(); });
    target.addEventListener('input', update);
    target.addEventListener('blur', () => { if (!composing) { deferTrailingLink = false; render(null); } });
    target.addEventListener('paste', () => queueMicrotask(() => update()));
    for (const type of ['copy', 'cut']) target.addEventListener(type, event => {
      const points = selection();
      if (!points || points[0] === points[1] || !event.clipboardData) return;
      const [start, end] = [...points].sort((a, b) => a - b);
      event.clipboardData.setData('text/plain', raw.slice(start, end));
      event.preventDefault();
      if (type === 'cut') replace({ start, end }, '');
    });
    target.addEventListener('compositionstart', () => { composing = true; });
    target.addEventListener('compositionend', () => { composing = false; update(); });
    target.addEventListener('beforeinput', event => {
      if (history[historyIndex]) history[historyIndex].points = selection();
      if (/^history(Undo|Redo)$/.test(event.inputType)) { event.preventDefault(); undo(event.inputType === 'historyUndo' ? -1 : 1); }
    });
    target.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) { event.preventDefault(); undo(event.key.toLowerCase() === 'y' || event.shiftKey ? 1 : -1); }
      if (event.altKey && event.key === 'ArrowDown') { const points = selection(); const range = result.tokens.find(item => points && points[0] >= item.start && points[0] <= item.end); if (range) { event.preventDefault(); open(range); } }
    });
    const open = range => {
      window.dispatchEvent(new CustomEvent('lets-todo:popover-open', { detail: menu }));
      close(); active = { target };
      const literal = range.kind === 'literal';
      const editable = ['date', 'time'].includes(range.kind);
      menu.setAttribute('aria-label', literal ? t('Обычный текст') : labels[range.kind] || t('Распознанный текст'));
      menu.innerHTML = t.html`<p>${escape(raw.slice(range.start, range.end))}</p>
        ${editable ? t.html`<form><label>${range.kind === 'date' ? t('Изменить дату') : t('Изменить время')}<input aria-label="${range.kind === 'date' ? t('Дата') : t('Время')}" type="${range.kind}" value="${escape(range.value)}" required></label>${range.endTime ? t.html`<label>Окончание<input aria-label="Окончание" type="time" value="${escape(range.endTime)}" required></label>` : ''}<button class="ui-button ui-button--secondary menu-option" type="submit">${icon('check')}<span>Применить</span></button></form>` : ''}
        <button class="menu-option" type="button" data-token-literal>${icon(literal ? 'rotate-ccw' : 'text')}<span>${literal ? t('Распознать снова') : t('Оставить обычным текстом')}</span></button>
        <button class="menu-option" type="button" data-token-edit>${icon('pencil')}<span>Редактировать в тексте</span></button>
        <button class="menu-option" type="button" data-token-delete>${icon('trash-2')}<span>Удалить из текста</span></button>
        <small>В кавычках «…» слова не распознаются.</small>`;
      menu.hidden = false;
      const anchor = target.querySelector(`[data-composer-range="${range.start}"]`).getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - menu.offsetWidth - 8))}px`;
      const top = anchor.top - menu.offsetHeight - 8;
      menu.style.top = `${Math.max(8, top >= 8 ? top : Math.min(anchor.bottom + 8, window.innerHeight - menu.offsetHeight - 8))}px`;
      menu.querySelector('[data-token-delete]').onclick = () => replace(range, '');
      menu.querySelector('[data-token-edit]').onclick = () => { close(); target.focus(); restore([range.start, range.end]); };
      menu.querySelector('[data-token-literal]').onclick = () => {
        if (literal) ignored = ignored.filter(item => item.start !== range.start || item.end !== range.end);
        else ignored.push({ start: range.start, end: range.end });
        close(); target.focus(); render([range.end, range.end]); remember();
      };
      const form = menu.querySelector('form');
      if (form) form.onsubmit = event => { event.preventDefault(); const inputs = [...form.querySelectorAll('input')]; replace(range, range.kind === 'date' ? inputs[0].value : inputs.length > 1 ? t`с ${inputs[0].value} до ${inputs[1].value}` : t`в ${inputs[0].value}`); };
      (menu.querySelector('input') || menu.querySelector('[data-token-literal]')).focus();
    };
    target.addEventListener('click', event => {
      const span = event.target.closest('[data-composer-range]'); if (!span || !target.contains(span)) return;
      const start = Number(span.dataset.composerRange);
      const range = result.tokens.find(item => item.start === start) || ignored.find(item => item.start === start);
      if (range) open(range.kind ? range : { ...range, kind: 'literal' });
    });
    render(); remember();
    return {
      contains: node => Boolean(node && (target.contains(node) || (active?.target === target && menu.contains(node)))),
      read: () => { update(); return { raw, parsed: result }; },
      snapshot: () => ({ raw, ignored }),
      restoreDraft: draft => { raw = draft.raw; ignored = draft.ignored; deferTrailingLink = false; render(null); remember(); },
      refresh: () => render(),
      clear: () => { close(); raw = ''; ignored = []; history = []; historyIndex = -1; deferTrailingLink = false; render([0, 0]); remember(); },
    };
  }
  window.letsTodoTaskComposer = { attach, closeMenu: close };
})();
