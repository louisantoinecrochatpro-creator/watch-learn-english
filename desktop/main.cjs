/**
 * Appli PC et Mac (maquettes 17 et 18) : une fenêtre qui affiche l'appli du site, sans rien d'autre.
 * - La connexion Google se fait dans le navigateur (Google l'interdit dans une fenêtre d'appli).
 * - PC : le désinstalleur lance cette appli avec « --uninstall » ; elle demande le code d'un parent
 *   et répond par son code de sortie : 0 = on peut désinstaller, 1 = non.
 */
const { app, BrowserWindow, ipcMain, Menu, net, session, shell } = require('electron');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { waitForToken } = require('./signin.cjs');
const pkg = require('./package.json');

/** « wleUrl » n'existe que dans les versions de test (voir README.md). */
const APP_URL = pkg.wleUrl || (!app.isPackaged && process.env.WLE_URL) || 'https://watch-learn-english.web.app/app';
const ORIGIN = new URL(APP_URL).origin;
const RELEASES = 'https://github.com/louisantoinecrochatpro-creator/watch-learn-english/releases/';
const uninstalling = process.argv.includes('--uninstall');
/** « wleOlder » : fichier pour vieux ordinateurs (older-mac.json, older-pc.json) ; ses mises à jour restent dans cette version. */
/** Versions de test seulement : { port } permet de piloter la fenêtre, et le navigateur ne s'ouvre pas. */
const test = pkg.wleTest;
if (test) app.commandLine.appendSwitch('remote-debugging-port', String(test.port));

let win = null;
/** Le bon code a été tapé : le désinstalleur peut continuer. */
let allowed = false;

/* ---------- Protection (fiche de cet ordinateur) ---------- */

const guardFile = () => path.join(app.getPath('userData'), 'guard.json');

function readGuard() {
  try {
    const g = JSON.parse(fs.readFileSync(guardFile(), 'utf8'));
    if (/^[0-9a-f]{32}$/.test(g.device)) return { device: g.device, armed: g.armed === true };
  } catch {
    // Première ouverture.
  }
  const fresh = { device: randomBytes(16).toString('hex'), armed: false };
  writeGuard(fresh);
  return fresh;
}

function writeGuard(g) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(guardFile(), JSON.stringify(g));
}

const arm = (armed) => writeGuard({ ...readGuard(), armed });

/** Même forme que l'appli Android (src/native/guard.ts). Sur PC, il n'y a aucun réglage à faire. */
const guardState = () => ({
  kind: 'desktop',
  admin: true,
  service: true,
  ...readGuard(),
  asking: uninstalling && !allowed,
  model: process.platform === 'darwin' ? 'Mac' : 'Windows PC',
  sdkInt: 0,
});

/* ---------- Appels autorisés depuis la page ---------- */

/** Seule la page de l'appli peut appeler ces fonctions, jamais un cadre (lecteur YouTube). */
function handle(name, work) {
  ipcMain.handle(`wle:${name}`, (event, ...args) => {
    const frame = event.senderFrame;
    if (!win || event.sender !== win.webContents || !frame || frame.parent || new URL(frame.url).origin !== ORIGIN) {
      throw new Error('Not allowed');
    }
    return work(...args);
  });
}

const openBrowser = async (url) => (test ? fs.writeFileSync(path.join(app.getPath('userData'), 'opened.txt'), url) : shell.openExternal(url));

function registerCalls() {
  handle('signIn', () => waitForToken({ origin: ORIGIN, search: new URL(APP_URL).search, win, open: openBrowser }));
  handle('download', async (url) => {
    if (typeof url !== 'string' || !url.startsWith(`${RELEASES}download/`)) throw new Error('Not allowed');
    await openBrowser(url);
  });
  handle('guard:state', guardState);
  handle('guard:arm', () => {
    arm(true);
    return guardState();
  });
  handle('guard:off', () => {
    arm(false);
  });
  handle('guard:uninstall', () => {
    if (!uninstalling) return;
    allowed = true;
    arm(false);
    setImmediate(() => app.exit(0));
  });
  handle('guard:leave', () => {
    if (uninstalling) setImmediate(() => app.exit(1));
  });
}

/* ---------- Fenêtre ---------- */

