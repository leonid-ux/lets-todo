(() => {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const effects = new Map();
  let frame = null;

  function removeTarget(attachment) {
    attachment.layer.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
    attachment.layer.remove();
    attachment.target.classList.remove('completion-strike-text');
    if (!attachment.host.querySelector('.completion-effect-layer')) attachment.host.classList.remove('completion-effect-host');
  }
  function cancel(key) {
    const effect = effects.get(key);
    if (!effect) return;
    clearTimeout(effect.timeout);
    effect.targets.forEach(removeTarget);
    effects.delete(key);
  }
  function refresh() {
    if (!effects.size || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      for (const effect of effects.values()) {
        const targets = effect.find().filter(target => target.getClientRects().length);
        for (const [target, attachment] of effect.targets) {
          if (!targets.includes(target) || !attachment.layer.isConnected || Math.abs(target.getBoundingClientRect().width - attachment.width) > .5) {
            removeTarget(attachment); effect.targets.delete(target);
          }
        }
        for (const target of targets) if (!effect.targets.has(target)) attach(effect, target);
      }
    });
  }
  function start(key, type, duration, find, color) {
    cancel(key);
    if (motion.matches) return;
    const effect = { key, type, duration, find, color, started: performance.now(), targets: new Map() };
    effect.timeout = setTimeout(() => cancel(key), duration);
    effects.set(key, effect);
    refresh();
  }
  function textRects(target) {
    const range = document.createRange();
    if (!target.matches('textarea')) {
      range.selectNodeContents(target);
      return [...range.getClientRects()];
    }
    // Measure wrapped editable titles without changing their text or selection.
    const style = getComputedStyle(target);
    const mirror = document.createElement('span');
    Object.assign(mirror.style, {
      position: 'fixed', left: '-100000px', top: '0', visibility: 'hidden', pointerEvents: 'none',
      width: `${target.clientWidth}px`, font: style.font, letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', display: 'block',
    });
    mirror.textContent = target.value;
    document.body.append(mirror);
    range.selectNodeContents(mirror);
    const origin = mirror.getBoundingClientRect(), box = target.getBoundingClientRect();
    const rects = [...range.getClientRects()].map(rect => ({ left: box.left + rect.left - origin.left, top: box.top + rect.top - origin.top, width: rect.width, height: rect.height }));
    mirror.remove();
    return rects;
  }
  function attach(effect, target) {
    const elapsed = performance.now() - effect.started;
    if (elapsed >= effect.duration) return;
    const host = target.matches('textarea') ? target.parentElement : target;
    const layer = document.createElement('span');
    layer.className = `completion-effect-layer ${effect.type === 'task' ? 'completion-strike-layer' : 'habit-goal-effect'}`;
    layer.setAttribute('aria-hidden', 'true');
    const animations = [];
    if (effect.type === 'task') {
      const bounds = target.getBoundingClientRect(), origin = host.getBoundingClientRect();
      const lines = [];
      for (const rect of textRects(target)) {
        if (rect.width < 1 || rect.height < 1) continue;
        const left = Math.max(bounds.left, rect.left), right = Math.min(bounds.right, rect.left + rect.width);
        if (right <= left) continue;
        const center = rect.top + rect.height * .52;
        let line = lines.find(item => Math.abs(item.top - center) < 3);
        if (line) { line.left = Math.min(line.left, left); line.right = Math.max(line.right, right); }
        else lines.push({ left, right, top: center });
      }
      lines.sort((left, right) => left.top - right.top);
      target.classList.add('completion-strike-text');
      for (const [index, rect] of lines.entries()) {
        const line = document.createElement('span');
        line.className = 'completion-strike-line';
        Object.assign(line.style, { left: `${rect.left - origin.left}px`, top: `${rect.top - origin.top}px`, width: `${rect.right - rect.left}px`, background: getComputedStyle(target).color });
        layer.append(line);
        const animation = line.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
          duration: effect.duration / Math.max(1, lines.length), delay: index * effect.duration / Math.max(1, lines.length), easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both',
        });
        animations.push(animation);
      }
    } else {
      layer.style.color = effect.color;
      const ring = document.createElement('span'); ring.className = 'habit-goal-ring'; layer.append(ring);
      animations.push(ring.animate([
        { opacity: 0, transform: 'scale(.99)' },
        { opacity: .8, transform: 'scale(1.005)', offset: .2 },
        { opacity: 0, transform: 'scale(1.035)' },
      ], { duration: effect.duration, easing: 'ease-out', fill: 'both' }));
      for (const [x, y, dx, dy] of [[15, 0, -8, -10], [85, 0, 8, -10], [100, 35, 12, -4], [100, 80, 10, 8], [75, 100, 6, 12], [25, 100, -6, 12], [0, 70, -10, 5], [0, 20, -12, -6]]) {
        const particle = document.createElement('span'); particle.className = 'habit-goal-particle';
        Object.assign(particle.style, { left: `${x}%`, top: `${y}%` }); layer.append(particle);
        animations.push(particle.animate([
          { opacity: 0, transform: 'translate(0, 0) scale(.5)' },
          { opacity: .9, offset: .16 },
          { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.25)` },
        ], { duration: effect.duration, easing: 'ease-out', fill: 'both' }));
      }
    }
    host.classList.add('completion-effect-host'); host.append(layer);
    animations.forEach(animation => { animation.currentTime = elapsed; });
    effect.targets.set(target, { target, host, layer, width: target.getBoundingClientRect().width });
  }
  window.letsTodoCompletionEffects = Object.freeze({
    task: id => start(`task:${id}`, 'task', 360, () => [...document.querySelectorAll(
      `.task.completed[data-id="${CSS.escape(id)}"] .task-title, .running-task[data-id="${CSS.escape(id)}"]:has(.task-check:checked) [data-running-edit="task"], .quick-task-row[data-quick-task-id="${CSS.escape(id)}"]:has(.quick-task-check:checked) .quick-task-title`
    )]),
    cancelTask: id => cancel(`task:${id}`),
    habit: (id, date, color) => start(`habit:${id}:${date}`, 'habit', 620, () => [...document.querySelectorAll(
      `.habit-card[data-entry-id="${CSS.escape(id)}"][data-entry-date="${date}"], .running-habit[data-running-habit="${CSS.escape(id)}"] [data-running-habit-date="${date}"], #habit-detail-page[data-goal-entry="${CSS.escape(id)}"][data-goal-date="${date}"] .habit-detail-completion`
    )], color || 'var(--color-success)'),
    cancelHabit: (id, date) => cancel(`habit:${id}:${date}`),
    refresh,
  });
  motion.addEventListener('change', () => { if (motion.matches) [...effects.keys()].forEach(cancel); });
  window.addEventListener('resize', refresh);
})();
