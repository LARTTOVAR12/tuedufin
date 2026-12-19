/**
 * hemeroteca.js — Archivo Completo de Contenidos con Filtros y Buscador
 *
 * Muestra todos los artículos de la colección seleccionada (noticias, resumenes,
 * guias, comparativas, glosario) en orden cronológico inverso con paginación y
 * buscador en vivo.
 */

import { db } from './firebase-config.js';
import {
    collection, getDocs, getCountFromServer,
    query, orderBy, limit, startAfter
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { syncBookmarkButtons } from './ui-enhancements.js';

const ARTICULOS_POR_PAGINA = 12;
const DEFAULT_IMG = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=400';

const CATEGORIAS = {
    noticias:     { titulo: 'Noticias',     fallbackBadge: 'Actualidad' },
    resumenes:    { titulo: 'Resúmenes',    fallbackBadge: 'Estudio' },
    guias:        { titulo: 'Guías',        fallbackBadge: 'Guía Práctica' },
    comparativas: { titulo: 'Comparativas', fallbackBadge: 'Comparativa' },
    glosario:     { titulo: 'Glosario',     fallbackBadge: 'Glosario' }
};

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

const archiveContainer = document.getElementById('archive-container');
const btnCargarMas     = document.getElementById('btnCargarMas');
const endMessage       = document.getElementById('endMessage');
const totalCountEl     = document.getElementById('totalCount');
const searchInput      = document.getElementById('archiveSearch');
const categoryTabs     = document.querySelectorAll('.cat-tab');
const heroTitleSpan    = document.querySelector('.hemeroteca-hero h1 span');

let categoriaActual = 'noticias';
let ultimoDocumento = null;
let cargando        = false;
let totalArticulos  = 0;
let articulosCache  = [];

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const catParam = params.get('cat');
    if (catParam && CATEGORIAS[catParam]) {
        categoriaActual = catParam;
    }

    actualizarTabsUI();
    iniciarCategoria();
});

function actualizarTabsUI() {
    categoryTabs.forEach(tab => {
        const active = tab.dataset.cat === categoriaActual;
        tab.classList.toggle('btn-primary', active);
        tab.style.background = active ? '' : 'rgba(255,255,255,0.08)';
    });

    if (heroTitleSpan && CATEGORIAS[categoriaActual]) {
        heroTitleSpan.textContent = CATEGORIAS[categoriaActual].titulo;
    }
}

async function iniciarCategoria() {
    ultimoDocumento = null;
    articulosCache = [];
    endMessage.style.display = 'none';
    btnCargarMas.style.display = 'inline-flex';
    archiveContainer.innerHTML = `
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton skeleton-card"></div>
    `;

    await obtenerTotal();
    await cargarLote();
}

async function obtenerTotal() {
    try {
        const snap = await getCountFromServer(collection(db, categoriaActual));
        totalArticulos = snap.data().count;
        totalCountEl.textContent = totalArticulos;
    } catch {
        totalCountEl.textContent = '—';
    }
}

