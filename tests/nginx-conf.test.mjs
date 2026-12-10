// Statická kontrola docker/nginx.conf, Dockerfile a site/public – běží bez Dockeru.
// Hlídá pravidla standardu: kořen nginxu = jen dist, skryté soubory 404, žádný Node v běhovém obrazu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const bezKomentaru = (s) => s.split('\n').map((l) => l.replace(/^\s*#.*$/, '')).join('\n');

const conf = bezKomentaru(read('docker/nginx.conf'));

test('nginx: port 3000, kořen jen /usr/share/nginx/html, healthcheck', () => {
  assert.match(conf, /listen\s+3000;/);
  assert.match(conf, /root\s+\/usr\/share\/nginx\/html;/);
  assert.equal(conf.match(/\broot\s/g).length, 1, 'jen jeden root');
  assert.doesNotMatch(conf, /\balias\s/);
  assert.match(conf, /location\s+=\s+\/health\s*\{[^}]*return\s+200/);
});

test('nginx: skryté soubory vrací 404 (kromě /.well-known/)', () => {
  const m = conf.match(/location\s+~\s+(\S+)\s*\{\s*return\s+404;\s*\}/);
  assert.ok(m, 'chybí location pro skryté soubory s return 404');
  const re = new RegExp(m[1]);
  for (const p of ['/.env', '/.git/config', '/.htaccess', '/img/.DS_Store', '/.well-known', '/.well-known/.env']) {
    assert.ok(re.test(p), `${p} má být zakázané`);
  }
  for (const p of ['/', '/index.html', '/img/pizza-1050.webp', '/.well-known/security.txt', '/vendor/leaflet/leaflet.js']) {
    assert.ok(!re.test(p), `${p} nemá být zakázané`);
  }
});

test('nginx: try_files končí =404, žádný autoindex, žádné proxy', () => {
  assert.match(conf, /try_files\s+\$uri\s+\$uri\/\s+=404;/);
  for (const m of conf.matchAll(/try_files[^;]*;/g)) assert.match(m[0], /=404;$/, m[0]);
  assert.doesNotMatch(conf, /autoindex\s+on/);
  // Web nemá serverový kód. Až přibude, smí být proxy jen na vyjmenované cesty (location = /api/…).
  assert.doesNotMatch(conf, /proxy_pass|fastcgi_pass/);
});

test('nginx: bezpečnostní hlavičky jsou na úrovni serveru a žádné location je nepřepisuje', () => {
  for (const h of [
    'Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options',
    'Referrer-Policy', 'Permissions-Policy', 'Content-Security-Policy',
  ]) {
    assert.match(conf, new RegExp(`add_header\\s+${h}\\s+"[^"]+"\\s+always;`), h);
  }
  // add_header uvnitř location by zrušil všechny zděděné hlavičky.
  for (const m of conf.matchAll(/location[^{]*\{([^}]*)\}/g)) {
    assert.doesNotMatch(m[1], /add_header/, 'add_header nepatří do location');
  }
  assert.match(conf, /server_tokens\s+off;/);
  assert.match(conf, /absolute_redirect\s+off;/);
  const csp = conf.match(/Content-Security-Policy\s+"([^"]+)"/)[1];
  for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'self'", "base-uri 'self'", "form-action 'self'"]) {
    assert.ok(csp.includes(d), `CSP: ${d}`);
  }
  assert.doesNotMatch(csp, /unsafe-eval/);
});

test('Dockerfile: build ve dvou krocích, v běhovém obrazu jen nginx a dist', () => {
  const df = bezKomentaru(read('Dockerfile'));
  const kroky = df.split(/^FROM\s+/m).filter((s) => s.trim());
  assert.equal(kroky.length, 2, 'právě dva kroky');
  assert.match(kroky[0], /^node:lts-alpine\s+AS\s+build/);
  assert.match(kroky[0], /npm ci[^\n]*&&\s*npm audit --audit-level=high/);
  const beh = kroky[1];
  assert.match(beh, /^nginx:stable-alpine/);
  assert.doesNotMatch(beh, /nodejs|npm|\bnode\b/, 'v běhovém obrazu nesmí být Node');
  const copy = [...beh.matchAll(/^COPY\s+(.*)$/gm)].map((m) => m[1].trim());
  assert.deepEqual(copy, [
    'docker/nginx.conf /etc/nginx/conf.d/default.conf',
    '--from=build /app/site/dist/ /usr/share/nginx/html/',
  ]);
  assert.match(beh, /rm -rf \/usr\/share\/nginx\/html\/\*/, 'výchozí stránky nginxu se mažou');
  assert.match(beh, /EXPOSE\s+3000/);
});

function soubory(dir, rel = '') {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? soubory(dir, join(rel, e.name)) : [join(rel, e.name)]);
}

test('site/public: stránky jsou na místě a není tam nic, co na web nepatří', () => {
  const pub = join(ROOT, 'site/public');
  for (const f of ['index.html', 'menu.html', 'pizza.html', 'robots.txt', 'umami-events.js']) {
    assert.ok(existsSync(join(pub, f)), `chybí ${f}`);
  }
  const zakazane = /(^|\/)(\.[^/]*|package(-lock)?\.json|Dockerfile|nginx\.conf|[^/]*\.(md|map|bak|orig|sql|sh|env|log|zip|php))$/i;
  const spatne = soubory(pub).filter((f) => zakazane.test(f));
  assert.deepEqual(spatne, []);
});

test('.gitignore a .dockerignore drží zálohy, podklady a tajné údaje mimo repo i obraz', () => {
  const gi = read('.gitignore').split('\n');
  for (const r of ['backups/', '_archive/', 'assets/', 'scratch/', '.env', 'node_modules/', 'dist/', '.astro/']) {
    assert.ok(gi.includes(r), `.gitignore: ${r}`);
  }
  const di = read('.dockerignore').split('\n');
  assert.equal(di.filter((l) => l && !l.startsWith('#'))[0], '*', '.dockerignore začíná zákazem všeho');
  assert.deepEqual(di.filter((l) => l.startsWith('!')).sort(), ['!docker', '!site']);
});
