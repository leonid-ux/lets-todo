(() => {
  const t = window.letsTodoUi.t, $ = id => document.getElementById(id);
  const backup = window.letsTodoBackup, exportButton = $('backup-export'), importButton = $('backup-import'), fileInput = $('backup-file-input'), status = $('backup-status');
  const exportJson = window.letsTodo?.exportJson;
  if (!backup || !exportJson) { exportButton.hidden = true; importButton.hidden = true; return; }
  const number = new Intl.NumberFormat(document.documentElement.lang);
  const formatCounts = counts => t`Задачи: ${number.format(counts.tasks)}. Привычки и таймеры: ${number.format(counts.habits)}. Теги: ${number.format(counts.tags)}. История: ${number.format(counts.history)}.`;
  const setBusy = busy => { exportButton.disabled = busy; importButton.disabled = busy; };
  const errorText = error => {
    if (error?.message === 'backup-changed') return t('Данные изменились во время сохранения. Повторите восстановление.');
    if (error?.message === 'backup-rollback-failed') return t('Не удалось вернуть исходные данные. Используйте сохранённый файл перед восстановлением.');
    return error?.message ? t(error.message) : t('Не удалось выполнить операцию.');
  };
  const authorize = async () => {
    const result = await window.letsTodoPrivateEntries?.authorizeBackup?.();
    if (!result) status.textContent = t('Доступ к резервным копиям не подтверждён.');
    return Boolean(result);
  };
  const ensureUnpaired = async () => {
    const api = window.letsTodo?.sync;
    if (!api) return;
    const state = await api.getState();
    if (!state || !Array.isArray(state.devices) || (state.client ?? Boolean(api.isClient)) || state.pairing || state.offer || state.devices.length || state.pending?.length) throw new Error(t('Перед восстановлением отключите синхронизацию на этом устройстве.'));
  };
  exportButton.addEventListener('click', () => {
    window.letsTodoConfirmDestructiveAction({ title: t('Создать резервную копию?'), description: t('Файл содержит личные записи и не зашифрован. Храните его в безопасном месте.'), confirmLabel: t('Сохранить копию'), returnFocus: exportButton,
      async onConfirm() {
        setBusy(true); status.textContent = '';
        try {
          if (!await authorize()) return;
          const raw = backup.capture(localStorage);
          let data, kind = 'backup';
          try { data = backup.makeBackup(raw); }
          catch (_) { data = backup.makeRecovery(raw); kind = 'recovery'; }
          const result = await exportJson({ kind, data });
          status.textContent = result.saved ? t(kind === 'backup' ? 'Резервная копия сохранена.' : 'Сохранена диагностическая копия повреждённых данных.') : '';
        } catch (error) { status.textContent = errorText(error); }
        finally { setBusy(false); }
      },
    });
  });
  importButton.addEventListener('click', () => { status.textContent = ''; fileInput.value = ''; fileInput.click(); });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]; fileInput.value = '';
    if (!file) return;
    setBusy(true);
    try {
      let data;
      try { if (file.size > backup.maxBytes) throw new Error(); data = backup.parseFile(await file.text()); }
      catch (_) { status.textContent = t('Файл повреждён или формат резервной копии не поддерживается.'); return; }
      await ensureUnpaired();
      if (!await authorize()) return;
      const original = backup.capture(localStorage), plan = backup.prepare(original, data);
      const preview = `${formatCounts(backup.summary(data.collections))} ${t`Будет добавлено: ${number.format(plan.added)}. Уже существующих записей: ${number.format(plan.preserved)}.`} ${plan.damaged.length || plan.resetMeta || plan.pending ? t('Обнаружены повреждённые или незавершённые данные. Будет предпринято восстановление.') + ' ' : ''}${t('Существующие исправные записи не заменяются. Перед восстановлением сохраните копию текущих данных. Активные сессии из файла будут завершены на момент создания копии.')}`;
      window.letsTodoConfirmDestructiveAction({ title: t('Восстановить резервную копию?'), description: preview, confirmLabel: t('Восстановить'), returnFocus: importButton,
        async onConfirm() {
          setBusy(true); status.textContent = '';
          try {
            await ensureUnpaired();
            // Save raw strings (even malformed JSON) out of localStorage before any writes.
            const recovery = await exportJson({ kind: 'recovery', data: backup.makeRecovery(original) });
            if (!recovery.saved) { status.textContent = t('Восстановление отменено: текущая копия не сохранена.'); return; }
            const commit = () => backup.apply(localStorage, original, plan);
            let changes;
            if (window.letsTodoRestoreBackup) changes = await window.letsTodoRestoreBackup(commit);
            else { await ensureUnpaired(); changes = commit(); }
            window.dispatchEvent(new CustomEvent('lets-todo:entries-cleared'));
            for (const [key, newValue] of changes) window.dispatchEvent(Object.assign(new StorageEvent('storage', { key, newValue }), { fromDeviceSync: true }));
            window.dispatchEvent(new CustomEvent('lets-todo:data-changed'));
            status.textContent = t`Восстановление завершено. Добавлено записей: ${number.format(plan.added)}.`;
          } catch (error) { status.textContent = errorText(error); }
          finally { setBusy(false); importButton.focus({ preventScroll: true }); }
        },
      });
    } catch (error) { status.textContent = errorText(error); }
    finally { setBusy(false); }
  });
})();
