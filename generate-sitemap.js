/**
 * generate-sitemap.js
 * Genera sitemap.xml de TuEduFin consultando Firestore via API REST.
 * Usa el access_token activo del firebase-tools CLI.
 * Uso: node generate-sitemap.js
 */

const https = require('https');
const fs    = require('fs');
const path  = require('path');

// ─── Configuración ────────────────────────────────────────────────────────────
const PROJECT_ID  = 'edufin-app-2026lt';
const BASE_URL    = 'https://tuedufin.com';
const OUTPUT_FILE = path.join(__dirname, 'sitemap.xml');
const TODAY       = new Date().toISOString().split('T')[0];

// Colecciones de artículos en Firestore
const COLECCIONES = ['noticias', 'resumenes', 'guias', 'comparativas', 'glosario'];

// ─── Leer access_token de firebase-tools ─────────────────────────────────────
const fbConfigPath = path.join(process.env.HOME, '.config/configstore/firebase-tools.json');
const fbConfig     = JSON.parse(fs.readFileSync(fbConfigPath, 'utf8'));
const ACCESS_TOKEN = fbConfig.tokens.access_token;

if (!ACCESS_TOKEN) {
  console.error('❌ No se encontró access_token en firebase-tools. Ejecuta: firebase login');
  process.exit(1);
}

// ─── Helper GET ───────────────────────────────────────────────────────────────
function get(url, token) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const req = https.request({
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` },
    }, res => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); }
        catch (e) { reject(new Error('JSON inválido: ' + raw.slice(0, 200))); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

// ─── Consultar colección Firestore via REST (con paginación completa) ─────────
async function getCollection(token, coleccion) {
  const allDocs = [];
  let pageToken = '';

  do {
    const queryStr = pageToken
      ? `pageSize=500&pageToken=${encodeURIComponent(pageToken)}`
      : 'pageSize=500';
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${coleccion}?${queryStr}`;
    const data = await get(url, token);

    if (data.error) {
      if (data.error.code === 401) throw new Error('Token expirado. Ejecuta: firebase login --reauth');
      throw new Error(`API error en "${coleccion}": ${data.error.message}`);
    }

    if (Array.isArray(data.documents)) {
      allDocs.push(...data.documents);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return allDocs;
}

function getTimestamp(fields, key) {
  if (!fields || !fields[key]) return null;
  return fields[key].timestampValue || null;
}

// ─── Páginas estáticas ────────────────────────────────────────────────────────
const PAGINAS_ESTATICAS = [
  { loc: `${BASE_URL}/`,                  lastmod: TODAY, changefreq: 'daily',   priority: '1.0' },
  { loc: `${BASE_URL}/noticias.html`,     lastmod: TODAY, changefreq: 'daily',   priority: '0.9' },
  { loc: `${BASE_URL}/calculadoras.html`, lastmod: TODAY, changefreq: 'weekly',  priority: '0.8' },
  { loc: `${BASE_URL}/contacto.html`,     lastmod: TODAY, changefreq: 'monthly', priority: '0.6' },
  { loc: `${BASE_URL}/privacidad.html`,   lastmod: TODAY, changefreq: 'monthly', priority: '0.5' },
  { loc: `${BASE_URL}/cookies.html`,      lastmod: TODAY, changefreq: 'monthly', priority: '0.5' },
];

function urlBlock({ loc, lastmod, changefreq, priority }) {
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('🔑 Usando access_token de Firebase CLI...\n');

  const bloques = [];

  // 1. Páginas estáticas
  console.log('📄 Agregando páginas estáticas...');
  bloques.push('  <!-- Páginas estáticas -->');
  PAGINAS_ESTATICAS.forEach(p => bloques.push(urlBlock(p)));

  let totalArticulos = 0;

  // 2. Artículos dinámicos desde Firestore
  for (const tipo of COLECCIONES) {
    process.stdout.write(`🔍 Consultando "${tipo}"... `);
    try {
      const docs = await getCollection(ACCESS_TOKEN, tipo);
      if (!docs.length) {
        console.log('(vacío)');
        continue;
      }

      bloques.push(`\n  <!-- Artículos: ${tipo} -->`);
      docs.forEach(docSnap => {
        const id      = docSnap.name.split('/').pop();
        const ts      = getTimestamp(docSnap.fields, 'createdAt');
        const lastmod = ts ? ts.split('T')[0] : TODAY;

        bloques.push(urlBlock({
          loc:        `${BASE_URL}/articulos/${id}.html`,
          lastmod,
          changefreq: 'monthly',
          priority:   '0.7',
        }));
      });

      totalArticulos += docs.length;
      console.log(`✅ ${docs.length} artículos`);
    } catch (err) {
      console.log(`❌ ${err.message}`);
    }
  }

  // 3. XML final
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '',
    ...bloques,
    '',
    '</urlset>',
  ].join('\n');

  fs.writeFileSync(OUTPUT_FILE, xml, 'utf8');

  const total = (xml.match(/<url>/g) || []).length;
  console.log(`\n✅ sitemap.xml generado con éxito.`);
  console.log(`   📄 Páginas estáticas : ${PAGINAS_ESTATICAS.length}`);
  console.log(`   📰 Artículos         : ${totalArticulos}`);
  console.log(`   📊 Total URLs        : ${total}`);
  console.log(`   📁 Archivo           : ${OUTPUT_FILE}`);
  process.exit(0);
}

main().catch(err => {
  console.error('\n❌ Error fatal:', err.message);
  process.exit(1);
});
