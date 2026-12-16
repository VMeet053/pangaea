const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { app, BrowserWindow, Menu, Tray, desktopCapturer, dialog, ipcMain, screen, session, shell } = require('electron');

const CRM_URL = 'https://crm.pangaeapathways.com';
const CRM_HOST = new URL(CRM_URL).hostname;
const APP_ID = 'com.pangaea.pathways.crm';
const CAPTURE_CONSENT_VERSION = 'pangaea-screen-capture-v3';
const CAPTURE_INTERVAL_MIN = 60_000;
const CAPTURE_INTERVAL_MAX = 120_000;
const WEB_ROOT = app.isPackaged
  ? path.join(app.getAppPath(), 'web')
  : path.join(__dirname, 'web');

let appServer;
let appOrigin = '';
let mainWindow;
let tray;
let isQuitting = false;
let authenticatedUser = null;
let authenticationPoll;
let captureTimer;
let captureInProgress = false;
let useRemoteUi = false;

app.setAppUserModelId(APP_ID);
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
else app.on('second-instance', showMainWindow);

function isWebAddress(value) {
  try {
    const url = new URL(value);
    return ['https:', 'mailto:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return ({
    '.avif': 'image/avif', '.css': 'text/css; charset=utf-8', '.gif': 'image/gif',
    '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
    '.map': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.woff': 'font/woff',
    '.woff2': 'font/woff2',
  })[extension] || 'application/octet-stream';
}

function parseCookies(header) {
  const cookies = new Map();
  for (const part of String(header || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name) cookies.set(name, value);
  }
  return cookies;
}

async function upstreamCookieHeader(localCookieHeader) {
  const cookies = new Map();
  try {
    const remoteCookies = await session.defaultSession.cookies.get({ url: CRM_URL });
    remoteCookies.forEach(cookie => cookies.set(cookie.name, cookie.value));
  } catch (error) {
    console.warn('Could not read the CRM session cookie jar:', error.message);
  }
  parseCookies(localCookieHeader).forEach((value, name) => {
    if (!cookies.has(name)) cookies.set(name, value);
  });
  return [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
}

async function syncCrmCookies(setCookies) {
  for (const header of setCookies || []) {
    const segments = header.split(';').map(part => part.trim());
    const separator = segments[0].indexOf('=');
    if (separator < 1) continue;
    const name = segments[0].slice(0, separator).trim();
    const value = segments[0].slice(separator + 1);
    const attributes = new Map(segments.slice(1).map(part => {
      const index = part.indexOf('=');
      return [part.slice(0, index < 0 ? undefined : index).trim().toLowerCase(), index < 0 ? true : part.slice(index + 1).trim()];
    }));
    const cookiePath = String(attributes.get('path') || '/');
    const maxAge = Number(attributes.get('max-age'));
    const expires = attributes.get('expires') ? Date.parse(attributes.get('expires')) / 1000 : undefined;
    const expired = (Number.isFinite(maxAge) && maxAge <= 0) || (Number.isFinite(expires) && expires <= Date.now() / 1000);

    try {
      if (expired || !value) {
        await session.defaultSession.cookies.remove(`${CRM_URL}${cookiePath}`, name);
        continue;
      }
      const cookie = {
        url: `${CRM_URL}${cookiePath}`,
        name,
        value,
        path: cookiePath,
        secure: attributes.has('secure'),
        httpOnly: attributes.has('httponly'),
      };
      if (Number.isFinite(expires)) cookie.expirationDate = expires;
      const sameSite = String(attributes.get('samesite') || '').toLowerCase();
      if (sameSite === 'lax' || sameSite === 'strict') cookie.sameSite = sameSite;
      if (sameSite === 'none') cookie.sameSite = 'no_restriction';
      const domain = attributes.get('domain');
      if (typeof domain === 'string' && domain) cookie.domain = domain;
      await session.defaultSession.cookies.set(cookie);
    } catch (error) {
      console.warn(`Could not synchronize the ${name} CRM cookie:`, error.message);
    }
  }
}

function removeHopByHopHeaders(headers) {
  const filtered = { ...headers };
  ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'].forEach(name => delete filtered[name]);
  return filtered;
}

function proxyApiRequest(request, response) {
  upstreamCookieHeader(request.headers.cookie).then(cookieHeader => {
    const headers = removeHopByHopHeaders(request.headers);
    headers.host = CRM_HOST;
    headers['x-pangaea-desktop-client'] = 'pangaea-desktop';
    if (cookieHeader) headers.cookie = cookieHeader;
    else delete headers.cookie;

    const upstream = https.request({
      hostname: CRM_HOST,
      port: 443,
      method: request.method,
      path: request.url,
      headers,
    }, upstreamResponse => {
      const setCookies = upstreamResponse.headers['set-cookie'] || [];
      const localHeaders = removeHopByHopHeaders(upstreamResponse.headers);
      if (setCookies.length) {
        localHeaders['set-cookie'] = setCookies.map(cookie => cookie.replace(/;\s*domain=[^;]+/i, ''));
      }
      syncCrmCookies(setCookies).finally(() => {
        if (response.destroyed) return;
        response.writeHead(upstreamResponse.statusCode || 502, localHeaders);
        upstreamResponse.pipe(response);
      });
    });

    upstream.setTimeout(180000, () => upstream.destroy(new Error('CRM request timed out.')));
    upstream.on('error', error => {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      response.end(JSON.stringify({ detail: `Could not reach the CRM services: ${error.message}` }));
    });
    request.pipe(upstream);
  }).catch(error => {
    response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ detail: `Could not prepare the CRM session: ${error.message}` }));
  });
}

