(() => {
  // Static HTML: <span data-icon="clock"></span>.
  // Dynamic templates: window.letsTodoIcons.render('clock'). SVGs inherit text color.
  const escape = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  // App-specific icons use the same stroke and viewBox as the existing controls.
  const appIconPaths = {
    'ellipsis-vertical': 'M12 5h.01M12 12h.01M12 19h.01',
    'chart-column': 'M3 3v18h18M8 16v-3m5 3V8m5 8v-6',
    archive: 'M4 8v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V8M3 4h18v4H3zm7 8h4',
    'archive-restore': 'M4 8v11a1 1 0 0 0 1 1h3m8 0h3a1 1 0 0 0 1-1V8M3 4h18v4H3zm9 16v-8m-3 3 3-3 3 3',
    'bell-off': 'M3 3l18 18M10 21a2 2 0 0 0 4 0M9 3a6 6 0 0 1 9 5c0 2 .3 3.5 1 5m-4 4H4a1 1 0 0 1-.7-1.7C4.8 13.9 6 12.5 6 8V6',
    pencil: 'm14 6 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11Z',
    'skip-forward': 'm5 5 10 7-10 7ZM19 5v14',
    text: 'M4 5h16M4 10h16M4 15h12M4 20h8',
    'trash-2': 'M3 6h18M8 6V3h8v3M5 6l1 14h12l1-14M10 10v6m4-6v6',
    'habit-dot': 'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z',
    'habit-water': 'M12 3.5c2.4 3.6 6 6.7 6 10.1a6 6 0 0 1-12 0c0-3.4 3.6-6.5 6-10.1Z',
    'habit-book': 'M12 6.5c-2-2-5.3-2.6-9-1.6v13c3.7-1 7-.4 9 1.6m0-13c2-2 5.3-2.6 9-1.6v13c-3.7-1-7-.4-9 1.6m0-13v13',
    'habit-gym': 'M2 12h2m4 0h8m4 0h2M4 8.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Zm12 0a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1Z',
    'habit-walk': 'M6 17c0-2 1.2-3.4 2.7-3.4 1.4 0 2.3 1.2 2.3 2.9 0 1.9-1 3.6-2.8 3.6C6.8 20.1 6 19 6 17Zm-.8-5.8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8.2-.3c0-2 1-3.5 2.7-3.5 1.5 0 2.5 1.2 2.5 3 0 2.1-1.2 3.6-2.9 3.6-1.4 0-2.3-1.1-2.3-3.1ZM18 5.8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
    'habit-sun': 'M3 18h18M7 17a5 5 0 0 1 10 0M12 6v2M5.5 9.5 7 11m11.5-1.5L17 11M5 21h14',
    'habit-moon': 'M20 14.5C16.5 23 4 22.3 3.7 12.8 3.6 8.3 6.4 4.7 10.8 3.6 8.7 6.8 9.1 10.2 11.6 12.8 13.8 15 16.9 15.9 20 14.5Z',
    'habit-cup': 'M4 8h13v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Zm13 1h2a2 2 0 0 1 0 4h-2M3 21h16M8 3v2m5-2v2',
    'habit-leaf': 'M4 20c4-5 7-7 12-10M6.5 16c-2-5.5 1.3-9.2 6.6-9.7L21 5c-.2 6.1-2.7 11.6-8.5 12.5-2.1.3-4-.2-6-1.5Z',
  };
  const cache = new Map();
  function render(name) {
    if (cache.has(name)) return cache.get(name);
    const nodes = Object.hasOwn(appIconPaths, name) ? [['path', { d: appIconPaths[name] }]] : window.letsTodoIconNodes[name];
    if (!nodes) throw new Error(`Unknown icon: ${name}`);
    const paths = nodes.map(([tag, attributes]) => `<${tag} ${Object.entries(attributes).map(([key, value]) => `${key}="${escape(value)}"`).join(' ')}></${tag}>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="icon icon--${escape(name)}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
    cache.set(name, svg);
    return svg;
  }
  window.letsTodoIcons = Object.freeze({ render });
  document.querySelectorAll('[data-icon]').forEach(element => {
    element.innerHTML = render(element.dataset.icon);
    element.setAttribute('aria-hidden', 'true');
  });
})();
