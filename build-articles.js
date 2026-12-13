/**
 * build-articles.js — Generador Estático (SSG) + Sitemap para TuEduFin
 *
 * Consulta las 5 colecciones públicas de Firestore via REST API (sin credenciales ni Blaze),
 * pre-renderiza cada artículo en /articulos/<ID>.html con SEO completo (title, meta description,
 * canonical, Open Graph, Twitter Card, JSON-LD Article + BreadcrumbList y contenido HTML)
 * y regenera sitemap.xml automáticamente.
 *
 * Uso: npm run build
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ID = 'edufin-app-2026lt';
const BASE_URL = 'https://tuedufin.com';
const DEFAULT_IMG = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=1200';
const COLECCIONES = ['noticias', 'resumenes', 'guias', 'comparativas', 'glosario'];
const LABELS_COLECCION = {
  noticias: 'Noticias',
  resumenes: 'Resúmenes Académicos',
  guias: 'Guías Prácticas',
  comparativas: 'Comparativas',
  glosario: 'Glosario'
};

const ROOT_DIR = __dirname;
const OUT_DIR = path.join(ROOT_DIR, 'articulos');
const TEMPLATE_PATH = path.join(ROOT_DIR, 'articulo.html');
const SITEMAP_PATH = path.join(ROOT_DIR, 'sitemap.xml');
const TODAY = new Date().toISOString().split('T')[0];

const PAGINAS_ESTATICAS = [
  { loc: `${BASE_URL}/`,                  lastmod: TODAY, changefreq: 'daily',   priority: '1.0' },
  { loc: `${BASE_URL}/noticias.html`,     lastmod: TODAY, changefreq: 'daily',   priority: '0.9' },
  { loc: `${BASE_URL}/calculadoras.html`, lastmod: TODAY, changefreq: 'weekly',  priority: '0.8' },
  { loc: `${BASE_URL}/contacto.html`,     lastmod: TODAY, changefreq: 'monthly', priority: '0.6' },
  { loc: `${BASE_URL}/privacidad.html`,   lastmod: TODAY, changefreq: 'monthly', priority: '0.5' },
  { loc: `${BASE_URL}/cookies.html`,      lastmod: TODAY, changefreq: 'monthly', priority: '0.5' }
];

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeImageUrl(url) {
  if (typeof url !== 'string') return DEFAULT_IMG;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed) || trimmed.includes('firebasestorage.googleapis.com')) {
    return DEFAULT_IMG;
  }
  return trimmed.replace(/["'()<>]/g, '');
}

function formatText(text) {
  if (!text) return '';
  if (text.includes('<p>') || text.includes('<br>')) return text;
  const formatted = text.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>');
  return `<p>${formatted}</p>`;
}

function estimateReadingTime(htmlText) {
  const plain = String(htmlText || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain) return 1;
  return Math.max(1, Math.ceil(plain.split(' ').length / 200));
}

function getField(fields, key) {
  if (!fields || !fields[key]) return '';
  const f = fields[key];
  if (f.stringValue !== undefined) return f.stringValue;
  if (f.integerValue !== undefined) return String(f.integerValue);
  if (f.doubleValue !== undefined) return String(f.doubleValue);
  if (f.timestampValue !== undefined) return f.timestampValue;
  return '';
}

async function fetchCollection(coleccion) {
  const allDocs = [];
  let pageToken = '';

  do {
    const qs = pageToken ? `pageSize=500&pageToken=${encodeURIComponent(pageToken)}` : 'pageSize=500';
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${coleccion}?${qs}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.error) {
      throw new Error(`Error consultando ${coleccion}: ${data.error.message}`);
    }
    if (Array.isArray(data.documents)) {
      allDocs.push(...data.documents);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return allDocs;
}

function buildContentHtml(type, fields) {
  const get = (k) => getField(fields, k);

  if (type === 'noticias' || type === 'resumenes') {
    let html = formatText(get('contenido'));
    if (type === 'resumenes' && get('bibliografia')) {
      html += `<h3 style="margin-top: 2rem; color: var(--primary-color);">Bibliografía y Fuentes</h3>
               <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 8px;">
                   ${formatText(get('bibliografia'))}
               </div>`;
    }
    return html;
  }

  if (type === 'guias') {
    return `
      <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; margin-bottom: 2rem; border-left: 4px solid var(--accent-color);">
          <p style="margin-bottom: 0.5rem;"><strong><i class="fa-solid fa-chart-line"></i> Nivel de dificultad:</strong> ${escapeHtml(get('nivel') || 'N/A')}</p>
          <p style="margin-bottom: 0.5rem;"><strong><i class="fa-solid fa-clock"></i> Tiempo estimado (min):</strong> ${escapeHtml(get('tiempo') || 'N/A')}</p>
          <p style="margin-bottom: 0;"><strong><i class="fa-solid fa-screwdriver-wrench"></i> Herramienta recomendada:</strong> ${escapeHtml(get('herramienta') || 'N/A')}</p>
      </div>
      <h3 style="color: var(--primary-color); margin-bottom: 1rem;">Pasos a seguir</h3>
      <div>${formatText(get('pasos'))}</div>
    `;
  }

  if (type === 'comparativas') {
    return `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 2rem; margin-bottom: 2rem;">
          <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--primary-color);">
              <h3 style="color: var(--primary-color); text-align: center;">${escapeHtml(get('entidadA') || 'Opción A')}</h3>
              <div style="margin-top: 1rem;">${formatText(get('ventajasA'))}</div>
          </div>
          <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--secondary-color);">
              <h3 style="color: var(--secondary-color); text-align: center;">${escapeHtml(get('entidadB') || 'Opción B')}</h3>
              <div style="margin-top: 1rem;">${formatText(get('ventajasB'))}</div>
          </div>
      </div>
      <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; padding: 1.5rem; border-radius: 12px; margin-top: 2rem;">
          <h3 style="color: #10b981; margin-bottom: 1rem;"><i class="fa-solid fa-gavel"></i> Veredicto Final</h3>
          <div>${formatText(get('veredicto'))}</div>
      </div>
    `;
  }

  if (type === 'glosario') {
    const title = get('title');
    return `
      <h2 style="color: var(--primary-color); margin-bottom: 1.5rem;">¿Qué es ${escapeHtml(get('termino') || title)}?</h2>
      <div style="font-size: 1.15rem; line-height: 1.7; margin-bottom: 2rem;">
          ${formatText(get('definicion'))}
      </div>
      <h3 style="margin-top: 2rem; color: var(--secondary-color); margin-bottom: 1rem;"><i class="fa-solid fa-lightbulb"></i> Ejemplo práctico</h3>
      <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-left: 4px solid var(--secondary-color); border-radius: 0 12px 12px 0;">
          ${formatText(get('ejemplo'))}
      </div>
    `;
  }

  return '';
}

function urlBlock({ loc, lastmod, changefreq, priority }) {
  return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
}

async function main() {
  const templateHtml = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Limpiar archivos HTML antiguos en /articulos antes de regenerar
  for (const file of fs.readdirSync(OUT_DIR)) {
    if (file.endsWith('.html')) {
      fs.unlinkSync(path.join(OUT_DIR, file));
    }
  }

  const sitemapBlocks = ['  <!-- Páginas estáticas -->'];
  PAGINAS_ESTATICAS.forEach((p) => sitemapBlocks.push(urlBlock(p)));

  let totalGenerated = 0;

  for (const col of COLECCIONES) {
    const docs = await fetchCollection(col);
    if (!docs.length) continue;

    sitemapBlocks.push(`\n  <!-- Artículos: ${col} -->`);

    for (const d of docs) {
      const id = d.name.split('/').pop();
      const f = d.fields || {};
      const rawTitle = getField(f, 'title') || 'Artículo';
      const rawExcerpt = getField(f, 'excerpt') || getField(f, 'metaDesc') || rawTitle;
      const badge = getField(f, 'badge') || getField(f, 'tags') || LABELS_COLECCION[col] || 'Contenido';
      const imageUrl = sanitizeImageUrl(getField(f, 'imageUrl'));
      const createdAtIso = getField(f, 'createdAt') || '';
      const updatedAtIso = getField(f, 'updatedAt') || createdAtIso;
      const lastmod = (updatedAtIso || TODAY).split('T')[0];

      let fechaTexto = 'Fecha desconocida';
      if (createdAtIso) {
        const dt = new Date(createdAtIso);
        if (!Number.isNaN(dt.getTime())) {
          fechaTexto = dt.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
        }
      }

      const contentHtml = buildContentHtml(col, f);
      const readingMinutes = estimateReadingTime(contentHtml);
      const pageUrl = `${BASE_URL}/articulos/${encodeURIComponent(id)}.html`;
      const sectionLabel = LABELS_COLECCION[col] || 'Artículos';

      const jsonLd = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Article',
            headline: rawTitle,
            description: rawExcerpt,
            image: [imageUrl],
            mainEntityOfPage: { '@type': 'WebPage', '@id': pageUrl },
            datePublished: createdAtIso || undefined,
            dateModified: updatedAtIso || createdAtIso || undefined,
            author: { '@type': 'Organization', name: 'TuEduFin', url: `${BASE_URL}/` },
            publisher: {
              '@type': 'Organization',
              name: 'TuEduFin',
              logo: { '@type': 'ImageObject', url: `${BASE_URL}/favicon.png` }
            }
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: sectionLabel, item: `${BASE_URL}/noticias.html?cat=${encodeURIComponent(col)}` },
              { '@type': 'ListItem', position: 3, name: rawTitle, item: pageUrl }
            ]
          }
        ]
      });

      const seoMeta = `
    <meta name="description" content="${escapeHtml(rawExcerpt)}">
    <meta name="robots" content="index, follow">
    <link rel="canonical" href="${pageUrl}">
    <meta property="og:type" content="article">
    <meta property="og:site_name" content="TuEduFin">
    <meta property="og:title" content="${escapeHtml(rawTitle)}">
    <meta property="og:description" content="${escapeHtml(rawExcerpt)}">
    <meta property="og:image" content="${imageUrl}">
    <meta property="og:url" content="${pageUrl}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(rawTitle)}">
    <meta name="twitter:description" content="${escapeHtml(rawExcerpt)}">
    <meta name="twitter:image" content="${imageUrl}">
    <script type="application/ld+json" id="ld-json-article">${jsonLd}</script>`;

      const articleHtml = `
            <div id="article-container" data-prerendered="true" data-article-id="${escapeHtml(id)}" data-article-type="${escapeHtml(col)}">
                <div class="article-hero" style="background-image: linear-gradient(to top, rgba(15,23,42,1) 0%, rgba(15,23,42,0) 100%), url('${imageUrl}');">
                    <div style="position: relative; z-index: 2;">
                        <span class="badge" style="margin-bottom: 1rem; display:inline-block;">${escapeHtml(badge)}</span>
                        <h1>${escapeHtml(rawTitle)}</h1>
                        <p style="color: #94a3b8; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center;">
                            <span><i class="fa-regular fa-calendar"></i> Publicado el ${escapeHtml(fechaTexto)}</span>
                            <span><i class="fa-regular fa-clock"></i> ${readingMinutes} min de lectura</span>
                        </p>
                    </div>
                </div>

                <div class="reading-toolbar">
                    <div class="font-size-controls" aria-label="Tamaño de letra">
                        <span style="font-size:0.82rem; color:var(--text-muted); margin-right:0.25rem;">Texto:</span>
                        <button type="button" id="fontDecBtn" class="ui-icon-btn" style="width:32px; height:32px; font-size:0.8rem;" title="Reducir letra">A-</button>
                        <button type="button" id="fontResetBtn" class="ui-icon-btn" style="width:32px; height:32px; font-size:0.8rem;" title="Tamaño normal">A</button>
                        <button type="button" id="fontIncBtn" class="ui-icon-btn" style="width:32px; height:32px; font-size:0.8rem;" title="Aumentar letra">A+</button>
                    </div>
                    <button type="button" class="btn-bookmark-toggle" data-id="${escapeHtml(id)}" data-title="${escapeHtml(rawTitle)}" data-url="articulos/${encodeURIComponent(id)}.html" data-badge="${escapeHtml(badge)}">
                        <i class="fa-regular fa-bookmark"></i> <span class="bm-label">Guardar</span>
                    </button>
                </div>

                <div class="article-content">
                    <p class="text-muted" style="font-size:1.3rem; margin-bottom: 2rem; padding-left: 1rem; border-left: 4px solid var(--primary-color);">
                        <em>${escapeHtml(rawExcerpt)}</em>
                    </p>
                    <div class="article-body-content ql-editor" style="padding: 0;">
                        ${contentHtml}
                    </div>
                </div>
            </div>`;

      let finalHtml = templateHtml;
      finalHtml = finalHtml.replace(/<title>.*?<\/title>/, `<title>${escapeHtml(rawTitle)} - TuEduFin</title>`);
      finalHtml = finalHtml.replace('</head>', `${seoMeta}\n</head>`);
      finalHtml = finalHtml.replace(
        /<!-- SSR_ARTICLE_START -->[\s\S]*?<!-- SSR_ARTICLE_END -->/,
        `<!-- SSR_ARTICLE_START -->\n${articleHtml}\n            <!-- SSR_ARTICLE_END -->`
      );

      const shareUrl = encodeURIComponent(pageUrl);
      const shareTitle = encodeURIComponent(rawTitle);
      finalHtml = finalHtml.replace('href="#" id="share-facebook"', `href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" id="share-facebook"`);
      finalHtml = finalHtml.replace('href="#" id="share-twitter"', `href="https://twitter.com/intent/tweet?text=${shareTitle}&url=${shareUrl}" id="share-twitter"`);
      finalHtml = finalHtml.replace('href="#" id="share-whatsapp"', `href="https://api.whatsapp.com/send?text=${shareTitle}%20-%20${shareUrl}" id="share-whatsapp"`);

      fs.writeFileSync(path.join(OUT_DIR, `${id}.html`), finalHtml, 'utf8');
      totalGenerated++;

      sitemapBlocks.push(urlBlock({
        loc: pageUrl,
        lastmod,
        changefreq: 'monthly',
        priority: '0.7'
      }));
    }
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '',
    ...sitemapBlocks,
    '',
    '</urlset>'
  ].join('\n');

  fs.writeFileSync(SITEMAP_PATH, xml, 'utf8');
  console.log(`✅ Pre-renderizados ${totalGenerated} artículos estáticos en /articulos/*.html`);
  console.log(`✅ sitemap.xml actualizado con ${PAGINAS_ESTATICAS.length + totalGenerated} URLs`);
}

main().catch((err) => {
  console.error('❌ Error generando artículos estáticos:', err);
  process.exit(1);
});
