# Разработка Lets Todo

## Разработка

Для локального запуска необходимы Node.js и npm.

```bash
git clone https://github.com/Leonid-ux/lets-todo.git
cd lets-todo
npm ci
npm start
```

Проверки перед сборкой:

```bash
npm test
npm run test:ui-smoke
```

Для подготовки релиза см. [RELEASE.md](RELEASE.md).

## Сборка Android

Для сборки нужны JDK 21, Android SDK Platform 36 и Build-Tools 36.0.0. Проект Android находится в `android/`.

После изменения интерфейса обновите Android-проект и соберите тестовый APK:

```powershell
npx cap sync android
cd android
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

APK появится в `android/app/build/outputs/apk/debug/app-debug.apk`. В Android Studio используйте Gradle JDK 21.

## Запуск в режиме разработки

`npm start` открывает рабочий профиль установленной версии. Обе версии читают и сохраняют данные в этом профиле, поэтому перед переключением полностью закройте запущенную версию, в том числе через меню в трее, если она там свёрнута.

Для запуска с отдельным профилем разработки используйте `npm start -- --isolated-profile`. Так можно открыть списки, созданные в режиме разработки до перехода на общий профиль.

## Скриншоты для README

Для обновления демонстрационных скриншотов на английском с отдельным профилем запустите `node scripts/readme-screenshots.cjs` из корня проекта.

Подготовка публикации: [RELEASE.md](RELEASE.md). Протокол обмена: [DEVICE_SYNC_PROTOCOL.md](DEVICE_SYNC_PROTOCOL.md).

## Тестирование синхронизации

Задача `:app:testDebugUnitTest` проверяет обмен Android с Windows в обеих ролях. Проверки Windows-группы запускаются командой `node --test scripts/sync-group.test.cjs`. Обе используют временные профили.
