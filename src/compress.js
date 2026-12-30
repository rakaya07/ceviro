// Local video compression with ffmpeg (H.264 + AAC, plays everywhere).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runJob, tool } = require('./video');
const { stemOf } = require('./files');

const explain = (err) => /No space left/i.test(err) ? 'Diskte yer kalmadı' :
  /Permission denied/i.test(err) ? 'Bu klasöre yazılamıyor' :
  /Invalid data|moov atom/i.test(err) ? 'Video bozuk ya da desteklenmiyor' : err.trim().split('\n').pop() || 'Video sıkıştırılamadı';

module.exports = async function compress(o, progress) {
  const src = o.path, size = fs.statSync(src).size, input = 'file:' + src;
  const meta = JSON.parse(await runJob(o.id, tool('ffprobe'),
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', input], null, {}, explain));
  const dur = +meta.format?.duration || 0;
  if (!meta.streams?.some((s) => s.codec_type === 'video')) throw new Error('Dosyada görüntü yok');
  const hasAudio = meta.streams.some((s) => s.codec_type === 'audio');
  const side = Number(o.height) || 99999;
  const bySize = o.mode === 'size', limit = Math.round(+o.mb * 1e6);
  if (bySize && !(limit > 0)) throw new Error('Hedef boyut geçersiz');
  if (bySize && !dur) throw new Error('Video süresi okunamadı, kalite ile sıkıştırmayı dene');
  if (bySize && size <= limit) return { skipped: `Zaten ${o.mb} MB'ın altında` };

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cevirio-'));
  let part = '';
  try {
    let out;
    for (let i = 0; !out || fs.existsSync(out) || fs.existsSync(out + '.part'); i++)
      out = `${stemOf(src)} (sıkıştırılmış${i ? ' ' + i : ''}).mp4`;
    part = out + '.part';
    // Limit the short side and keep both sides even, as H.264 needs.
    const cap = (d) => `trunc(min(${d},${side})/2)*2`;
    const video = ['-map', '0:v:0', '-vf', `scale='if(gte(iw,ih),-2,${cap('iw')})':'if(gte(iw,ih),${cap('ih')},-2)'`,
      '-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p'];
    const go = (args, from, share) => runJob(o.id, tool('ffmpeg'),
      ['-hide_banner', '-nostdin', '-y', '-v', 'error', '-progress', 'pipe:1', '-i', input, ...args], (l) => {
        const m = l.match(/^out_time_us=(\d+)/);
        if (m && dur) progress({ id: o.id, pct: Math.min(100, from + (m[1] / 1e6 / dur) * share) });
      }, { cwd: temp }, explain);
    const audio = (k) => (hasAudio ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', k + 'k', '-ac', '2'] : []);
    const end = ['-sn', '-dn', '-movflags', '+faststart', '-f', 'mp4', 'file:' + part];

    if (!bySize) {
      const q = Math.min(100, Math.max(0, +o.quality || 0));
      await go([...video, '-crf', String(Math.round(40 - q * 0.22)), ...audio(q >= 70 ? 160 : 128), ...end], 0, 100);
    } else {
      const total = (limit * 8 * 0.97) / dur / 1000; // kbit/s with room for the container
      const a = hasAudio ? (total > 1000 ? 128 : total > 400 ? 96 : 48) : 0;
      let v = total - a;
      if (v < 50) throw new Error(`${o.mb} MB bu uzunluk için çok küçük. En az ${Math.ceil(((50 + a) * dur) / 8 / 970)} MB seç.`);
      await go([...video, '-b:v', Math.round(v) + 'k', '-pass', '1', '-passlogfile', 'pass', '-an', '-f', 'null', '-'], 0, 45);
      for (let i = 0; i < 4; i++) {
        await go([...video, '-b:v', Math.round(v) + 'k', '-maxrate', Math.round(v * 1.5) + 'k', '-bufsize', Math.round(v * 2) + 'k',
          '-pass', '2', '-passlogfile', 'pass', ...audio(a), ...end], 45, 55);
        const got = fs.statSync(part).size;
        if (got <= limit) break;
        if (i === 3) throw new Error('Bu boyuta inmiyor. Çözünürlüğü düşür ya da hedefi büyüt.');
        v *= (limit / got) * 0.96;
      }
    }
    const done = fs.statSync(part).size;
    if (done >= size) return { skipped: 'Bu ayarla küçülmüyor. Kaliteyi ya da çözünürlüğü düşür.' };
    fs.renameSync(part, out);
    return { file: out, size: done };
  } finally {
    const opt = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 };
    for (const f of [part, temp]) if (f) try { fs.rmSync(f, opt); } catch {}
  }
};
module.exports.explain = explain;
