import { fmt } from './pool.js';
import { show, parse } from './video-ui.js';
import { $, base, makeRow, paint, gate } from './ui.js';
const items = [];
let current = null, busy = false, stop = false, running = null, seq = 0;
const mode = () => $('fMode').value;
const num = (s) => +s.replace(',', '.');

gate($('frames'), { title: 'Kare alma aracı gerekli', only: ['ffmpeg'], ready: () => api.call('c:ready'),
  text: "FFmpeg, GitHub'daki yayın sayfasından bir kez indirilir. Yaklaşık 95 MB." });
document.addEventListener('tools-changed', () => { if (current && !current.info) select(current); });
const removable = (it) => it.row.act('remove', () => { items.splice(items.indexOf(it), 1); it.row.li.remove(); if (current === it) select(items[0] || null); sync(); });

export function addFrameVideos(list) {
  for (const f of list) {
    if (items.some((i) => i.path === f.path)) continue;
    const it = { ...f };
    it.row = makeRow({ title: base(f.path), file: f, glyph: 'film', onSelect: () => select(it) });
    it.row.say(fmt(f.size)); removable(it);
    $('fList').append(it.row.li); items.push(it);
  }
  if (!current && items.length) select(items[0]);
  sync();
}
async function select(it) {
  current?.row.li.removeAttribute('aria-current');
  current = it; $('fPick').hidden = !it; $('fOneNote').textContent = '';
  if (!it) { $('fPlayer').removeAttribute('src'); $('fPlayer').load(); return; }
  it.row.li.setAttribute('aria-current', 'true');
  $('fPlayer').hidden = false; $('fNoPlay').hidden = true;
  $('fTime').value = show(0);
  try {
    it.info ??= await api.call('f:probe', it.path);
    if (current !== it) return;
    $('fPlayer').src = it.info.url;
    $('fTo').value = show(it.info.duration); $('fFrom').value = show(0);
  } catch (e) { it.row.say(e.message, true); if (current === it) $('fPick').hidden = true; }
  sync();
}
$('fPlayer').onerror = () => { if ($('fPlayer').getAttribute('src')) { $('fPlayer').hidden = true; $('fNoPlay').hidden = false; } };
$('fPlayer').ontimeupdate = $('fPlayer').onseeked = () => { $('fTime').value = show(exact()); };
const exact = () => $('fPlayer').currentTime;
$('fTime').onchange = () => { const t = parse($('fTime').value); if (!isNaN(t) && !$('fPlayer').hidden) $('fPlayer').currentTime = t; };
const step = (n) => { $('fPlayer').pause(); $('fPlayer').currentTime = Math.max(0, exact() + n / (current?.info?.fps || 25)); };
$('fPrev').onclick = () => step(-1); $('fNext').onclick = () => step(1);
const opts = () => ({ format: $('fFormat').value, quality: +$('fQ').value, maxSide: +$('fSide').value });

$('fOne').onclick = async () => {
  const it = current, time = $('fPlayer').hidden ? parse($('fTime').value) : exact();
  if (isNaN(time)) { $('fOneNote').textContent = 'Anı 1:30.5 gibi yaz.'; return; }
  $('fOne').disabled = true; $('fPlayer').pause();
  try {
    const r = await api.call('f:one', { ...opts(), id: 'f' + ++seq, path: it.path, time });
    $('fOneNote').textContent = 'Kaydedildi: ' + r.file.split(/[\\/]/).pop();
  } catch (e) { $('fOneNote').textContent = e.message; }
  $('fOne').disabled = false;
};

const useClip = () => items.length === 1 && $('fClip').checked;
function sync() {
  const png = $('fFormat').value === 'png', every = num($('fEvery').value);
  $('fQ').disabled = png; $('fQv').textContent = png ? 'kayıpsız' : $('fQ').value;
  $('frames').classList.toggle('empty', !items.length); paint($('fQ')); $('fEveryRow').hidden = mode() !== 'every';
  $('fGo').disabled = !items.length && !busy; $('fClear').hidden = busy || !items.length;
  $('fClipRow').hidden = items.length !== 1; $('fClipBox').hidden = !useClip();
  $('fGo').textContent = busy ? 'Durdur' : items.length > 1 ? `${items.length} videodan kare al` : 'Kareleri al';
  let est = '';
  if (items.length === 1 && current?.info?.duration) {
    let len = current.info.duration;
    if (useClip()) len = Math.min(len, parse($('fTo').value)) - parse($('fFrom').value);
    const n = mode() === 'all' ? Math.round(len * current.info.fps) : Math.ceil(len / every);
    if (n > 0 && Number.isFinite(n)) est = `Yaklaşık ${n.toLocaleString('tr')} dosya oluşacak.` + (n > 3000 ? ' Bu çok yer kaplayabilir.' : '');
  }
  $('fEst').textContent = est;
}
$('fMode').onchange = sync;
for (const id of ['fQ', 'fEvery', 'fFrom', 'fTo']) $(id).oninput = sync;
$('fFormat').onchange = $('fClip').onchange = sync;
$('fFiles').onclick = async () => addFrameVideos(await api.call('pick', false, 'video'));
$('fFolder').onclick = async () => addFrameVideos(await api.call('pick', true, 'video'));
$('fClear').onclick = () => { items.length = 0; $('fList').replaceChildren(); select(null); sync(); };
api.on('v:progress', (p) => { if (running?.id === p.id) { running.row.bar.value = p.pct; running.row.say(`${p.count} kare, %${Math.round(p.pct)}`); } });

$('fGo').onclick = async () => {
  if (busy) { stop = true; if (running) api.call('v:cancel', running.id); return; }
  const o = { ...opts(), mode: mode(), every: num($('fEvery').value) };
  if (o.mode === 'every' && !(o.every > 0)) { $('fSum').textContent = 'Geçerli bir saniye değeri yaz.'; return; }
  if (useClip()) {
    o.start = parse($('fFrom').value); o.end = parse($('fTo').value);
    if (!(o.end > o.start)) { $('fSum').textContent = 'Başlangıç ve bitişi 1:30 gibi yaz. Bitiş daha sonra olmalı.'; return; }
  }
  busy = true; stop = false; sync(); $('fSum').textContent = '';
  let ok = 0, total = 0, size = 0;
  const batch = [...items];
  for (const it of batch) { it.row.act(null); it.row.say('Sırada…'); }
  for (const it of batch) {
    if (stop) { it.row.say(fmt(it.size)); removable(it); continue; }
    it.id = 'f' + ++seq; running = it; it.row.bar.value = 0; it.row.bar.hidden = false; it.row.say('Başlıyor…');
    try {
      const r = await api.call('f:many', { ...o, id: it.id, path: it.path });
      ok++; total += r.count; size += r.size;
      it.row.say(`${r.count.toLocaleString('tr')} kare, ${fmt(r.size)}`); it.row.act('folder', () => api.call('reveal', r.file));
    } catch (e) { it.row.say(e.message, true); removable(it); }
    it.row.bar.hidden = true; running = null;
  }
  busy = false; sync();
  $('fSum').textContent = ok ? `${ok} videodan ${total.toLocaleString('tr')} kare kaydedildi, toplam ${fmt(size)}.` : stop ? 'Durduruldu.' : 'Kare kaydedilemedi.';
};
sync();
