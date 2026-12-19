import { db } from './firebase-config.js';
import { doc, getDoc, collection, getDocs, query, orderBy, limit, where } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { syncBookmarkButtons, initFontSizeControls } from './ui-enhancements.js';
import { sanitizeHtml } from './sanitize.js';

const DEFAULT_IMG = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=1200';
const LABELS_COLECCION = {
    noticias: 'Noticias',
    resumenes: 'Resúmenes Académicos',
    guias: 'Guías Prácticas',
    comparativas: 'Comparativas',
    glosario: 'Glosario'
};

function estimateReadingTime(htmlText) {
    const plain = String(htmlText || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!plain) return 1;
    const words = plain.split(' ').length;
    return Math.max(1, Math.ceil(words / 200));
}

function injectStructuredData({ title, excerpt, imageUrl, url, createdAt, updatedAt, type, data = {} }) {
    const existing = document.getElementById('ld-json-article');
    if (existing) existing.remove();

    const datePublished = createdAt && createdAt.toDate ? createdAt.toDate().toISOString() : undefined;
    const dateModified = updatedAt && updatedAt.toDate ? updatedAt.toDate().toISOString() : datePublished;
    const sectionLabel = LABELS_COLECCION[type] || 'Artículos';

    const graphNodes = [
        {
            "@type": "Article",
            "headline": title,
            "description": excerpt,
            "image": [imageUrl],
            "mainEntityOfPage": { "@type": "WebPage", "@id": url },
            "datePublished": datePublished,
            "dateModified": dateModified,
            "author": { "@type": "Person", "name": "Leider Tovar", "url": "https://tuedufin.com/nosotros.html" },
            "publisher": {
                "@type": "Organization",
                "name": "TuEduFin",
                "logo": { "@type": "ImageObject", "url": "https://tuedufin.com/favicon.png" }
            }
        },
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                { "@type": "ListItem", "position": 1, "name": "Inicio", "item": "https://tuedufin.com/" },
                { "@type": "ListItem", "position": 2, "name": sectionLabel, "item": `https://tuedufin.com/noticias.html?cat=${encodeURIComponent(type)}` },
                { "@type": "ListItem", "position": 3, "name": title, "item": url }
            ]
        }
    ];

    if (type === 'guias') {
        const mins = parseInt(data.tiempo, 10);
        graphNodes.push({
            "@type": "HowTo",
            "name": title,
            "description": excerpt,
            "image": imageUrl,
            "totalTime": !Number.isNaN(mins) && mins > 0 ? `PT${mins}M` : undefined,
            "tool": data.herramienta ? [{ "@type": "HowToTool", "name": data.herramienta }] : undefined
        });
    } else if (type === 'glosario') {
        graphNodes.push({
            "@type": "DefinedTerm",
            "name": data.termino || title,
            "description": excerpt,
            "inDefinedTermSet": "https://tuedufin.com/noticias.html?cat=glosario"
        });
    }

    const graph = {
        "@context": "https://schema.org",
        "@graph": graphNodes
    };

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'ld-json-article';
    script.textContent = JSON.stringify(graph);
    document.head.appendChild(script);
}

async function cargarRelacionados(type, currentId) {
    const section = document.getElementById('related-articles-section');
    const grid = document.getElementById('related-articles-grid');
    if (!section || !grid || !type) return;

    try {
        const q = query(collection(db, type), orderBy('createdAt', 'desc'), limit(5));
        const snap = await getDocs(q);
        const relacionados = snap.docs.filter(d => d.id !== currentId).slice(0, 3);
        if (!relacionados.length) return;

        let html = '';
        for (const docSnap of relacionados) {
            const d = docSnap.data();
            const relSlug = getArticleSlug(docSnap.id, d);
            const relUrl = `articulos/${encodeURIComponent(relSlug)}.html`;
            html += `
                <a href="${relUrl}" class="related-card">
                    <div class="related-card-img" style="background-image: url('${sanitizeImageUrl(d.imageUrl)}');"></div>
                    <div class="related-card-body">
                        <span>${escapeHtml(d.badge || d.tags || LABELS_COLECCION[type] || 'Artículo')}</span>
                        <h4>${escapeHtml(d.title || '')}</h4>
                    </div>
                </a>
            `;
        }
        grid.innerHTML = html;
        section.classList.remove('hidden');
    } catch (err) {
        console.error('Error cargando artículos relacionados:', err);
    }
}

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

