# Публикация Lets Todo

В `build/<версия>/` хранятся только готовые файлы выпуска. Не создавайте в `build` клоны проекта, тестовые сборки и скриншоты. Если нужна отдельная рабочая копия для проверки, используйте временную папку вне проекта. Автотесты сохраняют скриншоты в `test-artifacts/`. Обе папки исключены из Git.

## 1. Подготовьте версию

- Обновите версию в `package.json` и `package-lock.json`. Тег должен совпадать: например, `v0.5.1` для `0.5.1`.
- Добавьте раздел новой версии в начале `CHANGELOG.ru.md` и `CHANGELOG.eng.md`, не удаляя историю. В `RELEASE_NOTES.md` оставьте только короткое описание текущего выпуска: оно попадёт на GitHub и в окно обновления.
- Не переиспользуйте опубликованный номер для новой сборки.

## 2. Соберите Windows

Перед сборкой запустите `npm test` и `npm run test:ui-smoke`. GitHub Actions блокирует выпуск при ошибке базовых тестов.

GitHub Actions по тегу создаёт черновик с Windows-установщиком, файлами автообновления и двумя чейнджлогами из корня проекта. Для локальной сборки без публикации:

```powershell
$env:UPDATE_REPOSITORY = 'Leonid-ux/lets-todo'
npm run release:win
```

Команда `npm run dist:win` использует тот же сценарий. Он собирает Windows во временной папке, а в `build/<версия>/` переносит только:

- `Lets-Todo-Setup-<версия>.exe`
- `Lets-Todo-Setup-<версия>.exe.blockmap`
- `latest.yml`

## 3. Соберите Android

С JDK 21 и установленным Android SDK выполните `npx cap sync android`, затем из `android/` запустите `gradlew.bat :app:testDebugUnitTest :app:assembleRelease`.

Задайте `ANDROID_KEYSTORE_PATH` (абсолютный путь к постоянному keystore), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (обычно `lets-todo`) и `ANDROID_KEY_PASSWORD`. Проверяйте релизную подпись через `apksigner verify` и используйте тот же ключ, что в прошлых выпусках. Храните резервную копию ключа и пароля вне репозитория. Не добавляйте `.release-secrets/` в релиз.

Версия Android берётся из `package.json`, а `versionCode` считается как `major * 1000000 + minor * 1000 + patch + 1`. Скопируйте проверенный APK из `android/app/build/outputs/apk/release/` в `build/<версия>/Lets-Todo-<версия>-android.apk`. Из корня проекта выполните `node scripts/android-update-manifest.cjs`. Итоговые файлы Android в той же папке:

- `Lets-Todo-<версия>-android.apk`
- `Lets-Todo-<версия>-android.apk.sha256`
- `android-update.json`

## 4. Опубликуйте общий релиз

Добавьте три файла Android в тот же черновик. При ручном выпуске добавьте также три файла Windows из `build/<версия>/` и два чейнджлога из корня проекта. Проверьте версии, файлы автообновления и подпись APK. Только после этого публикуйте: черновик недоступен автообновлению.

После проверки публичного релиза локальную папку `build/<версия>/` можно удалить: установщики доступны на GitHub, история изменений хранится в репозитории. Не удаляйте ключ подписи Android.
