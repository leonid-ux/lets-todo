# Changelog

The complete release history of Lets Todo, kept independently of installers and build folders.

## Unreleased

## 0.5.4

- **Windows.** Updates download in the background and install silently on exit or restart. Fixed failures when replacing old files; the previous installation is retained until the update succeeds.

## 0.5.3

- **Data protection.** Corrupted tasks, habits, timers and their history are no longer overwritten with empty records. The app offers backup recovery and suspends synchronization and widget updates until recovery.
- **PapyriX.** Manually export a daily plan as Markdown with a preview, excluding private records and descriptions. Experimental local-network transfer creates a new file and verifies its contents without automatically retrying uncertain results. Firmware is never changed. Transfer has not yet been verified on physical reader hardware.
- **Windows.** Android-only components are excluded from the desktop installer.

## 0.5.2

- **Background sync.** Android can exchange tasks and habits while minimized using a dedicated setting; Windows continues syncing in the tray. Private records remain local, and incoming changes merge safely after reconnecting.
- **Device connections.** Faster rediscovery after Wi-Fi/IP changes and QR pairing improvements. A compact header icon indicates sync status and opens the Connections screen.
- **Android widgets and reminders.** Incoming background changes refresh task, habit and timer widgets and recalculate reminders. Queued actions are preserved without completing tasks twice.
- **Interface updates.** Signed OTA updates for compatible Windows and Android versions, with verification, restart activation and rollback. App and interface versions are displayed separately; native changes still use the regular installer.

## 0.5.1

- **Windows desktop.** New adaptive layout: navigation and calendar on the left, day labels and task counts in the center, and record details on the right. Archive and tag details open without leaving their sections; tag details show settings and related tasks. Improved animations, selection states, and scrolling.
- **Android widgets.** Compact, consistent task and habit lists, with completed tasks kept at the bottom, system theme support, and adjustable background opacity. Added timer habit states and controls.
- **Smart input.** Independent settings for date, time, recurrence, priority, and tag recognition. Refined the quick-add design.
- **Data and sync.** Moved the Data tab to Sync. Added backups and recovery of missing records with file validation and preservation of existing data. Damaged records no longer cause false deletions; failed writes are rolled back.
- **Timers and performance.** Edit session start and end times directly from the schedule or session list. Optimized timer calculations and live chart updates, and separated adaptive layout from shared styles.

## 0.5.0

- Tasks, habits, and timers share one list, with inline subtasks and flexible timer schedules.
- Create tasks and habits in one form. Private entries stay on the device.
- Sync up to five devices on a local network through the main device, using a QR code or manual code.
- Updated filters, settings, exports, and data management.

## 0.4.6

- Moved day and period navigation into the task header. Collapse the calendar with a separate button; Today remains available on the current date.
- Improved task title readability and task and habit checkmarks on the main screen. Mark subtasks complete in the list; edit or delete them inside the task details.
- Unified the Windows title bar and spacing across internal screens. The scrollbar no longer shifts tabs, and long settings tab labels use an ellipsis.
- Standardized app settings rows: name and description on the left, control on the right.
- Redesigned Statistics with a shared activity calendar, month navigation, all-time totals, and records for the selected day. Statistics and habits reuse calendar components.
- Improved touch targets and button alignment for habits on Android.

## 0.4.5

- Expand a task draft to full screen and return without losing its title, link, description, tags, or manually selected properties.
- Updated the expand and add button layout and full-screen task form on Desktop and Android.
- Windows remembers the main window size, position, and maximized state between launches.
- Added a Windows setting to launch the app at login.
- Added back and forward navigation using extra mouse buttons. Improved popover dismissal during navigation.

## 0.4.4

- Tag management opens in a dedicated screen. Create, rename, and delete tags from their action menus; each row shows the number of accessible tasks using the tag.
- Renaming a tag updates related tasks and filters. Deleting a tag removes it from tasks while keeping the tasks themselves.
- Improved link entry when creating or editing tasks: URLs stay editable while typing and become compact links after completing the address or pasting it.
- Full URLs, cursor position, undo, and date/time recognition alongside links are preserved.
- Updated tag selection styling and tag management layouts for narrow windows and both light and dark themes.

## 0.4.3

- Updated task date, time, reminder, priority, and recurrence pickers. Change selected values directly from property rows.
- Updated habit goal, time, and schedule controls: daily, selected weekdays, a weekly target, monthly, or yearly.
- Events support a one-off date and daily, weekly, monthly, or yearly recurrence. Undated events keep their flexible activity marks.
- Corrected monthly and yearly recurrence for tasks, habits, and events: when a day is missing, use the last day of the month while retaining the original day.
- Smart entry recognizes yearly recurrence in Russian and English. Updated calendars, icons, and property styling in light and dark themes.

## 0.4.2

- Open the task calendar from the date heading. Day and week navigation is inside the calendar.
- Date, time, reminder, priority, recurrence, and tags are shown as separate rows when creating or editing tasks.
- Updated the details and editors for habits, events, and timers. Add a description when creating an entry and edit it from its details.
- Sync settings show when devices last connected. Pair up to four Android devices with one PC. Unpairing from a connected Android device also removes it from the PC's list.

