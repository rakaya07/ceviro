const { app, BrowserWindow, ipcMain, dialog, shell, protocol, screen, Menu, nativeTheme, nativeImage } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const video = require('./video');
const compress = require('./compress');
const frames = require('./frames');
const { IMG, FORMATS, VID, expand, saveNew, stemOf } = require('./files');
const { parseLink } = require('./link');

app.setPath('userData', process.env.CEVIRIO_DATA || path.join(app.getPath('appData'), 'Cevirio'));
app.setAppUserModelId('com.cevirio.app');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const queueDir = path.join(app.getPath('userData'), 'queue');
const settingsFile = path.join(app.getPath('userData'), 'settings.json');
const settings = { format: 'webp', quality: 75, lossless: false, maxSide: 0, videoDir: '' };
try { Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile, 'utf8'))); } catch {}

let mainWin = null, miniWin = null;
const pending = { main: [], mini: [] }; // files waiting for a page that is still loading
const ready = { main: false, mini: false };

async function drainQueue() {
  let names = [];
  try { names = (await fsp.readdir(queueDir)).filter((n) => n.endsWith('.job')).sort(); } catch {}
  const jobs = {};
  for (const n of names) {
    const f = path.join(queueDir, n);
    try {
      const [mode, ...rest] = (await fsp.readFile(f, 'utf8')).split('\n');
      await fsp.unlink(f);
      (jobs[mode] ??= []).push(rest.join('\n'));
    } catch {}
  }
  for (const format of FORMATS) if (jobs[format]) {
    const files = (await expand(jobs[format], 'image', format)).filter((f) => f.kind === 'image');
    openMini(); send('mini', 'files', { format, files });
  }
  for (const [mode, kind] of [['open', 'image'], ['video', 'video'], ['frames', 'video']])
    if (jobs[mode]) { openMain(); send('main', mode === 'frames' ? 'frames' : 'files', await expand(jobs[mode], kind)); }
  return names.length;
}

function send(which, channel, data) {
  const w = which === 'main' ? mainWin : miniWin;
  if (ready[which] && w) w.webContents.send(channel, data);
  else pending[which].push([channel, data]);
}

const prefs = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false };
function lock(w) {
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
}
const overlay = () => ({ color: nativeTheme.shouldUseDarkColors ? '#1c1f21' : '#f5f6f6', symbolColor: nativeTheme.shouldUseDarkColors ? '#eceff0' : '#16191a', height: 47 });
nativeTheme.on('updated', () => { try { mainWin?.setTitleBarOverlay(overlay()); } catch {} });
function openMain() {
  if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); return; }
  ready.main = false;
  mainWin = new BrowserWindow({ width: 1240, height: 780, minWidth: 980, minHeight: 600, title: 'Cevirio',
    titleBarStyle: 'hidden', titleBarOverlay: overlay(), backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1f21' : '#f5f6f6', webPreferences: prefs });
  lock(mainWin);
  mainWin.loadURL('app://ui/index.html');
  mainWin.on('closed', () => { mainWin = null; ready.main = false; video.cancelAll(); });
}
function openMini() {
  if (miniWin) return;
  ready.mini = false;
  const { workArea: a } = screen.getPrimaryDisplay();
  const [width, height] = [360, 132];
  miniWin = new BrowserWindow({ width, height, x: a.x + a.width - width - 16, y: a.y + a.height - height - 16,
    frame: false, resizable: false, alwaysOnTop: true, title: 'Cevirio', show: false, webPreferences: prefs });
  lock(miniWin);
  miniWin.once('ready-to-show', () => miniWin?.showInactive());
  miniWin.loadURL('app://ui/mini.html');
  miniWin.on('closed', () => { miniWin = null; ready.mini = false; });
}

const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => {
  if (!e.senderFrame?.url.startsWith('app://ui/')) throw new Error('denied');
  try { return { ok: await fn(e, ...a) }; } catch (err) { return { error: err.message || String(err) }; }
});

