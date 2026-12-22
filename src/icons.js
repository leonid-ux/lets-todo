(() => {
  // Static HTML: <span data-icon="clock"></span>.
  // Dynamic templates: window.letsTodoIcons.render('clock'). SVGs inherit text color.
  const escape = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  // Official Lucide nodes are bundled locally for offline desktop and Android use.
  const cache = new Map();
  function render(name) {
    if (cache.has(name)) return cache.get(name);
    const nodes = window.letsTodoIconNodes[name];
    if (!nodes) throw new Error(`Unknown icon: ${name}`);
    const paths = nodes.map(([tag, attributes]) => `<${tag} ${Object.entries(attributes).map(([key, value]) => `${key}="${escape(value)}"`).join(' ')}></${tag}>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="icon icon--${escape(name)}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
    cache.set(name, svg);
    return svg;
  }
  window.letsTodoIcons = Object.freeze({ render });
  document.querySelectorAll('[data-icon]').forEach(element => {
    // One invalid static icon must not interrupt subsequent controls.
    if (!window.letsTodoIconNodes[element.dataset.icon]) {
      console.warn('Unknown static icon:', element.dataset.icon);
      return;
    }
    element.innerHTML = render(element.dataset.icon);
    element.setAttribute('aria-hidden', 'true');
  });
})();
