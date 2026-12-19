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
const INDEX_PATH = path.join(ROOT_DIR, 'index.html');
const SITEMAP_PATH = path.join(ROOT_DIR, 'sitemap.xml');
const TODAY = new Date().toISOString().split('T')[0];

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

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugify(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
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

function addTocAndLazyImages(html) {
  if (!html) return { html: '', tocHtml: '' };

  // Agregar loading="lazy" y decoding="async" a imágenes que no lo tengan
  let processed = html.replace(/<img(?![^>]*\bloading=)/gi, '<img loading="lazy" decoding="async"');

  const headings = [];
  let idx = 0;
  processed = processed.replace(/<(h[23])([^>]*)>([\s\S]*?)<\/\1>/gi, (match, tag, attrs, inner) => {
    const plain = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!plain) return match;
    idx++;
    const headingId = `sec-${idx}-${slugify(plain).slice(0, 40) || idx}`;
    headings.push({ tag: tag.toLowerCase(), id: headingId, text: plain });
    const cleanAttrs = attrs.replace(/\s+id=(?:"[^"]*"|'[^']*')/gi, '');
    return `<${tag}${cleanAttrs} id="${headingId}">${inner}</${tag}>`;
  });

  if (headings.length < 2) {
    return { html: processed, tocHtml: '' };
  }

  const items = headings
    .map((h) => `<li class="${h.tag === 'h3' ? 'toc-sub' : ''}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`)
    .join('');

  const tocHtml = `
                <details class="article-toc" open>
                    <summary><span><i class="fa-solid fa-list-ul" style="color: var(--primary-color); margin-right: 0.45rem;"></i> Contenido de este artículo</span></summary>
                    <ol>${items}</ol>
                </details>`;

  return { html: processed, tocHtml };
}

function buildCalculatorCtaHtml(title, badge, contentHtml) {
  const haystack = `${title} ${badge} ${String(contentHtml || '').replace(/<[^>]+>/g, ' ')}`.toLowerCase();

  let cta = {
    tab: 'health',
    icon: 'fa-heart-pulse',
    title: 'Evalúa tu Salud Financiera en 1 minuto',
    desc: 'Descubre tu puntaje financiero y recibe un plan práctico para mejorar tus finanzas personales.',
    btn: 'Hacer Test Gratis'
  };

  if (/\b(cdt|inter[eé]s compuesto|rentabilidad|invertir|inversi[oó]n|bancos digitales)\b/.test(haystack)) {
    cta = {
      tab: 'cdt',
      icon: 'fa-chart-line',
      title: 'Simula tu CDT o Inversión con Interés Compuesto',
      desc: 'Calcula cuánto rendiría tu dinero mes a mes en Colombia con retención y aportes mensuales.',
      btn: 'Abrir Simulador CDT'
    };
  } else if (/\b(4x1000|4×1000|uvt|nequi|daviplata|exenta|gravamen)\b/.test(haystack)) {
    cta = {
      tab: 'tax',
      icon: 'fa-coins',
      title: 'Calculadora de 4×1000 y Topes en UVT',
      desc: 'Verifica si tus movimientos superan el tope exento mensual y calcula cuánto pagarías de 4×1000.',
      btn: 'Calcular 4×1000'
    };
  } else if (/\b(renta|dian|declarar|impuesto|rut|patrimonio)\b/.test(haystack)) {
    cta = {
      tab: 'dian',
      icon: 'fa-calendar-check',
      title: 'Consulta tu Turno y Topes de Renta DIAN',
      desc: 'Ingresa los últimos 2 dígitos de tu cédula y verifica si estás obligado a declarar renta este año.',
      btn: 'Consultar Renta DIAN'
    };
  } else if (/\b(cr[eé]dito|pr[eé]stamo|cuota|tarjeta|usura|tasa|deuda|datac[r]edito|datacr[eé]dito)\b/.test(haystack)) {
    cta = {
      tab: 'loan',
      icon: 'fa-credit-card',
      title: 'Simulador de Crédito y Cuotas (E.A. a M.V.)',
      desc: 'Calcula el valor exacto de tu cuota mensual y cuántos intereses pagarás al final del crédito.',
      btn: 'Simular Crédito'
    };
  } else if (/\b(emergencia|imprevisto|colch[oó]n)\b/.test(haystack)) {
    cta = {
      tab: 'emergency',
      icon: 'fa-shield-heart',
      title: 'Calcula tu Fondo de Emergencia Ideal',
      desc: 'Define cuántos meses de respaldo necesitas y en cuánto tiempo puedes completarlo.',
      btn: 'Calcular Fondo'
    };
  } else if (/\b(presupuesto|sueldo|salario|50\/30\/20|gastos)\b/.test(haystack)) {
    cta = {
      tab: 'budget',
      icon: 'fa-sliders',
      title: 'Organiza tu Salario con la Regla 50/30/20',
      desc: 'Ingresa tu ingreso mensual neto y obtén al instante cuánto destinar a necesidades, deseos y ahorro.',
      btn: 'Usar Calculadora 50/30/20'
    };
  }

  return `
                <aside class="calc-contextual-cta" aria-label="Herramienta recomendada">
                    <div class="calc-cta-info">
                        <div class="calc-cta-icon" aria-hidden="true"><i class="fa-solid ${cta.icon}"></i></div>
                        <div>
                            <h4>${cta.title}</h4>
                            <p>${cta.desc}</p>
                        </div>
                    </div>
                    <a href="calculadoras.html?tab=${cta.tab}" class="btn btn-primary" style="white-space: nowrap;">
                        <i class="fa-solid fa-calculator"></i> ${cta.btn}
                    </a>
                </aside>`;
}

function buildRedirectHtml(targetPath, title) {
  const fullTarget = `${BASE_URL}${targetPath}`;
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Redirigiendo a ${escapeHtml(title)} - TuEduFin</title>
  <meta name="robots" content="noindex, follow">
  <link rel="canonical" href="${fullTarget}">
  <meta http-equiv="refresh" content="0; url=${targetPath}">
  <script>window.location.replace(${JSON.stringify(targetPath)});</script>
</head>
<body>
  <p>Redirigiendo a <a href="${targetPath}">${escapeHtml(title)}</a>...</p>
</body>
</html>`;
}

function sanitizeImageUrl(url) {
  if (typeof url !== 'string') return DEFAULT_IMG;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed) || trimmed.includes('firebasestorage.googleapis.com')) {
    return DEFAULT_IMG;
  }
  return trimmed.replace(/["'()<>]/g, '');
}

const SAFE_IFRAME_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'player.vimeo.com'
]);

function sanitizeHtmlNode(dirtyHtml) {
  if (!dirtyHtml) return '';
  let html = String(dirtyHtml);

  // 1. Eliminar etiquetas peligrosas con su contenido
  html = html.replace(/<(script|style|object|embed|applet|form|textarea|select|button|noscript|template|svg|math)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  html = html.replace(/<\/?(script|style|object|embed|applet|form|input|textarea|select|button|meta|link|base|noscript|template|svg|math)\b[^>]*>/gi, '');

  // 2. Permitir iframes únicamente de YouTube/Vimeo por HTTPS
  html = html.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (match, attrs) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawSrc = srcMatch ? (srcMatch[1] || srcMatch[2] || srcMatch[3] || '').trim() : '';
    try {
      const parsed = new URL(rawSrc);
      if (parsed.protocol === 'https:' && SAFE_IFRAME_HOSTS.has(parsed.hostname.toLowerCase())) {
        return `<iframe src="${escapeHtml(parsed.toString())}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" allowfullscreen></iframe>`;
      }
    } catch (_) {}
    return '';
  });

  // 3. Eliminar atributos de eventos inline (on*) y atributos srcdoc
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // 4. Neutralizar protocolos peligrosos en href/src/action/formaction
  html = html.replace(/\b(href|src|action|formaction|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (match, attr, dq, sq, uq) => {
    const val = (dq ?? sq ?? uq ?? '').trim();
    const normalized = val.replace(/[\u0000-\u001F\s]+/g, '').toLowerCase();
    if (/^(javascript|vbscript):/.test(normalized)) {
      return '';
    }
    if (normalized.startsWith('data:') && !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val)) {
      return '';
    }
    return `${attr}="${escapeHtml(val)}"`;
  });

  // 5. Eliminar expresiones peligrosas dentro de atributos style
  html = html.replace(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (match, dq, sq) => {
    const val = dq ?? sq ?? '';
    if (/expression|javascript:|vbscript:|url\s*\(|@import|behavior|-moz-binding/i.test(val)) {
      return '';
    }
    return match;
  });

  return html;
}

function formatText(text) {
  if (!text) return '';
  if (/<[a-z][\s\S]*>/i.test(text)) return sanitizeHtmlNode(text);
  const formatted = escapeHtml(text).replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>');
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
    const fuente = get('fuenteUrl').trim();
    if (type === 'noticias' && /^https?:\/\//i.test(fuente)) {
      let host = fuente;
      try { host = new URL(fuente).hostname.replace(/^www\./, ''); } catch (_) {}
      html += `<div style="margin-top: 2rem; padding: 1rem 1.25rem; background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.22); border-radius: 10px; font-size: 0.9rem;">
                 <strong><i class="fa-solid fa-link" style="color: var(--primary-color);"></i> Fuente de referencia:</strong>
                 <a href="${escapeHtml(fuente)}" target="_blank" rel="noopener noreferrer nofollow" style="color: var(--primary-color); text-decoration: underline; margin-left: 0.35rem;">${escapeHtml(host)}</a>
               </div>`;
    }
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
      <h2 style="color: var(--primary-color); margin-bottom: 1rem;">Pasos a seguir</h2>
      <div>${formatText(get('pasos'))}</div>
    `;
  }

  if (type === 'comparativas') {
    const desA = get('desventajasA');
    const desB = get('desventajasB');
    return `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 2rem; margin-bottom: 2rem;">
          <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--primary-color);">
              <h2 style="color: var(--primary-color); text-align: center; margin-top: 0;">${escapeHtml(get('entidadA') || 'Opción A')}</h2>
              <div style="margin-top: 1rem;">${formatText(get('ventajasA'))}</div>
              ${desA ? `<div style="margin-top: 1rem; padding-top: 0.85rem; border-top: 1px solid rgba(255,255,255,0.1);"><strong style="color: #fbbf24;"><i class="fa-solid fa-circle-minus"></i> A tener en cuenta:</strong>${formatText(desA)}</div>` : ''}
          </div>
          <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--secondary-color);">
              <h2 style="color: var(--secondary-color); text-align: center; margin-top: 0;">${escapeHtml(get('entidadB') || 'Opción B')}</h2>
              <div style="margin-top: 1rem;">${formatText(get('ventajasB'))}</div>
              ${desB ? `<div style="margin-top: 1rem; padding-top: 0.85rem; border-top: 1px solid rgba(255,255,255,0.1);"><strong style="color: #fbbf24;"><i class="fa-solid fa-circle-minus"></i> A tener en cuenta:</strong>${formatText(desB)}</div>` : ''}
          </div>
      </div>
      <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; padding: 1.5rem; border-radius: 12px; margin-top: 2rem;">
          <h2 style="color: #10b981; margin-top: 0; margin-bottom: 1rem;"><i class="fa-solid fa-gavel"></i> Análisis y Veredicto Final</h2>
          <div>${formatText(get('veredicto'))}</div>
      </div>
    `;
  }

  if (type === 'glosario') {
    const title = get('title');
    const consejos = get('consejos');
    return `
      <h2 style="color: var(--primary-color); margin-bottom: 1.5rem;">¿Qué es ${escapeHtml(get('termino') || title)}?</h2>
      <div style="font-size: 1.15rem; line-height: 1.7; margin-bottom: 2rem;">
          ${formatText(get('definicion'))}
      </div>
      <h2 style="margin-top: 2rem; color: var(--secondary-color); margin-bottom: 1rem;"><i class="fa-solid fa-lightbulb"></i> Ejemplo práctico</h2>
      <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-left: 4px solid var(--secondary-color); border-radius: 0 12px 12px 0;">
          ${formatText(get('ejemplo'))}
      </div>
      ${consejos ? `<h2 style="margin-top: 2rem; color: var(--primary-color); margin-bottom: 1rem;"><i class="fa-solid fa-shield-halved"></i> ¿Cómo te afecta en Colombia?</h2><div style="background: rgba(59,130,246,0.07); padding: 1.5rem; border-radius: 12px; border: 1px solid rgba(59,130,246,0.2);">${formatText(consejos)}</div>` : ''}
    `;
  }

  return '';
}