handle('ready', (e) => {
  const which = e.sender === mainWin?.webContents ? 'main' : 'mini';
  ready[which] = true;
  for (const [ch, d] of pending[which].splice(0)) e.sender.send(ch, d);
});
handle('settings', () => settings);
handle('set', (_e, patch) => {
  if ('quality' in patch) settings.quality = Math.min(100, Math.max(0, Math.round(+patch.quality) || 0));
  if (FORMATS.includes(patch.format)) settings.format = patch.format;
  if ('maxSide' in patch) settings.maxSide = Math.max(0, Math.round(+patch.maxSide) || 0);
  if ('lossless' in patch) settings.lossless = !!patch.lossless;
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(settings));
});
handle('expand', (_e, paths, kind) => expand(paths, kind));
handle('pick', async (_e, folder, kind) => {
  const filter = kind === 'video'
    ? { name: 'Video', extensions: ['mp4', 'm4v', 'mov', 'mkv', 'avi', 'webm', 'wmv', '3gp', 'flv', 'mts', 'm2ts'] }
    : { name: 'Resim', extensions: ['png', 'jpg', 'jpeg', 'jfif', 'webp'] };
  const r = await dialog.showOpenDialog(mainWin, {
    properties: folder ? ['openDirectory'] : ['openFile', 'multiSelections'], filters: folder ? [] : [filter] });
  return expand(r.filePaths, kind);
});
const mustBeImage = (p) => { if (!IMG.test(p)) throw new Error('Desteklenmeyen dosya'); };
handle('read', (_e, p) => { mustBeImage(p); return fsp.readFile(p); });
// Windows makes thumbnails for images and videos itself; null means that the page draws its own.
handle('thumb', async (_e, p) => {
  if (!IMG.test(p) && !VID.test(p)) return null;
  try { const i = await nativeImage.createThumbnailFromPath(p, { width: 144, height: 144 }); return i.isEmpty() ? null : i.toDataURL(); } catch { return null; }
});
handle('save', (_e, src, data, format) => {
  mustBeImage(src);
  if (!FORMATS.includes(format)) throw new Error('Desteklenmeyen biçim');
  return saveNew(stemOf(src), '.' + format, Buffer.from(data));
});
handle('reveal', (_e, p) => shell.showItemInFolder(p));
handle('close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());

const videoDir = () => settings.videoDir || app.getPath('downloads');
handle('v:state', async () => ({ missing: video.missing().map((d) => d.name), dir: videoDir(), instagram: await video.loggedIn() }));
handle('v:install', (e, only) => video.install((p) => e.sender.isDestroyed() || e.sender.send('v:install', p), only));
handle('v:playlist', (_e, url) => video.playlist(url));
handle('c:ready', () => !video.missing().some((d) => d.check === 'ffmpeg'));
handle('c:start', (e, o) => {
  if (!VID.test(o.path)) throw new Error('Desteklenmeyen dosya');
  return compress(o, (p) => e.sender.isDestroyed() || e.sender.send('v:progress', p));
});

// ---- frames ----
// The page can only play files that were probed here; it gets an opaque id, not a path.
const media = new Map();
const mustBeVideo = (p) => { if (!VID.test(p)) throw new Error('Desteklenmeyen dosya'); };
handle('f:probe', async (_e, p) => {
  mustBeVideo(p);
  const id = crypto.randomUUID(), info = await frames.probe(id, p);
  media.set(id, p);
  return { ...info, url: 'app://media/' + id };
});
handle('f:one', (_e, o) => { mustBeVideo(o.path); return frames.single(o); });
handle('f:many', (e, o) => { mustBeVideo(o.path); return frames.many(o, (p) => e.sender.isDestroyed() || e.sender.send('v:progress', p)); });
const MEDIA_TYPES = { webm: 'video/webm', mkv: 'video/x-matroska' };
async function serveMedia(req) {
  const p = media.get(new URL(req.url).pathname.slice(1));
  if (!p) return new Response('', { status: 404 });
  const { size } = await fsp.stat(p);
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || '');
  const start = m ? +m[1] : 0, end = m && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (start > end) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
  const headers = { 'content-type': MEDIA_TYPES[path.extname(p).slice(1).toLowerCase()] || 'video/mp4', 'accept-ranges': 'bytes', 'content-length': String(end - start + 1) };
  if (m) headers['content-range'] = `bytes ${start}-${end}/${size}`;
  return new Response(Readable.toWeb(fs.createReadStream(p, { start, end })), { status: m ? 206 : 200, headers });
}

// Chrome loads the extension from a visible folder that survives app updates.
const extSrc = () => app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(__dirname, '..', 'extension');
const extDir = () => path.join(app.getPath('documents'), 'Cevirio Chrome Eklentisi');
const copyExtension = () => fs.cpSync(extSrc(), extDir(), { recursive: true, force: true });
handle('ext:open', async () => { copyExtension(); await shell.openPath(extDir()); return extDir(); });
handle('v:update', () => video.update(true));
handle('v:info', (_e, url) => video.info(url));
handle('v:download', (e, o) => video.download({ ...o, dir: videoDir() }, (p) => e.sender.isDestroyed() || e.sender.send('v:progress', p)));
handle('v:cancel', (_e, id) => video.cancel(id));
handle('v:login', () => video.login(mainWin));
handle('v:logout', () => video.logout());
handle('v:dir', async () => {
  const r = await dialog.showOpenDialog(mainWin, { properties: ['openDirectory', 'createDirectory'], defaultPath: videoDir() });
  if (r.filePaths[0]) { settings.videoDir = r.filePaths[0]; fs.writeFileSync(settingsFile, JSON.stringify(settings)); }
  return videoDir();
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const start = async (argv) => {
    const n = await drainQueue();
    const link = argv.map((a) => (a.startsWith('cevirio:') ? parseLink(a) : null)).find(Boolean);
    if (link) send('main', 'link', link);
    if (!argv.includes('--queue')) openMain();
    else if (!n && !mainWin && !miniWin) app.quit();
  };
  app.on('second-instance', (_e, argv) => start(argv));
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    video.cancelAll();
    // A right-click that arrived while we were closing must not be lost.
    try { if (fs.readdirSync(queueDir).some((n) => n.endsWith('.job'))) app.relaunch({ args: ['--queue'] }); } catch {}
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const root = path.join(__dirname, '..', 'dist-ui');
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
    protocol.handle('app', async (req) => {
      if (new URL(req.url).host === 'media') return serveMedia(req).catch(() => new Response('', { status: 404 }));
      const f = path.join(root, path.normalize(decodeURIComponent(new URL(req.url).pathname)));
      if (!f.startsWith(root + path.sep)) return new Response('', { status: 403 });
      try { return new Response(await fsp.readFile(f), { headers: { 'content-type': types[path.extname(f)] || 'application/octet-stream' } }); }
      catch { return new Response('', { status: 404 }); }
    });
    try { if (fs.existsSync(extDir())) copyExtension(); } catch {}
    start(process.argv);
  });
}
