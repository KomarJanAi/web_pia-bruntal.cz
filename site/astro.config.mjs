import { defineConfig } from 'astro/config';

// Web je hotové HTML v public/ – Astro ho při buildu jen zkopíruje do dist/.
// Skutečné Astro stránky (src/pages/) můžou vznikat postupně; adresy musí zůstat stejné (/menu.html, /pizza.html).
export default defineConfig({
  site: 'https://pia-bruntal.cz',
  build: { format: 'file' },
});
