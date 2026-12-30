import encodeWebp, { init as initWebp } from '@jsquash/webp/encode.js';
import encodeJpeg, { init as initJpeg } from '@jsquash/jpeg/encode.js';
import initPng, { optimise_raw } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';
import webpSimd from '@jsquash/webp/codec/enc/webp_enc_simd.wasm';
import webpPlain from '@jsquash/webp/codec/enc/webp_enc.wasm';
import jpegWasm from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm';
import pngWasm from '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm';
import { simd } from 'wasm-feature-detect';

const once = (fn) => { let p; return () => (p ??= fn()); };
const ready = {
  webp: once(async () => initWebp(await WebAssembly.compile((await simd()) ? webpSimd : webpPlain))),
  jpg: once(async () => initJpeg(await WebAssembly.compile(jpegWasm))),
  png: once(async () => initPng(await WebAssembly.compile(pngWasm))),
};
const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

self.onmessage = async ({ data: { id, bytes, from, format, quality, lossless, maxSide } }) => {
  try {
    const blob = new Blob([bytes], { type: mime[from] });
    let bmp;
    try { bmp = await createImageBitmap(blob); } catch { throw new Error('Dosya bozuk ya da desteklenmiyor'); }
    const k = maxSide ? Math.min(1, maxSide / Math.max(bmp.width, bmp.height)) : 1;
    if (k < 1) {
      const full = bmp;
      bmp = await createImageBitmap(full, { resizeWidth: Math.max(1, Math.round(full.width * k)),
        resizeHeight: Math.max(1, Math.round(full.height * k)), resizeQuality: 'high' });
      full.close();
    }
    const { width, height } = bmp;
    if (format === 'webp' && Math.max(width, height) > 16383) throw new Error('WebP en fazla 16383 piksel destekler, en büyük boyutu düşür');
    const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    if (format === 'jpg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); } // JPG has no transparency
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const img = ctx.getImageData(0, 0, width, height);
    await ready[format]();
    // Squoosh codecs and defaults: libwebp method 4, MozJPEG, OxiPNG level 2.
    let out;
    if (format === 'webp') out = await encodeWebp(img, lossless ? { lossless: 1, quality: 75 } : { quality });
    else if (format === 'jpg') out = await encodeJpeg(img, { quality });
    else out = optimise_raw(img.data, width, height, 2, false, false).slice().buffer;
    self.postMessage({ id, out, width, height }, out instanceof ArrayBuffer ? [out] : []);
  } catch (e) { self.postMessage({ id, error: e.message || String(e) }); }
};
