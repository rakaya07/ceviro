// Shared form for the YouTube panel and the toolbar popup. Built without innerHTML (YouTube blocks it).
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
const showTime = (t) => {
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = (t % 60).toFixed(1).padStart(4, '0');
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s;
};
const readTime = (s) => {
  const p = s.trim().replace(',', '.').split(':');
  return p.length > 3 || p.some((n) => !/^\d+(\.\d+)?$/.test(n)) ? null : p.reduce((t, n) => t * 60 + +n, 0);
};
const PANEL_CSS = `
.box{font:14px/1.4 "Segoe UI",system-ui,sans-serif;color:#1c211e;background:#fff;padding:14px;display:grid;gap:12px;width:290px;box-sizing:border-box}
.r{display:flex;gap:8px;align-items:center}.r>*{flex:1;min-width:0}label{display:grid;gap:4px;color:#5d665f}label.c{display:flex;gap:8px;align-items:center;color:inherit}label.c input{flex:none;margin:0;accent-color:#0b6b50}
select,input[type=text],button{font:inherit;color:#1c211e;background:#fff;border:1px solid #cfd4cc;border-radius:6px;padding:7px 10px;box-sizing:border-box;width:100%}
button{cursor:pointer}button:hover{border-color:#0b6b50}button.p{background:#0b6b50;border-color:#0b6b50;color:#fff;font-weight:600}
:focus-visible{outline:2px solid #0b6b50;outline-offset:1px}.e{color:#a92b1c}.e:empty,[hidden]{display:none!important}`;

// getUrl: page address; now: current play time, or null when the player is not reachable
async function buildPanel({ getUrl, now, send }) {
  const saved = { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
  const opt = (v, t) => el('option', { value: v, textContent: t });
  const type = el('select', {}, opt('mp4', 'MP4 (video)'), opt('mp3', 'MP3 (ses)'));
  const height = el('select', {}, opt('', 'En iyi'), ...['2160', '1440', '1080', '720', '480', '360'].map((h) => opt(h, h === '2160' ? '4K (2160p)' : h + 'p')));
  const kbps = el('select', {}, ...['128', '192', '320'].map((k) => opt(k, k + ' kbps')));
  type.value = saved.type; height.value = saved.height; kbps.value = saved.kbps;
  const cut = el('input', { type: 'checkbox' });
  const from = el('input', { type: 'text', value: '0:00.0' }), to = el('input', { type: 'text', placeholder: '1:30' });
  const mark = (input) => el('button', { type: 'button', textContent: 'Şu anki an', hidden: !now, onclick: () => { const t = now(); if (t != null) input.value = showTime(t); } });
  const times = el('div', { className: 'r', hidden: true },
    el('label', {}, 'Başlangıç', from, mark(from)), el('label', {}, 'Bitiş', to, mark(to)));
  const hLabel = el('label', {}, 'Kalite', height), kLabel = el('label', {}, 'Kalite', kbps);
  const error = el('div', { className: 'e' });
  const sync = () => { hLabel.hidden = type.value === 'mp3'; kLabel.hidden = type.value !== 'mp3'; times.hidden = !cut.checked; };
  type.onchange = cut.onchange = sync; sync();
  const go = el('button', { className: 'p', textContent: 'Cevirio ile indir', onclick: () => {
    error.textContent = '';
    const o = { url: getUrl(), type: type.value, height: type.value === 'mp4' ? height.value : '', kbps: type.value === 'mp3' ? kbps.value : '' };
    if (cut.checked) {
      o.start = readTime(from.value); o.end = readTime(to.value);
      if (o.start == null || o.end == null || o.end <= o.start) { error.textContent = 'Başlangıç ve bitişi 1:30 gibi yaz. Bitiş daha sonra olmalı.'; return; }
    }
    chrome.storage.local.set({ type: type.value, height: height.value, kbps: kbps.value });
    send(cevirioLink(o));
  } });
  return el('div', { className: 'box' }, el('div', { className: 'r' }, el('label', {}, 'Tür', type), hLabel, kLabel),
    el('label', { className: 'c' }, cut, 'Sadece bir bölümünü indir'), times, error, go);
}
