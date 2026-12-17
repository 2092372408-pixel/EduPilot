const { app, BrowserWindow, Menu, Tray, nativeImage, session, shell, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { prepareWorkspace } = require('./workspace.cjs');
const {
  configuredLocation, existingLearningData, proposedLocation,
  queueLocationMove, completePendingMove, writeConfig,
} = require('./storage-location.cjs');
const {
  readConnectionConfig, writeConnectionConfig, normalizeCloudUrl, probeCloudServer,
} = require('./cloud-config.cjs');
const { Service } = require('./service.cjs');

// Resolve the data location BEFORE Electron creates its browser session.
// The persistent pointer always lives in the original OS app-data directory.
// Keep the original profile, including storage pointers and browser sessions.
const defaultUserData = path.join(app.getPath('appData'), 'EduPilot');
if (!process.env.EDUPILOT_APP_DATA) {
  fs.mkdirSync(defaultUserData, { recursive: true });
  app.setPath('userData', defaultUserData);
  app.setPath('sessionData', defaultUserData);
}
let storageMigrationWarning = null;
if (process.env.EDUPILOT_APP_DATA) {
  app.setPath('userData', path.resolve(process.env.EDUPILOT_APP_DATA));
} else {
  let selected = configuredLocation(defaultUserData);
  const pending = path.join(defaultUserData, 'storage-migration.json');
  if (fs.existsSync(pending)) {
    try {
      selected = completePendingMove(defaultUserData);
    } catch (error) {
      storageMigrationWarning = error.message;
      // Failed moves are never retried automatically; preserve the old pointer.
      try { fs.renameSync(pending, pending + '.failed-' + Date.now()); } catch {}
      selected = configuredLocation(defaultUserData);
    }
  }
  if (selected !== defaultUserData) {
    if (!fs.existsSync(selected)) throw new Error('学习数据目录不存在：' + selected);
    app.setPath('userData', selected);
  }
}

let mainWindow, tray, service, quitting = false;
let workspace = null;
let connection = { mode: 'unconfigured', cloudUrl: '', lockedByEnv: false };
let activeOrigin = null;
let localToken = null;
let networkGuardsInstalled = false;
let desktopState = { phase: 'setup', mode: 'unconfigured', cloudUrl: '', lockedByEnv: false, error: '' };
const pages = new Map();
const statusFile = path.join(__dirname, 'status.html');
const statusURL = pathToFileURL(statusFile).href;
const preferences = { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true };
const windowsTitleBar = process.platform === 'win32'
  ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#ffffff', symbolColor: '#18181b', height: 48 } }
  : {};
const desktopFrameCSS = fs.readFileSync(path.join(__dirname, 'window-frame.css'), 'utf8');

function emitState(next) {
  desktopState = {
    mode: connection.mode,
    cloudUrl: connection.cloudUrl || '',
    lockedByEnv: Boolean(connection.lockedByEnv),
    error: '',
    ...next,
  };
  reflectState(desktopState);
}

async function setupStorageOnFirstLaunch() {
  if (process.env.EDUPILOT_APP_DATA) return true;
  if (storageMigrationWarning) {
    await dialog.showMessageBox({
      type: 'warning', title: 'Orikite · 数据迁移未完成',
      message: '已保留原来的学习数据',
      detail: '新位置复制失败：' + storageMigrationWarning +
        '\n本次继续使用原学习数据目录。请检查磁盘空间和写入权限后再试。',
      buttons: ['继续打开 Orikite'], noLink: true,
    });
  }
  if (configuredLocation(defaultUserData) !== defaultUserData ||
      existingLearningData(defaultUserData)) return true;
  const choice = await dialog.showMessageBox({
    type: 'info', title: 'Orikite · 本地学习数据位置',
    message: '选择本地数据存储位置',
    detail: '课程、学习进度及设置默认保存在系统用户数据目录，你也可以选择其他本地磁盘位置。',
    buttons: ['使用默认位置', '选择学习数据位置'], defaultId: 0, cancelId: 0, noLink: true,
  });
  if (choice.response !== 1) return true;
  const selected = await dialog.showOpenDialog({
    title: '选择存放学习数据的文件夹',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (selected.canceled || !selected.filePaths[0]) return true;
  try {
    const destination = proposedLocation(defaultUserData, defaultUserData, selected.filePaths[0]);
    fs.mkdirSync(destination, { recursive: true });
    writeConfig(defaultUserData, destination);
    app.relaunch();
    app.quit();
    return false;
  } catch (error) {
    dialog.showErrorBox('学习数据位置未更改', error.message + '\n将继续使用默认位置。');
    return true;
  }
}

async function chooseNewStorageLocation() {
  const current = app.getPath('userData');
  const confirmation = await dialog.showMessageBox(mainWindow, {
    type: 'info', title: 'Orikite · 学习数据位置',
    message: '迁移学习数据',
    detail: '更改后会完全退出 Orikite。下次启动时将复制课程、进度和设置到新位置。原目录会保留作为备份，核对无误后可自行删除。请先完成正在进行的学习任务。',
    buttons: ['继续选择', '取消'], defaultId: 1, cancelId: 1, noLink: true,
  });
  if (confirmation.response !== 0) return;
  const choice = await dialog.showOpenDialog(mainWindow, {
    title: '选择新的学习数据文件夹所在位置', properties: ['openDirectory', 'createDirectory'],
  });
  if (choice.canceled || !choice.filePaths[0]) return;
  try {
    const destination = proposedLocation(defaultUserData, current, choice.filePaths[0]);
    queueLocationMove(defaultUserData, current, destination);
    await dialog.showMessageBox(mainWindow, {
      type: 'info', title: 'Orikite · 已安排数据迁移',
      message: '已保存新学习数据位置',
      detail: 'Orikite 将完全退出。下次打开时进行复制和校验；如果复制失败，旧数据保持原样。请勿在迁移过程中删除旧文件夹。',
      buttons: ['退出 Orikite'], noLink: true,
    });
    app.quit();
  } catch (error) {
    dialog.showErrorBox('无法更改学习数据目录', error.message);
  }
}

const ownsURL = url => {
  try {
    return Boolean(activeOrigin && new URL(url).origin === activeOrigin);
  } catch {
    return false;
  }
};

function installSessionGuards() {
  if (networkGuardsInstalled) return;
  networkGuardsInstalled = true;
  const browserSession = session.defaultSession;
  browserSession.webRequest.onBeforeSendHeaders((details, callback) => {
    // Only attach local backend token when talking to the embedded localhost backend, NEVER to cloud URLs.
    try {
      if (connection.mode === 'local' && service && localToken && new URL(details.url).origin === service.origin) {
        details.requestHeaders.Authorization = 'Bearer ' + localToken;
      }
    } catch (_) {}
    callback({ requestHeaders: details.requestHeaders });
  });
  browserSession.setPermissionRequestHandler((contents, permission, callback) => {
    if (!ownsURL(contents.getURL()) || permission !== 'media') { callback(false); return; }
    dialog.showMessageBox({ type: 'question', title: 'Orikite', message: '允许使用麦克风进行语音输入？', buttons: ['允许', '取消'], defaultId: 1, cancelId: 1 }).then(result => callback(result.response === 0));
  });
}

function showWindow() {
  if (mainWindow?.isDestroyed()) mainWindow = null;
  if (!mainWindow) {
    mainWindow = new BrowserWindow({
      width: 1360, height: 900, minWidth: 850, minHeight: 620,
      title: 'Orikite', backgroundColor: '#f7f7f8',
      icon: path.join(__dirname, 'logo.png'),
      ...windowsTitleBar, webPreferences: preferences,
    });
    if (process.platform === 'win32') {
      mainWindow.setAutoHideMenuBar(true);
      mainWindow.setMenuBarVisibility(false);
    }
    mainWindow.loadURL(desktopState.phase === 'ready' && activeOrigin ? activeOrigin : statusURL);
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show(); mainWindow.focus();
}

function secureWindow(window) {
  pages.set(window, activeOrigin || statusURL);
  if (process.platform === 'win32') {
    window.webContents.on('did-finish-load', () => {
      window.webContents.insertCSS(desktopFrameCSS).catch(error => console.warn('Desktop titlebar style:', error.message));
    });
  }
  window.on('close', event => { if (!quitting) { event.preventDefault(); window.hide(); } });
  window.on('closed', () => pages.delete(window));
  window.webContents.on('will-navigate', (event, url) => {
    if (ownsURL(url) && new URL(url).pathname === '/api/auth/oauth/authorize') {
      event.preventDefault();
      shell.openExternal(url);
      return;
    }
    if (ownsURL(url) || url === statusURL) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (ownsURL(url) && new URL(url).pathname === '/api/auth/oauth/authorize') {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    if (ownsURL(url)) {
      window.webContents.executeJavaScript(`window.EduNavigation?.navigate(${JSON.stringify(url)})`).catch(() => {});
      return { action: 'deny' };
    }
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || quitting) return;
    if (validatedURL === statusURL) return;
    emitState({
      phase: 'failed',
      error: connection.mode === 'cloud'
        ? `无法加载云端页面（${errorDescription || '网络异常'}），请检查网络连接或切换服务器`
        : `本地工作台加载失败：${errorDescription || '未知错误'}`,
    });
  });
  window.webContents.on('render-process-gone', () => {
    if (!quitting) window.loadURL(desktopState.phase === 'ready' && activeOrigin ? (pages.get(window) || activeOrigin) : statusURL);
  });
}

function reflectState(state) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed()) continue;
    if (state.phase === 'ready' && activeOrigin) {
      window.setProgressBar(-1);
      const target = pages.get(window);
      window.loadURL(target && ownsURL(target) ? target : activeOrigin);
    } else {
      const current = window.webContents.getURL();
      if (ownsURL(current)) pages.set(window, current);
      window.setProgressBar(['failed', 'setup'].includes(state.phase) ? -1 : 2);
      if (current !== statusURL) window.loadFile(statusFile);
      else window.webContents.send('desktop:state', state);
    }
  }
}

async function portFor(userData) {
  const file = path.join(userData, 'port.json');
  if (fs.existsSync(file)) {
    const port = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Number.isInteger(port) && port > 1023 && port < 65536) {
      const available = await new Promise(resolve => {
        const probe = net.createServer();
        probe.once('error', () => resolve(false));
        probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
      });
      if (available) return port;
    }
  }
  const probe = net.createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  fs.writeFileSync(file, JSON.stringify(port));
  return port;
}