function renderCards(lista, append = false) {
    if (!lista.length && !append) {
        archiveContainer.innerHTML = `
            <div class="empty-state" style="grid-column: 1 / -1;">
                <i class="fa-regular fa-newspaper"></i>
                <p>No se encontraron artículos que coincidan con tu búsqueda.</p>
            </div>`;
        return;
    }

    const slugify = (str) => String(str || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

    const fallbackBadge = CATEGORIAS[categoriaActual]?.fallbackBadge || 'Actualidad';
    let batchHTML = '';
    lista.forEach((item, idx) => {
        const fileSlug = slugify(item.slug) || slugify(item.title) || item.id;
        const id = encodeURIComponent(fileSlug);
        let fechaStr = '';
        if (item.createdAt && item.createdAt.toDate) {
            fechaStr = item.createdAt.toDate().toLocaleDateString('es-CO', {
                day: '2-digit', month: 'long', year: 'numeric'
            });
        }

        batchHTML += `
            <article class="glass-card archive-card" style="animation-delay: ${Math.min(idx, 8) * 0.04}s">
                <div class="card-img" style="background-image: url('${sanitizeImageUrl(item.imageUrl)}');"></div>
                <div class="card-body">
                    <span class="badge">${escapeHtml(item.badge || item.tags || fallbackBadge)}</span>
                    ${fechaStr ? `<p class="article-date"><i class="fa-regular fa-calendar"></i> ${escapeHtml(fechaStr)}</p>` : ''}
                    <h3>${escapeHtml(item.title || '')}</h3>
                    <p>${escapeHtml(item.excerpt || item.metaDesc || '')}</p>
                    <div class="card-footer-actions">
                        <a href="articulos/${id}.html" class="read-more">
                            Leer artículo <i class="fa-solid fa-arrow-right"></i>
                        </a>
                        <button type="button" class="btn-bookmark-toggle" data-id="${escapeHtml(item.id)}" data-title="${escapeHtml(item.title || '')}" data-url="articulos/${id}.html" data-badge="${escapeHtml(item.badge || item.tags || fallbackBadge)}" aria-label="Guardar para leer después">
                            <i class="fa-regular fa-bookmark"></i>
                        </button>
                    </div>
                </div>
            </article>
        `;
    });

    if (append) {
        archiveContainer.insertAdjacentHTML('beforeend', batchHTML);
    } else {
        archiveContainer.innerHTML = batchHTML;
    }
    syncBookmarkButtons();
}

function aplicarFiltroBusqueda() {
    const term = (searchInput?.value || '').trim().toLowerCase();
    if (!term) {
        renderCards(articulosCache, false);
        const hayMas = articulosCache.length < totalArticulos;
        btnCargarMas.style.display = hayMas ? 'inline-flex' : 'none';
        endMessage.style.display = !hayMas && articulosCache.length > 0 ? 'block' : 'none';
        return;
    }

    const filtrados = articulosCache.filter(item => {
        const hay = `${item.title || ''} ${item.excerpt || ''} ${item.metaDesc || ''} ${item.badge || ''} ${item.tags || ''}`.toLowerCase();
        return hay.includes(term);
    });
    renderCards(filtrados, false);
    btnCargarMas.style.display = 'none';
    endMessage.style.display = 'none';
}

async function cargarLote() {
    if (cargando) return;
    cargando = true;

    btnCargarMas.classList.add('loading');
    btnCargarMas.disabled = true;

    try {
        const isFirstLoad = !ultimoDocumento;
        const q = ultimoDocumento
            ? query(collection(db, categoriaActual), orderBy('createdAt', 'desc'), startAfter(ultimoDocumento), limit(ARTICULOS_POR_PAGINA))
            : query(collection(db, categoriaActual), orderBy('createdAt', 'desc'), limit(ARTICULOS_POR_PAGINA));

        const snapshot = await getDocs(q);

        if (snapshot.empty && articulosCache.length === 0) {
            archiveContainer.innerHTML = `
                <div class="empty-state" style="grid-column: 1 / -1;">
                    <i class="fa-regular fa-newspaper"></i>
                    <p>Aún no hay artículos publicados en esta categoría.</p>
                </div>`;
            btnCargarMas.style.display = 'none';
            return;
        }

        const nuevos = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        articulosCache.push(...nuevos);
        ultimoDocumento = snapshot.docs[snapshot.docs.length - 1] || ultimoDocumento;

        if ((searchInput?.value || '').trim()) {
            aplicarFiltroBusqueda();
        } else {
            renderCards(nuevos, !isFirstLoad);
            const hayMas = articulosCache.length < totalArticulos && snapshot.size === ARTICULOS_POR_PAGINA;
            if (!hayMas) {
                endMessage.style.display = 'block';
                btnCargarMas.style.display = 'none';
            }
        }
    } catch (error) {
        console.error('Error al cargar archivo:', error);
        archiveContainer.innerHTML = `
            <p style="color: rgba(255,100,100,0.8); grid-column: 1/-1; padding: 1rem 0;">
                Error al conectar con la base de datos. Recarga la página.
            </p>`;
    } finally {
        cargando = false;
        btnCargarMas.classList.remove('loading');
        btnCargarMas.disabled = false;
    }
}

categoryTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        const nuevaCat = tab.dataset.cat;
        if (!nuevaCat || nuevaCat === categoriaActual) return;
        categoriaActual = nuevaCat;
        if (searchInput) searchInput.value = '';
        const newUrl = nuevaCat === 'noticias' ? 'noticias.html' : `noticias.html?cat=${encodeURIComponent(nuevaCat)}`;
        window.history.replaceState(null, '', newUrl);
        actualizarTabsUI();
        iniciarCategoria();
    });
});

searchInput?.addEventListener('input', aplicarFiltroBusqueda);
btnCargarMas?.addEventListener('click', cargarLote);
