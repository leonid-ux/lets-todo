(() => {
  'use strict';
  const key = 'lets-todo.ui.smart-input';
  const ids = { date: 'smart-input-date', time: 'smart-input-time', repeat: 'smart-input-repeat', priority: 'smart-input-priority', tag: 'smart-input-tags' };
  const defaults = Object.fromEntries(Object.keys(ids).map(name => [name, true]));
  const normalize = value => Object.fromEntries(Object.keys(ids).map(name => [name, value?.[name] !== false]));
  const read = () => { try { return normalize(JSON.parse(localStorage.getItem(key) || '{}')); } catch (_) { return { ...defaults }; } };
  let settings = read();
  const render = () => { for (const [name, id] of Object.entries(ids)) { const control = document.getElementById(id); if (control) control.checked = settings[name]; } };
  const changed = () => { render(); window.dispatchEvent(new CustomEvent('lets-todo:smart-input-changed')); };
  document.addEventListener('change', event => {
    const name = Object.keys(ids).find(type => ids[type] === event.target.id);
    if (!name) return;
    const next = { ...settings, [name]: Boolean(event.target.checked) };
    try { localStorage.setItem(key, JSON.stringify(next)); settings = next; } catch (_) { render(); return; }
    changed();
  });
  window.addEventListener('storage', event => { if (!event.key || event.key === key) { settings = read(); changed(); } });
  window.addEventListener('lets-todo:page-shown', event => { if (event.detail === 'settings') render(); });
  window.letsTodoSmartInput = { get: () => ({ ...settings }) };
  render();
})();
