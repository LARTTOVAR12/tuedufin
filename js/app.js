import { db } from './firebase-config.js';
import { collection, getDocs, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { syncBookmarkButtons } from './ui-enhancements.js';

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

function bookmarkBtnHtml(id, title, badge, slug) {
    const fileSlug = encodeURIComponent(slug || id);
    return `<button type="button" class="btn-bookmark-toggle" data-id="${escapeHtml(id)}" data-title="${escapeHtml(title)}" data-url="articulos/${fileSlug}.html" data-badge="${escapeHtml(badge)}" aria-label="Guardar para leer después"><i class="fa-regular fa-bookmark"></i></button>`;
}

const DEFAULT_IMG = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=400';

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

document.addEventListener('DOMContentLoaded', () => {
    // Ejecutar la renderización de cada sección
    cargarNoticias();
    cargarResumenes();
    cargarTips();
    cargarGuias();
    cargarComparativas();
    cargarGlosario();

    // Filtro rápido en vivo sobre las tarjetas de portada
    const homeSearch = document.getElementById('homeSearchInput');
    if (homeSearch) {
        homeSearch.addEventListener('input', (e) => {
            const term = e.target.value.trim().toLowerCase();
            const sections = document.querySelectorAll('.main-content .section-block');
            sections.forEach(sec => {
                const cards = sec.querySelectorAll('article.glass-card');
                let visibleCount = 0;
                cards.forEach(card => {
                    const match = !term || card.textContent.toLowerCase().includes(term);
                    card.style.display = match ? '' : 'none';
                    if (match) visibleCount++;
                });
                if (cards.length > 0) {
                    sec.style.display = visibleCount > 0 ? '' : 'none';
                }
            });
        });
    }
});

// 1. Renderizar Noticias
async function cargarNoticias() {
    const container = document.getElementById('news-container');
    if (!container) return;

    try {
        const q = query(collection(db, "noticias"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay noticias publicadas.</p>`;
            return;
        }

        let html = '';
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const slug = getArticleSlug(doc.id, data);
            const id = encodeURIComponent(slug);

            html += `
                <article class="glass-card news-card">
                    <div class="card-img" style="background-image: url('${sanitizeImageUrl(data.imageUrl)}');"></div>
                    <div class="card-body">
                        <span class="badge">${escapeHtml(data.badge || data.tags || 'Actualidad')}</span>
                        <h3>${escapeHtml(data.title || '')}</h3>
                        <p>${escapeHtml(data.excerpt || data.metaDesc || '')}</p>
                        <div class="card-footer-actions">
                            <a href="articulos/${id}.html" class="read-more">Leer más <i class="fa-solid fa-arrow-right"></i></a>
                            ${bookmarkBtnHtml(doc.id, data.title || '', data.badge || data.tags || 'Actualidad', slug)}
                        </div>
                    </div>
                </article>
            `;
        });
        container.innerHTML = html;
        syncBookmarkButtons();

    } catch (error) {
        console.error("Error al cargar Noticias:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}

// 2. Renderizar Resúmenes Académicos
async function cargarResumenes() {
    const container = document.getElementById('summaries-container');
    if (!container) return;

    try {
        const q = query(collection(db, "resumenes"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay resúmenes publicados.</p>`;
            return;
        }

        let html = '';
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const slug = getArticleSlug(doc.id, data);
            const id = encodeURIComponent(slug);

            html += `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${escapeHtml(data.badge || data.tags || 'Estudio')}</span>
                        <h3>${escapeHtml(data.title || '')}</h3>
                        <p>${escapeHtml(data.excerpt || data.metaDesc || '')}</p>
                        <div class="card-footer-actions">
                            <a href="articulos/${id}.html" class="read-more">Estudiar tema <i class="fa-solid fa-arrow-right"></i></a>
                            ${bookmarkBtnHtml(doc.id, data.title || '', data.badge || data.tags || 'Estudio', slug)}
                        </div>
                    </div>
                </article>
            `;
        });
        container.innerHTML = html;
        syncBookmarkButtons();

    } catch (error) {
        console.error("Error al cargar Resúmenes:", error);
    }
}

