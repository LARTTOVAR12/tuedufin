/**
 * generate-sitemap.js
 * Genera sitemap.xml de TuEduFin consultando Firestore via API REST pública
 * usando los mismos slugs amigables que build-articles.js.
 * Uso: npm run sitemap  (o node generate-sitemap.js)
 */

const fs   = require('fs');
const path = require('path');

const PROJECT_ID  = 'edufin-app-2026lt';
const BASE_URL    = 'https://tuedufin.com';
const OUTPUT_FILE = path.join(__dirname, 'sitemap.xml');
const TODAY       = new Date().toISOString().split('T')[0];

const COLECCIONES = ['noticias', 'resumenes', 'guias', 'comparativas', 'glosario'];

const PAGINAS_ESTATICAS = [
  { loc: `${BASE_URL}/`,                  lastmod: TODAY, changefreq: 'daily',   priority: '1.0' },
  { loc: `${BASE_URL}/noticias.html`,     lastmod: TODAY, changefreq: 'daily',   priority: '0.9' },
  { loc: `${BASE_URL}/calculadoras.html`, lastmod: TODAY, changefreq: 'weekly',  priority: '0.8' },
  { loc: `${BASE_URL}/nosotros.html`,     lastmod: TODAY, changefreq: 'monthly', priority: '0.7' },
  { loc: `${BASE_URL}/contacto.html`,     lastmod: TODAY, changefreq: 'monthly', priority: '0.6' },
  { loc: `${BASE_URL}/privacidad.html`,   lastmod: TODAY, changefreq: 'monthly', priority: '0.5' },
  { loc: `${BASE_URL}/cookies.html`,      lastmod: TODAY, changefreq: 'monthly', priority: '0.5' },
  { loc: `${BASE_URL}/terminos.html`,     lastmod: TODAY, changefreq: 'monthly', priority: '0.5' }
];

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function getField(fields, key) {
  if (!fields || !fields[key]) return '';
  const f = fields[key];
  if (f.stringValue !== undefined) return f.stringValue;
  if (f.timestampValue !== undefined) return f.timestampValue;
  return '';
}

function resolveArticleSlug(id, fields, usedSlugs) {
  const base = slugify(getField(fields, 'slug')) || slugify(getField(fields, 'title')) || id;
  let candidate = base;
  if (usedSlugs.has(candidate)) {
    candidate = `${base}-${String(id).slice(0, 4).toLowerCase()}`;
  }
  usedSlugs.add(candidate);
  return candidate;
}

async function fetchCollection(coleccion) {
  const allDocs = [];
  let pageToken = '';

  do {
    const queryStr = pageToken
      ? `pageSize=500&pageToken=${encodeURIComponent(pageToken)}`
      : 'pageSize=500';
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${coleccion}?${queryStr}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.error) {
      throw new Error(`API error en "${coleccion}": ${data.error.message}`);
    }

    if (Array.isArray(data.documents)) {
      allDocs.push(...data.documents);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return allDocs;
}

function urlBlock({ loc, lastmod, changefreq, priority }) {
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
}

async function main() {
  const bloques = ['  <!-- Páginas estáticas -->'];
  PAGINAS_ESTATICAS.forEach(p => bloques.push(urlBlock(p)));

  const usedSlugs = new Set();
  let totalArticulos = 0;

  for (const tipo of COLECCIONES) {
    process.stdout.write(`🔍 Consultando "${tipo}"... `);
    const docs = await fetchCollection(tipo);
    if (!docs.length) {
      console.log('(vacío)');
      continue;
    }

    bloques.push(`\n  <!-- Artículos: ${tipo} -->`);
    for (const docSnap of docs) {
      const id = docSnap.name.split('/').pop();
      const fields = docSnap.fields || {};
      const fileSlug = resolveArticleSlug(id, fields, usedSlugs);
      const updatedAtIso = getField(fields, 'updatedAt') || getField(fields, 'createdAt') || TODAY;
      const lastmod = updatedAtIso.split('T')[0];

      bloques.push(urlBlock({
        loc: `${BASE_URL}/articulos/${encodeURIComponent(fileSlug)}.html`,
        lastmod,
        changefreq: 'monthly',
        priority: '0.7'
      }));
    }

    totalArticulos += docs.length;
    console.log(`✅ ${docs.length} artículos`);
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '',
    ...bloques,
    '',
    '</urlset>'
  ].join('\n');

  fs.writeFileSync(OUTPUT_FILE, xml, 'utf8');
  console.log(`\n✅ sitemap.xml generado con ${PAGINAS_ESTATICAS.length + totalArticulos} URLs (slugs amigables).`);
}

main().catch(err => {
  console.error('\n❌ Error fatal:', err.message);
  process.exit(1);
});
