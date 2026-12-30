import { convertFile, encode, fmt, change, NAMES, TO } from './pool.js';
import { onLink } from './video-ui.js';
import { addVideos } from './compress-ui.js';
import { addFrameVideos } from './frames-ui.js';
import { $, base, makeRow, paint } from './ui.js';

const go = (tab) => document.querySelector(`[data-tab=${tab}]`).click();
for (const t of document.querySelectorAll('[role=tab]')) t.onclick = () => {
  for (const o of document.querySelectorAll('[role=tab]')) {
    o.setAttribute('aria-selected', o === t);
    $(o.dataset.tab).hidden = o !== t;
  }
  if (t.dataset.tab === 'images') place();
  if (t.dataset.tab === 'video') $('url').focus();
};

// ---- file list ----
const files = [];
let current = null, busy = false;
const opts = () => ({ format: $('format').value, quality: +$('q').value, lossless: $('lossless').checked, maxSide: +$('maxSide').value });

function add(list) {
  const known = new Set(files.map((f) => f.path));
  for (const f of list) {
    if (known.has(f.path)) continue;
    f.row = makeRow({ title: base(f.path), file: f, glyph: 'image', onSelect: () => select(f) });
    f.row.say(fmt(f.size));
    f.row.act('remove', () => { if (busy) return; files.splice(files.indexOf(f), 1); f.row.li.remove(); if (current === f) { current = null; if (files[0]) select(files[0]); } sync(); });
    $('list').append(f.row.li); files.push(f);
  }
  if (!current && files.length) select(files[0]);
  sync();
}
function sync() {
  $('convert').disabled = busy || !files.length;
  const { format, lossless } = opts(), exact = format === 'png' || (format === 'webp' && lossless);
  $('convert').textContent = (files.length > 1 ? `${files.length} resmi ` : '') + TO[format] + ' çevir';
  $('llRow').hidden = format !== 'webp';
  $('clear').hidden = !files.length || busy; $('images').classList.toggle('empty', !files.length); paint($('q'));
  $('empty').hidden = !!files.length; $('compare').hidden = !files.length;
  $('q').disabled = exact; $('qv').textContent = exact ? 'kayıpsız' : $('q').value;
}
$('addFiles').onclick = async () => add(await api.call('pick', false, 'image'));
$('addFolder').onclick = async () => add(await api.call('pick', true, 'image'));
$('clear').onclick = () => { files.length = 0; current = null; $('list').replaceChildren(); $('summary').textContent = ''; sync(); };
const endDrag = () => document.querySelectorAll('.over').forEach((m) => m.classList.remove('over'));
for (const b of document.querySelectorAll('[data-click]')) b.onclick = () => $(b.dataset.click).click();
document.ondragover = (e) => { e.preventDefault(); document.querySelector('main:not([hidden])').classList.add('over'); };
document.ondragleave = (e) => { if (!e.relatedTarget) endDrag(); };
document.ondrop = async (e) => {
  e.preventDefault(); endDrag();
  const paths = [...e.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean);
  if (paths.length) route(await api.call('expand', paths, $('compress').hidden && $('frames').hidden ? 'image' : 'video'));
};
function route(list) {
  const images = list.filter((f) => f.kind === 'image'), videos = list.filter((f) => f.kind === 'video');
  if (videos.length && !$('frames').hidden) addFrameVideos(videos);
  else if (videos.length) { go('compress'); addVideos(videos); }
  if (images.length) { go('images'); add(images); }
}
api.on('files', route);
api.on('frames', (l) => { go('frames'); addFrameVideos(l); });
api.on('link', (l) => { go('video'); onLink(l); });
$('extOpen').onclick = async () => {
  try { $('extPath').textContent = 'Oluşturuldu: ' + (await api.call('ext:open')); } catch (e) { $('extPath').textContent = e.message; }
};

$('convert').onclick = async () => {
  busy = true; sync();
  const o = opts(), other = files.some((f) => f.format !== o.format);
  // In a mixed list, files that already have the target format are left alone.
  const batch = files.filter((f) => { const use = !other || f.format !== o.format; if (!use) f.row.say(`Zaten ${NAMES[o.format]}, atlandı`); return use; });
  let done = 0, bad = 0, from = 0, to = 0;
  await Promise.all(batch.map(async (f) => {
    f.row.say('Sırada…'); f.row.result(null);
    try {
      const r = await convertFile(f, o);
      from += f.size; to += r.size;
      f.row.say(`${fmt(f.size)} → ${fmt(r.size)}`); f.row.result(f.size, r.size);
    } catch (e) { bad++; f.row.say(e.message, true); }
    $('summary').textContent = `${++done}/${batch.length} tamamlandı`;
  }));
  busy = false; sync();
  const ok = batch.length - bad;
  $('summary').textContent = (ok ? `${ok} resim çevrildi: ${fmt(from)} → ${fmt(to)}, ${change(from, to)}.` : '') + (bad ? ` ${bad} dosyada hata var.` : '');
};

