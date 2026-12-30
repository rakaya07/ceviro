// Video tools: download yt-dlp / ffmpeg / deno on first use, then drive yt-dlp.
const { app, net, BrowserWindow, session } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const win = process.platform === 'win32';
const X = win ? '.exe' : '';
const bin = () => path.join(app.getPath('userData'), 'bin');
const tool = (n) => path.join(bin(), n + X);
const GH = 'https://github.com/';
const DOWNLOADS = [
  { name: 'yt-dlp', check: 'yt-dlp', file: 'yt-dlp.exe',
    url: GH + 'yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe',
    sums: GH + 'yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS' },
  { name: 'FFmpeg', check: 'ffmpeg', file: 'ffmpeg-master-latest-win64-gpl-shared.zip', zip: true,
    url: GH + 'yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl-shared.zip',
    sums: GH + 'yt-dlp/FFmpeg-Builds/releases/latest/download/checksums.sha256' },
  { name: 'Deno', check: 'deno', file: 'deno-x86_64-pc-windows-msvc.zip', zip: true,
    url: GH + 'denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip',
    sums: GH + 'denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip.sha256sum' },
];

const missing = () => DOWNLOADS.filter((d) => !fs.existsSync(tool(d.check)));

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, ...opts });
    let err = '';
    p.stderr?.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(err || `${path.basename(cmd)}: ${c}`))));
  });
}

let installing = null;
function install(progress, only) {
  installing ??= doInstall(progress, only).finally(() => (installing = null));
  return installing;
}
async function doInstall(progress, only) {
  fs.mkdirSync(bin(), { recursive: true });
  const todo = missing().filter((d) => !only || only.includes(d.check));
  for (const [i, d] of todo.entries()) {
    const label = `${d.name} (${i + 1}/${todo.length})`;
    progress({ label, pct: 0 });
    const sums = await (await net.fetch(d.sums)).text();
    const line = sums.split('\n').find((l) => l.includes(d.file)) || sums;
    const want = line.match(/\b[0-9a-f]{64}\b/i)?.[0].toLowerCase();
    // Deno publishes a PowerShell-style file with the hash on its own line.
    const expected = want || sums.match(/\b[0-9a-f]{64}\b/i)?.[0].toLowerCase();
    if (!expected) throw new Error(d.name + ': doğrulama bilgisi alınamadı');

    const res = await net.fetch(d.url);
    if (!res.ok) throw new Error(`${d.name}: indirilemedi (${res.status})`);
    const total = +res.headers.get('content-length') || 0;
    const part = path.join(bin(), d.file + '.part');
    const out = fs.createWriteStream(part);
    const hash = crypto.createHash('sha256');
    let got = 0;
    try {
      for await (const chunk of res.body) {
        const b = Buffer.from(chunk);
        hash.update(b); got += b.length;
        if (!out.write(b)) await new Promise((r) => out.once('drain', r));
        if (total) progress({ label, pct: (got / total) * 100 });
      }
    } finally { await new Promise((r) => out.end(r)); }
    if (hash.digest('hex') !== expected) {
      fs.rmSync(part, { force: true });
      throw new Error(d.name + ': dosya doğrulanamadı, tekrar dene');
    }
    if (!d.zip) { fs.renameSync(part, path.join(bin(), d.file)); continue; }
    const tmp = path.join(bin(), 'unzip-' + d.check);
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp);
    // Windows 10+ ships bsdtar, which reads zip archives.
    await run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', part, '-C', tmp]);
    const files = fs.readdirSync(tmp, { recursive: true }).filter((f) => /\.(exe|dll)$/i.test(f));
    // The checked tool goes last, so its presence means that the set is complete.
    files.sort((a, b) => (path.basename(a) === d.check + '.exe') - (path.basename(b) === d.check + '.exe'));
    for (const f of files) fs.renameSync(path.join(tmp, f), path.join(bin(), path.basename(f)));
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(part, { force: true });
  }
  touchUpdate();
}

const stamp = () => path.join(bin(), 'updated');
const touchUpdate = () => fs.writeFileSync(stamp(), '');
async function update(force) {
  if (!win) return;
  const age = fs.existsSync(stamp()) ? Date.now() - fs.statSync(stamp()).mtimeMs : Infinity;
  if (!force && age < 3 * 864e5) return;
  try { await run(tool('yt-dlp'), ['--ignore-config', '-U']); touchUpdate(); }
  catch (e) { if (force) throw e; }
}