async function stopLocalService() {
  if (!service) return;
  try { await service.stop(); } catch (_) {}
  service = null;
}

async function connectToCloud(origin) {
  const norm = normalizeCloudUrl(origin);
  if (!norm.ok) {
    emitState({ phase: 'failed', error: norm.error });
    return { ok: false, error: norm.error };
  }
  await stopLocalService();
  activeOrigin = norm.origin;
  pages.clear();
  emitState({ phase: 'starting', mode: 'cloud', cloudUrl: norm.origin, error: '' });
  const probe = await probeCloudServer(norm.origin);
  if (!probe.ok) {
    emitState({ phase: 'failed', mode: 'cloud', cloudUrl: norm.origin, error: probe.error });
    return { ok: false, error: probe.error };
  }
  emitState({ phase: 'ready', mode: 'cloud', cloudUrl: norm.origin, error: '' });
  return { ok: true, origin: norm.origin };
}

async function startLocalService() {
  const userData = app.getPath('userData');
  if (!workspace) {
    const bundle = app.isPackaged ? path.join(process.resourcesPath, 'backend') : path.resolve(__dirname, '../../.desktop-build/backend');
    workspace = prepareWorkspace(bundle, userData);
  }
  const instance = path.join(userData, 'installation-id');
  if (!fs.existsSync(instance)) fs.writeFileSync(instance, randomUUID());
  localToken = randomUUID() + randomUUID();
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    EDUOWL_ENV_FILE: workspace.settings,
    EDUOWL_DB: path.join(workspace.data, 'app.db'),
    EDUPILOT_INSTANCE_FILE: instance,
    EDUPILOT_INSTANCE_ID: fs.readFileSync(instance, 'utf8').trim(),
  };
  for (const key of Object.keys(env)) {
    if (/^LLM_|^(?:TAVILY_API_KEY|GITHUB_TOKEN|DASHSCOPE_API_KEY|SILICONFLOW_API_KEY)$/.test(key)) delete env[key];
  }
  const pythonRoot = app.isPackaged ? path.join(process.resourcesPath, 'python') : path.resolve(__dirname, '../../.desktop-build/python');
  const python = process.platform === 'win32' ? path.join(pythonRoot, 'python.exe') : path.join(pythonRoot, 'bin/python3');
  if (fs.existsSync(python)) env.PYTHON_BIN = python;

  await stopLocalService();
  service = new Service({
    executable: process.execPath,
    root: workspace.root,
    env,
    port: await portFor(userData),
    token: localToken,
    logFile: path.join(userData, 'logs/service.log'),
  });
  activeOrigin = service.origin;
  pages.clear();
  preferences.additionalArguments = ['--edupilot-origin=' + service.origin, '--edupilot-uid=desktop-' + env.EDUPILOT_INSTANCE_ID];
  desktopState = { phase: 'starting', mode: 'local', cloudUrl: '', lockedByEnv: Boolean(connection.lockedByEnv), error: '' };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.destroy();
    mainWindow = null;
  }
  showWindow();
  service.on('state', (s) => emitState({ phase: s.phase, mode: 'local', cloudUrl: '' }));
  service.start().catch(error => {
    service.log.write(error.stack + '\n');
    emitState({ phase: 'failed', mode: 'local', error: error.message });
  });
}

