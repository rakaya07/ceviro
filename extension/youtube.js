// Puts an "İndir" button under the video; if YouTube changes its layout, the button floats at the bottom right.
let host = null;
const videoUrl = () => {
  const id = new URLSearchParams(location.search).get('v');
  return location.pathname === '/watch' && id ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(id)
    : /^\/shorts\/[\w-]+/.test(location.pathname) ? location.origin + location.pathname : null;
};
function open(link) {
  const a = el('a', { href: link });
  document.body.append(a); a.click(); a.remove();
}
function create() {
  host = el('div', { id: 'cevirio' });
  const root = host.attachShadow({ mode: 'open' });
  const pop = el('div', { className: 'pop', hidden: true });
  const btn = el('button', { className: 'open', type: 'button', textContent: 'İndir', ariaExpanded: 'false', onclick: async () => {
    if (pop.hidden) pop.replaceChildren(await buildPanel({
      getUrl: videoUrl, send: (l) => { pop.hidden = true; open(l); },
      now: () => [...document.querySelectorAll('video')].find((v) => v.duration && v.offsetWidth)?.currentTime ?? null }));
    pop.hidden = !pop.hidden; btn.ariaExpanded = String(!pop.hidden);
    if (!pop.hidden) { // keep the panel on screen
      pop.style.left = '0'; const r = pop.getBoundingClientRect();
      pop.style.left = Math.min(0, innerWidth - 16 - r.right) + 'px';
      pop.classList.toggle('up', r.bottom > innerHeight && r.top > r.height + 60);
    }
  } });
  // YouTube reacts to single-key shortcuts; do not let typing reach it.
  for (const t of ['keydown', 'keyup', 'keypress']) root.addEventListener(t, (e) => { e.stopPropagation(); if (e.key === 'Escape') pop.hidden = true; });
  document.addEventListener('click', (e) => { if (!e.composedPath().includes(host)) pop.hidden = true; });
  root.append(el('style', { textContent: PANEL_CSS + `
:host{position:relative;display:inline-block;margin-left:8px;z-index:2100}:host(.float){position:fixed;right:24px;bottom:24px}
.open{width:auto;height:36px;border-radius:18px;padding:0 16px;background:#0b6b50;border-color:#0b6b50;color:#fff;font:600 14px "Segoe UI",system-ui,sans-serif}
.pop{position:absolute;top:44px;left:0;border:1px solid #cfd4cc;border-radius:10px;overflow:hidden;box-shadow:0 6px 24px #0004}.pop.up{top:auto;bottom:44px}` }), btn, pop);
}
let misses = 0;
function ensure() {
  if (!videoUrl()) { host?.remove(); misses = 0; return; }
  if (!host) create();
  const bar = location.pathname === '/watch' && document.querySelector('ytd-watch-metadata #actions-inner #menu, ytd-watch-metadata #actions');
  if (bar) { misses = 0; if (host.parentNode !== bar) { host.classList.remove('float'); bar.append(host); } }
  else if (++misses > 4 && !host.isConnected) { host.classList.add('float'); document.body.append(host); }
}
setInterval(ensure, 1000);
ensure();
