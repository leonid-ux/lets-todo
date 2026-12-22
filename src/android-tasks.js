(() => {
  const native = window.letsTodo?.companion;
  if (!native) return;
  let pendingPublish, again = false, timer;
  async function publishSnapshot() {
    try {
      const { actions = [], habitActions = [] } = await native.pending();
      const ids = window.letsTodoTaskBridge.applyWidgetActions(actions);
      const habitIds = window.letsTodoHabitWidget.apply(habitActions);
      await native.publish({ tasks: window.letsTodoTaskBridge.snapshot(), habits: window.letsTodoHabitWidget.snapshot() });
      if (ids.length || habitIds.length) await native.acknowledge({ ids, habitIds });
    } catch (error) { console.error('Android task integration:', error.message); }
  }
  function publish() {
    if (pendingPublish) {
      again = true;
      return pendingPublish;
    }
    pendingPublish = publishSnapshot().finally(() => {
      pendingPublish = null;
      if (again) { again = false; schedule(); }
    });
    return pendingPublish;
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(publish, 150); }
  async function resume() {
    await publish();
    const { action, taskId } = await native.launchAction();
    if (action === 'add') { window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'tasks' })); window.letsTodoTaskBridge.add(); }
    if (action === 'tasks' || action === 'task') { window.dispatchEvent(new CustomEvent('lets-todo:navigate', { detail: 'tasks' })); if (action === 'task') window.letsTodoTaskBridge.open(taskId); }
    if (action === 'habits' || action === 'habit') window.letsTodoHabitWidget.open(action === 'habit' ? taskId : null);
    if (action === 'timer-start' || action === 'timer-stop') window.letsTodoHabitWidget.toggleTimer(taskId, action === 'timer-start');
  }
  window.addEventListener('lets-todo:data-changed', schedule);
  window.addEventListener('lets-todo:sync-finished', schedule);
  window.letsTodoTaskBridge.refresh = publish;
  native.addListener('resume', () => resume().catch(console.error));
  native.addListener('tasksChanged', publish);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume().catch(console.error); });
  resume().catch(console.error);
})();
