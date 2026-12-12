const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const mobileRoot = path.resolve(__dirname, '..');
const wwwDir = path.join(mobileRoot, 'www');

const pkg = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'package.json'), 'utf8'));
assert.equal(pkg.name, 'edupilot-mobile');
assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
for (const dep of ['@capacitor/core', '@capacitor/app', '@capacitor/keyboard', '@capacitor/network', '@capacitor/preferences', '@capacitor/status-bar']) {
  assert.ok(pkg.dependencies?.[dep], `Missing Capacitor dependency: ${dep}`);
}
for (const dep of ['@capacitor/cli', '@capacitor/android', '@capacitor/ios']) {
  assert.ok(pkg.devDependencies?.[dep], `Missing Capacitor devDependency: ${dep}`);
}

const cap = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'capacitor.config.json'), 'utf8'));
assert.equal(cap.appId, 'com.edupilot.mobile');
assert.equal(cap.appName, 'EduPilot');
assert.equal(cap.webDir, 'www');
assert.equal(cap.server?.androidScheme, 'https');
assert.equal(cap.server?.iosScheme, 'capacitor');

const manifest = JSON.parse(fs.readFileSync(path.join(wwwDir, 'manifest.webmanifest'), 'utf8'));
assert.equal(manifest.display, 'standalone');
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1);

const requiredFiles = [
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
for (const rel of requiredFiles) {
  assert.ok(fs.existsSync(path.join(wwwDir, rel)), `Missing file: mobile/www/${rel}`);
}

const html = fs.readFileSync(path.join(wwwDir, 'index.html'), 'utf8');
assert.match(html, /viewport-fit=cover/, 'Missing safe-area viewport-fit=cover');
for (const tab of ['home', 'chat', 'practice', 'graph', 'account']) {
  assert.ok(html.includes(`data-tab="${tab}"`), `Missing bottom tab: ${tab}`);
  assert.ok(html.includes(`data-view="${tab}"`), `Missing mobile view: ${tab}`);
}
for (const id of ['serverSheet', 'authSheet', 'conflictSheet', 'securitySheet', 'reportSheet', 'conceptSheet', 'profileSheet', 'uploadSheet', 'courseDrawerSheet']) {
  assert.ok(html.includes(`id="${id}"`), `Missing mobile sheet/screen: ${id}`);
}
assert.ok(html.includes('class="otp-grid"') && html.includes('class="otp-box"'), 'Missing 6-digit OTP grid');
for (const mode of ['choice', 'coding', 'mistakes']) {
  assert.ok(html.includes(`data-practice-mode="${mode}"`), `Missing practice mode: ${mode}`);
}

function walkJs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walkJs(full);
    return /\.(?:js|cjs|mjs)$/.test(entry.name) ? [full] : [];
  });
}

const jsFiles = walkJs(mobileRoot);
for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

console.log(`Mobile app verification passed (${jsFiles.length} JS/CJS files, Android & iOS Capacitor config ready).`);
