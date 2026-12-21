(() => {
  const root = document.documentElement;
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const themeKey = 'lets-todo.ui.theme';
  const languageKey = 'lets-todo.ui.language';
  const themes = ['system', 'dark', 'light'];
  const languages = ['ru', 'en'];
  const read = (key, values, fallback) => {
    try {
      const value = localStorage.getItem(key);
      return values.includes(value) ? value : fallback;
    } catch { return fallback; }
  };
  let theme = read(themeKey, themes, 'dark');
  const language = read(languageKey, languages, 'ru');
  const locale = language === 'en' ? 'en-GB' : 'ru-RU';
  root.lang = language;

  function calendarFormat(options) {
    const format = new Intl.DateTimeFormat(locale, options);
    return { format: date => format.formatToParts(date).map(({ type, value }) =>
      type === 'weekday' || type === 'month' ? value.charAt(0).toLocaleUpperCase(locale) + value.slice(1) : value
    ).join('') };
  }

  let messages = {};
  const normalize = value => value.trim().replace(/\s+/gu, ' ');
  function lookup(value) {
    if (language === 'ru') return value;
    const key = normalize(value);
    if (!Object.hasOwn(messages, key)) return value;
    return value.replace(/\S[\s\S]*\S|\S/u, () => messages[key]);
  }
  const templateKey = strings => strings.map((part, index) => index ? `{${index - 1}}${part}` : part).join('');
  const interpolate = (strings, values) => strings.reduce((text, part, index) => index ? text + String(values[index - 1]) + part : part, '');
  const fill = (text, values) => text.replace(/\{(\d+)\}/gu, (token, index) => index < values.length ? String(values[index]) : token);
  const t = (value, ...args) => {
    if (typeof value === 'string') return lookup(value);
    return language === 'ru' ? interpolate(value, args) : fill(lookup(templateKey(value)), args);
  };
  t.markup = value => language === 'ru' ? value : value
    .replace(/\b(aria-label|aria-description|placeholder|data-placeholder|title|alt|data-label)=(["'])(.*?)\2/gsu,
      (match, attr, quote, text) => `${attr}=${quote}${lookup(text)}${quote}`)
    .replace(/(^|>)([^<>]*[А-Яа-яЁё][^<>]*)(?=<|$)/gu, (match, start, text) => start + lookup(text));
  const compiledMarkup = new WeakMap();
  t.html = (strings, ...values) => {
    if (language === 'ru') return interpolate(strings, values);
    if (!compiledMarkup.has(strings)) compiledMarkup.set(strings, t.markup(templateKey(strings)));
    return fill(compiledMarkup.get(strings), values);
  };
  function localizePage() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    const attributes = ['aria-label', 'aria-description', 'placeholder', 'data-placeholder', 'title', 'alt', 'data-label'];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.parentElement.closest('script, style, [lang]:not(html)')) {
          if (node.parentElement.matches('option:not([value])')) node.parentElement.value = node.parentElement.value;
          node.data = lookup(node.data);
        }
      } else {
        for (const attr of attributes) if (node.hasAttribute(attr)) node.setAttribute(attr, lookup(node.getAttribute(attr)));
      }
    }
  }
  function applyTheme() {
    root.dataset.theme = theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme;
    window.dispatchEvent(new CustomEvent('lets-todo:theme-changed', { detail: root.dataset.theme }));
  }
  applyTheme();
  systemTheme.addEventListener('change', () => { if (theme === 'system') applyTheme(); });
  function selectPreference(id, value) {
    const field = document.getElementById(id);
    if (!field) return;
    field.value = value;
    document.getElementById(id + "-value").textContent = field.selectedOptions[0]?.textContent || "";
  }
  function openPreference(id) {
    const trigger = document.getElementById(id + "-trigger");
    const field = document.getElementById(id);
    trigger.addEventListener("click", () => window.letsTodoTaskProperties.picker.openChoices(field, trigger, { alignToValue: true }));
  }
  window.addEventListener('storage', event => {
    if (event.key !== themeKey) return;
    theme = read(themeKey, themes, 'dark');
    applyTheme();
    selectPreference('app-theme', theme);
  });

  window.letsTodoUi = {
    language,
    locale,
    calendarFormat,
    t,
    setMessages(entries) {
      if (language === 'en') { messages = entries; localizePage(); }
    },
    bindSettings() {
      selectPreference('app-theme', theme);
      selectPreference('app-language', language);
      openPreference('app-theme');
      openPreference('app-language');
      document.getElementById('app-theme').addEventListener('change', event => {
        const { value } = event.target;
        if (!themes.includes(value)) return;
        theme = value;
        selectPreference('app-theme', theme);
        localStorage.setItem(themeKey, theme);
        applyTheme();
      });
      document.getElementById('app-language').addEventListener('change', event => {
        const { value } = event.target;
        if (!languages.includes(value) || value === language) return;
        window.dispatchEvent(new Event('lets-todo:language-changing'));
        localStorage.setItem(languageKey, value);
        sessionStorage.setItem('lets-todo.ui.restore-settings', '1');
        location.reload();
      });
    },
  };
})();