## 0.4.1

- Task filters share one panel for tags, priority, and Regular or Private mode.
- Discard a draft directly from quick entry. Make a task private from its menu.
- All language and theme options are visible in Settings. Buttons, menus, and notices have updated styling.
- Swipe to dismiss sync, update, and undo notices.
- Updated the cancel button in the Android QR scanner.

## 0.4.0

- **Languages.** The interface is available in English and Russian. Switch languages in Settings. Quick task entry now understands dates, times, and recurring schedules in English phrases like “Call Alex tomorrow at 3 pm.”
- **Themes.** Choose Light, Dark, or System in Settings. System follows the appearance of Windows or Android.

## 0.3.2

- Updated the account menu, task filters, and date navigation. Open the archive, statistics, settings, or sync from the account menu.
- The task list shows when private mode is active. Select the indicator to turn it off.
- On Android, you can separately enable device authentication for opening the app and viewing private entries.
- Updated the QR scanner screen for pairing Android with a computer.

## 0.3.1

- Updated the task screen and calendar, including the layout for narrow Windows windows.
- Change a habit's color, icon, goal, and schedule from its details screen.
- Pick task tags from an anchored menu. Confirm task and habit deletions inside the app.
- A confirmation appears when data syncs between devices.
- The Android app uses the available screen area while accounting for system bars.

## 0.3.0

### Tasks

- Paste a list to create one subtask per line. Swipe to delete a subtask on touchscreens and undo accidental deletions.
- Completed tasks are now split into pages.

### Habits and statistics

- Schedule habits by weekday or set a weekly target. Schedule changes preserve past results.
- Pause a habit until a chosen date. The calendar accounts for rest days.
- Review weekly, monthly or all-time statistics. Private tasks are excluded from completed-task totals.

### Windows and Android

- Task tags sync across devices. Private tasks stay on the device.
- Settings now group app preferences, sync and data separately.
- Windows supports a minimum window width of 680 pixels.
- Mark habits as done from the new Android home screen widget.

## 0.2.0

### Android

- First published Android version, with a mobile interface, app icon, and system bars matching the app theme.
- Local synchronization with Windows using a six-digit code or QR, confirmation on both devices, and automatic session reconnection, without a cloud service.
- Tasks, habits, events, timers, history, and profile sync approximately every five seconds while the Android app is open. Private entries, PIN, and preferences are excluded; background sync is not yet implemented.
- Added PIN protection for private entries and persistent device pairing.
- A home screen widget displays today's tasks, overdue tasks, and undated tasks, with actions to open, create, or complete a task.
- Notifications offer Complete, Snooze for 15 minutes, and Open actions, plus an overdue summary, an in-progress task card, and an optional daily summary.
- Separate notification preferences and action haptics that respect system settings.
- Added Android updates from GitHub: automatic checks, APK downloads, SHA-256 and signing identity verification, and installation with system confirmation.

### Windows and shared interface

- Notifications about task changes from another device can be disabled separately; the initial exchange of existing tasks does not generate notifications.
- Improved mobile layouts, calendar, Running list, and on-screen keyboard handling.
- Removed the unnecessary outline from quick entry; focusing the title no longer automatically reveals the description.

### Installation

- Windows: use Lets-Todo-Setup-0.2.0.exe or the built-in updater.
- Android: use the signed release APK, Lets-Todo-0.2.0-android.apk, on Android 7.0 or later. Install the first APK manually; future updates are available in the app with Android system confirmation.
- Switching from a debug APK requires reinstalling because the signing key differs. Before uninstalling, verify that shared data is up to date on the PC. Sync does not transfer private entries, PIN, or preferences; permissions, pairing, and the widget must be set up again.

## 0.1.9

### Updated screens

- Task, habit, and other entry creation and editing now use full screens with a consistent style.
- Updated settings and habit details, with clearly visible Back buttons above headings.
- Improved Escape navigation, nested form behavior, and layouts in narrow windows.

### Working with tasks

- Simplified task details by removing unnecessary labels for empty subtasks and tasks without a due date.
- Recurrence can be changed directly in task details; changing a reminder resets its previously sent notification marker.
- Press Enter to save a task title. Subtask entry expands on demand and saves on Enter or when leaving the field; Escape cancels the entry.
- Tag lists open on demand, while selected tags appear compactly in task forms and details.
- Improved description editing and long text layouts.

### Undo deletion

- Undo notifications now appear for deletions; normal edits and completion marks no longer trigger unnecessary notifications.
- Deleted data can still be restored, including with Ctrl+Z outside text fields.

The complete release history is attached as CHANGELOG.ru.md and CHANGELOG.eng.md.

## 0.1.8

### State tracking

- Added a new entry type, State, with a custom scale of 2–5 levels, each with its own name and color.
- Each day stores one selection, which can be changed or cleared.
- Added a state calendar and a distribution of selected levels. Historical entries retain the names and colors recorded at the time, even after the scale is edited.
- States support private entries, archiving, and restoration.

