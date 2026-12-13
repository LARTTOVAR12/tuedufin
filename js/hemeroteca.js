/**
 * hemeroteca.js — Archivo/Hemeroteca de Noticias
 * 
 * REGLA DE ORO: Nunca se borran artículos.
 * Esta página muestra TODAS las noticias de Firestore en orden
 * cronológico inverso, de 10 en 10, con un botón "Cargar más".
 * 
 * Las noticias viejas que ya no aparecen en la portada (index.html)
 * siguen vivas aquí, generando tráfico SEO y clics en AdSense.
 */

import { db } from './firebase-config.js';
import {
    collection, getDocs, getCountFromServer,
    query, orderBy, limit, startAfter
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

const ARTICULOS_POR_PAGINA = 10;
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

const archiveContainer = document.getElementById('archive-container');
const btnCargarMas     = document.getElementById('btnCargarMas');
const endMessage       = document.getElementById('endMessage');
const totalCountEl     = document.getElementById('totalCount');

let ultimoDocumento = null;   // Cursor de paginación de Firestore
let cargando        = false;
let totalArticulos  = 0;
let cargados        = 0;

// ─── Inicialización ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    await obtenerTotal();
    await cargarLote();
});

// ─── 1. Contar total de artículos para la stat-pill ──────────────
async function obtenerTotal() {
    try {
        const snap = await getCountFromServer(collection(db, 'noticias'));
        totalArticulos = snap.data().count;
        totalCountEl.textContent = totalArticulos;
    } catch {
        totalCountEl.textContent = '—';
    }
}

// ─── 2. Cargar un lote de noticias (paginación con cursor) ────────
async function cargarLote() {
    if (cargando) return;
    cargando = true;

    // Estado visual del botón
    btnCargarMas.classList.add('loading');
    btnCargarMas.disabled = true;

    try {
        // Primera carga: limpiar skeletons
        if (!ultimoDocumento) {
            archiveContainer.innerHTML = '';
        }

        // Construir query con cursor
        let q;
        if (ultimoDocumento) {
            q = query(
                collection(db, 'noticias'),
                orderBy('createdAt', 'desc'),
                startAfter(ultimoDocumento),
                limit(ARTICULOS_POR_PAGINA)
            );
        } else {
            q = query(
                collection(db, 'noticias'),
                orderBy('createdAt', 'desc'),
                limit(ARTICULOS_POR_PAGINA)
            );
        }

        const snapshot = await getDocs(q);

        // Sin resultados en el primer lote = base de datos vacía
        if (snapshot.empty && cargados === 0) {
            archiveContainer.innerHTML = `
                <div class="empty-state" style="grid-column: 1 / -1;">
                    <i class="fa-regular fa-newspaper"></i>
                    <p>Aún no hay noticias publicadas. ¡Sé el primero en publicar desde el panel de admin!</p>
                </div>`;
            btnCargarMas.style.display = 'none';
            return;
        }

        // Renderizar tarjetas con animación escalonada en una sola operación DOM
        let batchHTML = '';
        let idx = 0;
        snapshot.forEach((doc) => {
            const data = doc.data();
            const id   = encodeURIComponent(doc.id);

            // Formatear fecha si existe
            let fechaStr = '';
            if (data.createdAt && data.createdAt.toDate) {
                const fecha = data.createdAt.toDate();
                fechaStr = fecha.toLocaleDateString('es-CO', {
                    day: '2-digit', month: 'long', year: 'numeric'
                });
            }

            batchHTML += `
                <article class="glass-card archive-card" style="animation-delay: ${idx * 0.05}s">
                    <div class="card-img" style="background-image: url('${sanitizeImageUrl(data.imageUrl)}');"></div>
                    <div class="card-body">
                        <span class="badge">${escapeHtml(data.badge || data.tags || 'Actualidad')}</span>
                        ${fechaStr ? `<p class="article-date"><i class="fa-regular fa-calendar"></i> ${escapeHtml(fechaStr)}</p>` : ''}
                        <h3>${escapeHtml(data.title || '')}</h3>
                        <p>${escapeHtml(data.excerpt || data.metaDesc || '')}</p>
                        <a href="articulos/${id}.html" class="read-more">
                            Leer artículo <i class="fa-solid fa-arrow-right"></i>
                        </a>
                    </div>
                </article>
            `;
            idx++;
        });
        archiveContainer.insertAdjacentHTML('beforeend', batchHTML);

        // Actualizar cursor para la siguiente página
        ultimoDocumento = snapshot.docs[snapshot.docs.length - 1];
        cargados += snapshot.size;

        // ¿Hay más artículos?
        const hayMas = cargados < totalArticulos && snapshot.size === ARTICULOS_POR_PAGINA;

        if (!hayMas) {
            endMessage.style.display = 'block';
            btnCargarMas.style.display = 'none';
        }

    } catch (error) {
        console.error('Error al cargar archivo de noticias:', error);
        archiveContainer.innerHTML += `
            <p style="color: rgba(255,100,100,0.8); grid-column: 1/-1; padding: 1rem 0;">
                Error al conectar con la base de datos. Recarga la página.
            </p>`;
    } finally {
        cargando = false;
        btnCargarMas.classList.remove('loading');
        btnCargarMas.disabled = false;
    }
}

// ─── 3. Evento del botón "Cargar más" ─────────────────────────────
btnCargarMas.addEventListener('click', cargarLote);
