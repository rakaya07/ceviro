import { fmt, change } from './pool.js';
import { $, base, makeRow, paint, gate } from './ui.js';
const items = [];
let busy = false, stop = false, seq = 0, running = null;

gate($('compress'), { title: 'Sıkıştırma aracı gerekli', only: ['ffmpeg'], ready: () => api.call('c:ready'),
  text: "FFmpeg, GitHub'daki yayın sayfasından bir kez indirilir. Yaklaşık 95 MB." });

export function addVideos(list) {
  for (const f of list) {
    if (items.some((i) => i.path === f.path)) continue;
    const it = { ...f, row: makeRow({ title: base(f.path), file: f, glyph: 'film' }) };
    it.row.say(fmt(f.size)); it.row.act('remove', () => { items.splice(items.indexOf(it), 1); it.row.li.remove(); sync(); });
    $('cList').append(it.row.li); items.push(it);
  }
  sync();
}
function sync() {
  $('compress').classList.toggle('empty', !items.length);
  $('cGo').disabled = !items.length && !busy;
  $('cGo').textContent = busy ? 'Durdur' : items.length > 1 ? `${items.length} videoyu sıkıştır` : 'Sıkıştır';
  $('cClear').hidden = busy || !items.length;
  $('cByQ').hidden = $('cMode').value !== 'quality'; $('cByS').hidden = $('cMode').value !== 'size';
  const q = +$('cQ').value;
  $('cQv').textContent = q; paint($('cQ'));
  $('cQh').textContent = q >= 80 ? 'Fark edilmez, dosya büyük kalır' : q >= 50 ? 'Dengeli: iyi görüntü, küçük dosya' : q >= 25 ? 'Küçük dosya, hafif bozulma' : 'En küçük dosya, bozulma görünür';
}
$('cMode').onchange = $('cQ').oninput = sync;
for (const b of document.querySelectorAll('[data-mb]')) b.onclick = () => ($('cMb').value = b.dataset.mb);
$('cFiles').onclick = async () => addVideos(await api.call('pick', false, 'video'));
$('cFolder').onclick = async () => addVideos(await api.call('pick', true, 'video'));
$('cClear').onclick = () => { items.length = 0; $('cList').replaceChildren(); $('cSum').textContent = ''; sync(); };
api.on('v:progress', (p) => { if (running?.id === p.id) { running.row.bar.value = p.pct; running.row.say(`%${Math.round(p.pct)}`); } });

$('cGo').onclick = async () => {
  if (busy) { stop = true; if (running) api.call('v:cancel', running.id); return; }
  const o = { mode: $('cMode').value, quality: +$('cQ').value, mb: +$('cMb').value.replace(',', '.'), height: $('cH').value };
  if (o.mode === 'size' && !(o.mb > 0)) { $('cSum').textContent = 'Geçerli bir MB değeri yaz.'; return; }
  busy = true; stop = false; $('cSum').textContent = ''; sync();
  const batch = [...items];
  let ok = 0, from = 0, to = 0;
  for (const { row } of batch) { row.say('Sırada…'); row.result(null); row.act(null); }
  for (const it of batch) { // one by one: ffmpeg already uses every core
    const { row } = it, removable = () => row.act('remove', () => { items.splice(items.indexOf(it), 1); row.li.remove(); sync(); });
    if (stop) { row.say(fmt(it.size)); removable(); continue; }
    it.id = 'c' + ++seq; running = it; row.bar.value = 0; row.bar.hidden = false; row.say('Başlıyor…');
    try {
      const r = await api.call('c:start', { ...o, id: it.id, path: it.path });
      if (r.skipped) { row.say(`${fmt(it.size)}. ${r.skipped}`); removable(); }
      else {
        ok++; from += it.size; to += r.size;
        row.say(`${fmt(it.size)} → ${fmt(r.size)}`); row.result(it.size, r.size); row.act('folder', () => api.call('reveal', r.file));
      }
    } catch (e) { row.say(e.message, true); removable(); }
    row.bar.hidden = true; running = null;
  }
  busy = false; sync();
  $('cSum').textContent = ok ? `${ok} video sıkıştırıldı: ${fmt(from)} → ${fmt(to)}, ${change(from, to)}.` : stop ? 'Durduruldu.' : 'Küçültülen video yok.';
};
sync();