function openConnectionSetup() {
  if (connection.lockedByEnv) return;
  pages.clear();
  emitState({ phase: 'setup', error: '' });
  showWindow();
}

async function start() {
  const userData = app.getPath('userData');
  const configRoot = process.env.EDUPILOT_APP_DATA ? userData : defaultUserData;
  connection = readConnectionConfig(configRoot, {
    hasExistingLocalData: existingLearningData(configRoot) || existingLearningData(userData),
    defaultLocal: Boolean(process.env.EDUPILOT_APP_DATA),
  });
  installSessionGuards();

  for (const [channel, action] of Object.entries({
    state: () => desktopState,
    retry: () => {
      if (connection.mode === 'cloud' && connection.cloudUrl) connectToCloud(connection.cloudUrl);
      else if (service) service.restart();
      else openConnectionSetup();
    },
    logs: () => shell.openPath(path.join(userData, 'logs')),
    'connect-cloud': async (_event, rawUrl) => {
      const norm = normalizeCloudUrl(rawUrl);
      if (!norm.ok) return { ok: false, error: norm.error };
      const probe = await probeCloudServer(norm.origin);
      if (!probe.ok) return { ok: false, error: probe.error };
      connection = writeConnectionConfig(configRoot, { mode: 'cloud', cloudUrl: norm.origin });
      return connectToCloud(norm.origin);
    },
    'use-local': async () => {
      if (!(await setupStorageOnFirstLaunch())) return { ok: false, relaunching: true };
      connection = writeConnectionConfig(configRoot, { mode: 'local' });
      await startLocalService();
      return { ok: true };
    },
  })) {
    ipcMain.handle('desktop:' + channel, (event, ...args) => {
      if (event.sender.getURL() !== statusURL) throw Error('Desktop controls are only available on the setup/recovery screen');
      return action(event, ...args);
    });
  }

  const image = nativeImage.createFromPath(path.join(__dirname, 'logo.png')).resize({ width: 20, height: 20 });
  if (process.platform === 'darwin') image.setTemplateImage(true);
  tray = new Tray(image);
  tray.setToolTip('Orikite · AI 学习向导');
  tray.on('click', showWindow);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开 Orikite', click: showWindow },
    { label: '重新连接', click: () => { if (connection.mode === 'cloud') connectToCloud(connection.cloudUrl); else service?.restart(); } },
    ...(!connection.lockedByEnv ? [{ label: '切换云端 / 本地模式…', click: openConnectionSetup }] : []),
    { type: 'separator' },
    { label: '打开学习数据文件夹', click: () => shell.openPath(path.join(userData, 'data')) },
    { label: '更改学习数据位置…', click: chooseNewStorageLocation },
    { type: 'separator' },
    { label: '退出 Orikite', click: () => app.quit() },
  ]));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Orikite', submenu: [
      { label: '显示工作台', click: showWindow },
      { label: '重新连接', click: () => { if (connection.mode === 'cloud') connectToCloud(connection.cloudUrl); else service?.restart(); } },
      ...(!connection.lockedByEnv ? [{ label: '切换云端 / 本地模式…', click: openConnectionSetup }] : []),
      { type: 'separator' },
      { label: '打开学习数据文件夹', click: () => shell.openPath(path.join(userData, 'data')) },
      { label: '更改学习数据位置…', click: chooseNewStorageLocation },
      { type: 'separator' },
      { role: 'quit', label: '退出 Orikite' },
    ] },
    { label: '编辑', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: '视图', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
  ]));

  if (connection.mode === 'cloud' && connection.cloudUrl) {
    showWindow();
    await connectToCloud(connection.cloudUrl);
  } else if (connection.mode === 'local') {
    if (await setupStorageOnFirstLaunch()) await startLocalService();
  } else {
    showWindow();
    emitState({ phase: 'setup', mode: 'unconfigured', cloudUrl: '' });
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (mainWindow) showWindow(); });
  app.on('browser-window-created', (_event, window) => secureWindow(window));
  app.on('activate', () => { if (mainWindow) showWindow(); });
  app.on('window-all-closed', () => {});
  app.on('before-quit', event => {
    if (quitting) return;
    event.preventDefault(); quitting = true;
    (service ? service.stop() : Promise.resolve()).finally(() => { tray?.destroy(); app.quit(); });
  });
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('Orikite 无法启动', error.message);
    app.quit();
  });
}