// ---- Instagram login: a real login window whose cookies are handed to yt-dlp ----
const IG = 'persist:instagram';
const igCookies = async () =>
  (await session.fromPartition(IG).cookies.get({})).filter((c) => /(^|\.)instagram\.com$/.test(c.domain));
const loggedIn = async () => (await igCookies()).some((c) => c.name === 'sessionid' && c.value);
async function login(parent) {
  const w = new BrowserWindow({
    parent, width: 480, height: 760, autoHideMenuBar: true, title: 'Instagram',
    webPreferences: { partition: IG, sandbox: true },
  });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.loadURL('https://www.instagram.com/accounts/login/').catch(() => {});
  const timer = setInterval(async () => { if (await loggedIn()) w.close(); }, 1000);
  await new Promise((r) => w.once('closed', r));
  clearInterval(timer);
  return loggedIn();
}
const logout = () => session.fromPartition(IG).clearStorageData();

async function withCookies(url, fn) {
  if (!/(^|\.)instagram\.com$/.test(new URL(url).hostname) || !(await loggedIn())) return fn([]);
  const file = path.join(app.getPath('temp'), `cevirio-${crypto.randomUUID()}.txt`);
  const rows = (await igCookies()).map((c) => [
    c.domain, c.domain.startsWith('.') ? 'TRUE' : 'FALSE', c.path, c.secure ? 'TRUE' : 'FALSE',
    Math.floor(c.expirationDate || 0), c.name, c.value].join('\t'));
  fs.writeFileSync(file, '# Netscape HTTP Cookie File\n' + rows.join('\n') + '\n', { mode: 0o600 });
  try { return await fn(['--cookies', file]); } finally { fs.rmSync(file, { force: true }); }
}

function checkUrl(s) {
  const u = new URL(s);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Geçersiz bağlantı');
  return u.href;
}

const base = () => ['--ignore-config', '--no-playlist', '--playlist-items', '1', '--encoding', 'utf-8',
  '--ffmpeg-location', bin(), '--js-runtimes', 'deno:' + tool('deno')];

const jobs = new Map();
const ytdlp = (id, args, onLine) => runJob(id, tool('yt-dlp'), args, onLine);
function runJob(id, cmd, args, onLine, opts = {}, explain = friendly) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, detached: !win, ...opts });
    const job = { p, cancelled: false };
    jobs.set(id, job);
    let out = '', err = '';
    const feed = (stream, sink) => {
      let buf = '';
      stream.setEncoding('utf8');
      stream.on('data', (d) => {
        sink(d); buf += d;
        const lines = buf.split(/[\r\n]+/); buf = lines.pop();
        if (onLine) lines.forEach(onLine);
      });
      stream.on('end', () => { if (buf && onLine) onLine(buf); });
    };
    feed(p.stdout, (d) => (out += d));
    feed(p.stderr, (d) => (err = (err + d).slice(-20000)));
    p.on('error', (e) => { jobs.delete(id); reject(e); });
    p.on('close', (code) => {
      jobs.delete(id);
      if (job.cancelled) reject(new Error('İptal edildi'));
      else if (code) reject(new Error(explain(err)));
      else resolve(out);
    });
  });
}
function cancel(id) {
  const j = jobs.get(id);
  if (!j) return;
  j.cancelled = true;
  if (win) spawn('taskkill', ['/pid', String(j.p.pid), '/T', '/F'], { windowsHide: true });
  else try { process.kill(-j.p.pid, 'SIGKILL'); } catch {}
}
const cancelAll = () => [...jobs.keys()].forEach(cancel);

