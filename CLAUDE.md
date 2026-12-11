# web_pia-bruntal.cz – pravidla pro agenty

Web kavárny Pia Bruntál (<https://pia-bruntal.cz>). **Ostrý web**: push do `main` = nasazení.
Popis, struktura a příkazy jsou v `README.md`.

## Pravidla standardu (kopie z ~/Documents/40_infra/coolify/web-standard.md, varianta C)

- Repo i složka se jmenují `web_<celá doména>`; složka = git repo.
- Web je Astro v `site/`; `site/dist`, `node_modules` a `.astro` se necommitují. V kořeni není `src/`.
- Web servíruje vždy nginx (port 3000, `/health`). Build běží v Dockeru, do obrazu jde jen `site/dist`.
- Serverový kód je v `server/`, běží na `127.0.0.1:3001` a nginx na něj pouští jen vyjmenované cesty `/api/…`.
  Nikdy nesmí být dostupný z webu (kořen nginxu = jen `dist`, skryté soubory 404). Hlídají to testy.
- Data jen ve volume `/data`. Tajné údaje jen v env v Coolify; v repu jen `.env.example` bez hodnot.
- Do gitu nikdy: `backups/`, `_archive/`, `assets/`, `scratch/`, `.env`, uuid, IP adresy, přístupy.
- **Tvrdé pravidlo – bezpečnost a balíčky:** při každém nasazení a každé změně kódu nebo závislostí:
  `npm outdated` (vše na nejnovější stabilní verzi, nic zastaralého), `npm audit` v každé složce s `package.json`
  (0 zranitelností; jiné jazyky `pip-audit`, `composer audit`), a bezpečnostní kontrola kódu (`/security-review`).
  Dockerfile po `npm ci` pouští `npm audit --audit-level=high`. Bez splnění se nenasazuje.
- Nasazení: push do `main` → Coolify. Před pushem: `npm test` a lokální `docker build` + kontrola v prohlížeči.
- **Nic se nenačítá z Googlu** (kvůli tomu web nepotřebuje cookie lištu): žádné Google Fonts (písma jen vlastní
  `woff2` v `site/public/fonts/`), žádná vložená Google mapa, kalendář, YouTube, reCAPTCHA ani Analytics.
  Vložená mapa jen OpenStreetMap (rám `openstreetmap.org/export/embed.html` nebo Leaflet uložený u webu), nikdy
  Google ani Mapy.cz (ukládají cookies). Pod každou mapou vždy odkaz „Zobrazit v mapě“ do Google Map
  (`https://www.google.com/maps/search/?api=1&query=<adresa>`) nebo Mapy.cz, v novém okně
  (`target="_blank" rel="noopener noreferrer"`). Odkazy na Google jsou v pořádku.
- Po změně stavu webu aktualizovat README a wiki (`/wiki update <id>`).

## Specifika tohoto webu

- **Celý web je hotové HTML v `site/public/`** (`index.html`, `menu.html`, `pizza.html`). Astro ho jen kopíruje
  do `dist`; `site/src/` zatím neexistuje (build proto varuje `Missing pages directory` – nevadí).
  Stránky upravuj přímo v `site/public/`. Když budeš převádět stránku na Astro, adresa musí zůstat stejná
  (`/menu.html`, ne `/menu/`) a soubor z `public/` musí zmizet, jinak se oba výstupy přepíšou.
- **Žádný serverový kód.** Složka `server/` neexistuje, nginx nemá žádné `proxy_pass` a test to hlídá.
  Když přibude formulář, použij vzor ze standardu (`server/`, `docker/start.sh`, `location = /api/contact`)
  a test uprav.
- **Hlavičky v `docker/nginx.conf` jsou jen na úrovni serveru.** Nepřidávej `add_header` do `location` –
  zrušil by všechny zděděné bezpečnostní hlavičky (test to hlídá). `Cache-Control` se řídí přes `map` nahoře.
- **CSP:** stránky mají vložené `<style>` a `<script>`, proto `'unsafe-inline'`. Nový externí zdroj (písmo, mapa,
  video, skript) je potřeba do CSP v `docker/nginx.conf` přidat, jinak ho prohlížeč zablokuje.
- **Cache obrázků a písem je rok** a soubory nemají hash v názvu. Při výměně obsahu obrázku změň název souboru
  (a odkazy v HTML). U `umami-events.js` se verze zvedá parametrem `?v=`.
- **Umami** (`/_u/script.js`, `/_u/api/send`) obsluhuje proxy před kontejnerem. Lokálně vrací 404, to je v pořádku.
  `data-website-id` v HTML je veřejný údaj, ne tajný.
- **Leaflet 1.9.4** je přibalený ručně v `site/public/vendor/leaflet/`. Načítá se až při doscrollování k mapě.
- Obrázky: webp v šířkách 360/480/640/800/1050 px, v HTML přes `srcset`.
- Tiskové podklady jsou v `assets/tisk/` (mimo git), starší verze webu v `_archive/` (mimo git).
- Repo na GitHubu se zatím jmenuje `KomarJanAi/web_pia`. Nepřejmenovávej ho bez výslovného pokynu.

## Ověření před pushem

```bash
npm test
docker build -t web_pia-bruntal.cz .
docker run --rm -d --name pia-test -p 127.0.0.1:4404:3000 web_pia-bruntal.cz
TEST_URL=http://127.0.0.1:4404 npm test
docker stop pia-test
```

Navíc otevři v prohlížeči `/`, `/menu.html`, `/pizza.html` a mapu na úvodní stránce (konzole bez chyb CSP).