function openWindow() {
  win = new BrowserWindow({
    width: uninstalling ? 520 : 1280,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    show: false,
    minimizable: !uninstalling,
    alwaysOnTop: uninstalling,
    backgroundColor: '#FAF6EE',
    title: 'Watch & Learn English',
    icon: process.platform === 'win32' ? path.join(__dirname, 'build', 'icon.png') : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      additionalArguments: [`--wle-version=${app.getVersion()}`, ...(pkg.wleOlder ? ['--wle-older'] : [])],
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => (win = null));

  const page = win.webContents;
  // L'enfant reste dans l'appli : ni autre site, ni nouvelle fenêtre (liens du lecteur YouTube compris).
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Les anciens moteurs (vieux PC et vieux Mac) donnent l'adresse à part, pas dans « event ».
  const stay = (event, url, _inPlace, isMainFrame) => {
    if ((event.isMainFrame ?? isMainFrame) === false) return;
    if (new URL(event.url ?? url).origin !== ORIGIN) event.preventDefault();
  };
  page.on('will-navigate', stay);
  page.on('will-redirect', stay);
  // Pas d'Internet : une petite page avec « Try again » (elle revient à l'appli d'elle-même aussi).
  page.on('did-fail-load', (_e, code, _text, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) void win?.loadFile(path.join(__dirname, 'offline.html'), { query: { to: APP_URL } });
  });
  void win.loadURL(APP_URL);
}

/** Autorisations demandées par la page : plein écran et « Copy », rien d'autre (ni micro, ni caméra, ni position). */
function lockSession() {
  const allow = new Set(['fullscreen', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(allow.has(permission)));
}

/* ---------- Sous-titres façon Netflix (maquettes 49 à 51) ---------- */

/** Un texte d'une heure pèse environ 1 Mo : au-delà de 5, ce n'est pas un sous-titre. */
const MAX_TEXT = 5_000_000;

/** Lit une adresse de YouTube, comme son lecteur vient de le faire. */
function readAgain(url) {
  return new Promise((done, fail) => {
    const request = net.request({ url, session: session.defaultSession });
    request.on('response', (response) => {
      const parts = [];
      let size = 0;
      response.on('data', (part) => {
        size += part.length;
        if (size > MAX_TEXT) request.abort();
        else parts.push(part);
      });
      response.on('error', fail);
      response.on('end', () => (response.statusCode === 200 ? done(Buffer.concat(parts).toString('utf8')) : fail(new Error(String(response.statusCode)))));
    });
    request.on('error', fail);
    request.on('abort', () => fail(new Error('Too long')));
    request.end();
  });
}

/**
 * La page n'a pas le droit de voir le texte que YouTube envoie à son lecteur. L'appli relit la même adresse et le
 * lui donne : elle en fait ses propres sous-titres (src/subtitles). Rien d'autre n'est lu.
 */
function watchCaptions() {
  const last = new Map();
  const urls = ['https://www.youtube.com/api/timedtext*', 'https://www.youtube-nocookie.com/api/timedtext*'];
  session.defaultSession.webRequest.onCompleted({ urls }, ({ url, statusCode }) => {
    // Notre propre relecture passe ici aussi : une même adresse n'est lue qu'une fois par minute.
    if (statusCode !== 200 || Date.now() - (last.get(url) ?? 0) < 60_000) return;
    if (last.size > 50) last.clear();
    last.set(url, Date.now());
    readAgain(url).then(
      (body) => win?.webContents.send('wle:captions', { url, body }),
      () => undefined, // les sous-titres de YouTube restent à l'écran
    );
  });
}

if (process.platform === 'win32') app.setAppUserModelId('com.watchlearnenglish.desktop');

if (uninstalling && !readGuard().armed) {
  // Jamais protégé, ou protection coupée par un parent : rien à demander.
  app.exit(0);
} else if (!uninstalling && !app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    lockSession();
    watchCaptions();
    registerCalls();
    openWindow();
    app.on('activate', () => win ?? openWindow());
  });
  app.on('window-all-closed', () => {
    // Fenêtre du code fermée : on ne désinstalle pas, sauf si un parent vient de couper la protection.
    if (uninstalling) app.exit(allowed || !readGuard().armed ? 0 : 1);
    else if (process.platform !== 'darwin') app.quit();
  });
}