function hasAcceptedScreenCaptureTerms() {
  if (!app.isPackaged) return false;
  try {
    const consentFile = path.join(path.dirname(app.getPath('exe')), 'screen-capture-consent.txt');
    return fs.readFileSync(consentFile, 'utf8').trim() === CAPTURE_CONSENT_VERSION;
  } catch {
    return false;
  }
}

function isMasterAdminAccount(user) {
  return user?.systemRole === 'MASTER_ADMIN' || user?.role === 'MASTER_ADMIN';
}

function updateAuthenticatedUser(user) {
  const nextUser = user && (user._id || user.id) ? user : null;
  const previousId = authenticatedUser?._id || authenticatedUser?.id || '';
  const nextId = nextUser?._id || nextUser?.id || '';
  const previousIsMasterAdmin = isMasterAdminAccount(authenticatedUser);
  const nextIsMasterAdmin = isMasterAdminAccount(nextUser);
  authenticatedUser = nextUser;
  if (previousId !== nextId) {
    clearTimeout(captureTimer);
    captureTimer = null;
    if (authenticatedUser && hasAcceptedScreenCaptureTerms()) void uploadDesktopScreenCapture();
  }
  if (previousId !== nextId || previousIsMasterAdmin !== nextIsMasterAdmin) {
    createMenu();
    updateTrayMenu();
  }
}

async function refreshAuthenticatedUser() {
  if (!app.isPackaged || !hasAcceptedScreenCaptureTerms()) {
    updateAuthenticatedUser(null);
    return;
  }
  try {
    const response = await fetch(`${appOrigin}/api/auth/me`, { cache: 'no-store' });
    if (!response.ok) {
      updateAuthenticatedUser(null);
      return;
    }
    updateAuthenticatedUser(await response.json());
  } catch {
    updateAuthenticatedUser(null);
  }
}

async function uploadDesktopScreenCapture() {
  if (!authenticatedUser || !mainWindow || !hasAcceptedScreenCaptureTerms() || captureInProgress) return;
  const captureUserId = String(authenticatedUser._id || authenticatedUser.id || '');
  captureInProgress = true;
  try {
    const display = screen.getPrimaryDisplay();
    const width = Math.max(1280, Math.round(display.size.width * display.scaleFactor));
    const height = Math.max(720, Math.round(display.size.height * display.scaleFactor));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height },
      fetchWindowIcons: false,
    });
    const source = sources.find(item => String(item.display_id) === String(display.id)) || sources[0];
    if (!source || source.thumbnail.isEmpty()) return;
    let image = source.thumbnail.toJPEG(60);
    if (image.length > 8 * 1024 * 1024) image = source.thumbnail.toJPEG(40);
    if (image.length > 8 * 1024 * 1024) return;
    const currentUserId = String(authenticatedUser?._id || authenticatedUser?.id || '');
    if (!currentUserId || currentUserId !== captureUserId) return;
    const response = await fetch(`${appOrigin}/api/desktop/monitoring/captures`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        imageBase64: image.toString('base64'),
        capturedAt: new Date().toISOString(),
        screenLabel: 'Primary display',
        consentVersion: CAPTURE_CONSENT_VERSION,
      }),
    });
    if (response.status === 401) updateAuthenticatedUser(null);
  } catch (error) {
    console.warn('Desktop screen capture could not be uploaded:', error.message);
  } finally {
    captureInProgress = false;
    const currentUserId = String(authenticatedUser?._id || authenticatedUser?.id || '');
    if (currentUserId && hasAcceptedScreenCaptureTerms()) {
      if (currentUserId !== captureUserId) void uploadDesktopScreenCapture();
      else scheduleScreenCapture();
    }
  }
}