function sortByCreatedDesc(docs) {
  return [...docs].sort((a, b) => {
    const ta = new Date(getField(a.fields, 'createdAt') || 0).getTime() || 0;
    const tb = new Date(getField(b.fields, 'createdAt') || 0).getTime() || 0;
    return tb - ta;
  });
}

function renderHomeCards(col, docs, slugMap) {
  const top = sortByCreatedDesc(docs).slice(0, 4);
  if (!top.length) return '';

  const ctaMap = {
    noticias: 'Leer más',
    resumenes: 'Estudiar tema',
    guias: 'Ver Guía',
    comparativas: 'Ver Comparativa',
    glosario: 'Ver Término'
  };
  const fallbackBadge = {
    noticias: 'Actualidad',
    resumenes: 'Estudio',
    guias: 'Guía Práctica',
    comparativas: 'Comparativa',
    glosario: 'Glosario'
  };

  return top.map((d) => {
    const id = d.name.split('/').pop();
    const f = d.fields || {};
    const title = getField(f, 'title') || '';
    const excerpt = getField(f, 'excerpt') || getField(f, 'metaDesc') || '';
    const badge = getField(f, 'badge') || getField(f, 'tags') || fallbackBadge[col] || 'Contenido';
    const fileSlug = (slugMap && slugMap.get(id)) || id;
    const encodedSlug = encodeURIComponent(fileSlug);
    const bookmarkBtn = `<button type="button" class="btn-bookmark-toggle" data-id="${escapeHtml(id)}" data-title="${escapeHtml(title)}" data-url="articulos/${encodedSlug}.html" data-badge="${escapeHtml(badge)}" aria-label="Guardar para leer después"><i class="fa-regular fa-bookmark"></i></button>`;

    if (col === 'noticias') {
      const img = sanitizeImageUrl(getField(f, 'imageUrl'));
      return `
                    <article class="glass-card news-card">
                        <div class="card-img" style="background-image: url('${img}');"></div>
                        <div class="card-body">
                            <span class="badge">${escapeHtml(badge)}</span>
                            <h3>${escapeHtml(title)}</h3>
                            <p>${escapeHtml(excerpt)}</p>
                            <div class="card-footer-actions">
                                <a href="articulos/${encodedSlug}.html" class="read-more">${ctaMap[col]} <i class="fa-solid fa-arrow-right"></i></a>
                                ${bookmarkBtn}
                            </div>
                        </div>
                    </article>`;
    }

    return `
                    <article class="glass-card summary-card">
                        <div class="card-body">
                            <span class="badge badge-purple">${escapeHtml(badge)}</span>
                            <h3>${escapeHtml(title)}</h3>
                            <p>${escapeHtml(excerpt)}</p>
                            <div class="card-footer-actions">
                                <a href="articulos/${encodedSlug}.html" class="read-more">${ctaMap[col]} <i class="fa-solid fa-arrow-right"></i></a>
                                ${bookmarkBtn}
                            </div>
                        </div>
                    </article>`;
  }).join('');
}

