// Saves video frames as PNG, JPG or WebP with ffmpeg.
const fs = require('fs');
const path = require('path');
const { runJob, tool } = require('./video');
const { stemOf, FORMATS } = require('./files');
const { explain } = require('./compress');

async function probe(id, src) {
  const m = JSON.parse(await runJob(id, tool('ffprobe'),
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', 'file:' + src], null, {}, explain));
  const v = m.streams?.find((s) => s.codec_type === 'video');
  if (!v) throw new Error('Dosyada görüntü yok');
  const rate = (r) => { const [a, b] = (r || '').split('/').map(Number); return a && b ? a / b : 0; };
  return { duration: +m.format?.duration || 0, end: +v.duration || +m.format?.duration || 0, fps: rate(v.avg_frame_rate) || rate(v.r_frame_rate) || 25,
    width: v.width, height: v.height, matrix: v.color_space };
}

// The colour matrix must be converted: HD video is BT.709, JPG and WebP readers expect BT.601.
function look(o, p) {
  const known = { bt709: 'bt709', smpte170m: 'bt601', bt470bg: 'bt601', bt2020nc: 'bt2020', bt2020c: 'bt2020' }[p.matrix];
  const from = known || (Math.min(p.width, p.height) >= 720 ? 'bt709' : 'bt601');
  const side = Math.round(+o.maxSide) || 0;
  const size = (d) => (side ? `'max(1,round(${d}*min(1,${side}/max(iw,ih))))'` : d);
  const scale = `scale=w=${size('iw')}:h=${size('ih')}:flags=lanczos+accurate_rnd+full_chroma_int:in_color_matrix=${from}`;
  const q = Math.min(100, Math.max(0, +o.quality || 0));
  if (o.format === 'png') return { vf: scale + ',format=rgb24', enc: ['-c:v', 'png'] };
  if (o.format === 'jpg') return { vf: scale + ':out_color_matrix=bt601:out_range=pc,format=yuvj420p', enc: ['-c:v', 'mjpeg', '-q:v', String(Math.round(2 + (100 - q) * 0.29))] };
  return { vf: scale + ':out_color_matrix=bt601:out_range=tv,format=yuv420p', enc: ['-c:v', 'libwebp', '-quality', String(q)] };
}
const check = (o) => { if (!FORMATS.includes(o.format)) throw new Error('Desteklenmeyen biçim'); };
const base = ['-hide_banner', '-nostdin', '-v', 'error', '-progress', 'pipe:1'];

async function single(o) {
  check(o);
  const p = await probe(o.id, o.path), { vf, enc } = look(o, p);
  // The very end has no frame to show, so step back a little.
  const t = Math.max(0, Math.min(+o.time || 0, p.end ? p.end - 0.5 / p.fps : Infinity));
  // ffmpeg takes the first frame at or after -ss; the player shows the last one at or before t.
  const seek = Math.max(0, t - 1 / p.fps + 0.0005);
  const label = [t / 3600, (t / 60) % 60, t % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join('.') + '.' + String(Math.floor((t % 1) * 1000)).padStart(3, '0');
  let out;
  for (let i = 0; !out || fs.existsSync(out); i++) out = `${stemOf(o.path)} ${label}${i ? ` (${i})` : ''}.${o.format}`;
  await runJob(o.id, tool('ffmpeg'), [...base, '-n', '-ss', seek.toFixed(6), '-i', 'file:' + o.path, '-map', '0:v:0', '-vf', vf,
    '-frames:v', '1', ...enc, '-f', 'image2', '-update', '1', path.basename(out)], null, { cwd: path.dirname(out) }, explain);
  if (!fs.existsSync(out)) throw new Error('Bu anda kare bulunamadı');
  return { file: out };
}

async function many(o, progress) {
  check(o);
  const p = await probe(o.id, o.path), { vf, enc } = look(o, p);
  const every = o.mode === 'every' ? +o.every : 0;
  if (o.mode === 'every' && !(every > 0)) throw new Error('Saniye değeri geçersiz');
  const clip = o.start != null && o.end != null;
  if (clip && !(o.start >= 0 && o.end > o.start)) throw new Error('Bölüm aralığı geçersiz');
  const len = clip ? Math.min(o.end, p.duration || o.end) - o.start : p.duration;
  if (clip && len <= 0) throw new Error('Başlangıç, videonun sonundan sonra');
  const expected = Math.max(1, every ? Math.ceil(len / every) : Math.round(len * p.fps));

  let dir;
  for (let i = 0; ; i++) {
    dir = `${stemOf(o.path)} kareler${i ? ` (${i})` : ''}`;
    try { fs.mkdirSync(dir); break; } catch (e) { if (e.code !== 'EEXIST') throw new Error('Klasör oluşturulamadı: ' + e.code); }
  }
  const slot = (v) => `floor((${v}+0.0005)/${every})`;
  const pick = every ? `select='isnan(prev_selected_t)+gt(${slot('t')},${slot('prev_selected_t')})',` : '';
  const count = () => fs.readdirSync(dir).length;
  try {
    // Relative pattern + cwd: a "%" in the folder name must not reach ffmpeg's pattern parser.
    await runJob(o.id, tool('ffmpeg'), [...base, ...(clip ? ['-ss', String(o.start), '-t', String(len)] : []), '-i', 'file:' + o.path,
      '-map', '0:v:0', '-vf', pick + vf, '-fps_mode', 'passthrough', ...enc, '-f', 'image2', `kare-%05d.${o.format}`], (l) => {
      const m = l.match(/^frame=\s*(\d+)/);
      if (m) progress({ id: o.id, pct: Math.min(100, (m[1] / expected) * 100), count: +m[1] });
    }, { cwd: dir }, explain);
  } catch (e) {
    const n = count();
    if (!n) { try { fs.rmdirSync(dir); } catch {} throw e; }
    throw new Error(`${e.message}. O ana kadarki ${n} kare "${path.basename(dir)}" klasöründe duruyor.`);
  }
  const names = fs.readdirSync(dir).sort();
  if (!names.length) { fs.rmdirSync(dir); throw new Error('Kare bulunamadı'); }
  return { count: names.length, dir, file: path.join(dir, names[0]), size: names.reduce((s, n) => s + fs.statSync(path.join(dir, n)).size, 0) };
}
module.exports = { probe, single, many };
