// File kinds, folder expansion and names that never overwrite an existing file.
const fsp = require('fs').promises;
const path = require('path');
const IMG = /\.(png|jpe?g|jfif|webp)$/i;
const VID = /\.(mp4|m4v|mov|mkv|avi|webm|wmv|3gp|flv|mts|m2ts)$/i;
const FORMATS = ['webp', 'jpg', 'png'];
const formatOf = (f) => (IMG.test(f) ? path.extname(f).slice(1).toLowerCase().replace(/^(jpeg|jfif)$/, 'jpg') : null);

// `kind` decides what is taken from a folder; files named directly are taken if we know them.
// `skip` leaves out folder images that already have the target format.
async function expand(paths, kind = 'image', skip = null) {
  const out = [];
  const push = async (p) => out.push({ path: p, size: (await fsp.stat(p)).size, kind: IMG.test(p) ? 'image' : 'video', format: formatOf(p) });
  for (const p of paths) {
    try {
      if ((await fsp.stat(p)).isDirectory()) {
        const re = kind === 'video' ? VID : IMG;
        for (const e of await fsp.readdir(p, { withFileTypes: true }))
          if (e.isFile() && re.test(e.name) && !(skip && formatOf(e.name) === skip)) await push(path.join(p, e.name));
      } else if (IMG.test(p) || VID.test(p)) await push(p);
    } catch {}
  }
  return out;
}

async function saveNew(stem, ext, data) {
  for (let i = 0; ; i++) {
    const out = stem + (i ? ` (${i})` : '') + ext;
    let fh;
    try { fh = await fsp.open(out, 'wx'); }
    catch (e) { if (e.code === 'EEXIST') continue; throw new Error('Kaydedilemedi: ' + e.code); }
    try { await fh.writeFile(data); await fh.close(); return out; }
    catch (e) { await fh.close().catch(() => {}); await fsp.unlink(out).catch(() => {}); throw e; }
  }
}
const stemOf = (p) => path.join(path.dirname(p), path.parse(p).name);
module.exports = { IMG, VID, FORMATS, expand, saveNew, stemOf };
