// Small shared pieces: segmented control, file rows, slider paint, tool installation gate.
export const $ = (id) => document.getElementById(id);
export const base = (p) => p.split(/[\\/]/).pop();
export const icon = (name) => {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), u = document.createElementNS(ns, 'use');
  s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.append(u); return s;
};
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };

// <x-seg value="a"><button value="a">A</button>…</x-seg> behaves like a <select>
customElements.define('x-seg', class extends HTMLElement {
  connectedCallback() {
    this.setAttribute('role', 'radiogroup');
    for (const b of this.children) {
      b.type = 'button'; b.setAttribute('role', 'radio');
      b.onclick = () => this.pick(b);
      b.onkeydown = (e) => {
        const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        if (!d) return;
        e.preventDefault();
        const all = [...this.children], n = all[(all.indexOf(b) + d + all.length) % all.length];
        n.focus(); this.pick(n);
      };
    }
    this.value = this.getAttribute('value') ?? this.children[0].value;
  }
  pick(b) { if (b.value !== this.value) { this.value = b.value; this.dispatchEvent(new Event('change')); } }
  get value() { return this._v; }
  set value(v) {
    this._v = v;
    for (const b of this.children) { const on = b.value === v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
  }
});

export const paint = (r) => r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min || 1)) * 100 + '%');
document.addEventListener('input', (e) => { if (e.target.type === 'range') paint(e.target); }, true);

// ---- thumbnails, loaded only for rows that are on screen ----
const waiting = [];
let loading = 0;
const seen = new IntersectionObserver((list) => {
  for (const e of list) if (e.isIntersecting) { seen.unobserve(e.target); waiting.push(e.target); pump(); }
}, { rootMargin: '200px' });
function pump() {
  while (loading < 3 && waiting.length) { loading++; thumb(waiting.shift()).catch(() => {}).finally(() => { loading--; pump(); }); }
}
async function thumb(box) {
  const { path, kind } = box.file;
  let url = await api.call('thumb', path);
  if (!url && kind === 'image') {
    const bmp = await createImageBitmap(new Blob([await api.call('read', path)]), { resizeWidth: 96, resizeQuality: 'medium' });
    const c = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    c.getContext('2d').drawImage(bmp, 0, 0); bmp.close(); box.replaceChildren(c); return;
  }
  if (url) { const i = new Image(); i.alt = ''; i.src = url; box.replaceChildren(i); }
}

const ACTS = { remove: ['x', 'Listeden kaldır'], folder: ['folder-open', 'Klasörde göster'], cancel: ['x', 'İptal et'] };
// One line of any list: thumbnail, name, note, progress, badge and a single action.
export function makeRow({ title, file, glyph, onSelect }) {
  const box = el('span', 'thumb', icon(glyph)), name = el(onSelect ? 'button' : 'span', 'name'), note = el('small', 'note');
  const badge = el('b', 'badge'), bar = el('progress'), btn = el('button', 'icon'), li = el('li', '', box, el('div', 'body', name, note, bar), badge, btn);
  name.textContent = title; name.title = file?.path || title; bar.max = 100; bar.hidden = true; badge.hidden = true;
  if (onSelect) { li.classList.add('pick'); li.onclick = (e) => { if (!btn.contains(e.target)) onSelect(); }; }
  if (file) { box.file = file; seen.observe(box); }
  const r = { li, name, note, badge, bar, btn,
    say(text, bad = false) { note.textContent = text; note.title = text; li.classList.toggle('bad', bad); },
    act(kind, fn) { btn.hidden = !kind; if (!kind) return; btn.replaceChildren(icon(ACTS[kind][0])); btn.title = ACTS[kind][1]; btn.setAttribute('aria-label', ACTS[kind][1]); btn.onclick = fn; },
    result(from, to) {
      const p = (1 - to / from) * 100;
      badge.hidden = from == null; li.classList.toggle('done', from != null);
      badge.textContent = p >= 0 ? '−%' + Math.min(99, Math.round(p)) : '+%' + Math.round(-p);
      badge.classList.toggle('up', p < 0);
    } };
  return r;
}

// Covers a tool until the programs it needs are downloaded.
export function gate(main, { title, text, only, ready }) {
  const go = el('button', 'primary big', 'İndir ve kur'), bar = el('progress'), note = el('p', 'muted'), err = el('p', 'error');
  const h = el('h2'), p = el('p', 'muted'); h.textContent = title; p.textContent = text; bar.max = 100; bar.hidden = true;
  const box = el('div', 'gate', el('div', 'gatebox', icon('package-open'), h, p, go, bar, note, err));
  main.append(box);
  const check = async () => { const ok = await ready(); box.hidden = ok; main.classList.toggle('gated', !ok); };
  go.onclick = async () => {
    go.hidden = true; bar.hidden = false; bar.value = 0; err.textContent = '';
    try { await api.call('v:install', only); } catch (e) { err.textContent = e.message; }
    go.hidden = false; bar.hidden = true; note.textContent = '';
    document.dispatchEvent(new Event('tools-changed'));
  };
  api.on('v:install', (s) => { if (!bar.hidden) { bar.value = s.pct; note.textContent = `${s.label} indiriliyor, %${Math.round(s.pct)}`; } });
  document.addEventListener('tools-changed', check);
  check();
}
