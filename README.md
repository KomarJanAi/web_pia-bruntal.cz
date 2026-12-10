# web_pia-bruntal.cz

Web kavárny Pia Bruntál – <https://pia-bruntal.cz>. Statický web: tři hotové HTML stránky
(`index.html`, `menu.html`, `pizza.html`), obrázky ve webp, vlastní písma, mapa přes Leaflet + OpenStreetMap.
Žádný serverový kód, žádný formulář, žádná databáze.

Web odpovídá jednotnému standardu webů, varianta C (Coolify, nginx). Pravidla jsou v `CLAUDE.md`.

## Struktura

```
README.md  CLAUDE.md
Dockerfile  .dockerignore  .gitignore  .env.example
package.json         skripty pro celý repo (build, test) – bez závislostí
docker/nginx.conf    konfigurace nginxu (port 3000, /health, hlavičky, cache)
site/                Astro projekt
  public/            CELÝ WEB: hotové HTML, img/, fonts/, vendor/leaflet/, umami-events.js, robots.txt
  astro.config.mjs  package.json  package-lock.json
  dist/              výstup buildu (není v gitu)
tests/               testy (node --test)
── mimo git ──
assets/              podklady (assets/tisk/ = tiskové podklady)
_archive/            starší verze a pokusy
backups/  scratch/   zálohy a dočasné soubory
```

Web je zatím čisté HTML v `site/public/`. Astro ho při buildu jen zkopíruje do `site/dist/` – beze změny
jediného bajtu. Build hlásí `Missing pages directory: src/pages`; to je v pořádku, dokud web nemá Astro stránky.
Skutečné stránky (`site/src/pages/`) můžou vznikat postupně, adresy ale musí zůstat stejné
(`/`, `/menu.html`, `/pizza.html`).

Obrázky v `site/public/img/` jsou webp v šířkách 360/480/640/800/1050 px, použité přes `srcset`.

## Vývoj

Potřebuješ Node (aktuální LTS) a Docker.

```bash
cd site
npm ci
npm run dev        # http://127.0.0.1:4344
```

Stránky se upravují přímo v `site/public/*.html`.

## Build a testy

```bash
npm run build      # v kořeni; postaví site/dist
npm test           # v kořeni; kontrola nginx.conf, Dockerfile a site/public
```

Kontrola celého obrazu tak, jak poběží na serveru:

```bash
docker build -t web_pia-bruntal.cz .
docker run --rm -d --name pia-test -p 127.0.0.1:4404:3000 web_pia-bruntal.cz
TEST_URL=http://127.0.0.1:4404 npm test    # navíc testy proti běžícímu kontejneru
docker stop pia-test
```

Testy proti kontejneru ověřují: `/health` 200, stránky 200, hlavičky a cache, neexistující adresa 404
a zakázané cesty 404 (`/.env`, `/.git/config`, `/Dockerfile`, `/package.json`, `/docker/nginx.conf` a další).

## Jak web běží

- `Dockerfile` má dva kroky: `node:lts-alpine` postaví `site/`, do výsledného `nginx:stable-alpine` jde
  **jen obsah `site/dist`**. V běžícím obrazu není Node ani zdrojové soubory.
- nginx poslouchá na portu **3000**, `GET /health` vrací `200 ok`.
- Cache: HTML, CSS a JS se vždy ověřují (`must-revalidate`); obrázky a písma (`.webp`, `.png`, `.woff2`)
  mají cache na rok. **Nemají v názvu hash – při výměně obrázku změň název souboru**, jinak návštěvníci
  uvidí starý.
- Bezpečnostní hlavičky (HSTS, CSP, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy) posílá nginx
  u všech odpovědí. CSP povoluje jen vlastní doménu a dlaždice mapy z `tile.openstreetmap.org`.
- Skryté soubory (`/.cokoli`) vrací vždy 404, výjimka je `/.well-known/`.

## Měření návštěvnosti

Umami, bez cookies. Stránky načítají `/_u/script.js` z vlastní domény; tuhle cestu obsluhuje proxy před
kontejnerem, ne tento web (lokálně proto vrací 404 – to je v pořádku). Vlastní eventy posílá
`site/public/umami-events.js`.

## Nasazení

Coolify staví `Dockerfile` z kořene repa. **Push do větve `main` = nasazení na ostrý web.**
Proměnné prostředí web nemá (`.env.example`). Provozní údaje (aplikace v Coolify, domény, DNS) jsou ve wiki,
ne tady.

Před pushem: `npm test`, lokální `docker build`, testy proti kontejneru a kontrola v prohlížeči.

## Bezpečnost a balíčky

Při každé změně: `npm outdated` a `npm audit` v kořeni i v `site/` (obojí má být prázdné / 0 zranitelností).
Build v Dockeru po `npm ci` pouští `npm audit --audit-level=high` – při vážné zranitelnosti spadne
a na serveru zůstane předchozí verze.

- Jediná závislost je `astro` (jen pro build, na web se nedostane).
- `site/package.json` má `overrides` pro `css-what` (≥ 8.1.0) a `css-select` (≥ 7.0.0). Důvod: `svgo`, které
  si Astro přibírá, chce starší verze s hlášenými zranitelnostmi (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942,
  GHSA-9j36-46c5-8qff). Až `svgo` přejde na opravené verze samo, `overrides` smaž.
- Knihovny přibalené ručně: `site/public/vendor/leaflet/` = Leaflet 1.9.4 (`leaflet.js` je shodný s oficiálním
  vydáním). Při `npm outdated` zkontroluj i je: `npm view leaflet version`.
