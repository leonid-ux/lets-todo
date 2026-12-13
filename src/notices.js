(() => {
  const dismissals = new WeakMap();
  let gesture;
  let suppressClick = false;

  function clearGesture() {
    if (!gesture) return;
    gesture.notice.classList.remove('is-swiping');
    gesture.notice.style.removeProperty('--notice-offset');
    gesture.notice.style.removeProperty('--notice-opacity');
    gesture = null;
  }

  window.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    clearGesture();
    suppressClick = false;
    const notice = event.target.closest('.swipe-notice');
    if (!notice || notice.hidden) return;
    gesture = { notice, pointer: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
    if (!event.target.closest('button, a')) event.preventDefault();
  }, true);

  window.addEventListener('pointermove', event => {
    if (gesture?.pointer !== event.pointerId) return;
    const { notice, x, y } = gesture;
    if (notice.hidden || (event.pointerType === 'mouse' && !event.buttons)) return clearGesture();
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    if (!gesture.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.25) return clearGesture();
      gesture.dragging = true;
      notice.classList.add('is-swiping');
      suppressClick = true;
    }
    if (event.cancelable) event.preventDefault();
    notice.style.setProperty('--notice-offset', `${dx}px`);
    notice.style.setProperty('--notice-opacity', Math.max(.25, 1 - Math.abs(dx) / Math.max(1, notice.offsetWidth)));
  }, true);

  window.addEventListener('pointerup', event => {
    if (gesture?.pointer !== event.pointerId) return;
    const { notice, x, y, dragging } = gesture;
    const distance = Math.abs(event.clientX - x);
    const threshold = Math.max(36, Math.min(96, notice.offsetWidth * .36));
    clearGesture();
    if (dragging && !notice.hidden && distance >= threshold && distance >= Math.abs(event.clientY - y) * 1.25) dismissals.get(notice)();
  }, true);

  window.addEventListener('pointercancel', event => {
    if (gesture?.pointer === event.pointerId) clearGesture();
  }, true);
  window.addEventListener('blur', clearGesture);
  window.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  window.letsTodoNotices = {
    enableSwipe(notice, dismiss) {
      dismissals.set(notice, dismiss);
      notice.classList.add('swipe-notice');
    },
  };
})();
