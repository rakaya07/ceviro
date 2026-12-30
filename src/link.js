// cevirio://download?url=…&type=mp4&height=1080&kbps=192&start=12.5&end=20  (sent by the Chrome extension)
function parseLink(s) {
  let u, url;
  try { u = new URL(s); url = new URL(u.searchParams.get('url')); } catch { return null; }
  if (u.protocol !== 'cevirio:' || u.host !== 'download') return null;
  // Any web page can build such a link, so accept only public https addresses.
  if (url.protocol !== 'https:' || !/\.[a-z]{2,}$/i.test(url.hostname) || /\.(local|internal|lan|home)$/i.test(url.hostname)) return null;
  const num = (k) => { const v = u.searchParams.get(k); return v && /^\d+(\.\d+)?$/.test(v) ? +v : null; };
  let start = num('start'), end = num('end');
  if (start == null || end == null || end <= start) start = end = null;
  return { url: url.href, type: u.searchParams.get('type') === 'mp3' ? 'mp3' : 'mp4', height: num('height') || '', kbps: num('kbps') || 192, start, end };
}
module.exports = { parseLink };