function friendly(err) {
  const line = err.split('\n').filter((l) => l.startsWith('ERROR')).pop()?.replace(/^ERROR:\s*/, '').trim() || err.trim().slice(-300);
  const map = [
    [/not a bot/i, 'YouTube bu ağdan robot doğrulaması istiyor. Biraz bekleyip tekrar dene, VPN açıksa kapat.'],
    [/\[instagram|instagram\.com/i, /login|empty media|rate-limit|cookies/i, 'Instagram bu gönderi için giriş istiyor. "Instagram\'a giriş yap" düğmesini kullan.'],
    [/private/i, 'Bu video gizli.'],
    [/unsupported url/i, 'Bu bağlantı desteklenmiyor.'],
    [/video unavailable|not available/i, 'Video bulunamadı ya da bulunduğun ülkede açık değil.'],
    [/getaddrinfo|timed out|connection|resolve/i, 'Bağlantı kurulamadı. İnternetini kontrol et.'],
    [/403/, 'Site indirmeyi reddetti (403). "İndiriciyi güncelle"ye basıp tekrar dene.'],
  ];
  for (const m of map) if (m.slice(0, -1).every((re) => re.test(line))) return m.at(-1) + '\n' + line;
  return line || 'Bilinmeyen hata';
}

async function info(url) {
  url = checkUrl(url);
  await update(false);
  const raw = await withCookies(url, (c) => ytdlp('info', [...base(), ...c, '-J', '--', url]));
  let v = JSON.parse(raw);
  if (v.entries) v = v.entries.find(Boolean);
  if (!v) throw new Error('Bu bağlantıda video bulunamadı');
  const plain = (v.formats || []).filter((f) => /^https?$/.test(f.protocol || '') && f.ext === 'mp4' &&
    f.vcodec !== 'none' && f.acodec !== 'none').sort((a, b) => (a.height || 0) - (b.height || 0));
  const res = (f) => Math.min(f.height || 0, f.width || f.height || 0);
  const heights = [...new Set((v.formats || []).filter((f) => f.vcodec !== 'none').map(res).filter((h) => h >= 144))];
  return {
    url, title: v.title || 'video', duration: v.duration || 0, site: v.extractor_key || '',
    uploader: v.uploader || v.channel || '', thumbnail: v.thumbnail || '', live: !!v.is_live,
    preview: (plain.find((f) => res(f) >= 360) || plain.at(-1))?.url || '',
    heights: heights.sort((a, b) => b - a),
  };
}

const hms = (s) => [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join('.');

async function download(o, progress) {
  const url = checkUrl(o.url);
  const clip = o.start != null && o.end != null;
  if (clip && !(o.start >= 0 && o.end > o.start)) throw new Error('Kesme aralığı geçersiz');
  const res = Number(o.height) || 0;
  const kbps = [128, 192, 320].includes(+o.kbps) ? +o.kbps : 192;
  const suffix = (o.type === 'mp3' ? '' : res ? ` ${res}p` : '') + (clip ? ` ${hms(o.start)}-${hms(o.end)}` : '');
  // Private temp folder: parallel MP3 and MP4 jobs of one video share intermediate names.
  const temp = fs.mkdtempSync(path.join(app.getPath('temp'), 'cevirio-'));
  const args = [...base(), '--windows-filenames', '--no-mtime', '--newline', '--progress', '--embed-metadata',
    '--progress-template', 'download:@@%(progress._percent_str)s|%(progress._speed_str)s',
    '--print', 'before_dl:~~%(title)s', '--print', 'after_move:##%(filepath)s', '--no-simulate',
    '-P', 'home:' + o.dir, '-P', 'temp:' + temp, '-o', `%(title).120B [%(id).40B]${suffix}.%(ext)s`];
  if (o.type === 'mp3') args.push('-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', kbps + 'K');
  else args.push('-f', 'bv*+ba/b', '-S', `${res ? 'res:' + res : 'res'},vcodec:h264,acodec:aac`,
    '--merge-output-format', 'mp4', '--remux-video', 'mp4');
  if (clip) args.push('--download-sections', `*${o.start}-${o.end}`, '--force-keyframes-at-cuts');

  let file = '';
  try { await withCookies(url, (c) => ytdlp(o.id, [...args, ...c, '--', url], (l) => {
    let m;
    if (l.startsWith('~~')) progress({ id: o.id, title: l.slice(2) });
    else if (l.startsWith('##')) file = l.slice(2).trim();
    else if ((m = l.match(/^@@\s*([\d.]+)%\|(.*)/))) progress({ id: o.id, pct: +m[1], speed: m[2].trim() });
    else if (clip && (m = l.match(/time=(\d+):(\d+):([\d.]+)/)))
      progress({ id: o.id, pct: Math.min(100, ((+m[1] * 3600 + +m[2] * 60 + +m[3]) / (o.end - o.start)) * 100), speed: '' });
  })); } finally { try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
  if (!file) throw new Error('Dosya kaydedilemedi');
  return file;
}

async function playlist(url) {
  url = checkUrl(url);
  await update(false);
  const v = JSON.parse(await ytdlp('playlist', ['--ignore-config', '--encoding', 'utf-8', '--flat-playlist', '-J', '--', url]));
  return (v.entries || []).map((e) => e?.url).filter((u) => /^https?:/.test(u || ''));
}

module.exports = { runJob, tool, missing, install, update, info, download, cancel, cancelAll, login, logout, loggedIn };