function getArticleSlug(id, data) {
    return slugify(data?.slug) || slugify(data?.title) || id;
}

function addTocAndLazyImages(html) {
    if (!html) return { html: '', tocHtml: '' };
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
    if (headings.length < 2) return { html: processed, tocHtml: '' };
    const items = headings
        .map(h => `<li class="${h.tag === 'h3' ? 'toc-sub' : ''}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`)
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
    } else if (/\b(cr[eé]dito|pr[eé]stamo|cuota|tarjeta|usura|tasa|deuda|datacr[eé]dito)\b/.test(haystack)) {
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

function sanitizeImageUrl(url) {
    if (typeof url !== 'string') return DEFAULT_IMG;
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed) || trimmed.includes('firebasestorage.googleapis.com')) {
        return DEFAULT_IMG;
    }
    return trimmed.replace(/["'()<>]/g, '');
}

const COLECCIONES = ['noticias', 'resumenes', 'guias', 'comparativas', 'glosario'];

document.addEventListener('DOMContentLoaded', () => {
    cargarArticulo();
});

async function cargarArticulo() {
    const container = document.getElementById('article-container');
    if (!container) return;

    // Si la página ya fue pre-renderizada estáticamente (SSG), activamos controles de inmediato
    // y solo re-renderizamos desde Firestore si el artículo fue editado después del build (evita CLS).
    const isPrerendered = container.dataset.prerendered === 'true';
    const prerenderedUpdatedAt = container.dataset.updatedAt || '';
    if (isPrerendered) {
        initFontSizeControls();
        syncBookmarkButtons();
    }

    // Soporta tanto URLs limpias (/articulos/ID.html) como query params (?id=ID&type=noticias)
    const urlParams = new URLSearchParams(window.location.search);
    let id = container.dataset.articleId || urlParams.get('id');
    let type = container.dataset.articleType || urlParams.get('type');

    if (isPrerendered && id && type && COLECCIONES.includes(type)) {
        cargarRelacionados(type, id);
    }

    if (!id) {
        const pathMatch = window.location.pathname.match(/\/articulos\/([^/.]+)(?:\.html)?$/);
        if (pathMatch) {
            id = decodeURIComponent(pathMatch[1]);
        }
    }

    if (!id) {
        container.innerHTML = `
            <div style="text-align:center; padding: 4rem;">
                <i class="fa-solid fa-triangle-exclamation" style="font-size: 3rem; color: #ef4444; margin-bottom:1rem;"></i>
                <h2>Artículo no encontrado</h2>
                <p class="text-muted">No se proporcionó un identificador válido.</p>
                <a href="index.html" class="btn btn-primary mt-4">Regresar</a>
            </div>
        `;
        return;
    }

    try {
        let docSnap = null;

        if (type && COLECCIONES.includes(type)) {
            docSnap = await getDoc(doc(db, type, id));
        } else {
            // Buscar en las 5 colecciones en paralelo para URLs /articulos/ID.html o /articulos/slug.html
            const snaps = await Promise.all(
                COLECCIONES.map(col => getDoc(doc(db, col, id)))
            );
            for (let i = 0; i < snaps.length; i++) {
                if (snaps[i].exists()) {
                    docSnap = snaps[i];
                    type = COLECCIONES[i];
                    break;
                }
            }
            // Si no se encontró por ID directo, consultar primero por campo `slug` indexado
            if (!docSnap) {
                const slugQueries = await Promise.all(
                    COLECCIONES.map(col => getDocs(query(collection(db, col), where('slug', '==', id), limit(1))))
                );
                for (let i = 0; i < slugQueries.length; i++) {
                    if (!slugQueries[i].empty) {
                        docSnap = slugQueries[i].docs[0];
                        id = docSnap.id;
                        type = COLECCIONES[i];
                        break;
                    }
                }
            }
            // Último respaldo para artículos antiguos sin campo `slug` guardado (derivado del título)
            if (!docSnap) {
                for (const col of COLECCIONES) {
                    const colSnap = await getDocs(collection(db, col));
                    const found = colSnap.docs.find(d => getArticleSlug(d.id, d.data()) === id);
                    if (found) {
                        docSnap = found;
                        id = found.id;
                        type = col;
                        break;
                    }
                }
            }
        }

        if (docSnap && docSnap.exists()) {
            const data = docSnap.data();

            // Si la página ya fue pre-renderizada con esta misma versión del documento,
            // evitar reescribir el DOM para prevenir saltos visuales (CLS) y preservar el estado de lectura.
            const liveUpdatedIso = data.updatedAt && data.updatedAt.toDate
                ? data.updatedAt.toDate().toISOString()
                : (data.createdAt && data.createdAt.toDate ? data.createdAt.toDate().toISOString() : '');
            if (isPrerendered && prerenderedUpdatedAt && liveUpdatedIso && liveUpdatedIso === prerenderedUpdatedAt) {
                return;
            }
            
            // Construir el contenido dependiendo del tipo de documento
            let contentFormatted = '';

            const formatText = (text) => {
                if (!text) return '';
                if (/<[a-z][\s\S]*>/i.test(text)) return sanitizeHtml(text);
                let formatted = escapeHtml(text).replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>');
                return `<p>${formatted}</p>`;
            };

            if (type === 'noticias' || type === 'resumenes') {
                contentFormatted = formatText(data.contenido || '');
                const fuente = (data.fuenteUrl || '').trim();
                if (type === 'noticias' && /^https?:\/\//i.test(fuente)) {
                    let host = fuente;
                    try { host = new URL(fuente).hostname.replace(/^www\./, ''); } catch (_) {}
                    contentFormatted += `<div style="margin-top: 2rem; padding: 1rem 1.25rem; background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.22); border-radius: 10px; font-size: 0.9rem;">
                                            <strong><i class="fa-solid fa-link" style="color: var(--primary-color);"></i> Fuente de referencia:</strong>
                                            <a href="${escapeHtml(fuente)}" target="_blank" rel="noopener noreferrer nofollow" style="color: var(--primary-color); text-decoration: underline; margin-left: 0.35rem;">${escapeHtml(host)}</a>
                                         </div>`;
                }
                
                if (type === 'resumenes' && data.bibliografia) {
                    contentFormatted += `<h3 style="margin-top: 2rem; color: var(--primary-color);">Bibliografía y Fuentes</h3>
                                         <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 8px;">
                                             ${formatText(data.bibliografia)}
                                         </div>`;
                }

            } else if (type === 'guias') {
                contentFormatted = `
                    <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; margin-bottom: 2rem; border-left: 4px solid var(--accent-color);">
                        <p style="margin-bottom: 0.5rem;"><strong><i class="fa-solid fa-chart-line"></i> Nivel de dificultad:</strong> ${escapeHtml(data.nivel || 'N/A')}</p>
                        <p style="margin-bottom: 0.5rem;"><strong><i class="fa-solid fa-clock"></i> Tiempo estimado (min):</strong> ${escapeHtml(data.tiempo || 'N/A')}</p>
                        <p style="margin-bottom: 0;"><strong><i class="fa-solid fa-screwdriver-wrench"></i> Herramienta recomendada:</strong> ${escapeHtml(data.herramienta || 'N/A')}</p>
                    </div>
                    <h2 style="color: var(--primary-color); margin-bottom: 1rem;">Pasos a seguir</h2>
                    <div>${formatText(data.pasos)}</div>
                `;

            } else if (type === 'comparativas') {
                const desA = data.desventajasA || '';
                const desB = data.desventajasB || '';
                contentFormatted = `
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 2rem; margin-bottom: 2rem;">
                        <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--primary-color);">
                            <h2 style="color: var(--primary-color); text-align: center; margin-top: 0;">${escapeHtml(data.entidadA || 'Opción A')}</h2>
                            <div style="margin-top: 1rem;">${formatText(data.ventajasA)}</div>
                            ${desA ? `<div style="margin-top: 1rem; padding-top: 0.85rem; border-top: 1px solid rgba(255,255,255,0.1);"><strong style="color: #fbbf24;"><i class="fa-solid fa-circle-minus"></i> A tener en cuenta:</strong>${formatText(desA)}</div>` : ''}
                        </div>
                        <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--secondary-color);">
                            <h2 style="color: var(--secondary-color); text-align: center; margin-top: 0;">${escapeHtml(data.entidadB || 'Opción B')}</h2>
                            <div style="margin-top: 1rem;">${formatText(data.ventajasB)}</div>
                            ${desB ? `<div style="margin-top: 1rem; padding-top: 0.85rem; border-top: 1px solid rgba(255,255,255,0.1);"><strong style="color: #fbbf24;"><i class="fa-solid fa-circle-minus"></i> A tener en cuenta:</strong>${formatText(desB)}</div>` : ''}
                        </div>
                    </div>
                    <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; padding: 1.5rem; border-radius: 12px; margin-top: 2rem;">
                        <h2 style="color: #10b981; margin-top: 0; margin-bottom: 1rem;"><i class="fa-solid fa-gavel"></i> Análisis y Veredicto Final</h2>
                        <div>${formatText(data.veredicto)}</div>
                    </div>
                `;

            } else if (type === 'glosario') {
                const consejos = data.consejos || '';
                contentFormatted = `
                    <h2 style="color: var(--primary-color); margin-bottom: 1.5rem;">¿Qué es ${escapeHtml(data.termino || data.title || '')}?</h2>
                    <div style="font-size: 1.15rem; line-height: 1.7; margin-bottom: 2rem;">
                        ${formatText(data.definicion)}
                    </div>
                    
                    <h2 style="margin-top: 2rem; color: var(--secondary-color); margin-bottom: 1rem;"><i class="fa-solid fa-lightbulb"></i> Ejemplo práctico</h2>
                    <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-left: 4px solid var(--secondary-color); border-radius: 0 12px 12px 0;">
                        ${formatText(data.ejemplo)}
                    </div>
                    ${consejos ? `<h2 style="margin-top: 2rem; color: var(--primary-color); margin-bottom: 1rem;"><i class="fa-solid fa-shield-halved"></i> ¿Cómo te afecta en Colombia?</h2><div style="background: rgba(59,130,246,0.07); padding: 1.5rem; border-radius: 12px; border: 1px solid rgba(59,130,246,0.2);">${formatText(consejos)}</div>` : ''}
                `;
            }

            // Formatear Fecha y última actualización
            let fechaTexto = "Fecha desconocida";
            if (data.createdAt && data.createdAt.toDate) {
                const dateObj = data.createdAt.toDate();
                fechaTexto = dateObj.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
            }
            let fechaActualizadoHtml = '';
            if (data.updatedAt && data.updatedAt.toDate) {
                const updStr = data.updatedAt.toDate().toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
                if (updStr !== fechaTexto) {
                    fechaActualizadoHtml = `<span><i class="fa-solid fa-rotate"></i> Actualizado el ${escapeHtml(updStr)}</span>`;
                }
            }

            const bgImage = sanitizeImageUrl(data.imageUrl);
            const { html: contentWithToc, tocHtml } = addTocAndLazyImages(contentFormatted);
            const calcCtaHtml = buildCalculatorCtaHtml(data.title || '', data.badge || data.tags || '', contentWithToc);
            const readingMinutes = estimateReadingTime(contentWithToc);
            const articleSlug = getArticleSlug(id, data);

            // Armar el HTML
            const articleHTML = `
                <div class="article-hero" style="background-image: linear-gradient(to top, rgba(15,23,42,1) 0%, rgba(15,23,42,0) 100%), url('${bgImage}');">
                    <div style="position: relative; z-index: 2;">
                        <span class="badge" style="margin-bottom: 1rem; display:inline-block;">${escapeHtml(data.badge || data.tags || 'Contenido')}</span>
                        <h1>${escapeHtml(data.title || '')}</h1>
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
                    <button type="button" class="btn-bookmark-toggle" data-id="${escapeHtml(id)}" data-title="${escapeHtml(data.title || '')}" data-url="articulos/${encodeURIComponent(articleSlug)}.html" data-badge="${escapeHtml(data.badge || data.tags || 'Contenido')}">
                        <i class="fa-regular fa-bookmark"></i> <span class="bm-label">Guardar</span>
                    </button>
                </div>

                <div class="article-content">
                    <p class="text-muted" style="font-size:1.3rem; margin-bottom: 2rem; padding-left: 1rem; border-left: 4px solid var(--primary-color);">
                        <em>${escapeHtml(data.excerpt || data.metaDesc || '')}</em>
                    </p>
                    ${tocHtml}
                    <div class="article-body-content ql-editor" style="padding: 0;">
                        ${contentWithToc}
                    </div>
                    ${calcCtaHtml}
                </div>
            `;
            
            container.innerHTML = articleHTML;
            initFontSizeControls();
            syncBookmarkButtons();
            const cleanTitle = data.title || 'Artículo';
            const cleanExcerpt = data.excerpt || data.metaDesc || '';
            document.title = `${cleanTitle} - TuEduFin`;

            // Meta description dinámica
            let metaDescTag = document.querySelector("meta[name='description']");
            if (!metaDescTag) {
                metaDescTag = document.createElement('meta');
                metaDescTag.setAttribute('name', 'description');
                document.head.appendChild(metaDescTag);
            }
            metaDescTag.setAttribute('content', cleanExcerpt);

            // Asignar canonical apuntando siempre a la ruta limpia SSR con slug
            const urlOficial = `https://tuedufin.com/articulos/${encodeURIComponent(articleSlug)}.html`;
            let etiquetaCanonica = document.querySelector("link[rel='canonical']");
            if (!etiquetaCanonica) {
                etiquetaCanonica = document.createElement('link');
                etiquetaCanonica.setAttribute('rel', 'canonical');
                document.head.appendChild(etiquetaCanonica);
            }
            etiquetaCanonica.setAttribute('href', urlOficial);

            // Asegurar robots indexable al cargar dinámicamente vía plantilla articulo.html
            const robotsMeta = document.querySelector("meta[name='robots']");
            if (robotsMeta) {
                robotsMeta.setAttribute('content', 'index, follow');
            }

            // Datos estructurados JSON-LD (Article + BreadcrumbList + HowTo/DefinedTerm)
            injectStructuredData({
                title: cleanTitle,
                excerpt: cleanExcerpt,
                imageUrl: bgImage,
                url: urlOficial,
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
                type,
                data
            });

            // Cargar artículos relacionados si aún no se cargaron en la ruta SSG
            if (!isPrerendered) {
                cargarRelacionados(type, id);
            }
            
            // Configurar botones de compartir
            const shareUrl = encodeURIComponent(window.location.href);
            const shareTitle = encodeURIComponent(data.title);
            
            const btnFacebook = document.getElementById('share-facebook');
            if (btnFacebook) {
                btnFacebook.href = `https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`;
            }
            
            const btnTwitter = document.getElementById('share-twitter');
            if (btnTwitter) {
                btnTwitter.href = `https://twitter.com/intent/tweet?text=${shareTitle}&url=${shareUrl}`;
            }
            
            const btnWhatsapp = document.getElementById('share-whatsapp');
            if (btnWhatsapp) {
                btnWhatsapp.href = `https://api.whatsapp.com/send?text=${shareTitle}%20-%20${shareUrl}`;
            }
            
        } else {
            // El documento no existe
            container.innerHTML = `
                <div style="text-align:center; padding: 4rem;">
                    <i class="fa-solid fa-ghost" style="font-size: 3rem; color: #cbd5e1; margin-bottom:1rem;"></i>
                    <h2>No existe</h2>
                    <p class="text-muted">El artículo que buscas ha sido eliminado o la URL es incorrecta.</p>
                </div>
            `;
        }
    } catch (error) {
        console.error("Error obteniendo documento:", error);
        if (!isPrerendered) {
            container.innerHTML = `<p style="color:#ef4444;">Ocurrió un error al cargar la información.</p>`;
        }
    }
}
