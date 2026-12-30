// Must match src/link.js in the app.
const DEFAULTS = { type: 'mp4', height: '1080', kbps: '192' };
function cevirioLink(o) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== '' && v != null) q.set(k, v);
  return 'cevirio://download?' + q;
}
