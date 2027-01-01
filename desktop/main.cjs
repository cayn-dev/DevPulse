const { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell, Notification } = require('electron');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { allowedExternal, trustedSender, approvedPath } = require('./security.cjs');

let apiProcess;
let mainWindow;
let origin;
let closing = false;
let splashWindow, startupStage='Initializing DevPulse', desktopSettings, downloads, updater, monitor;
const selectedFolders = new Set();
const root = path.resolve(__dirname, '..');
const smoke = process.argv.includes('--smoke-test');

if (smoke) {
  const os = require('node:os');
  app.setPath('userData', fsSync.mkdtempSync(path.join(os.tmpdir(), 'devpulse-smoke-')));
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); });
  });
}

async function encryptionKey(dataDir) {
  if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('An OS credential store is required. Encryption is unavailable on this computer.');
  if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text') throw new Error('Configure an OS keyring before starting DevPulse. Plain-text secret storage is not supported.');
  const keyFile = path.join(dataDir, 'credential-key.enc');
  try {
    const value = await safeStorage.decryptStringAsync(await fs.readFile(keyFile));
    if (value.shouldReEncrypt) await fs.writeFile(keyFile, await safeStorage.encryptStringAsync(value.result), { mode: 0o600 });
    return value.result;
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('The local credential key could not be unlocked. Restore the original OS account/key backup; DevPulse will not overwrite it.');
    const key = crypto.randomBytes(32).toString('base64').replaceAll('+', '-').replaceAll('/', '_');
    await fs.writeFile(keyFile, await safeStorage.encryptStringAsync(key), { flag: 'wx', mode: 0o600 });
    return key;
  }
}

function stage(value, error='') { startupStage=value; if(splashWindow&&!splashWindow.isDestroyed())splashWindow.webContents.send('devpulse:startup',{stage:value,error,version:app.getVersion()}); }