### Creating and editing tasks

- Quick entry expands to show settings for dates, times, recurrence, priority, tags, subtasks, and reminders.
- Added task descriptions: enter a description when creating a task, including by pressing Tab, or edit it in the task details. Descriptions appear in task lists.
- Existing tags can be selected from a list when creating or editing a task.
- Improved draft handling, preservation of manually selected properties, and keyboard input.

### Undo and navigation

- Added undo for recent changes through a notification with an Undo button and Ctrl+Z outside text fields.
- The notification countdown pauses while it is hovered or focused.
- With the calendar hidden, the arrows switch days; with the calendar open, they switch weeks or months.
- Improved form layout and controls in narrow windows.

### Release history

- The complete release history is available in separate Russian and English files, CHANGELOG.ru.md and CHANGELOG.eng.md, in the repository.
- Copies of both files accompany each Windows build and are attached to GitHub releases. Old builds can be deleted while preserving the project's history.

## 0.1.7

### A week in one list

- Added **Running list**, a weekly table of tasks, subtasks, and habits.
- Click a day to mark completion; Shift + click moves a task to the selected day.
- Names can be edited directly in the table, and new tasks and habits can be added from this view.
- Updated the calendar with week and month views, day selection, and smooth expansion.

### Faster task management

- Smart entry highlights recognized dates, times, recurrence, priorities, and tags. Click a highlight to edit its value or keep the fragment as plain text.
- Quoted text and links are protected from accidental recognition; improved parsing of dates, times, and recurrence.
- Task dates, times, urgency, and tags can be changed directly in the list using small popovers.
- Upcoming tasks are grouped by day and loaded progressively. A Show more button also supports manual loading.
- Improved completion and undo, including recurring tasks. Completed rows stay in place until the context changes.

### Habits and time tracking

- Updated habit cards with either a single daily completion or a daily goal with a counter and progress bar.
- Habit, event, and timer details now include statistics for a selected period and a yearly activity calendar.
- Select a day in the activity calendar to view its data; active habits also allow editing that day's progress.
- Added a compact indicator for the current timer with pause and resume controls. Improved daily time totals and session history.

### Archive and interface

- Tasks, habits, events, and timers share a common archive. Clearing the archive preserves data used for statistics.
- Added animations for completing tasks and reaching habit goals, respecting the system's reduced motion setting.
- Updated icons, keyboard controls, and layouts for narrow windows.

## 0.1.6

### Creating tasks

- The Today section is always visible, even when there are no tasks for today.
- Added an Add task button directly in the Today section.
- Quick entry previews recognized dates, times, importance, and tags before the task is created.
- Submitting an empty quick entry opens the detailed task creation form.

### New task form

- Added separate date, time, and reminder fields.
- Tasks can be created for a selected day without typing the date into the title.
- Updated the full-screen task creation interface.

### Improvements

- Refined task grouping, including overdue and completed entries.
- Updated the appearance of quick task entry.

## 0.1.5

### Tasks

- Added filters for tags and importance: Urgent, Important, and Not urgent.
- Tasks are grouped by time: today, overdue, upcoming, and hidden.
- Completed tasks can be shown separately in the active list.
- Updated the day heading and quick entry for new tasks.

### Habits and private entries

- Habits, events, and timers now appear in a unified list of entries.
- Private entries can be shown on the main page using the Show hidden filter; PIN confirmation is required when PIN protection is enabled.
- Updated the entry creation and editing window.

### App behavior

- With the tray setting enabled, clicking the close button hides Lets Todo in the system tray instead of quitting.
- Development mode uses the same data as the installed app; use `--isolated-profile` to launch with a separate profile.
- Updated the visual style and interface icons.

### Builds

- Local Windows builds are saved to `build/0.1.5`; previous versions are not overwritten.

## 0.1.4

- Test release for silent Windows updates from an existing 0.1.3 installation.

## 0.1.3

- Added automatic background update checks at startup.
- After downloading, updates install silently when Restart is clicked, without displaying the NSIS installer window.

## 0.1.2

### Private entries and PIN

- Added private habits, events, and timers, excluded from the public list, calendar, and statistics.
- Added an Open private entries button in settings.
- Without a configured PIN, the private section opens immediately.
- With protection enabled, the app requests a PIN; with protection disabled, the section opens without a prompt.
- An incorrect PIN shows an error and the number of remaining attempts. Five failed attempts lock access for 30 seconds.

### Other changes

- Added settings for system notifications and minimizing to the tray.
- Added profile editing, an avatar, and JSON export for tasks or statistics.
- Tasks support Important, Urgent, and Not urgent priorities, as well as `#` tags.
- Improved parsing of Russian dates and recurrence in task text.
- Improved the interface and local device synchronization.

### Builds

- Local Windows builds are now saved to `build/0.1.2`; previous version folders are not overwritten.

## 0.1.1

- Update test release.

## 0.1.0

- First public release of Lets Todo.
- Tasks, habits, events, timers, and local synchronization with Android.
- Update checks and installation through GitHub Releases.
