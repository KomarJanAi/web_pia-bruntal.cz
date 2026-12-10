// Kontrola běžícího kontejneru. Spustí se jen s adresou v proměnné TEST_URL:
//   docker build -t web_pia-bruntal.cz . && docker run --rm -d --name pia-test -p 127.0.0.1:4404:3000 web_pia-bruntal.cz
//   TEST_URL=http://127.0.0.1:4404 npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE = (process.env.TEST_URL || '').replace(/\/$/, '');
const skip = BASE ? false : 'nastav TEST_URL (např. http://127.0.0.1:4404)';
// Connection: close – jinak otevřená spojení drží proces testů naživu až do keepalive_timeout nginxu.
const get = (p, init = {}) =>
  fetch(BASE + p, { redirect: 'manual', ...init, headers: { Connection: 'close', ...init.headers } });

const HLAVICKY = {
  'strict-transport-security': /max-age=31536000/,
  'x-content-type-options': /^nosniff$/,
  'x-frame-options': /^SAMEORIGIN$/,
  'referrer-policy': /^strict-origin-when-cross-origin$/,
  'permissions-policy': /camera=\(\)/,
  'content-security-policy': /default-src 'self'.*object-src 'none'/,
};
function maHlavicky(r, kde) {
  for (const [h, re] of Object.entries(HLAVICKY)) assert.match(r.headers.get(h) ?? '', re, `${kde}: ${h}`);
  assert.equal(r.headers.get('server'), 'nginx', 'bez čísla verze');
}

test('healthcheck /health vrací 200 ok', { skip }, async () => {
  const r = await get('/health');
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'ok\n');
});

test('stránky vrací 200, HTML se vždy ověřuje, hlavičky jsou všude', { skip }, async () => {
  for (const p of ['/', '/index.html', '/menu.html', '/pizza.html']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), /^text\/html/, p);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=0, must-revalidate', p);
    maHlavicky(r, p);
    assert.match(await r.text(), /<title>[^<]*Pia/i, p);
  }
});

test('CSS, JS a robots.txt: 200, bez dlouhé cache', { skip }, async () => {
  for (const [p, typ] of [
    ['/vendor/leaflet/leaflet.css', /^text\/css/],
    ['/vendor/leaflet/leaflet.js', /javascript/],
    ['/umami-events.js', /javascript/],
    ['/robots.txt', /^text\/plain/],
  ]) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), typ, p);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=0, must-revalidate', p);
    maHlavicky(r, p);
  }
});

test('obrázky a písma: 200, dlouhá cache, jedna hlavička Cache-Control', { skip }, async () => {
  for (const [p, typ] of [
    ['/img/hero-interior-1050.webp', 'image/webp'],
    ['/img/apple-touch-icon.png', 'image/png'],
    ['/fonts/DMSans-latin.woff2', 'font/woff2'],
  ]) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers.get('content-type'), typ, p);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable', p);
    maHlavicky(r, p);
  }
});

test('gzip pro HTML, CSS a JS', { skip }, async () => {
  for (const p of ['/', '/menu.html', '/vendor/leaflet/leaflet.css', '/vendor/leaflet/leaflet.js', '/umami-events.js']) {
    const r = await get(p, { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(r.headers.get('content-encoding'), 'gzip', p);
  }
});

test('neexistující adresy vrací 404 (i s bezpečnostními hlavičkami)', { skip }, async () => {
  for (const p of ['/neexistuje', '/neexistuje.html', '/menu', '/img/neexistuje.webp', '/50x.html', '/_u/script.js']) {
    const r = await get(p);
    assert.equal(r.status, 404, p);
    maHlavicky(r, p);
  }
});

test('zakázané cesty vrací 404: skryté soubory, zdroje, konfigurace', { skip }, async () => {
  for (const p of [
    '/.env', '/.env.example', '/.git/config', '/.git/HEAD', '/.gitignore', '/.dockerignore', '/.htaccess',
    '/img/.DS_Store', '/.well-known/.env',
    '/Dockerfile', '/package.json', '/package-lock.json', '/docker/nginx.conf', '/nginx.conf',
    '/README.md', '/CLAUDE.md', '/astro.config.mjs', '/site/package.json', '/site/astro.config.mjs',
    '/tests/live.test.mjs', '/node_modules/astro/package.json', '/server/index.js', '/src/pages/index.astro',
    '/assets/', '/backups/', '/_archive/', '/scratch/',
  ]) {
    const r = await get(p);
    assert.equal(r.status, 404, p);
  }
});

test('adresář bez indexu se nevypisuje a přesměrování neprozradí interní port', { skip }, async () => {
  const r = await get('/img');
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), '/img/');
  const d = await get('/img/');
  assert.equal(d.status, 403);
  assert.doesNotMatch(await d.text(), /\.webp/, 'žádný výpis souborů');
});
