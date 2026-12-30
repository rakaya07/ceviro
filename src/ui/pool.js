// A small pool of encoder workers; each worker takes one image at a time.
const size = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
const idle = [], waiting = [];
let made = 0, seq = 0;

function acquire() {
  if (idle.length) return Promise.resolve(idle.pop());
  if (made < size) { made++; return Promise.resolve(new Worker('worker.js', { type: 'module' })); }
  return new Promise((r) => waiting.push(r));
}
const release = (w) => (waiting.length ? waiting.shift()(w) : idle.push(w));

export async function encode(file, opts) {
  const w = await acquire();
  try {
    const bytes = await api.call('read', file.path); // read only when a worker is free, so memory stays flat
    return await new Promise((resolve, reject) => {
      const id = ++seq;
      w.onmessage = ({ data }) => data.id === id && (data.error ? reject(new Error(data.error)) : resolve(data));
      w.onerror = (e) => reject(new Error(e.message || 'Kodlayıcı hatası'));
      w.postMessage({ id, bytes, from: file.format, ...opts });
    });
  } finally { release(w); }
}

export async function convertFile(file, opts) {
  const r = await encode(file, opts);
  const saved = await api.call('save', file.path, new Uint8Array(r.out), opts.format);
  return { saved, size: r.out.byteLength };
}

export const NAMES = { webp: 'WebP', jpg: 'JPG', png: 'PNG' };
export const TO = { webp: "WebP'ye", jpg: "JPG'ye", png: "PNG'ye" };
export const fmt = (b) => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB';
export const change = (from, to) => {
  const r = (1 - to / from) * 100, p = r > 99 ? 99 : Math.round(r);
  return p >= 0 ? `%${p} küçüldü` : `%${-p} büyüdü`;
};
