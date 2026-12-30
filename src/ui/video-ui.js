import { $, base, makeRow, gate } from './ui.js';
let v = null, a = 0, b = 0, stopAt = null, seq = 0;

export const show = (t) => {
  const h = Math.floor(t / 3600), m = Math.floor((t / 60) % 60), s = (t % 60).toFixed(1).padStart(4, '0');
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s;
};
export const parse = (s) => {
  const p = s.trim().replace(',', '.').split(':');
  if (!p.length || p.length > 3 || p.some((n) => !/^\d+(\.\d+)?$/.test(n))) return NaN;
  return p.reduce((t, n) => t * 60 + +n, 0);
};

const HEIGHTS = [2160, 1440, 1080, 720, 480, 360];
const setHeights = (best) => {
  const keep = $('height').value;
  $('height').replaceChildren(new Option(best ? `En iyi (${best}p)` : 'En iyi', ''), ...HEIGHTS.filter((h) => !best || h < best).map((h) => new Option(h === 2160 ? '4K (2160p)' : h + 'p', h)));
  $('height').value = keep; if ($('height').selectedIndex < 0) $('height').value = '';
};
setHeights();
gate($('video'), { title: 'Video indirici gerekli', ready: async () => !(await api.call('v:state')).missing.length,
  text: "yt-dlp, FFmpeg ve Deno, GitHub'daki resmî sayfalarından bir kez indirilir. Yaklaşık 165 MB." });
// 'none' | 'one' (a looked-up video) | 'many' (a list of links)
let have = 'none';
function view(h) {
  have = h;
  $('card').hidden = h !== 'one'; $('batch').hidden = h !== 'many'; $('vEmpty').hidden = h !== 'none' || !!$('jobs').children.length;
  const mp3 = $('type').value === 'mp3';
  $('hRow').hidden = mp3; $('kRow').hidden = !mp3;
  $('dlGo').disabled = h === 'none'; $('dlGo').textContent = h === 'many' ? `${links.length} videoyu indir` : mp3 ? 'MP3 indir' : 'MP4 indir';
}
$('type').onchange = () => view(have);
let waitingLinks = [], links = [];

async function state() {
  const s = await api.call('v:state');
  $('dir').textContent = $('dir').title = s.dir;
  $('ig').textContent = s.instagram ? "Instagram'dan çıkış yap" : "Instagram'a giriş yap"; $('ig').dataset.on = s.instagram ? 1 : '';
  if (!s.missing.length) waitingLinks.splice(0).forEach((l) => start(l));
}
$('dir').onclick = async () => ($('dir').textContent = $('dir').title = await api.call('v:dir'));
$('ig').onclick = async () => { await api.call($('ig').dataset.on ? 'v:logout' : 'v:login'); state(); };
$('upd').onclick = async () => {
  $('upd').disabled = true; $('upd').textContent = 'Güncelleniyor…';
  try { await api.call('v:update'); $('upd').textContent = 'İndirici güncel'; }
  catch (e) { $('vErr').textContent = e.message; $('upd').textContent = 'İndiriciyi güncelle'; }
  $('upd').disabled = false;
};

// Requests from the Chrome extension; they wait here until the tools are installed.
export function onLink(l) { waitingLinks.push(l); state(); }

const urls = () => [...new Set($('url').value.split(/\s+/).filter(Boolean).map((u) => (/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u)))];
const isList = (u) => /\/playlist\?|\/sets\//.test(u);
$('url').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('urlForm').requestSubmit(); } };
// A pasted list should end with a line break, so that the next paste starts on its own line.
$('url').onpaste = () => setTimeout(() => { if (urls().length > 1 && !/\n$/.test($('url').value)) $('url').value += '\n'; });

async function collect(all) {
  const out = [];
  for (const u of all) out.push(...(isList(u) ? await api.call('v:playlist', u) : [u]));
  return [...new Set(out)];
}
$('urlForm').onsubmit = async (e) => {
  e.preventDefault();
  const all = urls(), url = all[0];
  if (!url) return;
  view('none');
  $('get').disabled = true; $('get').textContent = 'Aranıyor…'; $('vErr').textContent = '';
  $('player').pause(); $('player').removeAttribute('src');
  try {
    if (all.length > 1 || isList(url)) {
      links = await collect(all);
      if (!links.length) throw new Error('Listede video bulunamadı');
      $('bTitle').textContent = `${links.length} video bulundu`; view('many');
    } else { v = await api.call('v:info', url); render(); }
  } catch (err) { $('vErr').textContent = err.message; }
  $('get').disabled = false; $('get').textContent = 'Getir';
};