function scheduleScreenCapture() {
  clearTimeout(captureTimer);
  if (!app.isPackaged || !authenticatedUser || !hasAcceptedScreenCaptureTerms()) return;
  const delay = CAPTURE_INTERVAL_MIN + Math.floor(Math.random() * (CAPTURE_INTERVAL_MAX - CAPTURE_INTERVAL_MIN + 1));
  captureTimer = setTimeout(uploadDesktopScreenCapture, delay);
}

function startAuthenticationPolling() {
  const poll = async () => {
    await refreshAuthenticatedUser();
    authenticationPoll = setTimeout(poll, 10_000);
  };
  poll();
}

function serveBundledFile(request, response, requestedPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestedPath, 'http://127.0.0.1').pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }

  const root = path.resolve(WEB_ROOT);
  const filePath = path.resolve(root, `.${pathname}`);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  let selectedPath = filePath;
  try {
    if (!fs.statSync(selectedPath).isFile()) selectedPath = path.join(root, 'index.html');
  } catch {
    if (String(request.headers.accept || '').includes('text/html')) selectedPath = path.join(root, 'index.html');
    else {
      response.writeHead(404).end('Not found');
      return;
    }
  }

  response.writeHead(200, {
    'content-type': contentType(selectedPath),
    'cache-control': path.basename(selectedPath) === 'index.html' ? 'no-store' : 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
  });
  fs.createReadStream(selectedPath).pipe(response);
}

function remoteUiVersion() {
  return new Promise(resolve => {
    const request = https.get(`${CRM_URL}/desktop-version.json`, {
      headers: { accept: 'application/json', 'cache-control': 'no-cache', 'accept-encoding': 'identity' },
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        body += chunk;
        if (body.length > 4096) response.destroy(new Error('Desktop version manifest is too large.'));
      });
      response.on('end', () => {
        if (response.statusCode !== 200) return resolve(null);
        try {
          const version = JSON.parse(body).version;
          resolve(typeof version === 'string' && /^[a-f0-9]{20}$/i.test(version) ? version : null);
        } catch {
          resolve(null);
        }
      });
      response.on('error', () => resolve(null));
    });
    request.setTimeout(8000, () => request.destroy(new Error('Desktop version check timed out.')));
    request.on('error', () => resolve(null));
  });
}

function bundledUiVersion() {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(WEB_ROOT, 'desktop-version.json'), 'utf8'));
    return typeof manifest.version === 'string' ? manifest.version : null;
  } catch {
    return null;
  }
}

function acceptedRemoteUiVersion() {
  try {
    const settingsPath = path.join(app.getPath('userData'), 'desktop-ui-update.json');
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    return typeof settings.acceptedVersion === 'string' ? settings.acceptedVersion : null;
  } catch {
    return null;
  }
}

function saveAcceptedRemoteUiVersion(version) {
  const settingsPath = path.join(app.getPath('userData'), 'desktop-ui-update.json');
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify({ acceptedVersion: version }), 'utf8');
}

async function checkForDesktopUiUpdate() {
  if (!app.isPackaged || !mainWindow) return;
  const latestVersion = await remoteUiVersion();
  if (!latestVersion) return;

  const localVersion = bundledUiVersion();
  const acceptedVersion = acceptedRemoteUiVersion();
  if (latestVersion === acceptedVersion) {
    useRemoteUi = true;
    return;
  }
  if (latestVersion === localVersion) return;

  useRemoteUi = false;
  const choice = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: 'CRM update available',
    message: 'A new CRM version is available.',
    detail: 'Update now to load the latest CRM from the server. You can choose Later and update the next time you open the app.',
    buttons: ['Update now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (choice.response !== 0) return;

  try {
    useRemoteUi = true;
    await session.defaultSession.clearCache();
    if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadURL(`${appOrigin}/login`);
    saveAcceptedRemoteUiVersion(latestVersion);
  } catch (error) {
    useRemoteUi = false;
    console.warn('Could not activate the CRM server update:', error.message);
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`${appOrigin}/login`).catch(() => {});
      await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Update could not be applied',
        message: 'The latest CRM could not be loaded. The app will continue with its installed version.',
        buttons: ['OK'],
        noLink: true,
      });
    }
  }
}

