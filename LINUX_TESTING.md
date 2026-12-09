# Lets Todo — Linux Preview

Тестовая сборка для Linux x64 (Intel/AMD), версия 0.1.8-linux.1.
Собрана для проверки в Sway. Совместимость с конкретной системой ещё нужно проверить.
У приложения отдельный профиль Linux Preview. Автообновления в этой сборке отключены.

## Запуск

Распакуйте архив в отдельную папку, откройте в ней терминал и выполните:

```bash
chmod +x Lets-Todo-0.1.8-linux.1-x86_64.AppImage
./Lets-Todo-0.1.8-linux.1-x86_64.AppImage --ozone-platform=wayland
```

Если окно не открывается или отображается неправильно, полностью закройте приложение
и попробуйте XWayland (он должен быть установлен и включён):

```bash
./Lets-Todo-0.1.8-linux.1-x86_64.AppImage --ozone-platform=x11
```

Если AppImage сообщает об отсутствии FUSE, добавьте `--appimage-extract-and-run`:

```bash
./Lets-Todo-0.1.8-linux.1-x86_64.AppImage --appimage-extract-and-run --ozone-platform=wayland
```

Для записи ошибки запуска:

```bash
./Lets-Todo-0.1.8-linux.1-x86_64.AppImage --ozone-platform=wayland --enable-logging=stderr 2>&1 | tee lets-todo-test.log
```

## Что проверить

- Открывается ли окно, читаем ли текст, корректен ли масштаб.
- Создание задачи, описание, теги и подзадачи; выполнение и отмена действия.
- Сохранение задач после полного закрытия и повторного запуска.
- Привычки, таймеры, состояния и календарь.
- Раскладки клавиатуры, ввод русского и английского текста.
- Тайлинг, полноэкранный режим, несколько мониторов и перенос окна между ними.
- Уведомления, если в системе запущен сервер уведомлений.

Глобальное сочетание Ctrl+Alt+Space, позиционирование окна быстрого ввода и трей
пока экспериментальные. Для первого теста оставьте сворачивание в трей выключенным.

При проблеме пришлите дистрибутив и его версию, версию Sway (`sway --version`),
процессор (`uname -m`), режим запуска (Wayland/XWayland), шаги воспроизведения,
скриншот и лог запуска. Проверьте лог перед отправкой: он может содержать локальные пути.

## English

Experimental Linux x64 build for Intel/AMD, version 0.1.8-linux.1.
Extract the archive, make the AppImage executable, then run it with
`--ozone-platform=wayland`. If necessary, close the app fully and retry with
`--ozone-platform=x11` (requires XWayland). If FUSE is unavailable, add
`--appimage-extract-and-run`.

Please check task creation, keyboard input, persistence after restarting, habits,
timers, states, scaling, and tiling. Keep minimize-to-tray disabled initially.
Global shortcuts, quick-entry window placement, and tray behavior are experimental.
This preview uses a separate app profile and has no automatic updates.
For bug reports, include your distribution, Sway version, CPU architecture,
Wayland/XWayland mode, reproduction steps, and the startup log.
