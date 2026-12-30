// Runs the packaged app the way the right-click menu does and checks the converted file.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const exe = process.argv[2] || path.join(__dirname, '..', 'dist', 'win-unpacked', 'Cevirio.exe');
const args = process.argv.slice(3);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cevirio-smoke-'));
const data = path.join(tmp, 'data'), png = path.join(tmp, 'şık resim.png'), webp = path.join(tmp, 'şık resim.webp');
fs.mkdirSync(path.join(data, 'queue'), { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'build', 'icon.png'), png);
fs.writeFileSync(path.join(data, 'queue', '1.job'), 'webp\n' + png);
const app = spawn(exe, [...args, '--queue'], { env: { ...process.env, CEVIRIO_DATA: data }, stdio: 'inherit' });
const fail = (m) => { console.error('FAIL: ' + m); app.kill(); process.exit(1); };
const timer = setTimeout(() => fail('timed out'), 60000);
app.on('error', (e) => fail(e.message));
app.on('exit', (code) => {
  clearTimeout(timer);
  if (code) fail('exit code ' + code);
  if (!fs.existsSync(webp)) fail('no WebP file');
  const b = fs.readFileSync(webp);
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') fail('not a WebP file');
  console.log(`OK: ${fs.statSync(png).size} -> ${b.length} bytes`);
});