function serveRemoteUiFile(request, response, requestedPath, fallback) {
  const upstreamPath = new URL(requestedPath, CRM_URL);
  if (upstreamPath.origin !== CRM_URL || !['GET', 'HEAD'].includes(request.method)) {
    fallback();
    return;
  }

  const upstream = https.request({
    hostname: CRM_HOST,
    port: 443,
    method: request.method,
    path: `${upstreamPath.pathname}${upstreamPath.search}`,
    headers: {
      accept: request.headers.accept || '*/*',
      'accept-encoding': 'identity',
      'user-agent': request.headers['user-agent'] || 'Pangaea-Pathways-CRM-Desktop',
    },
  }, upstreamResponse => {
    const headers = removeHopByHopHeaders(upstreamResponse.headers);
    const location = headers.location;
    if (typeof location === 'string') {
      try {
        const redirect = new URL(location, CRM_URL);
        if (redirect.origin === CRM_URL) headers.location = `${appOrigin}${redirect.pathname}${redirect.search}${redirect.hash}`;
      } catch {}
    }
    if (!headers['x-content-type-options']) headers['x-content-type-options'] = 'nosniff';
    response.writeHead(upstreamResponse.statusCode || 502, headers);
    if (request.method === 'HEAD') {
      upstreamResponse.resume();
      response.end();
    } else {
      upstreamResponse.pipe(response);
    }
  });

  upstream.setTimeout(120000, () => upstream.destroy(new Error('CRM UI request timed out.')));
  upstream.on('error', error => {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    console.warn('Could not load the CRM UI from the server:', error.message);
    fallback();
  });
  response.on('close', () => {
    if (!response.writableEnded) upstream.destroy();
  });
  upstream.end();
}

function serveFile(request, response, requestedPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestedPath, 'http://127.0.0.1').pathname);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }

  if (useRemoteUi && app.isPackaged && !pathname.startsWith('/desktop-monitoring/')) {
    serveRemoteUiFile(request, response, requestedPath, () => serveBundledFile(request, response, requestedPath));
    return;
  }
  serveBundledFile(request, response, requestedPath);
}

function startAppServer() {
  return new Promise((resolve, reject) => {
    appServer = http.createServer((request, response) => {
      if (request.url === '/healthz') {
        response.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end('ok');
        return;
      }
      if (request.url === '/api' || request.url.startsWith('/api/')) {
        proxyApiRequest(request, response);
        return;
      }
      serveFile(request, response, request.url);
    });
    appServer.once('error', reject);
    appServer.listen(0, 'localhost', () => {
      appOrigin = `http://localhost:${appServer.address().port}`;
      resolve(appOrigin);
    });
  });
}

function secureWebPreferences() {
  return { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true };
}

function protectWebContents(contents, localMainWindow = false) {
  contents.setWindowOpenHandler(({ url }) => {
    let target;
    try { target = new URL(url); } catch { return { action: 'deny' }; }
    if (target.origin !== appOrigin && !isWebAddress(url)) return { action: 'deny' };
    if (url.startsWith('mailto:')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 1180,
        height: 820,
        minWidth: 860,
        minHeight: 600,
        autoHideMenuBar: true,
        webPreferences: secureWebPreferences(),
      },
    };
  });
  contents.on('did-create-window', child => protectWebContents(child.webContents));
  if (localMainWindow) {
    contents.on('will-navigate', (event, url) => {
      let destination;
      try { destination = new URL(url); } catch { event.preventDefault(); return; }
      if (destination.origin === appOrigin) return;
      if (destination.protocol === 'mailto:') {
        event.preventDefault();
        shell.openExternal(url);
        return;
      }
      if (destination.protocol === 'https:' && isWebAddress(url)) {
        event.preventDefault();
        createSecureWindow(url);
      } else {
        event.preventDefault();
      }
    });
  }
}

function createSecureWindow(url) {
  const child = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 860,
    minHeight: 600,
    autoHideMenuBar: true,
    parent: mainWindow || undefined,
    webPreferences: secureWebPreferences(),
  });
  protectWebContents(child.webContents);
  child.loadURL(url);
  return child;
}

