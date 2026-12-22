# Lets Todo

**English** · [Русский](README.ru.md)

**Lets Todo** is a minimalist task manager, habit tracker and time tracker for Windows and Android, all in one list. Capture small tasks in a single line without extra clicks. Your data stays on your devices, with no account or cloud service required.

[![Downloads](https://img.shields.io/github/downloads/Leonid-ux/lets-todo/total?style=flat-square&color=blue&label=Downloads)](https://github.com/Leonid-ux/lets-todo/releases)
[![Version](https://img.shields.io/github/v/release/Leonid-ux/lets-todo?style=flat-square&color=green&label=Version)](https://github.com/Leonid-ux/lets-todo/releases/latest)
[![Stars](https://img.shields.io/github/stars/Leonid-ux/lets-todo?style=flat-square&color=orange&label=Stars)](https://github.com/Leonid-ux/lets-todo/stargazers)

**One line. One task. No extra clicks.**

[![Download Windows](https://img.shields.io/badge/Download-Windows-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/Leonid-ux/lets-todo/releases/latest)
[![Download Android](https://img.shields.io/badge/Download-Android-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/Leonid-ux/lets-todo/releases/latest)

[What's new](CHANGELOG.eng.md) · [Russian changelog](CHANGELOG.ru.md) · [Report an issue](https://github.com/Leonid-ux/lets-todo/issues)

## Interface

**Windows — desktop workspace.** Tasks and habits in one list, with a calendar and day groups.

![Lets Todo home screen on Windows](docs/screenshots/windows-home.png)

**Task details.** Edit the date, time, priority, tags and subtasks in the right pane without leaving the list.

![Lets Todo task details on Windows](docs/screenshots/windows-task.png)

**Android — compact layout and timer.** Quick task entry, habit progress, statistics and session schedules.

<p align="center">
  <img src="docs/screenshots/android-home.png" alt="Lets Todo compact Android home screen" width="310">
  <img src="docs/screenshots/android-timer.png" alt="Lets Todo Android timer details" width="310">
</p>

*Screenshots use sample data and the English interface. Android is shown in a preview of the shared responsive layout.*

## Platforms and compatibility

[![Windows](https://img.shields.io/badge/Platform-Windows-0078D4?style=flat-square&logo=windows11&logoColor=white)](https://github.com/Leonid-ux/lets-todo/releases/latest)
[![Android](https://img.shields.io/badge/Android-7.0%2B-3DDC84?style=flat-square&logo=android&logoColor=white)](https://github.com/Leonid-ux/lets-todo/releases/latest)

The adaptive Windows workspace has navigation and a calendar on the left, a daily list in the center, and entry details on the right. Narrow windows switch to the compact Android-style layout. The interface is available in English and Russian.

## Technology

[![Electron](https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?style=flat-square&logo=capacitor&logoColor=white)](https://capacitorjs.com/)
[![Node.js](https://img.shields.io/badge/Node.js-CommonJS-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](https://developer.mozilla.org/docs/Web/JavaScript)
[![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)](https://developer.mozilla.org/docs/Web/HTML)
[![CSS3](https://img.shields.io/badge/CSS3-663399?style=flat-square&logo=css&logoColor=white)](https://developer.mozilla.org/docs/Web/CSS)

## Features

- **Tasks** — tasks and subtasks with dates, times, reminders, priorities, tags and recurrence, alongside habits in one list.
- **Smart input** — automatically recognizes dates, times, recurrence, priorities and tags from natural language, such as “Meeting tomorrow at 3 pm #work”. Each recognition type can be switched off independently; manual controls are always available.
- **Habits** — track daily habits, completion counts and progress history.
- **Timers** — start and stop time tracking, view schedules, session history and charts. Edit the start and end times directly from the schedule or session list.
- **Events** — record one-off or recurring events, daily, weekly, monthly or yearly (such as birthdays). Undated events support flexible activity marks.
- **States** — custom scales with 2–5 named, colored levels. One editable mark per day, with calendar and distribution views; history is preserved when a scale changes.
- **Private entries** — hidden tasks and habits stay on your device; access can be protected with a PIN.
- **Statistics, archive and tags** — activity calendar, completed entry history, and tag management with related tasks.
- **Local sync** — connect up to five Windows and Android devices in a group without requiring an external server.
- **Backups** — open Sync → Data to export tasks, habits, timers, history, tags and profile as JSON. Recovery adds missing entries without replacing existing ones. Unpair devices and save current data before restoring. Backup files containing private entries are not encrypted.
- **Notifications and Android widgets** — reminders, tasks and habits on your home screen, system themes and adjustable widget opacity.
- **Updates** — check and install new versions through GitHub Releases.

## Scheduling

For habit and event schedules, choose a day of the month or a month and day for annual recurrence. If a date does not exist in a month, the last day is used: January 31 → February 28 → March 31; February 29 → February 28 in a non-leap year. The original day is retained, and past activity and schedule history are preserved. Use updated builds on all paired devices for consistent scheduling calculations.

## Download

Full release history: [English](CHANGELOG.eng.md) · [Русский](CHANGELOG.ru.md). Both files are kept in the repository and attached to releases.

**[Download the latest Windows release](https://github.com/Leonid-ux/lets-todo/releases/latest)** — installer: `Lets-Todo-Setup-<version>.exe`.

**[Download the Android APK](https://github.com/Leonid-ux/lets-todo/releases/latest)** — file: `Lets-Todo-<version>-android.apk`, Android 7.0 or later. Install the first APK manually; the app can then check GitHub for updates, download the APK and open Android's installation confirmation. Switching from a debug build requires reinstalling: confirm shared data is up to date first; private entries, PINs and app settings are not transferred through sync.

Both platforms check for updates through GitHub Releases.

## Device sync

A group can contain up to five Windows or Android devices in any combination. The device that creates the group receives changes from other devices and distributes them during the next exchange.

1. Connect the devices to the same local network and open Lets Todo.
2. On the main device, open Sync in the profile menu and show the QR code and pairing code.
3. On the other device, select the option to join a group using a code. Android users can also scan the QR code; camera permission is requested when scanning.
4. Check the verification code and confirm the connection on both devices.

While the app is open, devices check for changes every five seconds. If the main device is offline, records remain local and sync when the connection is restored. Tasks, tags, habits, events, timers, history and profile are shared. Private entries, PINs and app settings remain on each device.

Sync validates local records before exchanging data and stops when corrupted data is detected to prevent false deletions. Failed writes are rolled back where possible.

Pairing information persists across app restarts. If discovery cannot find the main device, enter its IP address below the pairing code. If hosting on Windows, allow Lets Todo incoming connections on private networks: TCP 45455 (or the port shown with the code) and UDP 45454 for discovery.

## Android widgets and notifications

Open Settings → App → Widgets to add two home screen widgets. They are also available in Android's standard widget picker:

- **Lets Todo — tasks:** today's tasks, overdue tasks and undated tasks. Completed tasks for today stay at the bottom. Tap a task to open its details, the plus button to create a task, or the checkbox to complete it.
- **Lets Todo — habits:** habit counters, progress marks and timer habits with elapsed time and start/stop controls. Starting or stopping a timer opens the app.

Both widgets are resizable, follow the system light or dark theme, and support individual background opacity settings (availability depends on your launcher). Settings → Notifications lets you test notifications and configure exact reminders.

Widget and notification actions are stored on the phone and applied when the app opens, taking recurrence into account. Windows sync runs while the Android app is open.

Supported notification types:

- timed reminders with actions to complete, snooze for 15 minutes or open a task; reminder sound can be disabled separately;
- silent notifications about task changes from other devices; the initial exchange does not create notifications for existing tasks;
- a persistent overdue task summary with an updated count;
- an in-progress task card that briefly shows the result when completed;
- a daily summary at a configurable time (disabled by default, set to 21:00).

Each type can be enabled or disabled in settings. To put a task in progress, open its details and select Start task. Android requires notification permission; without exact reminder permission, alarms may be delayed. Private entries are excluded from widgets and system summaries.

Haptic feedback provides subtle system effects for navigation, task creation and completion, deletion, undo and input errors. It can be tested in settings. The app does not vibrate while typing or syncing in the background, and respects the Android touch feedback setting.

## For developers

[Local development, testing and Windows/Android builds (Russian)](DEVELOPMENT.md).

## Support the project

Lets Todo is an independent project developed in my spare time. If you find the app useful, you can support its continued development.

Star the [GitHub repository](https://github.com/Leonid-ux/lets-todo) or share it with friends.

[![DonationAlerts](https://img.shields.io/badge/Support-DonationAlerts-FF7F00?style=flat-square)](https://www.donationalerts.com/r/leonid_ux)

You can also use this QR code:

<a href="https://www.donationalerts.com/r/leonid_ux">
  <img src="https://files.donationalerts.com/uploads/qr/11750644/qr_d3265ffca371884a4c0e9167371b7393.png" alt="DonationAlerts QR code" width="160">
</a>

## Author

**Leonid Tsvetkov / Lets Design**

[VK](https://vk.ru/leonidts) · [Instagram](https://www.instagram.com/leonid_ux/) · [X (Twitter)](https://x.com/leonid_ux) · [Telegram](https://t.me/Leonid_ts) · [Website](https://leonidts.tilda.ws/)

**Email:** [leonidts@vk.com](mailto:leonidts@vk.com)

---

*Lets Todo is an independent project for personal task and habit management.*