// 3. Renderizar Tips Rápidos en el Sidebar (tipo tweet - sin URL propia para evitar Thin Content)
async function cargarTips() {
    const container = document.getElementById('tips-container');
    if (!container) return;

    try {
        const q = query(collection(db, "tips"), orderBy("createdAt", "desc"), limit(6));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            container.innerHTML = `
                <div class="tip-empty">
                    <span class="tip-empty-icon">💡</span>
                    <p>Pronto habrá tips financieros aquí.</p>
                </div>`;
            return;
        }

        const fallbackIcons = ['💡', '📈', '💰', '🏦', '🎯', '💳'];
        let html = '';
        let index = 0;

        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const icono = escapeHtml(data.icono || fallbackIcons[index % fallbackIcons.length]);
            const titulo = escapeHtml(data.title || '');
            const consejo = escapeHtml(data.consejo || data.excerpt || '');

            html += `
                <div class="tip-card" style="animation-delay: ${index * 0.08}s">
                    <div class="tip-icon-badge">${icono}</div>
                    <div class="tip-content">
                        ${titulo ? `<h4 class="tip-title">${titulo}</h4>` : ''}
                        <p class="tip-text">${consejo}</p>
                    </div>
                </div>
            `;
            index++;
        });
        container.innerHTML = html;

    } catch (error) {
        console.error("Error al cargar Tips:", error);
        container.innerHTML = `<p style="color:rgba(255,255,255,0.4); font-size:0.85rem;">No se pudieron cargar los tips.</p>`;
    }
}

// 4. Renderizar Guías Prácticas
async function cargarGuias() {
    const container = document.getElementById('guides-container');
    if (!container) return;

    try {
        const q = query(collection(db, "guias"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay guías prácticas publicadas.</p>`;
            return;
        }

        let html = '';
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const slug = getArticleSlug(doc.id, data);
            const id = encodeURIComponent(slug);

            html += `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${escapeHtml(data.badge || data.tags || 'Guía Práctica')}</span>
                        <h3>${escapeHtml(data.title || '')}</h3>
                        <p>${escapeHtml(data.excerpt || data.metaDesc || '')}</p>
                        <div class="card-footer-actions">
                            <a href="articulos/${id}.html" class="read-more">Ver Guía <i class="fa-solid fa-arrow-right"></i></a>
                            ${bookmarkBtnHtml(doc.id, data.title || '', data.badge || data.tags || 'Guía Práctica', slug)}
                        </div>
                    </div>
                </article>
            `;
        });
        container.innerHTML = html;
        syncBookmarkButtons();

    } catch (error) {
        console.error("Error al cargar Guías:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}

// 5. Renderizar Comparativas
async function cargarComparativas() {
    const container = document.getElementById('comparisons-container');
    if (!container) return;

    try {
        const q = query(collection(db, "comparativas"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay comparativas publicadas.</p>`;
            return;
        }

        let html = '';
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const slug = getArticleSlug(doc.id, data);
            const id = encodeURIComponent(slug);

            html += `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${escapeHtml(data.badge || data.tags || 'Comparativa')}</span>
                        <h3>${escapeHtml(data.title || '')}</h3>
                        <p>${escapeHtml(data.excerpt || data.metaDesc || '')}</p>
                        <div class="card-footer-actions">
                            <a href="articulos/${id}.html" class="read-more">Ver Comparativa <i class="fa-solid fa-arrow-right"></i></a>
                            ${bookmarkBtnHtml(doc.id, data.title || '', data.badge || data.tags || 'Comparativa', slug)}
                        </div>
                    </div>
                </article>
            `;
        });
        container.innerHTML = html;
        syncBookmarkButtons();

    } catch (error) {
        console.error("Error al cargar Comparativas:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}

// 6. Renderizar Glosario
async function cargarGlosario() {
    const container = document.getElementById('glossary-container');
    if (!container) return;

    try {
        const q = query(collection(db, "glosario"), orderBy("createdAt", "desc"), limit(4));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            container.innerHTML = `<p class="text-muted">Aún no hay términos en el glosario.</p>`;
            return;
        }

        let html = '';
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            const slug = getArticleSlug(doc.id, data);
            const id = encodeURIComponent(slug);

            html += `
                <article class="glass-card summary-card">
                    <div class="card-body">
                        <span class="badge badge-purple">${escapeHtml(data.badge || data.tags || 'Glosario')}</span>
                        <h3>${escapeHtml(data.title || '')}</h3>
                        <p>${escapeHtml(data.excerpt || data.metaDesc || '')}</p>
                        <div class="card-footer-actions">
                            <a href="articulos/${id}.html" class="read-more">Ver Término <i class="fa-solid fa-arrow-right"></i></a>
                            ${bookmarkBtnHtml(doc.id, data.title || '', data.badge || data.tags || 'Glosario', slug)}
                        </div>
                    </div>
                </article>
            `;
        });
        container.innerHTML = html;
        syncBookmarkButtons();

    } catch (error) {
        console.error("Error al cargar Glosario:", error);
        container.innerHTML = `<p class="text-muted" style="color:red;">Error al conectar con la base de datos.</p>`;
    }
}