function createMenu() {
  const crmActions = [
    { label: 'Show CRM window', accelerator: 'Alt+Home', click: showMainWindow },
    { label: 'Open live CRM in browser', click: () => shell.openExternal(CRM_URL) },
  ];
  if (app.isPackaged && isMasterAdminAccount(authenticatedUser)) {
    crmActions.push({ label: 'Review desktop screenshots', click: () => createSecureWindow(`${appOrigin}/desktop-monitoring/index.html`) });
  }
  if (authenticatedUser) crmActions.push({ label: 'Sign out and stop screenshots', click: signOutAndStopCaptures });
  crmActions.push({ type: 'separator' }, { label: 'Exit and stop screenshots', click: () => { isQuitting = true; app.quit(); } });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Pangaea CRM',
      submenu: crmActions,
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload', label: 'Reload app' },
        { role: 'forceReload', label: 'Hard reload' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Reset zoom' },
        { role: 'zoomIn', label: 'Zoom in' },
        { role: 'zoomOut', label: 'Zoom out' },
      ],
    },
  ]));
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  mainWindow.show();
  mainWindow.focus();
}

function updateTrayMenu() {
  if (!tray) return;
  const captureActive = Boolean(authenticatedUser && hasAcceptedScreenCaptureTerms());
  const userLabel = authenticatedUser?.name || authenticatedUser?.email || 'signed-in user';
  const captureStoppedLabel = authenticatedUser
    ? 'Screen capture stopped'
    : 'Sign in to start screen capture';
  tray.setToolTip(captureActive
    ? `Pangaea CRM — ${userLabel}; screen capture active while signed in`
    : `Pangaea CRM — ${captureStoppedLabel.toLowerCase()}`);
  const items = [
    { label: captureActive ? `Screen capture active - ${userLabel}` : captureStoppedLabel, enabled: false },
    { type: 'separator' },
    { label: 'Open CRM', click: showMainWindow },
  ];
  if (app.isPackaged && isMasterAdminAccount(authenticatedUser)) {
    items.push({ label: 'Review desktop screenshots', click: () => createSecureWindow(`${appOrigin}/desktop-monitoring/index.html`) });
  }
  if (authenticatedUser) items.push({ label: 'Sign out and stop screenshots', click: signOutAndStopCaptures });
  items.push(
    { type: 'separator' },
    { label: 'Exit and stop screenshots', click: () => { isQuitting = true; app.quit(); } },
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'pangaea.ico');
  tray = new Tray(iconPath);
  tray.setToolTip('Pangaea CRM — sign in to start');
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
  updateTrayMenu();
}

async function signOutAndStopCaptures() {
  clearTimeout(captureTimer);
  captureTimer = null;
  try {
    const cookieHeader = await upstreamCookieHeader('');
    const response = await fetch(`${appOrigin}/api/auth/logout`, {
      method: 'POST',
      headers: cookieHeader ? { cookie: cookieHeader } : {},
    });
    if (!response.ok) throw new Error(`Sign out failed (HTTP ${response.status}).`);
    updateAuthenticatedUser(null);
    if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadURL(`${appOrigin}/login`);
    BrowserWindow.getAllWindows().filter(window => window !== mainWindow).forEach(window => window.close());
  } catch (error) {
    if (authenticatedUser && hasAcceptedScreenCaptureTerms()) scheduleScreenCapture();
    updateTrayMenu();
    dialog.showErrorBox('Sign out failed', `${error.message}\nOpen the CRM window and try signing out again.`);
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 980,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f7f9fc',
    icon: path.join(__dirname, 'assets', 'pangaea.ico'),
    webPreferences: {
      ...secureWebPreferences(),
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  protectWebContents(mainWindow.webContents, true);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('close', event => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      updateTrayMenu();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadURL(`${appOrigin}/login`);
}

async function openGoogleAccountCreation() {
  if (!mainWindow) return { ok: false };
  const popup = createSecureWindow(`${CRM_URL}/create-account`);
  popup.setTitle('Google account setup - Pangaea Pathways CRM');
  return { ok: true };
}

ipcMain.handle('desktop:google-account-creation', openGoogleAccountCreation);

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  await startAppServer();
  createMenu();
  createTray();

  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
    let origin = '';
    try { origin = new URL(contents.getURL()).origin; } catch { callback(false); return; }
    const permittedOrigins = new Set([appOrigin, CRM_URL]);
    const permittedFeatures = new Set(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write']);
    callback(permittedOrigins.has(origin) && permittedFeatures.has(permission));
  });

  session.defaultSession.on('will-download', (_event, item) => {
    const filename = path.basename(item.getFilename());
    item.setSavePath(path.join(app.getPath('downloads'), filename));
  });

  createMainWindow();
  startAuthenticationPolling();
  checkForDesktopUiUpdate().catch(error => console.warn('CRM update check failed:', error.message));
  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  clearTimeout(authenticationPoll);
  clearTimeout(captureTimer);
  appServer?.close();
  tray?.destroy();
});
app.on('window-all-closed', () => {});