const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
// ---- live preview with comparison line ----
let run = 0, timer, split = 0.5, z = 1, x = 0, y = 0, fitted = true, urls = [];
async function select(f) {
  if (current) current.row.li.removeAttribute('aria-current');
  current = f; f.row.li.setAttribute('aria-current', 'true');
  fitted = true;
  const my = ++run;
  try {
    const bytes = await api.call('read', f.path);
    if (my !== run) return;
    urls.forEach(URL.revokeObjectURL); urls = [URL.createObjectURL(new Blob([bytes], { type: MIME[f.format] }))];
    $('before').src = urls[0]; $('after').removeAttribute('src');
    preview();
  } catch (e) { if (my === run) f.row.say(e.message, true); }
}
async function preview() {
  const f = current, my = ++run, o = opts();
  if (!f) return;
  $('tagA').textContent = `${NAMES[f.format]} ${fmt(f.size)}`; $('tagB').textContent = NAMES[o.format] + ' hesaplanıyor…';
  try {
    const r = await encode(f, o);
    if (my !== run) return;
    if (urls[1]) URL.revokeObjectURL(urls[1]);
    urls[1] = URL.createObjectURL(new Blob([r.out], { type: MIME[o.format] }));
    $('after').src = urls[1];
    $('tagB').textContent = `${NAMES[o.format]} ${fmt(r.out.byteLength)}, ${change(f.size, r.out.byteLength)}`; $('tagB').title = `${r.width}×${r.height}`;
  } catch (e) { if (my === run) $('tagB').textContent = e.message; }
}
const box = $('compare');
function place() {
  const { width: w, height: h } = box.getBoundingClientRect(), i = $('before');
  if (!w || !i.naturalWidth) return;
  if (fitted) { z = Math.min(1, (w - 40) / i.naturalWidth, (h - 40) / i.naturalHeight); x = (w - i.naturalWidth * z) / 2; y = (h - i.naturalHeight * z) / 2; }
  for (const e of [i, $('after')]) { // a resized result is stretched over the original
    e.style.transform = `translate(${x}px,${y}px) scale(${z * (i.naturalWidth / (e.naturalWidth || i.naturalWidth))})`; e.style.imageRendering = z > 2 ? 'pixelated' : ''; }
  $('clip').style.clipPath = `inset(0 0 0 ${split * 100}%)`;
  $('handle').style.left = split * 100 + '%'; $('handle').setAttribute('aria-valuenow', Math.round(split * 100));
}
function zoom(k, cx = box.clientWidth / 2, cy = box.clientHeight / 2) {
  const n = Math.min(32, Math.max(0.02, z * k));
  x = cx - (cx - x) * (n / z); y = cy - (cy - y) * (n / z); z = n; fitted = false; place();
}
$('before').onload = $('after').onload = place; new ResizeObserver(place).observe(box);
$('in').onclick = () => zoom(1.5); $('out').onclick = () => zoom(1 / 1.5); $('fit').onclick = () => { fitted = true; place(); };
box.onwheel = (e) => { e.preventDefault(); const r = box.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); };
box.onpointerdown = (e) => {
  if (e.target.closest('#zoom')) return;
  const onHandle = !!e.target.closest('#handle'); box.setPointerCapture(e.pointerId);
  box.onpointermove = (m) => {
    if (onHandle) { const r = box.getBoundingClientRect(); split = Math.min(1, Math.max(0, (m.clientX - r.left) / r.width)); }
    else { x += m.movementX; y += m.movementY; fitted = false; }
    place();
  };
};
box.onpointerup = box.onpointercancel = () => (box.onpointermove = null);
$('handle').onkeydown = (e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (d) { split = Math.min(1, Math.max(0, split + d)); place(); } };

function changed() {
  sync(); clearTimeout(timer);
  timer = setTimeout(() => { api.call('set', opts()); preview(); }, 200);
}
$('q').oninput = changed; $('lossless').onchange = $('format').onchange = $('maxSide').onchange = changed;

const s = await api.call('settings');
$('format').value = s.format; $('maxSide').value = s.maxSide; $('q').value = s.quality; $('lossless').checked = s.lossless; sync();
api.call('ready');
