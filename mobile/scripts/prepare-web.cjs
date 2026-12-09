const fs = require('node:fs');
const path = require('node:path');

const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '..');
const wwwDir = path.join(mobileRoot, 'www');
const assetsDir = path.join(wwwDir, 'assets');

fs.mkdirSync(assetsDir, { recursive: true });

const copies = [
  ['public/logo-mark.png', 'assets/logo.png'],
  ['public/icons.svg', 'assets/icons.svg'],
  ['public/markdown.js', 'assets/markdown.js'],
];

for (const [srcRel, dstRel] of copies) {
  const src = path.join(repoRoot, srcRel);
  const dst = path.join(wwwDir, dstRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing shared source asset: ${srcRel}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

const required = [
  'index.html',
  'manifest.webmanifest',
  'css/mobile.css',
  'js/api.js',
  'js/sync.js',
  'js/app.js',
  'assets/logo.png',
  'assets/icons.svg',
  'assets/markdown.js',
];

for (const rel of required) {
  const full = path.join(wwwDir, rel);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing mobile web bundle file: mobile/www/${rel}`);
  }
}

console.log(`Prepared mobile web bundle (${required.length} verified files) in ${wwwDir}`);