async function startBackend(dataDir, desktopSession) {
  stage('Starting the local workspace service');
  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  const nonce = crypto.randomBytes(32).toString('hex');
  const executable = app.isPackaged
    ? path.join(process.resourcesPath, 'api', 'python', 'python.exe')
    : smoke && process.platform === 'win32' && fsSync.existsSync(path.join(root,'backend','dist','windows-runtime','python','python.exe'))
      ? path.join(root,'backend','dist','windows-runtime','python','python.exe')
      : path.join(root, 'backend', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const args = app.isPackaged ? ['-I', '-B', path.join(process.resourcesPath, 'api', 'desktop', 'api_entry.py')] : [path.join(root, 'desktop', 'api_entry.py')];
  const front = app.isPackaged ? path.join(process.resourcesPath, 'frontend') : path.join(root, 'frontend', 'dist');
  if (!fsSync.existsSync(path.join(front, 'index.html'))) throw new Error('Frontend build missing. Run npm run build:frontend first.');
  const childEnv = { ...process.env, PORT: String(port), FRONTEND_ORIGIN: origin, GITHUB_REDIRECT_URI: origin + '/auth/github/callback',
    APP_ENV: 'desktop', DEVPULSE_DESKTOP: 'true', DESKTOP_SESSION_NONCE: nonce,
    DEVPULSE_FRONTEND_DIST: front, DEVPULSE_DATA_DIR: dataDir, DEVPULSE_WORKSPACE_ROOT: path.join(dataDir, 'workspaces'),
    DATABASE_URL: 'sqlite:///' + path.join(dataDir, 'devpulse.db').replaceAll('\\', '/'),
    TOKEN_ENCRYPTION_KEY: await encryptionKey(dataDir), COOKIE_SECURE: 'false' };
  // Do not inherit credentials from a developer's terminal into an unrelated installed app.
  for (const key of Object.keys(childEnv)) {
    if (/API_KEY|CLIENT_SECRET/.test(key)) delete childEnv[key];
  }
  apiProcess = spawn(executable, args, { cwd: dataDir, env: childEnv, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let startupError = false;
  let exited = false;
  apiProcess.once('error', () => { startupError = true; });
  apiProcess.once('exit', () => { exited = true; if (!closing && mainWindow && !mainWindow.isDestroyed()) dialog.showErrorBox('DevPulse API stopped', 'The local service stopped unexpectedly. Restart DevPulse to recover the session.'); });
  // Keep bounded diagnostic output out of the renderer and out of logs containing credentials.
  apiProcess.stderr.on('data', () => {});
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (startupError || exited) throw new Error('The local API could not start. Check that the bundled runtime is permitted on this computer.');
    try {
      const response = await fetch(origin + '/health', { signal: AbortSignal.timeout(1000) });
      if (response.ok) break;
    } catch { /* bounded readiness retry */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  stage('Restoring your workspace session');
  const response = await fetch(origin + '/auth/desktop', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ nonce }), signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Desktop session could not be established. The packaged API and desktop versions must match.');
  const cookie = response.headers.getSetCookie().find(value => value.startsWith('devpulse_session='));
  if (!cookie) throw new Error('Desktop session cookie was not provided.');
  const value = cookie.split(';', 1)[0].slice('devpulse_session='.length);
  await desktopSession.cookies.set({ url: origin, name: 'devpulse_session', value, httpOnly: true, secure: false, sameSite: 'lax', path: '/' });
}

function handler(name, action) {
  ipcMain.handle(name, async (event, ...args) => {
    if (!mainWindow || !trustedSender(event, origin, mainWindow)) throw new Error('Untrusted IPC sender.');
    return action(...args);
  });
}

async function boot() {
  const dataDir = app.getPath('userData');
  await fs.mkdir(dataDir, { recursive: true });
  if(!smoke){
    splashWindow=new BrowserWindow({width:440,height:390,frame:false,resizable:false,show:false,backgroundColor:'#000000',webPreferences:{preload:path.join(__dirname,'splash-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
    splashWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    splashWindow.webContents.on('will-navigate',event=>event.preventDefault());
    splashWindow.once('ready-to-show',()=>splashWindow.show());
    await splashWindow.loadFile(path.join(__dirname,'splash.html'));
  }
  stage('Loading your preferences');
  desktopSettings=await require('./settings.cjs').loadSettings(dataDir);
  if(smoke){const destination=path.join(dataDir,'downloads');await fs.mkdir(destination,{recursive:true});await desktopSettings.save({downloadDirectory:destination,autoCheckUpdates:false})}
  const desktopSession = session.fromPartition('devpulse-' + crypto.randomBytes(12).toString('hex'));
  desktopSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  desktopSession.setPermissionCheckHandler(() => false);
  await startBackend(dataDir, desktopSession);
  const savePrefs = await require('./preferences.cjs').restore(dataDir, desktopSession, origin);
  desktopSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...details.responseHeaders };
    if (details.url.startsWith(origin + '/')) headers['Content-Security-Policy'] = ["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://avatars.githubusercontent.com; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"];
    callback({ responseHeaders: headers });
  });
  mainWindow = new BrowserWindow({ width: 1460, height: 940, minWidth: 900, minHeight: 640, title: 'DevPulse', backgroundColor: '#000000', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.ico'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: !smoke, nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, session: desktopSession, devTools: !app.isPackaged } });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => { if (allowedExternal(url)) shell.openExternal(url); return { action: 'deny' }; });
  mainWindow.webContents.on('will-navigate', (event, url) => { if (new URL(url).origin !== origin) { event.preventDefault(); if (allowedExternal(url)) shell.openExternal(url); } });
  mainWindow.webContents.on('will-attach-webview', event => event.preventDefault());
  const emit=(channel,value)=>{if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send(channel,value)};
  downloads=await require('./downloads.cjs').createDownloads({app,session:session.fromPartition('devpulse-downloads'),shell,dialog,window:()=>mainWindow,getSettings:desktopSettings.get,emit});
  updater=require('./updater.cjs').createUpdater({app,getSettings:desktopSettings.get,emit});
  monitor=require('./monitor.cjs').createMonitor({app,settings:desktopSettings.get,emit,
    request:async(route,method)=>{
      const response=await desktopSession.fetch(origin+route,{method,headers:{Origin:origin},signal:AbortSignal.timeout(30000)});
      if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(typeof data.detail==='string'?data.detail:'Service unavailable. Check its connection.')}
      return response.json();
    },
    notify:message=>{if(Notification.isSupported()){const n=new Notification({title:'DevPulse · Deployment needs attention',body:message,icon:path.join(__dirname,'assets','icon.png')});n.on('click',()=>{mainWindow.show();mainWindow.focus();void mainWindow.loadURL(origin+'/app/deployments')});n.show()}}
  });
  handler('devpulse:monitor-state',monitor.state);
  handler('devpulse:monitor-run',monitor.run);
  handler('devpulse:downloads-list',downloads.list);
  handler('devpulse:downloads-start',downloads.start);
  handler('devpulse:downloads-action',downloads.action);
  handler('devpulse:update-state',updater.state);
  handler('devpulse:update-check',updater.check);
  handler('devpulse:update-download',updater.download);
  handler('devpulse:update-cancel',updater.cancel);
  handler('devpulse:update-install',updater.install);
  handler('devpulse:settings',()=>desktopSettings.get());
  handler('devpulse:settings-save',async patch=>{
    // Paths are granted only through native dialogs, never arbitrary renderer input.
    const safe={...patch};delete safe.downloadDirectory;delete safe.vscodePath;
    if(typeof safe.startAtLogin==='boolean'&&app.isPackaged&&process.platform==='win32')app.setLoginItemSettings({openAtLogin:safe.startAtLogin,path:process.execPath});
    return desktopSettings.save(safe);
  });
  handler('devpulse:choose-vscode',async()=>{
    const choice=await dialog.showOpenDialog(mainWindow,{title:'Choose Visual Studio Code',properties:['openFile'],filters:[{name:'VS Code application',extensions:['exe']}]});
    if(choice.canceled)return desktopSettings.get();
    const executable=await fs.realpath(choice.filePaths[0]);
    if(!['code.exe','code - insiders.exe'].includes(path.basename(executable).toLowerCase()))throw Error('Choose Code.exe from your Visual Studio Code installation.');
    return desktopSettings.save({vscodePath:executable});
  });
  handler('devpulse:download-folder',async()=>{
    const choice=await dialog.showOpenDialog(mainWindow,{title:'Download location',defaultPath:desktopSettings.get().downloadDirectory||app.getPath('downloads'),properties:['openDirectory','createDirectory']});
    if(choice.canceled)return desktopSettings.get();
    return desktopSettings.save({downloadDirectory:await fs.realpath(choice.filePaths[0])});
  });
  handler('devpulse:appearance', savePrefs);
  handler('devpulse:choose-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, { title: 'Choose a project folder', properties: ['openDirectory', 'createDirectory'] });
    if (result.canceled || !result.filePaths.length) return null;
    const folder = await fs.realpath(result.filePaths[0]);
    selectedFolders.add(folder);
    return folder;
  });
  handler('devpulse:open-vscode', async requested => {
    const folder = approvedPath(requested, selectedFolders);
    // A fixed protocol with a verified path; never an arbitrary shell command.
    const uri = 'vscode://file/' + folder.replaceAll('\\', '/').split('/').map(encodeURIComponent).join('/');
    await shell.openExternal(uri);
    return { ok: true };
  });
  handler('devpulse:open-external', async url => { if (!allowedExternal(url)) throw new Error('This external URL is not allowed.'); await shell.openExternal(url); return { ok: true }; });
  handler('devpulse:app-info', () => ({ version: app.getVersion(), platform: process.platform, credentialStorage: 'OS-protected encryption', updates: 'Verified GitHub Releases · '+desktopSettings.get().updateChannel }));
  stage('Preparing your workspace');
  await mainWindow.loadURL(origin + '/app');
  if(!smoke){
    mainWindow.show();
    if(splashWindow&&!splashWindow.isDestroyed())splashWindow.close();
    if(desktopSettings.get().autoCheckUpdates)void updater.check();
  }
  if (smoke) {
    await require('./smoke.cjs').smoke(mainWindow, origin, desktopSession);
    app.quit();
  }
}

app.on('before-quit', () => { closing = true; monitor?.close(); updater?.cancel(); if (apiProcess && !apiProcess.killed) { apiProcess.stdin.end(); setTimeout(() => { if (!apiProcess.killed) apiProcess.kill(); }, 3000).unref(); } });
ipcMain.on('devpulse:startup-ready',event=>{if(event.sender===splashWindow?.webContents)stage(startupStage)});
ipcMain.on('devpulse:startup-retry',event=>{if(event.sender===splashWindow?.webContents){app.relaunch();app.quit()}});
ipcMain.on('devpulse:startup-close',event=>{if(event.sender===splashWindow?.webContents)app.quit()});
app.on('window-all-closed', () => app.quit());
if (!app.requestSingleInstanceLock()) app.quit();
else { app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); } }); app.whenReady().then(boot).catch(error => { if (smoke) { process.stderr.write('DEVPULSE_DESKTOP_SMOKE_FAILED: ' + error.message + '\n'); if(apiProcess&&!apiProcess.killed)apiProcess.kill(); app.exit(1); return; } else if(splashWindow&&!splashWindow.isDestroyed()){stage('DevPulse could not start',error.message);return} else dialog.showErrorBox('DevPulse could not start', error.message); app.quit(); }); }
