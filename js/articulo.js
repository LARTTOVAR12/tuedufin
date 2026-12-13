import { db } from './firebase-config.js';
import { doc, getDoc, collection, getDocs, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { syncBookmarkButtons, initFontSizeControls } from './ui-enhancements.js';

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

function injectStructuredData({ title, excerpt, imageUrl, url, createdAt, updatedAt, type }) {
    const existing = document.getElementById('ld-json-article');
    if (existing) existing.remove();

    const datePublished = createdAt && createdAt.toDate ? createdAt.toDate().toISOString() : undefined;
    const dateModified = updatedAt && updatedAt.toDate ? updatedAt.toDate().toISOString() : datePublished;
    const sectionLabel = LABELS_COLECCION[type] || 'Artículos';

    const graph = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Article",
                "headline": title,
                "description": excerpt,
                "image": [imageUrl],
                "mainEntityOfPage": { "@type": "WebPage", "@id": url },
                "datePublished": datePublished,
                "dateModified": dateModified,
                "author": { "@type": "Organization", "name": "TuEduFin", "url": "https://tuedufin.com/" },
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
        ]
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
            const relUrl = `articulos/${encodeURIComponent(docSnap.id)}.html`;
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

    // Si la página ya fue pre-renderizada estáticamente (SSG), solo activamos controles y relacionados
    if (container.dataset.prerendered === 'true') {
        initFontSizeControls();
        syncBookmarkButtons();
        const preId = container.dataset.articleId;
        const preType = container.dataset.articleType;
        if (preId && preType) {
            cargarRelacionados(preType, preId);
        }
        return;
    }

    // Soporta tanto URLs limpias (/articulos/ID.html) como query params (?id=ID&type=noticias)
    const urlParams = new URLSearchParams(window.location.search);
    let id = urlParams.get('id');
    let type = urlParams.get('type');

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
            // Buscar en las 5 colecciones en paralelo para URLs /articulos/ID.html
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
        }

        if (docSnap && docSnap.exists()) {
            const data = docSnap.data();
            
            // Construir el contenido dependiendo del tipo de documento
            let contentFormatted = '';

            const formatText = (text) => {
                if (!text) return '';
                if (text.includes('<p>') || text.includes('<br>')) return text;
                let formatted = text.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>');
                return `<p>${formatted}</p>`;
            };

            if (type === 'noticias' || type === 'resumenes') {
                contentFormatted = formatText(data.contenido || '');
                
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
                    <h3 style="color: var(--primary-color); margin-bottom: 1rem;">Pasos a seguir</h3>
                    <div>${formatText(data.pasos)}</div>
                `;

            } else if (type === 'comparativas') {
                contentFormatted = `
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 2rem; margin-bottom: 2rem;">
                        <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--primary-color);">
                            <h3 style="color: var(--primary-color); text-align: center;">${escapeHtml(data.entidadA || 'Opción A')}</h3>
                            <div style="margin-top: 1rem;">${formatText(data.ventajasA)}</div>
                        </div>
                        <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--secondary-color);">
                            <h3 style="color: var(--secondary-color); text-align: center;">${escapeHtml(data.entidadB || 'Opción B')}</h3>
                            <div style="margin-top: 1rem;">${formatText(data.ventajasB)}</div>
                        </div>
                    </div>
                    <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; padding: 1.5rem; border-radius: 12px; margin-top: 2rem;">
                        <h3 style="color: #10b981; margin-bottom: 1rem;"><i class="fa-solid fa-gavel"></i> Veredicto Final</h3>
                        <div>${formatText(data.veredicto)}</div>
                    </div>
                `;

            } else if (type === 'glosario') {
                contentFormatted = `
                    <h2 style="color: var(--primary-color); margin-bottom: 1.5rem;">¿Qué es ${escapeHtml(data.termino || data.title || '')}?</h2>
                    <div style="font-size: 1.15rem; line-height: 1.7; margin-bottom: 2rem;">
                        ${formatText(data.definicion)}
                    </div>
                    
                    <h3 style="margin-top: 2rem; color: var(--secondary-color); margin-bottom: 1rem;"><i class="fa-solid fa-lightbulb"></i> Ejemplo práctico</h3>
                    <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-left: 4px solid var(--secondary-color); border-radius: 0 12px 12px 0;">
                        ${formatText(data.ejemplo)}
                    </div>
                `;
            }

            // Formatear Fecha
            let fechaTexto = "Fecha desconocida";
            if (data.createdAt && data.createdAt.toDate) {
                const dateObj = data.createdAt.toDate();
                fechaTexto = dateObj.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
            }

            const bgImage = sanitizeImageUrl(data.imageUrl);
            const readingMinutes = estimateReadingTime(contentFormatted);

            // Armar el HTML
            const articleHTML = `
                <div class="article-hero" style="background-image: linear-gradient(to top, rgba(15,23,42,1) 0%, rgba(15,23,42,0) 100%), url('${bgImage}');">
                    <div style="position: relative; z-index: 2;">
                        <span class="badge" style="margin-bottom: 1rem; display:inline-block;">${escapeHtml(data.badge || data.tags || 'Contenido')}</span>
                        <h1>${escapeHtml(data.title || '')}</h1>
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
                    <button type="button" class="btn-bookmark-toggle" data-id="${escapeHtml(id)}" data-title="${escapeHtml(data.title || '')}" data-url="articulos/${encodeURIComponent(id)}.html" data-badge="${escapeHtml(data.badge || data.tags || 'Contenido')}">
                        <i class="fa-regular fa-bookmark"></i> <span class="bm-label">Guardar</span>
                    </button>
                </div>

                <div class="article-content">
                    <p class="text-muted" style="font-size:1.3rem; margin-bottom: 2rem; padding-left: 1rem; border-left: 4px solid var(--primary-color);">
                        <em>${escapeHtml(data.excerpt || data.metaDesc || '')}</em>
                    </p>
                    <div class="article-body-content ql-editor" style="padding: 0;">
                        ${contentFormatted}
                    </div>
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

            // Asignar canonical apuntando siempre a la ruta limpia SSR
            const urlOficial = `https://tuedufin.com/articulos/${encodeURIComponent(id)}.html`;
            let etiquetaCanonica = document.querySelector("link[rel='canonical']");
            if (!etiquetaCanonica) {
                etiquetaCanonica = document.createElement('link');
                etiquetaCanonica.setAttribute('rel', 'canonical');
                document.head.appendChild(etiquetaCanonica);
            }
            etiquetaCanonica.setAttribute('href', urlOficial);

            // Datos estructurados JSON-LD (Article + BreadcrumbList)
            injectStructuredData({
                title: cleanTitle,
                excerpt: cleanExcerpt,
                imageUrl: bgImage,
                url: urlOficial,
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
                type
            });

            // Cargar artículos relacionados de la misma colección
            cargarRelacionados(type, id);
            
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
        container.innerHTML = `<p style="color:#ef4444;">Ocurrió un error al cargar la información.</p>`;
    }
}
