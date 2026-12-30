import { convertFile, fmt, change, TO } from './pool.js';
const $ = (id) => document.getElementById(id);
let to = '', total = 0, done = 0, before = 0, after = 0, last = '', timer;
const errors = [];

function draw() {
  $('bar').max = total || 1; $('bar').value = done;
  if (done < total) { $('title').textContent = `${to} çevriliyor: ${done}/${total}`; return; }
  const ok = done - errors.length;
  $('title').textContent = !total ? 'Çevrilecek resim bulunamadı' : `${ok} resim çevrildi` + (errors.length ? `, ${errors.length} hata` : '');
  $('sub').textContent = errors.length ? errors[0] : ok ? `${fmt(before)} → ${fmt(after)}, ${change(before, after)}` : '';
  $('sub').title = errors.join('\n');
  $('show').hidden = !last;
  if (!errors.length) timer = setTimeout(() => api.call('close'), 7000);
}
document.body.onmouseenter = () => clearTimeout(timer);
api.on('files', async ({ files, format }) => {
  clearTimeout(timer);
  to = TO[format]; total += files.length;
  draw();
  const s = { ...(await api.call('settings')), format };
  files.forEach(async (f) => {
    try { const r = await convertFile(f, s); before += f.size; after += r.size; last = r.saved; }
    catch (e) { errors.push(f.path.split(/[\\/]/).pop() + ': ' + e.message); }
    done++; draw();
  });
});
$('close').onclick = () => api.call('close');
$('show').onclick = () => api.call('reveal', last);
api.call('ready');
