const fs = require('fs');
fs.rmSync('dist-ui', { recursive: true, force: true });
require('esbuild').buildSync({ entryPoints: ['app', 'mini', 'worker'].map((n) => `src/ui/${n}.js`), outdir: 'dist-ui',
  bundle: true, format: 'esm', target: 'chrome130', minify: true, loader: { '.wasm': 'binary' }, external: ['module', 'fs', 'path'] });
fs.copyFileSync('src/ui/style.css', 'dist-ui/style.css');
// {{name}} becomes a Lucide icon; the icons used by scripts are listed here.
const fromScripts = ['x', 'folder-open', 'image', 'film', 'music', 'package-open'];
for (const f of ['index.html', 'mini.html']) {
  const names = new Set(fromScripts);
  const html = fs.readFileSync('src/ui/' + f, 'utf8').replace(/\{\{([\w-]+)\}\}/g, (_, n) => { names.add(n); return `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`; });
  const symbols = [...names].map((n) => {
    const svg = fs.readFileSync(`node_modules/lucide-static/icons/${n}.svg`, 'utf8');
    return `<symbol id="i-${n}" viewBox="0 0 24 24">${svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>')).trim()}</symbol>`;
  });
  fs.writeFileSync('dist-ui/' + f, html.replace('<!--sprite-->', `<svg hidden>${symbols.join('')}</svg>`));
}
