const { app, BrowserWindow, globalShortcut, ipcMain, shell, Notification, screen, safeStorage, Tray, Menu, nativeImage, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { SyncService } = require('./sync-service.cjs');
let quickAddWindow = null;
let mainWindow = null;
let syncService = null;
let tray = null;
let isQuitting = false;
const syncReplies = new Map();
const appIcon = path.join(__dirname, 'assets', 'app-icon.png');
if (!app.isPackaged) {
  const profile = process.argv.includes('--isolated-profile') ? 'lets-todo-dev' : 'lets-todo';
  app.setPath('userData', path.join(app.getPath('appData'), profile));
}
const preferencesPath = path.join(app.getPath('userData'), 'preferences.json');
const windowStatePath = path.join(app.getPath('userData'), 'window-state.json');
const readWindowState = () => {
  try {
    const state = JSON.parse(fs.readFileSync(windowStatePath, 'utf8'));
    if (!Number.isFinite(state.width) || !Number.isFinite(state.height)) return {};
    const bounds = { width: Math.max(320, Math.round(state.width)), height: Math.max(560, Math.round(state.height)) };
    if (Number.isFinite(state.x) && Number.isFinite(state.y) && screen.getAllDisplays().some(display => {
      const area = display.workArea;
      return state.x < area.x + area.width - 100 && state.x + bounds.width > area.x + 100 && state.y < area.y + area.height - 100 && state.y + bounds.height > area.y + 100;
    })) { bounds.x = Math.round(state.x); bounds.y = Math.round(state.y); }
    return { ...bounds, maximized: Boolean(state.maximized) };
  } catch (_) { return {}; }
};
const defaultPreferences = { notificationsEnabled: true, minimizeToTray: false, launchAtLogin: false };
const readPreferences = () => { try { return { ...defaultPreferences, ...JSON.parse(fs.readFileSync(preferencesPath, 'utf8')) }; } catch (_) { return { ...defaultPreferences }; } };
let preferences = readPreferences();
const loginItemOptions = () => app.isPackaged ? {} : { path: process.execPath, args: [app.getAppPath()] };
const applyLoginPreference = () => {
  if (process.platform !== 'win32') return;
  app.setLoginItemSettings({ openAtLogin: Boolean(preferences.launchAtLogin), ...loginItemOptions() });
};
const writePreferences = () => { fs.mkdirSync(path.dirname(preferencesPath), { recursive: true }); fs.writeFileSync(preferencesPath, JSON.stringify(preferences, null, 2)); };
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
app.on('second-instance', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

const updateState = { status: 'idle', info: null, error: null, progress: 0 };
const releaseNotesText = notes => Array.isArray(notes)
  ? notes.map(note => typeof note === 'string' ? note : note.note || '').filter(Boolean).join('\n\n')
  : String(notes || 'Описание изменений не добавлено.');
const publicUpdateState = () => ({
  ...updateState,
  info: updateState.info && { version: updateState.info.version, releaseNotes: releaseNotesText(updateState.info.releaseNotes), releaseName: updateState.info.releaseName || '' },
});
const broadcastUpdateState = () => mainWindow?.webContents.send('update-state-changed', publicUpdateState());

function configureUpdater() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('checking-for-update', () => { updateState.status = 'checking'; updateState.error = null; broadcastUpdateState(); });
  autoUpdater.on('update-available', info => { updateState.status = 'available'; updateState.info = info; updateState.error = null; broadcastUpdateState(); });
  autoUpdater.on('update-not-available', () => { updateState.status = 'up-to-date'; updateState.info = null; updateState.error = null; broadcastUpdateState(); });
  autoUpdater.on('download-progress', progress => { updateState.status = 'downloading'; updateState.progress = Math.round(progress.percent || 0); broadcastUpdateState(); });
  autoUpdater.on('update-downloaded', info => { updateState.status = 'downloaded'; updateState.info = info; updateState.progress = 100; broadcastUpdateState(); });
  autoUpdater.on('error', error => { updateState.status = 'error'; updateState.error = error.message || 'Не удалось проверить обновления'; broadcastUpdateState(); });
}

async function checkForUpdates() {
  if (!app.isPackaged || process.platform !== 'win32') {
    return { status: 'unavailable', reason: 'Проверка обновлений доступна в установленной Windows-версии приложения.' };
  }
  updateState.status = 'checking'; updateState.error = null; broadcastUpdateState();
  try {
    const result = await autoUpdater.checkForUpdates();
    return result?.updateInfo ? publicUpdateState() : { status: 'up-to-date' };
  } catch (error) {
    updateState.status = 'error'; updateState.error = error.message || 'Не удалось проверить обновления'; broadcastUpdateState();
    return publicUpdateState();
  }
}

function createWindow() {
  const savedWindow = readWindowState();
  const window = new BrowserWindow({
    width: savedWindow.width || 1180,
    height: savedWindow.height || 820,
    ...(savedWindow.x === undefined ? {} : { x: savedWindow.x, y: savedWindow.y }),
    minWidth: 320,
    minHeight: 560,
    backgroundColor: '#111315',
    title: 'Lets Todo',
    icon: appIcon,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = window;
  if (savedWindow.maximized) window.maximize();
  let saveWindowTimer;
  const saveWindowState = () => {
    clearTimeout(saveWindowTimer);
    if (window.isDestroyed()) return;
    const bounds = window.getNormalBounds();
    fs.mkdirSync(path.dirname(windowStatePath), { recursive: true });
    fs.writeFileSync(windowStatePath, JSON.stringify({ ...bounds, maximized: window.isMaximized() }));
  };
  const scheduleWindowState = () => { clearTimeout(saveWindowTimer); saveWindowTimer = setTimeout(saveWindowState, 250); };
  for (const event of ['resize', 'move', 'maximize', 'unmaximize']) window.on(event, scheduleWindowState);
  window.on('close', event => {
    saveWindowState();
    if (isQuitting || !preferences.minimizeToTray) return;
    event.preventDefault();
    window.hide();
  });
  window.on('closed', () => { if (mainWindow === window) mainWindow = null; });
  window.on('app-command', (_event, command) => {
    if (command === 'browser-backward' || command === 'browser-forward') window.webContents.send('navigation-command', command === 'browser-backward' ? 'back' : 'forward');
  });
  window.loadFile(path.join(__dirname, 'src', 'index.html'));
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show(); mainWindow.focus();
}

function applyTrayPreference() {
  if (!preferences.minimizeToTray) { tray?.destroy(); tray = null; return; }
  if (tray) return;
  const image = nativeImage.createFromPath(appIcon).resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.setToolTip('Lets Todo');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Открыть Lets Todo', click: showMainWindow }, { type: 'separator' }, { label: 'Выйти', click: () => app.quit() }]));
  tray.on('double-click', showMainWindow);
}

function showQuickAddWindow() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const workArea = display.workArea;
  const quickWidth = Math.min(820, workArea.width - 32);
  const quickHeight = Math.min(480, workArea.height - 40);
  const quickX = Math.round(workArea.x + (workArea.width - quickWidth) / 2);
  const quickY = Math.max(workArea.y + 20, workArea.y + workArea.height - quickHeight - 260);
  if (!quickAddWindow || quickAddWindow.isDestroyed()) {
    quickAddWindow = new BrowserWindow({
      x: quickX,
      y: quickY,
      width: quickWidth,
      height: quickHeight,
      minWidth: 620,
      minHeight: 420,
      frame: false,
      resizable: true,
      alwaysOnTop: true,
      transparent: true,
      hasShadow: false,
      backgroundColor: '#00000000',
      icon: appIcon,
      show: false,
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
    });
    quickAddWindow.loadFile(path.join(__dirname, 'src', 'index.html'), { hash: 'quick-add' });
    quickAddWindow.once('ready-to-show', () => { quickAddWindow.show(); quickAddWindow.focus(); });
    quickAddWindow.on('closed', () => { quickAddWindow = null; });
    quickAddWindow.on('blur', () => { if (quickAddWindow && !quickAddWindow.isDestroyed()) quickAddWindow.hide(); });
    return;
  }
  quickAddWindow.setBounds({ x: quickX, y: quickY, width: quickWidth, height: quickHeight });
  quickAddWindow.show();
  quickAddWindow.focus();
  quickAddWindow.webContents.send('quick-add-open');
}

app.whenReady().then(() => {
  applyLoginPreference();
  if (!hasSingleInstanceLock) return;
  configureUpdater();
  createWindow();
  setTimeout(() => { checkForUpdates(); }, 5000);
  applyTrayPreference();
  syncService = new SyncService({
    userDataPath: app.getPath('userData'),
    deviceName: os.hostname(),
    protectSecret: value => safeStorage.encryptString(String(value)).toString('base64'),
    unprotectSecret: value => safeStorage.decryptString(Buffer.from(String(value), 'base64')),
    onStateChanged: state => mainWindow?.webContents.send('sync-state-changed', state),
    onPairingRequest: request => mainWindow?.webContents.send('sync-pairing-request', request),
    onSyncMessage: (deviceId, message, reply) => {
      const requestId = crypto.randomUUID();
      const timeout = setTimeout(() => { syncReplies.delete(requestId); reply({ type: 'sync.result', ok: false, error: 'Приложение не ответило на запрос синхронизации' }); }, 15000);
      syncReplies.set(requestId, response => { clearTimeout(timeout); reply(response); });
      mainWindow?.webContents.send('sync-message', { requestId, deviceId, message });
    },
  });
  syncService.start().catch(error => {
    console.error('Device sync is unavailable:', error);
    mainWindow?.webContents.send('sync-state-changed', { available: false, error: 'Не удалось запустить локальную синхронизацию', devices: [], pending: [] });
  });
  globalShortcut.register('Control+Alt+Space', () => {
    showQuickAddWindow();
  });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
ipcMain.handle('window-minimize', event => BrowserWindow.fromWebContents(event.sender)?.minimize());
ipcMain.handle('window-toggle-maximize', event => { const window = BrowserWindow.fromWebContents(event.sender); if (!window) return false; if (window.isMaximized()) window.unmaximize(); else window.maximize(); return window.isMaximized(); });
ipcMain.handle('window-close', event => BrowserWindow.fromWebContents(event.sender)?.close());
ipcMain.on('quick-add-close', event => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window === quickAddWindow) { quickAddWindow.hide(); return; }
});
ipcMain.handle('open-external', (_event, url) => /^https?:\/\//i.test(String(url)) ? shell.openExternal(url) : false);
ipcMain.handle('show-notification', (_event, payload) => {
  if (!preferences.notificationsEnabled || !Notification.isSupported()) return false;
  if (payload?.category === 'task-activity' && preferences.syncNotificationsEnabled === false) return false;
  new Notification({ title: String(payload?.title || 'Lets Todo'), body: String(payload?.body || ''), icon: appIcon }).show();
  return true;
});
ipcMain.handle('preferences-get', () => ({ ...preferences, platform: process.platform, launchAtLogin: process.platform === 'win32' && app.getLoginItemSettings(loginItemOptions()).openAtLogin }));
ipcMain.handle('preferences-set', (_event, next) => { preferences = { ...preferences, notificationsEnabled: next?.notificationsEnabled ?? preferences.notificationsEnabled, minimizeToTray: next?.minimizeToTray ?? preferences.minimizeToTray, syncNotificationsEnabled: next?.syncNotificationsEnabled ?? preferences.syncNotificationsEnabled ?? true, launchAtLogin: process.platform === 'win32' ? next?.launchAtLogin ?? preferences.launchAtLogin : false }; writePreferences(); applyTrayPreference(); if (next?.launchAtLogin !== undefined) applyLoginPreference(); return { ...preferences, platform: process.platform, launchAtLogin: process.platform === 'win32' && app.getLoginItemSettings(loginItemOptions()).openAtLogin }; });
const privacyStatus = () => ({ hasPin: Boolean(preferences.privacy?.hash && preferences.privacy?.salt), enabled: preferences.privacy?.enabled !== false });
const validPin = pin => /^\d{4,6}$/.test(String(pin || ''));
const pinHash = (pin, salt) => crypto.pbkdf2Sync(String(pin), salt, 120000, 32, 'sha256').toString('hex');
let privacyAttempts = { count: 0, lockedUntil: 0 };
ipcMain.handle('privacy-get', () => privacyStatus());
ipcMain.handle('privacy-set-pin', (_event, pin) => { if (!validPin(pin)) return { ok: false, error: 'PIN должен содержать 4–6 цифр.' }; const salt = crypto.randomBytes(16).toString('hex'); preferences.privacy = { hash: pinHash(pin, salt), salt, enabled: true }; writePreferences(); privacyAttempts = { count: 0, lockedUntil: 0 }; return { ok: true, ...privacyStatus() }; });
ipcMain.handle('privacy-verify-pin', (_event, pin) => {
  const now = Date.now();
  if (privacyAttempts.lockedUntil > now) return { ok: false, retryAfter: Math.ceil((privacyAttempts.lockedUntil - now) / 1000) };
  const config = preferences.privacy;
  const hasValidHash = typeof config?.hash === 'string' && /^[a-f0-9]{64}$/i.test(config.hash);
  const ok = validPin(pin) && hasValidHash && typeof config.salt === 'string'
    && crypto.timingSafeEqual(Buffer.from(config.hash, 'hex'), Buffer.from(pinHash(pin, config.salt), 'hex'));
  if (ok) {
    privacyAttempts = { count: 0, lockedUntil: 0 };
    return { ok: true };
  }
  privacyAttempts.count += 1;
  if (privacyAttempts.count >= 5) {
    privacyAttempts = { count: 0, lockedUntil: now + 30000 };
    return { ok: false, retryAfter: 30 };
  }
  return { ok: false, attemptsLeft: 5 - privacyAttempts.count };
});
ipcMain.handle('privacy-set-enabled', (_event, enabled) => { if (!preferences.privacy?.hash) return { ok: false }; preferences.privacy.enabled = Boolean(enabled); writePreferences(); return { ok: true, ...privacyStatus() }; });
ipcMain.handle('export-json', async (_event, payload) => {
  const kind = ['statistics', 'backup', 'recovery'].includes(payload?.kind) ? payload.kind : 'tasks';
  const date = new Date().toISOString().slice(0, 10);
  const result = await dialog.showSaveDialog(mainWindow, { title: ({tasks:'Выгрузить задачи', statistics:'Выгрузить статистику', backup:'Резервная копия', recovery:'Копия перед восстановлением'})[kind], defaultPath: `lets-todo-${kind}-${date}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (result.canceled || !result.filePath) return { saved: false };
  await fs.promises.writeFile(result.filePath, JSON.stringify(payload.data, null, 2), 'utf8');
  return { saved: true, filePath: result.filePath };
});
ipcMain.handle('get-app-info', () => ({ version: app.getVersion(), isPackaged: app.isPackaged, platform: process.platform }));
ipcMain.handle('update-get-state', () => publicUpdateState());
ipcMain.handle('update-check', () => checkForUpdates());
ipcMain.handle('update-download', async () => {
  if (!app.isPackaged || process.platform !== 'win32') return { status: 'unavailable' };
  try { await autoUpdater.downloadUpdate(); return publicUpdateState(); }
  catch (error) { updateState.status = 'error'; updateState.error = error.message || 'Не удалось скачать обновление'; broadcastUpdateState(); return publicUpdateState(); }
});
ipcMain.handle('update-install', () => {
  if (updateState.status !== 'downloaded') return false;
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return true;
});
ipcMain.handle('sync-get-state', () => syncService?.publicState() || { available: false, devices: [], pending: [] });
ipcMain.handle('sync-create-offer', () => syncService?.createOffer());
ipcMain.handle('sync-cancel-offer', () => syncService?.cancelOffer());
ipcMain.handle('sync-pair', (_event, options) => syncService?.pair(options));
ipcMain.handle('sync-exchange', (_event, snapshot) => syncService?.exchange(snapshot));
ipcMain.handle('sync-confirm-pairing', (_event, requestId, accepted) => syncService?.confirmPairing(String(requestId), Boolean(accepted)) || false);
ipcMain.handle('sync-unpair-device', (_event, deviceId) => syncService?.unpair(String(deviceId)) || false);
ipcMain.handle('sync-message-response', (_event, requestId, response) => {
  const complete = syncReplies.get(String(requestId)); if (!complete) return false;
  syncReplies.delete(String(requestId)); complete(response); return true;
});
app.on('before-quit', () => { isQuitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); syncService?.stop(); tray?.destroy(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