function render() {
  $('vTitle').textContent = v.title;
  $('vMeta').textContent = [v.site, v.uploader, v.duration && show(v.duration)].filter(Boolean).join(' · ');
  const thumb = () => { $('player').hidden = true; $('thumb').hidden = !v.thumbnail; if (v.thumbnail) $('thumb').src = v.thumbnail; };
  $('thumb').onerror = () => ($('thumb').hidden = true);
  if (v.preview) {
    $('thumb').hidden = true; $('player').hidden = false;
    $('player').onerror = () => { thumb(); draw(); };
    $('player').src = v.preview;
  } else thumb();
  setupCut();
  setHeights(v.heights[0]);
  view('one');
}
function setupCut() {
  $('cut').hidden = !v.duration || v.live;
  $('cutOn').checked = false; $('cutBox').hidden = true;
  a = 0; b = v.duration;
  for (const r of ['r1', 'r2']) $(r).max = v.duration;
  draw();
}
// Some sites do not report a duration; the player knows it.
$('player').onloadedmetadata = () => {
  const d = $('player').duration;
  if (v && !v.duration && Number.isFinite(d)) { v.duration = d; setupCut(); }
};

function draw() {
  $('r1').value = a; $('r2').value = b; $('t1').value = show(a); $('t2').value = show(b);
  $('r1').style.zIndex = a > v.duration / 2 ? 2 : 1; $('r2').style.zIndex = 1;
  $('sel').style.left = (a / v.duration) * 100 + '%'; $('sel').style.right = 100 - (b / v.duration) * 100 + '%';
  $('len').textContent = 'Süre: ' + show(b - a);
  for (const i of ['m1', 'm2', 'play']) $(i).hidden = $('player').hidden;
}
const MIN = 0.5;
const setA = (t, seek = true) => { a = Math.max(0, Math.min(t, b - MIN)); if (seek && !$('player').hidden) $('player').currentTime = a; draw(); };
const setB = (t, seek = true) => { b = Math.min(v.duration, Math.max(t, a + MIN)); if (seek && !$('player').hidden) $('player').currentTime = b; draw(); };
$('cutOn').onchange = () => { $('cutBox').hidden = !$('cutOn').checked; draw(); };
$('r1').oninput = () => setA(+$('r1').value); $('r2').oninput = () => setB(+$('r2').value);
$('t1').onchange = () => { const t = parse($('t1').value); isNaN(t) ? draw() : setA(t); };
$('t2').onchange = () => { const t = parse($('t2').value); isNaN(t) ? draw() : setB(t); };
$('m1').onclick = () => setA($('player').currentTime, false); $('m2').onclick = () => setB($('player').currentTime, false);
$('play').onclick = () => { $('player').currentTime = a; stopAt = b; $('player').play(); };
$('player').ontimeupdate = () => { if (stopAt != null && $('player').currentTime >= stopAt) { $('player').pause(); stopAt = null; } };

const jobs = new Map();
api.on('v:progress', (p) => {
  const j = jobs.get(p.id);
  if (!j) return;
  if (p.title) { j.name(p.title); return; }
  j.row.bar.value = p.pct; j.row.say(`%${Math.round(p.pct)}  ${p.speed && !/unknown|N\/A/i.test(p.speed) ? p.speed : ''}`);
});
// Two downloads at a time; more only makes sites throttle us.
let active = 0;
const queue = [];
function next() { while (active < 2 && queue.length) { active++; queue.shift()().finally(() => { active--; next(); }); } }

function start({ url, type, height, kbps, start: from = null, end = null, title }) {
  const id = 'd' + ++seq, clip = from != null && end != null;
  const row = makeRow({ title: '', glyph: type === 'mp3' ? 'music' : 'film' });
  const setName = (t) => (row.name.textContent = row.name.title = t + (clip ? ` (${show(from)}–${show(end)})` : ''));
  setName(title || url); row.say('Sırada…');
  $('jobs').append(row.li); view(have);
  const drop = () => { row.bar.hidden = true; jobs.delete(id); row.act('remove', () => { row.li.remove(); view(have); }); };
  const task = async () => {
    row.act('cancel', () => api.call('v:cancel', id)); row.say('Başlıyor…'); row.bar.value = 0; row.bar.hidden = false;
    jobs.set(id, { row, name: setName });
    try {
      const file = await api.call('v:download', { id, type, url, height, kbps, start: from, end });
      drop(); row.say('Kaydedildi: ' + base(file)); row.li.classList.add('done'); row.act('folder', () => api.call('reveal', file));
    } catch (e) { drop(); row.say(e.message, true); }
  };
  row.act('cancel', () => { queue.splice(queue.indexOf(task), 1); drop(); row.say('İptal edildi'); });
  queue.push(task); next();
}
$('dlGo').onclick = () => {
  const o = { type: $('type').value, height: $('height').value, kbps: $('kbps').value };
  if (have === 'many') { for (const url of links) start({ ...o, url }); $('url').value = ''; view('none'); }
  else if (v) { start({ ...o, url: v.url, title: v.title, ...($('cutOn').checked && { start: a, end: b }) }); $('jobs').lastElementChild.scrollIntoView({ block: 'nearest' }); }
};
view('none');
state();
document.addEventListener('tools-changed', state);