function renderHomeTips(docs) {
  const top = sortByCreatedDesc(docs).slice(0, 6);
  if (!top.length) return '';
  const fallbackIcons = ['💡', '📈', '💰', '🏦', '🎯', '💳'];
  return top.map((d, index) => {
    const f = d.fields || {};
    const icono = escapeHtml(getField(f, 'icono') || fallbackIcons[index % fallbackIcons.length]);
    const titulo = escapeHtml(getField(f, 'title') || '');
    const consejo = escapeHtml(getField(f, 'consejo') || getField(f, 'excerpt') || '');
    return `
                        <div class="tip-card" style="animation-delay: ${(index * 0.08).toFixed(2)}s">
                            <div class="tip-icon-badge">${icono}</div>
                            <div class="tip-content">
                                ${titulo ? `<h4 class="tip-title">${titulo}</h4>` : ''}
                                <p class="tip-text">${consejo}</p>
                            </div>
                        </div>`;
  }).join('');
}

function replaceSection(html, key, content) {
  const re = new RegExp(`<!-- SSR_HOME_${key}_START -->[\\s\\S]*?<!-- SSR_HOME_${key}_END -->`);
  return html.replace(re, `<!-- SSR_HOME_${key}_START -->${content}\n                    <!-- SSR_HOME_${key}_END -->`);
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
  let totalRedirects = 0;
  const docsByCollection = {};
  const usedSlugs = new Set();
  const slugMap = new Map();

  for (const col of COLECCIONES) {
    const docs = await fetchCollection(col);
    docsByCollection[col] = docs;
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
      let fechaActualizadoHtml = '';
      if (updatedAtIso && updatedAtIso !== createdAtIso) {
        const udt = new Date(updatedAtIso);
        if (!Number.isNaN(udt.getTime())) {
          const updatedStr = udt.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
          if (updatedStr !== fechaTexto) {
            fechaActualizadoHtml = `<span><i class="fa-solid fa-rotate"></i> Actualizado el ${escapeHtml(updatedStr)}</span>`;
          }
        }
      }

      const rawContentHtml = buildContentHtml(col, f);
      const { html: contentHtml, tocHtml } = addTocAndLazyImages(rawContentHtml);
      const calcCtaHtml = buildCalculatorCtaHtml(rawTitle, badge, contentHtml);
      const readingMinutes = estimateReadingTime(contentHtml);
      const fileSlug = resolveArticleSlug(id, f, usedSlugs);
      slugMap.set(id, fileSlug);

      const pagePath = `/articulos/${encodeURIComponent(fileSlug)}.html`;
      const pageUrl = `${BASE_URL}${pagePath}`;
      const sectionLabel = LABELS_COLECCION[col] || 'Artículos';

      const graphNodes = [
        {
          '@type': 'Article',
          headline: rawTitle,
          description: rawExcerpt,
          image: [imageUrl],
          mainEntityOfPage: { '@type': 'WebPage', '@id': pageUrl },
          datePublished: createdAtIso || undefined,
          dateModified: updatedAtIso || createdAtIso || undefined,
          author: { '@type': 'Person', name: 'Leider Tovar', url: `${BASE_URL}/nosotros.html` },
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
      ];

      if (col === 'guias') {
        const mins = parseInt(getField(f, 'tiempo'), 10);
        const tool = getField(f, 'herramienta');
        graphNodes.push({
          '@type': 'HowTo',
          name: rawTitle,
          description: rawExcerpt,
          image: imageUrl,
          totalTime: !Number.isNaN(mins) && mins > 0 ? `PT${mins}M` : undefined,
          tool: tool ? [{ '@type': 'HowToTool', name: tool }] : undefined
        });
      } else if (col === 'glosario') {
        graphNodes.push({
          '@type': 'DefinedTerm',
          name: getField(f, 'termino') || rawTitle,
          description: rawExcerpt,
          inDefinedTermSet: `${BASE_URL}/noticias.html?cat=glosario`
        });
      }

      const jsonLd = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': graphNodes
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
            <div id="article-container" data-prerendered="true" data-article-id="${escapeHtml(id)}" data-article-type="${escapeHtml(col)}" data-updated-at="${escapeHtml(updatedAtIso)}">
                <div class="article-hero" style="background-image: linear-gradient(to top, rgba(15,23,42,1) 0%, rgba(15,23,42,0) 100%), url('${imageUrl}');">
                    <div style="position: relative; z-index: 2;">
                        <span class="badge" style="margin-bottom: 1rem; display:inline-block;">${escapeHtml(badge)}</span>
                        <h1>${escapeHtml(rawTitle)}</h1>
                        <p style="color: #94a3b8; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center;">
                            <span><i class="fa-regular fa-calendar"></i> Publicado el ${escapeHtml(fechaTexto)}</span>
                            ${fechaActualizadoHtml}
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
                    <button type="button" class="btn-bookmark-toggle" data-id="${escapeHtml(id)}" data-title="${escapeHtml(rawTitle)}" data-url="articulos/${encodeURIComponent(fileSlug)}.html" data-badge="${escapeHtml(badge)}">
                        <i class="fa-regular fa-bookmark"></i> <span class="bm-label">Guardar</span>
                    </button>
                </div>

                <div class="article-content">
                    <p class="text-muted" style="font-size:1.3rem; margin-bottom: 2rem; padding-left: 1rem; border-left: 4px solid var(--primary-color);">
                        <em>${escapeHtml(rawExcerpt)}</em>
                    </p>
                    ${tocHtml}
                    <div class="article-body-content ql-editor" style="padding: 0;">
                        ${contentHtml}
                    </div>
                    ${calcCtaHtml}
                </div>
            </div>`;

      let finalHtml = templateHtml;
      finalHtml = finalHtml.replace(/<title>.*?<\/title>/, `<title>${escapeHtml(rawTitle)} - TuEduFin</title>`);
      finalHtml = finalHtml.replace(/\s*<meta name="robots"[^>]*>/i, '');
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

      fs.writeFileSync(path.join(OUT_DIR, `${fileSlug}.html`), finalHtml, 'utf8');
      totalGenerated++;

      // Mantener compatibilidad con enlaces antiguos /articulos/<ID>.html mediante redirección limpia
      if (fileSlug !== id) {
        fs.writeFileSync(path.join(OUT_DIR, `${id}.html`), buildRedirectHtml(pagePath, rawTitle), 'utf8');
        totalRedirects++;
      }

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
  console.log(`✅ Pre-renderizados ${totalGenerated} artículos estáticos con slugs amigables (+ ${totalRedirects} redirecciones desde IDs)`);
  console.log(`✅ sitemap.xml actualizado con ${PAGINAS_ESTATICAS.length + totalGenerated} URLs`);

  // Pre-renderizar portada (index.html) para que Google/AdSense vean contenido real sin depender de JS
  if (fs.existsSync(INDEX_PATH)) {
    let indexHtml = fs.readFileSync(INDEX_PATH, 'utf8');
    const tipsDocs = await fetchCollection('tips').catch(() => []);
    indexHtml = replaceSection(indexHtml, 'NOTICIAS', renderHomeCards('noticias', docsByCollection.noticias || [], slugMap));
    indexHtml = replaceSection(indexHtml, 'RESUMENES', renderHomeCards('resumenes', docsByCollection.resumenes || [], slugMap));
    indexHtml = replaceSection(indexHtml, 'GUIAS', renderHomeCards('guias', docsByCollection.guias || [], slugMap));
    indexHtml = replaceSection(indexHtml, 'COMPARATIVAS', renderHomeCards('comparativas', docsByCollection.comparativas || [], slugMap));
    indexHtml = replaceSection(indexHtml, 'GLOSARIO', renderHomeCards('glosario', docsByCollection.glosario || [], slugMap));
    indexHtml = replaceSection(indexHtml, 'TIPS', renderHomeTips(tipsDocs));
    fs.writeFileSync(INDEX_PATH, indexHtml, 'utf8');
    console.log('✅ index.html pre-renderizado con tarjetas estáticas y tips');
  }
}

main().catch((err) => {
  console.error('❌ Error generando artículos estáticos:', err);
  process.exit(1);
});
