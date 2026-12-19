import { db } from './firebase-config.js';
import { sanitizeHtml } from './sanitize.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import { collection, addDoc, getDoc, doc, updateDoc, deleteDoc, serverTimestamp, getDocs, query, orderBy, where } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
const auth = getAuth();

// Configuración de Cloudinary mantenida únicamente en el panel admin (no en páginas públicas).
// Recomendación: restringir dominios permitidos y tamaño/formatos en el Upload Preset de Cloudinary.
const CLOUDINARY_CONFIG = {
    cloudName: "plwqph71",
    uploadPreset: "tienda_velas",
    folder: "tuedufin"
};

async function uploadImageToCloudinary(file) {
    if (!file.type || !file.type.startsWith('image/')) {
        throw new Error('El archivo seleccionado no es una imagen válida.');
    }
    if (file.size > 5 * 1024 * 1024) {
        throw new Error('La imagen supera el límite de 5 MB.');
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset);
    if (CLOUDINARY_CONFIG.folder) {
        formData.append('folder', CLOUDINARY_CONFIG.folder);
    }

    const response = await fetch(
        `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`,
        {
            method: 'POST',
            body: formData
        }
    );

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Cloudinary error (${response.status}): ${errText}`);
    }

    const result = await response.json();
    if (!result.secure_url) {
        throw new Error('Cloudinary no devolvió una URL válida.');
    }
    return result.secure_url;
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

// Referencias a los elementos del DOM
const loginSection = document.getElementById('loginSection');
const dashboardSection = document.getElementById('dashboardSection');
const btnLogout = document.getElementById('btnLogout');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');

const contentForm = document.getElementById('contentForm');
const postType = document.getElementById('postType');
const btnPublish = document.getElementById('btnPublish');
const publishActionsRow = document.getElementById('publishActionsRow');
const publishStatus = document.getElementById('publishStatus');

const DRAFT_STORAGE_KEY = 'tuedufin_admin_draft_v1';
let slugManuallyEdited = false;

function slugifyAdmin(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
}

let draftTimer = null;
function scheduleSaveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
        const type = postType?.value;
        if (!type) return;
        const draft = {
            type,
            title: document.getElementById('postTitle')?.value || '',
            slug: document.getElementById('postSlug')?.value || '',
            meta: document.getElementById('postMeta')?.value || '',
            badge: document.getElementById('postBadge')?.value || '',
            noticiaFuente: document.getElementById('noticiaFuente')?.value || '',
            noticiaHtml: noticiaQuill ? noticiaQuill.root.innerHTML : '',
            resumenConcepto: document.getElementById('resumenConcepto')?.value || '',
            resumenBiblio: document.getElementById('resumenBiblio')?.value || '',
            guiaNivel: document.getElementById('guiaNivel')?.value || 'Principiante',
            guiaTiempo: document.getElementById('guiaTiempo')?.value || '',
            guiaHerramienta: document.getElementById('guiaHerramienta')?.value || '',
            compEntidadA: document.getElementById('compEntidadA')?.value || '',
            compEntidadB: document.getElementById('compEntidadB')?.value || '',
            compVentajasA: document.getElementById('compVentajasA')?.value || '',
            compVentajasB: document.getElementById('compVentajasB')?.value || '',
            compDesventajasA: document.getElementById('compDesventajasA')?.value || '',
            compDesventajasB: document.getElementById('compDesventajasB')?.value || '',
            glosTermino: document.getElementById('glosTermino')?.value || '',
            glosEjemplo: document.getElementById('glosEjemplo')?.value || '',
            glosConsejos: document.getElementById('glosConsejos')?.value || '',
            tipIdea: document.getElementById('tipIdea')?.value || '',
            tipConsejo: document.getElementById('tipConsejo')?.value || '',
            tipIcono: document.getElementById('tipIcono')?.value || '💡',
            savedAt: new Date().toISOString()
        };
        try {
            localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
            const hint = document.getElementById('draftSavedHint');
            if (hint) {
                hint.classList.remove('hidden');
                hint.innerHTML = `<i class="fa-solid fa-cloud-arrow-up" style="color: #34d399;"></i> Borrador guardado (${new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })})`;
            }
        } catch (_) {}
    }, 600);
}

function clearSavedDraft() {
    try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch (_) {}
    document.getElementById('draftBanner')?.classList.add('hidden');
    document.getElementById('draftSavedHint')?.classList.add('hidden');
}

function checkSavedDraft() {
    try {
        const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw);
        const hasBody = draft?.noticiaHtml && draft.noticiaHtml !== '<p><br></p>';
        if (draft && draft.type && (draft.title || hasBody || draft.tipIdea || draft.tipConsejo)) {
            document.getElementById('draftBanner')?.classList.remove('hidden');
        }
    } catch (_) {}
}

function openArticlePreview({ title, badge, excerpt, bodyHtml, words }) {
    const modal = document.getElementById('articlePreviewModal');
    if (!modal) return;
    document.getElementById('apBadge').textContent = badge || 'Vista Previa';
    document.getElementById('apWords').textContent = `${words} palabras · ~${Math.max(1, Math.ceil(words / 200))} min de lectura`;
    document.getElementById('apTitle').textContent = title || '(Sin título)';
    document.getElementById('apExcerpt').textContent = excerpt || '';
    document.getElementById('apBody').innerHTML = bodyHtml ? sanitizeHtml(bodyHtml) : '<p class="text-muted">(Sin contenido aún)</p>';
    modal.style.display = 'flex';
}

// Elementos Base
const baseFields = document.getElementById('baseFields');
const specificFields = document.getElementById('specificFields');
const slugContainer = document.getElementById('slugContainer');
const imageContainer = document.getElementById('imageContainer');
const metaContainer = document.getElementById('metaContainer');
const tagsContainer = document.getElementById('tagsContainer');

// Mínimos de palabras por tipo de contenido (calidad SEO / Google AdSense)
const MIN_WORDS_BY_TYPE = {
    noticias:     { min: 500, recommended: 700,  label: 'Noticia' },
    resumenes:    { min: 600, recommended: 800,  label: 'Resumen Académico' },
    guias:        { min: 700, recommended: 1000, label: 'Guía Práctica' },
    comparativas: { min: 600, recommended: 800,  label: 'Comparativa' },
    glosario:     { min: 350, recommended: 500,  label: 'Glosario' },
    tips:         { min: 10,  recommended: 25,   label: 'Tip Rápido' }
};

function countWords(text) {
    if (!text) return 0;
    const plain = String(text)
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&[a-z0-9#]+;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!plain) return 0;
    return plain.split(' ').length;
}

function getCreateWordCount(type) {
    const richText = noticiaQuill ? noticiaQuill.getText() : (document.getElementById('noticiaCuerpo')?.value || '');
    if (type === 'noticias') {
        return countWords(richText);
    }
    if (type === 'resumenes') {
        return countWords(
            (document.getElementById('resumenConcepto')?.value || '') + ' ' +
            richText + ' ' +
            (document.getElementById('resumenBiblio')?.value || '')
        );
    }
    if (type === 'guias') {
        return countWords(richText);
    }
    if (type === 'comparativas') {
        return countWords(
            (document.getElementById('compVentajasA')?.value || '') + ' ' +
            (document.getElementById('compVentajasB')?.value || '') + ' ' +
            (document.getElementById('compDesventajasA')?.value || '') + ' ' +
            (document.getElementById('compDesventajasB')?.value || '') + ' ' +
            richText
        );
    }
    if (type === 'glosario') {
        return countWords(
            richText + ' ' +
            (document.getElementById('glosEjemplo')?.value || '') + ' ' +
            (document.getElementById('glosConsejos')?.value || '')
        );
    }
    if (type === 'tips') {
        return countWords(
            (document.getElementById('tipIdea')?.value || '') + ' ' +
            (document.getElementById('tipConsejo')?.value || '')
        );
    }
    return 0;
}

function getEditWordCount(coleccion) {
    if (coleccion === 'tips') {
        return countWords(
            (document.getElementById('editTitle')?.value || '') + ' ' +
            (document.getElementById('editTipConsejo')?.value || '')
        );
    }
    const mainText = editQuill
        ? (editQuill.getText().trim() || editQuill.root.innerText || editQuill.root.innerHTML)
        : (document.getElementById('editContenido')?.value || '');
    if (coleccion === 'resumenes') {
        return countWords(mainText + ' ' + (document.getElementById('editResumenBiblio')?.value || ''));
    }
    if (coleccion === 'comparativas') {
        return countWords(
            mainText + ' ' +
            (document.getElementById('editCompVentajasA')?.value || '') + ' ' +
            (document.getElementById('editCompVentajasB')?.value || '') + ' ' +
            (document.getElementById('editCompDesventajasA')?.value || '') + ' ' +
            (document.getElementById('editCompDesventajasB')?.value || '')
        );
    }
    if (coleccion === 'glosario') {
        return countWords(
            mainText + ' ' +
            (document.getElementById('editGlosEjemplo')?.value || '') + ' ' +
            (document.getElementById('editGlosConsejos')?.value || '')
        );
    }
    return countWords(mainText);
}

function getDocWordCount(coleccion, art) {
    if (!art) return 0;
    if (coleccion === 'tips') {
        return countWords((art.title || art.idea || '') + ' ' + (art.consejo || art.excerpt || ''));
    }
    if (coleccion === 'resumenes') {
        return countWords((art.conceptoClave || '') + ' ' + (art.contenido || '') + ' ' + (art.bibliografia || ''));
    }
    if (coleccion === 'guias') {
        return countWords(art.pasos || '');
    }
    if (coleccion === 'comparativas') {
        return countWords((art.ventajasA || '') + ' ' + (art.ventajasB || '') + ' ' + (art.desventajasA || '') + ' ' + (art.desventajasB || '') + ' ' + (art.veredicto || ''));
    }
    if (coleccion === 'glosario') {
        return countWords((art.definicion || '') + ' ' + (art.ejemplo || '') + ' ' + (art.consejos || ''));
    }
    return countWords(art.contenido || '');
}

function getWordCountStatusBadge(coleccion, art) {
    const rule = MIN_WORDS_BY_TYPE[coleccion];
    if (!rule) return '';
    const words = getDocWordCount(coleccion, art);
    if (words >= rule.min) {
        return `<span style="background:rgba(16,185,129,0.16); color:#34d399; padding:2px 8px; border-radius:999px; font-weight:600;">✅ ${words} pal.</span>`;
    }
    return `<span style="background:rgba(245,158,11,0.18); color:#fbbf24; padding:2px 8px; border-radius:999px; font-weight:600;" title="Mínimo recomendado para AdSense: ${rule.min} palabras">⚠️ ${words}/${rule.min} pal.</span>`;
}

function renderWordMeter(prefix, type, words, actionBtn) {
    const box = document.getElementById(`${prefix}WordMeter`);
    const countEl = document.getElementById(`${prefix}WordCount`);
    const barEl = document.getElementById(`${prefix}WordBar`);
    const msgEl = document.getElementById(`${prefix}WordMsg`);
    const rule = MIN_WORDS_BY_TYPE[type];

    if (!box || !rule) {
        if (box) box.classList.add('hidden');
        return true;
    }

    box.classList.remove('hidden');
    const pct = Math.min(100, Math.round((words / rule.min) * 100));
    const ok = words >= rule.min;
    const faltan = Math.max(0, rule.min - words);

    box.classList.toggle('is-ok', ok);
    box.classList.toggle('is-low', !ok);

    if (countEl) countEl.textContent = `${words} / ${rule.min} palabras mínimas`;
    if (barEl) barEl.style.width = `${pct}%`;

    if (msgEl) {
        if (!ok) {
            msgEl.textContent = `Te faltan ${faltan} palabras para poder publicar (${rule.label}: mínimo ${rule.min}, ideal ${rule.recommended}+).`;
        } else if (words < rule.recommended) {
            msgEl.textContent = `✅ Cumple el mínimo para publicar (${rule.min}). Ideal para AdSense: ${rule.recommended}+ palabras.`;
        } else {
            msgEl.textContent = `🏆 Excelente extensión (${words} palabras). Cumple con el estándar recomendado para SEO y AdSense.`;
        }
    }

    if (actionBtn) {
        actionBtn.disabled = !ok;
        actionBtn.style.opacity = ok ? '' : '0.55';
        actionBtn.style.cursor = ok ? '' : 'not-allowed';
    }

    return ok;
}

function updatePublishWordMeter() {
    const type = postType?.value;
    if (!type) {
        document.getElementById('publishWordMeter')?.classList.add('hidden');
        return false;
    }
    return renderWordMeter('publish', type, getCreateWordCount(type), btnPublish);
}

function updateEditWordMeter() {
    if (!editTargetCollection) return true;
    return renderWordMeter('edit', editTargetCollection, getEditWordCount(editTargetCollection), btnGuardarEdit);
}

// Contenedores Específicos
const typeFieldWrappers = {
    noticias: document.getElementById('fieldsNoticia'),
    resumenes: document.getElementById('fieldsResumen'),
    guias: document.getElementById('fieldsGuia'),
    comparativas: document.getElementById('fieldsComparativa'),
    glosario: document.getElementById('fieldsGlosario'),
    tips: document.getElementById('fieldsTip')
};

// --- 1. GESTIÓN DE AUTENTICACIÓN ---

// Escuchar cambios de estado (si el admin ya está logueado o no)
let noticiaQuill, editQuill;

function attachCloudinaryImageHandler(quillInstance) {
    const toolbar = quillInstance.getModule('toolbar');
    if (!toolbar) return;

    toolbar.addHandler('image', () => {
        const input = document.createElement('input');
        input.setAttribute('type', 'file');
        input.setAttribute('accept', 'image/*');
        input.click();

        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;

            const range = quillInstance.getSelection(true);
            const insertAt = range ? range.index : quillInstance.getLength();
            quillInstance.insertText(insertAt, ' [Subiendo imagen a Cloudinary...] ', { italic: true });

            try {
                const url = await uploadImageToCloudinary(file);
                quillInstance.deleteText(insertAt, ' [Subiendo imagen a Cloudinary...] '.length);
                quillInstance.insertEmbed(insertAt, 'image', url, 'user');
                quillInstance.setSelection(insertAt + 1);
            } catch (err) {
                quillInstance.deleteText(insertAt, ' [Subiendo imagen a Cloudinary...] '.length);
                console.error('Error subiendo imagen en Quill:', err);
                alert(`No se pudo subir la imagen a Cloudinary: ${err.message}`);
            }
        };
    });
}

document.addEventListener("DOMContentLoaded", () => {
    const quillOptions = {
        theme: 'snow',
        placeholder: 'Escribe el contenido aquí...',
        modules: {
            table: true,
            toolbar: [
                ['bold', 'italic', 'underline', 'strike'],
                ['blockquote', 'code-block'],
                [{ 'header': 1 }, { 'header': 2 }],
                [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                [{ 'script': 'sub'}, { 'script': 'super' }],
                [{ 'indent': '-1'}, { 'indent': '+1' }],
                [{ 'direction': 'rtl' }],
                [{ 'size': ['small', false, 'large', 'huge'] }],
                [{ 'header': [1, 2, 3, 4, 5, 6, false] }],
                [{ 'color': [] }, { 'background': [] }],
                [{ 'font': [] }],
                [{ 'align': '' }, { 'align': 'center' }, { 'align': 'right' }, { 'align': 'justify' }],
                ['clean'],
                ['link', 'image', 'video']
            ]
        }
    };
    
    if(document.getElementById('noticiaCuerpoEditor')) {
        noticiaQuill = new Quill('#noticiaCuerpoEditor', quillOptions);
        attachCloudinaryImageHandler(noticiaQuill);
        noticiaQuill.on('text-change', function() {
            document.getElementById('noticiaCuerpo').value = noticiaQuill.root.innerHTML;
            updatePublishWordMeter();
            scheduleSaveDraft();
        });
        noticiaQuill.root.addEventListener('input', updatePublishWordMeter);
        noticiaQuill.root.addEventListener('keyup', updatePublishWordMeter);
    }

    if(document.getElementById('editContenidoEditor')) {
        editQuill = new Quill('#editContenidoEditor', quillOptions);
        attachCloudinaryImageHandler(editQuill);
        editQuill.on('text-change', function() {
            document.getElementById('editContenido').value = editQuill.root.innerHTML;
            updateEditWordMeter();
        });
        editQuill.root.addEventListener('input', updateEditWordMeter);
        editQuill.root.addEventListener('keyup', updateEditWordMeter);
    }

    // Listeners en vivo para actualizar el contador de palabras y autoguardar borrador
    ['postTitle', 'postSlug', 'postMeta', 'postBadge', 'noticiaFuente', 'resumenConcepto', 'resumenBiblio', 'guiaTiempo', 'guiaHerramienta', 'compEntidadA', 'compEntidadB', 'compVentajasA', 'compVentajasB', 'compDesventajasA', 'compDesventajasB', 'glosTermino', 'glosEjemplo', 'glosConsejos', 'tipIdea', 'tipConsejo'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', () => {
            updatePublishWordMeter();
            scheduleSaveDraft();
        });
    });
    ['guiaNivel', 'tipIcono'].forEach((id) => {
        document.getElementById(id)?.addEventListener('change', scheduleSaveDraft);
    });

    // Auto-generar slug amigable al escribir el título
    const postTitleInput = document.getElementById('postTitle');
    const postSlugInput = document.getElementById('postSlug');
    postSlugInput?.addEventListener('input', () => {
        slugManuallyEdited = postSlugInput.value.trim().length > 0;
    });
    postTitleInput?.addEventListener('input', () => {
        if (!slugManuallyEdited && postSlugInput) {
            postSlugInput.value = slugifyAdmin(postTitleInput.value);
        }
    });

    // Restaurar / Descartar borrador
    checkSavedDraft();
    document.getElementById('btnRestoreDraft')?.addEventListener('click', () => {
        try {
            const draft = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || '{}');
            if (!draft.type) return;
            postType.value = draft.type;
            postType.dispatchEvent(new Event('change'));
            const setVal = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined) el.value = val; };
            setVal('postTitle', draft.title);
            setVal('postSlug', draft.slug);
            setVal('postMeta', draft.meta);
            setVal('postBadge', draft.badge);
            setVal('noticiaFuente', draft.noticiaFuente);
            if (noticiaQuill && draft.noticiaHtml) {
                noticiaQuill.setText('');
                noticiaQuill.clipboard.dangerouslyPasteHTML(0, draft.noticiaHtml);
            }
            setVal('resumenConcepto', draft.resumenConcepto);
            setVal('resumenBiblio', draft.resumenBiblio);
            setVal('guiaNivel', draft.guiaNivel);
            setVal('guiaTiempo', draft.guiaTiempo);
            setVal('guiaHerramienta', draft.guiaHerramienta);
            setVal('compEntidadA', draft.compEntidadA);
            setVal('compEntidadB', draft.compEntidadB);
            setVal('compVentajasA', draft.compVentajasA);
            setVal('compVentajasB', draft.compVentajasB);
            setVal('compDesventajasA', draft.compDesventajasA);
            setVal('compDesventajasB', draft.compDesventajasB);
            setVal('glosTermino', draft.glosTermino);
            setVal('glosEjemplo', draft.glosEjemplo);
            setVal('glosConsejos', draft.glosConsejos);
            setVal('tipIdea', draft.tipIdea);
            setVal('tipConsejo', draft.tipConsejo);
            setVal('tipIcono', draft.tipIcono);
            slugManuallyEdited = Boolean(draft.slug);
            document.getElementById('draftBanner')?.classList.add('hidden');
            updatePublishWordMeter();
        } catch (_) {}
    });
    document.getElementById('btnDiscardDraft')?.addEventListener('click', clearSavedDraft);

    // Vista Previa (Crear y Editar)
    const fmtPreview = (txt) => !txt ? '' : (txt.includes('<p>') || txt.includes('<br>') ? txt : `<p>${txt.replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</p>`);
    document.getElementById('btnPreviewCreate')?.addEventListener('click', () => {
        const type = postType?.value;
        const bodyHtml = type === 'tips'
            ? fmtPreview(document.getElementById('tipConsejo')?.value || '')
            : (noticiaQuill ? noticiaQuill.root.innerHTML : '');
        openArticlePreview({
            title: document.getElementById('postTitle')?.value || document.getElementById('tipIdea')?.value || '',
            badge: document.getElementById('postBadge')?.value || type,
            excerpt: document.getElementById('postMeta')?.value || '',
            bodyHtml,
            words: getCreateWordCount(type)
        });
    });
    document.getElementById('btnPreviewEdit')?.addEventListener('click', () => {
        const bodyHtml = editQuill ? editQuill.root.innerHTML : (document.getElementById('editContenido')?.value || '');
        openArticlePreview({
            title: document.getElementById('editTitle')?.value || '',
            badge: document.getElementById('editBadge')?.value || editTargetCollection,
            excerpt: document.getElementById('editExcerpt')?.value || '',
            bodyHtml,
            words: getEditWordCount(editTargetCollection)
        });
    });
    document.getElementById('btnCloseArticlePreview')?.addEventListener('click', () => {
        document.getElementById('articlePreviewModal').style.display = 'none';
    });
    document.getElementById('articlePreviewModal')?.addEventListener('click', (e) => {
        if (e.target.id === 'articlePreviewModal') {
            e.currentTarget.style.display = 'none';
        }
    });
    ['editResumenBiblio', 'editCompVentajasA', 'editCompVentajasB', 'editCompDesventajasA', 'editCompDesventajasB', 'editGlosEjemplo', 'editGlosConsejos', 'editTipConsejo', 'editTitle'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', updateEditWordMeter);
    });

    // Botones de tablas para Quill v2 (Crear y Editar)
    document.querySelectorAll('.table-tools-bar').forEach((bar) => {
        const target = bar.dataset.quillTarget;
        bar.querySelectorAll('[data-table-action]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const q = target === 'noticia' ? noticiaQuill : editQuill;
                if (!q) return;
                const tableMod = q.getModule('table');
                if (!tableMod) return;
                const action = btn.dataset.tableAction;
                q.focus();
                if (action === 'insert') {
                    const input = prompt('¿Cuántas filas y columnas? (Ej: 3x3)', '3x3');
                    if (!input) return;
                    const parts = input.toLowerCase().split(/[x×,\s]+/).map(n => parseInt(n, 10));
                    const rows = Math.min(20, Math.max(1, parts[0] || 3));
                    const cols = Math.min(10, Math.max(1, parts[1] || 3));
                    tableMod.insertTable(rows, cols);
                } else if (action === 'addRow') {
                    tableMod.insertRowBelow();
                } else if (action === 'addCol') {
                    tableMod.insertColumnRight();
                } else if (action === 'delRow') {
                    tableMod.deleteRow();
                } else if (action === 'delCol') {
                    tableMod.deleteColumn();
                } else if (action === 'delTable') {
                    tableMod.deleteTable();
                }
                if (target === 'noticia') {
                    document.getElementById('noticiaCuerpo').value = q.root.innerHTML;
                    updatePublishWordMeter();
                } else {
                    document.getElementById('editContenido').value = q.root.innerHTML;
                    updateEditWordMeter();
                }
            });
        });
    });
});

onAuthStateChanged(auth, (user) => {
    if (user) {
        // Usuario logueado
        loginSection.classList.add('hidden');
        document.getElementById('adminMetricsSection')?.classList.remove('hidden');
        dashboardSection.classList.remove('hidden');
        document.getElementById('editSection')?.classList.remove('hidden');
        document.getElementById('mensajesSection')?.classList.remove('hidden');
        document.getElementById('suscripcionesSection')?.classList.remove('hidden');
        btnLogout.classList.remove('hidden');
        
        cargarMensajes();
        cargarSuscriptores();
        if (typeof cargarMetricasDashboard === 'function') cargarMetricasDashboard();
        if (typeof cargarListaArticulos === 'function') cargarListaArticulos();
        if (typeof cargarPlantillas === 'function') cargarPlantillas();
    } else {
        // No hay usuario
        loginSection.classList.remove('hidden');
        document.getElementById('adminMetricsSection')?.classList.add('hidden');
        dashboardSection.classList.add('hidden');
        document.getElementById('editSection')?.classList.add('hidden');
        if (typeof resetEditForm === 'function' && document.getElementById('editFormWrapper')) {
            resetEditForm();
        }
        document.getElementById('mensajesSection')?.classList.add('hidden');
        document.getElementById('suscripcionesSection')?.classList.add('hidden');
        btnLogout.classList.add('hidden');
    }
});

// Manejar el submit del Login
loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    loginError.classList.add('hidden');
    
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;

    signInWithEmailAndPassword(auth, email, password)
        .then((userCredential) => {
            // Login exitoso, el onAuthStateChanged se encargará de cambiar la vista
            console.log("Bienvenido Admin:", userCredential.user.email);
        })
        .catch((error) => {
            loginError.textContent = "Error: Credenciales inválidas. Verifica tu correo y contraseña.";
            loginError.classList.remove('hidden');
        });
});

// Cerrar sesión
btnLogout.addEventListener('click', (e) => {
    e.preventDefault();
    signOut(auth).then(() => {
        console.log("Sesión cerrada");
    });
});

// --- 2. LÓGICA DEL FORMULARIO DE CONTENIDO ---

// Cambiar los campos visibles dependiendo del tipo de contenido seleccionado
postType.addEventListener('change', (e) => {
    const type = e.target.value;
    
    // Ocultar todo primero
    baseFields.classList.add('hidden');
    specificFields.classList.add('hidden');
    publishActionsRow?.classList.add('hidden');
    
    Object.values(typeFieldWrappers).forEach(el => {
        if(el) el.classList.add('hidden');
    });

    if (type) {
        // Mostrar Base y Specifics
        baseFields.classList.remove('hidden');
        specificFields.classList.remove('hidden');
        publishActionsRow?.classList.remove('hidden');

        if(typeFieldWrappers[type]) {
            typeFieldWrappers[type].classList.remove('hidden');
        }

        const richGroup = document.getElementById('richContentGroup');
        const richLabel = document.getElementById('richContentLabel');
        const richLabels = {
            noticias: 'Cuerpo de la Noticia (usa H2/H3 para Tabla de Contenidos y tablas)',
            resumenes: 'Contenido Completo del Resumen (usa H2/H3, listas y tablas)',
            guias: 'Paso a Paso de la Guía (usa H2/H3 por cada paso para SEO HowTo)',
            comparativas: 'Análisis Detallado, Tabla Comparativa y Veredicto Final',
            glosario: 'Definición Completa y Explicación Detallada (mínimo 350 palabras)'
        };

        // Tips no usa slug, imagen, meta, tags ni editor enriquecido
        if (type === 'tips') {
            slugContainer.classList.add('hidden');
            imageContainer.classList.add('hidden');
            metaContainer.classList.add('hidden');
            tagsContainer.classList.add('hidden');
            richGroup?.classList.add('hidden');
            document.querySelector('label[for="postTitle"]').textContent = "Título Interno (Solo ref)";
            document.getElementById('postTitle').required = false;
        } else {
            slugContainer.classList.remove('hidden');
            imageContainer.classList.remove('hidden');
            metaContainer.classList.remove('hidden');
            tagsContainer.classList.remove('hidden');
            richGroup?.classList.remove('hidden');
            if (richLabel && richLabels[type]) richLabel.textContent = richLabels[type];
            document.querySelector('label[for="postTitle"]').textContent = "Título Principal";
            document.getElementById('postTitle').required = true;
        }
        updatePublishWordMeter();
    } else {
        document.getElementById('publishWordMeter')?.classList.add('hidden');
    }
});

// Manejar la publicación del contenido
contentForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if(!postType.value) return;

    const selectedType = postType.value;
    const rule = MIN_WORDS_BY_TYPE[selectedType];
    const currentWords = getCreateWordCount(selectedType);
    if (rule && currentWords < rule.min) {
        publishStatus.textContent = `❌ No puedes publicar todavía: llevas ${currentWords} palabras y el mínimo para ${rule.label} es de ${rule.min} palabras.`;
        publishStatus.className = "status-msg error-msg";
        publishStatus.classList.remove('hidden');
        updatePublishWordMeter();
        return;
    }

    // UI Loading
    btnPublish.disabled = true;
    publishStatus.textContent = "Guardando en la base de datos...";
    publishStatus.className = "status-msg status-loading";
    publishStatus.classList.remove('hidden');

    const type = postType.value;
    
    // Armar el objeto de base
    const data = {
        title: document.getElementById('postTitle').value || '',
        createdAt: serverTimestamp() // Tiempo exacto del servidor de Firestore
    };

    if (type !== 'tips') {
        const badgeValue = document.getElementById('postBadge').value || '';
        data.slug = document.getElementById('postSlug').value || '';
        data.metaDesc = document.getElementById('postMeta').value || '';
        data.badge = badgeValue;
        data.tags = badgeValue;
        
        // Manejar subida de imagen vía Cloudinary
        const imageFile = document.getElementById('postImage').files[0];
        if (imageFile) {
            try {
                publishStatus.textContent = "Subiendo imagen a Cloudinary...";
                data.imageUrl = await uploadImageToCloudinary(imageFile);
            } catch (err) {
                console.error("Error al subir imagen a Cloudinary:", err);
                publishStatus.textContent = "Error subiendo la imagen, usando default...";
                data.imageUrl = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=400';
            }
        } else {
            // Imagen por defecto si no suben nada
            data.imageUrl = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=400';
        }
    }

    // Recoger contenido enriquecido compartido (Quill)
    const richHtml = noticiaQuill ? noticiaQuill.root.innerHTML : (document.getElementById('noticiaCuerpo')?.value || '');
    if (document.getElementById('noticiaCuerpo')) {
        document.getElementById('noticiaCuerpo').value = richHtml;
    }

    // Recoger específicos
    if (type === 'noticias') {
        data.fuenteUrl = document.getElementById('noticiaFuente').value || '';
        data.contenido = richHtml;
        data.excerpt = data.metaDesc;
    } else if (type === 'resumenes') {
        data.conceptoClave = document.getElementById('resumenConcepto').value || '';
        data.contenido = richHtml;
        data.bibliografia = document.getElementById('resumenBiblio').value || '';
        data.excerpt = data.conceptoClave || data.metaDesc;
    } else if (type === 'guias') {
        data.nivel = document.getElementById('guiaNivel').value || '';
        data.tiempo = document.getElementById('guiaTiempo').value || '';
        data.pasos = richHtml;
        data.herramienta = document.getElementById('guiaHerramienta').value || '';
        data.excerpt = data.metaDesc;
    } else if (type === 'comparativas') {
        data.entidadA = document.getElementById('compEntidadA').value || '';
        data.entidadB = document.getElementById('compEntidadB').value || '';
        data.ventajasA = document.getElementById('compVentajasA').value || '';
        data.ventajasB = document.getElementById('compVentajasB').value || '';
        data.desventajasA = document.getElementById('compDesventajasA')?.value || '';
        data.desventajasB = document.getElementById('compDesventajasB')?.value || '';
        data.veredicto = richHtml;
        data.excerpt = data.metaDesc;
    } else if (type === 'glosario') {
        data.termino = document.getElementById('glosTermino').value || '';
        data.definicion = richHtml;
        data.ejemplo = document.getElementById('glosEjemplo').value || '';
        data.consejos = document.getElementById('glosConsejos')?.value || '';
        const plainDef = String(richHtml || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        data.excerpt = data.metaDesc || plainDef.slice(0, 160);
    } else if (type === 'tips') {
        data.idea = document.getElementById('tipIdea').value || '';
        if (!data.title) data.title = data.idea;
        data.consejo = document.getElementById('tipConsejo').value || '';
        data.icono = document.getElementById('tipIcono').value || '💡';
        data.excerpt = data.consejo;
    }

    try {
        publishStatus.textContent = "Guardando en la base de datos...";
        // Especificar la colección según la selección
        await addDoc(collection(db, type), data);
        
        // Exito
        publishStatus.textContent = "¡Contenido publicado con éxito! 🎉";
        publishStatus.className = "status-msg status-success";
        
        // Limpiar formulario, borrador y reiniciar state visual
        clearSavedDraft();
        slugManuallyEdited = false;
        contentForm.reset();
        if (noticiaQuill) noticiaQuill.root.innerHTML = '';
        postType.dispatchEvent(new Event('change'));
        
    } catch (error) {
        console.error("Error al guardar: ", error);
        publishStatus.textContent = "Hubo un error al publicar el contenido.";
        publishStatus.className = "error-msg";
    } finally {
        btnPublish.disabled = false;
        
        // Ocultar mensaje después de 4 segundos
        setTimeout(() => {
            publishStatus.classList.add('hidden');
        }, 4000);
    }
});

// ============================================================
// --- 3. LÓGICA DE EDICIÓN DE CONTENIDO EXISTENTE (EVERGREEN) ---
// ============================================================

const editSection   = document.getElementById('editSection');
const editSearchStatus = document.getElementById('editSearchStatus');
const editFormWrapper  = document.getElementById('editFormWrapper');
const editingDocIdEl  = document.getElementById('editingDocId');
const btnBuscarDoc  = document.getElementById('btnBuscarDoc');
const btnGuardarEdit = document.getElementById('btnGuardarEdit');
const btnCancelarEdit = document.getElementById('btnCancelarEdit');
const editSaveStatus  = document.getElementById('editSaveStatus');
const editCollectionEl = document.getElementById('editCollection');
const editFilterInput = document.getElementById('editFilterInput');
const btnReloadArticles = document.getElementById('btnReloadArticles');
const editArticlesList = document.getElementById('editArticlesList');

let editTargetDocRef = null; // Referencia al documento que se está editando
let editTargetCollection = null; // Colección del documento en edición
let cachedEditArticles = []; // Caché local para filtrar sin leer Firestore de nuevo

function getImageStatusBadge(imageUrl) {
    const url = imageUrl || '';
    if (url.includes('res.cloudinary.com')) {
        return '<span style="font-size:0.75rem; padding:2px 8px; border-radius:999px; background:rgba(16,185,129,0.15); color:#34d399; border:1px solid rgba(16,185,129,0.3);">✅ Cloudinary</span>';
    }
    if (url.includes('firebasestorage.googleapis.com')) {
        return '<span style="font-size:0.75rem; padding:2px 8px; border-radius:999px; background:rgba(245,158,11,0.15); color:#fbbf24; border:1px solid rgba(245,158,11,0.3);">⚠️ Storage (402)</span>';
    }
    if (url) {
        return '<span style="font-size:0.75rem; padding:2px 8px; border-radius:999px; background:rgba(59,130,246,0.15); color:#60a5fa; border:1px solid rgba(59,130,246,0.3);">🌐 Externa</span>';
    }
    return '<span style="font-size:0.75rem; padding:2px 8px; border-radius:999px; background:rgba(148,163,184,0.15); color:#94a3b8;">Sin portada</span>';
}

function renderListaArticulos(filtro = '') {
    if (!editArticlesList) return;
    const term = filtro.trim().toLowerCase();
    const filtrados = term
        ? cachedEditArticles.filter(a => (a.title || '').toLowerCase().includes(term) || a.id.toLowerCase().includes(term))
        : cachedEditArticles;

    if (!filtrados.length) {
        editArticlesList.innerHTML = '<p class="text-muted">No se encontraron artículos en esta colección.</p>';
        return;
    }

    let html = '';
    for (const art of filtrados) {
        const fecha = art.createdAt && art.createdAt.toDate
            ? art.createdAt.toDate().toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })
            : 'Sin fecha';
        const idSafe = escapeHtml(art.id);
        const titleSafe = escapeHtml(art.title || '(Sin título)');
        const colSafe = escapeHtml(art.collection);

        html += `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap; background:rgba(255,255,255,0.03); border:1px solid var(--glass-border); border-radius:10px; padding:0.75rem 1rem;">
                <div style="flex:1; min-width:220px;">
                    <div style="font-weight:600; color:var(--text-main); font-size:0.95rem;">${titleSafe}</div>
                    <div style="display:flex; gap:0.6rem; align-items:center; flex-wrap:wrap; margin-top:4px; font-size:0.78rem; color:var(--text-muted);">
                        <span><i class="fa-regular fa-calendar"></i> ${escapeHtml(fecha)}</span>
                        ${getImageStatusBadge(art.imageUrl)}
                        ${getWordCountStatusBadge(art.collection, art)}
                    </div>
                </div>
                <div style="display:flex; gap:0.5rem; align-items:center;">
                    <a href="articulos/${encodeURIComponent(art.id)}.html" target="_blank" rel="noopener" class="btn" style="padding:0.4rem 0.7rem; font-size:0.82rem; background:rgba(255,255,255,0.08); text-decoration:none;">
                        <i class="fa-solid fa-up-right-from-square"></i> Ver
                    </a>
                    <button type="button" class="btn btn-primary btn-edit-item" data-col="${colSafe}" data-id="${idSafe}" style="padding:0.4rem 0.85rem; font-size:0.82rem;">
                        <i class="fa-solid fa-pen"></i> Editar
                    </button>
                    <button type="button" class="btn btn-delete-item" data-col="${colSafe}" data-id="${idSafe}" data-title="${titleSafe}" style="padding:0.4rem 0.65rem; font-size:0.82rem; background:rgba(239,68,68,0.16); color:#f87171; border:1px solid rgba(239,68,68,0.3);" title="Eliminar artículo">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </div>
        `;
    }
    editArticlesList.innerHTML = html;

    editArticlesList.querySelectorAll('.btn-edit-item').forEach(btn => {
        btn.addEventListener('click', () => {
            const col = btn.dataset.col;
            const id = btn.dataset.id;
            document.getElementById('editDocId').value = id;
            cargarDocumentoParaEditar(col, id);
        });
    });

    editArticlesList.querySelectorAll('.btn-delete-item').forEach(btn => {
        btn.addEventListener('click', async () => {
            const col = btn.dataset.col;
            const id = btn.dataset.id;
            const title = btn.dataset.title || id;
            if (!confirm(`¿Seguro que deseas ELIMINAR permanentemente "${title}" de ${col}?\n\nEsta acción no se puede deshacer.`)) {
                return;
            }
            btn.disabled = true;
            try {
                await deleteDoc(doc(db, col, id));
                if (editTargetDocRef && editTargetDocRef.id === id) {
                    resetEditForm();
                }
                await cargarListaArticulos();
                cargarMetricasDashboard();
            } catch (err) {
                console.error('Error eliminando documento:', err);
                alert('No se pudo eliminar el artículo. Revisa la consola.');
                btn.disabled = false;
            }
        });
    });
}

async function cargarListaArticulos() {
    if (!editArticlesList || !editCollectionEl) return;
    const coleccion = editCollectionEl.value;
    editArticlesList.innerHTML = '<p class="text-muted"><i class="fa-solid fa-spinner fa-spin"></i> Cargando artículos...</p>';

    try {
        const q = query(collection(db, coleccion), orderBy('createdAt', 'desc'));
        const snapshot = await getDocs(q);
        cachedEditArticles = snapshot.docs.map(d => ({
            id: d.id,
            collection: coleccion,
            ...d.data()
        }));
        renderListaArticulos(editFilterInput?.value || '');
    } catch (err) {
        console.error('Error cargando lista de artículos:', err);
        editArticlesList.innerHTML = '<p class="error-msg">Error al cargar la lista de artículos.</p>';
    }
}

editCollectionEl?.addEventListener('change', () => {
    resetEditForm();
    if (editFilterInput) editFilterInput.value = '';
    cargarListaArticulos();
});

editFilterInput?.addEventListener('input', (e) => {
    renderListaArticulos(e.target.value);
});

btnReloadArticles?.addEventListener('click', cargarListaArticulos);

function toggleEditExtraFields(coleccion) {
    document.getElementById('editNoticiaExtra')?.classList.add('hidden');
    document.getElementById('editResumenExtra')?.classList.add('hidden');
    document.getElementById('editGuiaExtra')?.classList.add('hidden');
    document.getElementById('editCompExtra')?.classList.add('hidden');
    document.getElementById('editGlosExtra')?.classList.add('hidden');
    document.getElementById('editTipExtra')?.classList.add('hidden');

    const richGroup = document.getElementById('editRichContentGroup');
    const isTip = coleccion === 'tips';
    richGroup?.classList.toggle('hidden', isTip);

    const labelEl = document.getElementById('editContenidoLabel');
    if (coleccion === 'noticias') {
        document.getElementById('editNoticiaExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Contenido Principal (actualizar con datos nuevos)';
    } else if (coleccion === 'resumenes') {
        document.getElementById('editResumenExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Desarrollo del Resumen';
    } else if (coleccion === 'guias') {
        document.getElementById('editGuiaExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Pasos a Seguir';
    } else if (coleccion === 'comparativas') {
        document.getElementById('editCompExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Análisis, Tabla Comparativa y Veredicto Final';
    } else if (coleccion === 'glosario') {
        document.getElementById('editGlosExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Definición Completa';
    } else if (coleccion === 'tips') {
        document.getElementById('editTipExtra')?.classList.remove('hidden');
    } else {
        if (labelEl) labelEl.textContent = 'Contenido Principal (actualizar con datos nuevos)';
    }
}

async function cargarDocumentoParaEditar(coleccion, docId) {
    if (!docId) {
        mostrarEditStatus(editSearchStatus, '⚠️ Ingresa un ID de documento válido.', 'error-msg');
        return;
    }

    if (btnBuscarDoc) {
        btnBuscarDoc.disabled = true;
        btnBuscarDoc.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    }
    editFormWrapper.classList.add('hidden');
    mostrarEditStatus(editSearchStatus, 'Cargando documento desde Firestore...', 'status-loading');

    try {
        const docRef  = doc(db, coleccion, docId);
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists()) {
            mostrarEditStatus(editSearchStatus, '❌ No se encontró ningún documento con ese ID.', 'error-msg');
            return;
        }

        const data = docSnap.data();
        document.getElementById('editTitle').value    = data.title || '';
        document.getElementById('editBadge').value    = data.badge || data.tags || '';
        document.getElementById('editExcerpt').value  = data.metaDesc || data.excerpt || '';

        toggleEditExtraFields(coleccion);

        if (coleccion === 'noticias') {
            const nf = document.getElementById('editNoticiaFuente');
            if (nf) nf.value = data.fuenteUrl || '';
        } else if (coleccion === 'resumenes') {
            document.getElementById('editResumenBiblio').value = data.bibliografia || '';
        } else if (coleccion === 'guias') {
            document.getElementById('editGuiaNivel').value = data.nivel || 'Principiante';
            document.getElementById('editGuiaTiempo').value = data.tiempo || '';
            document.getElementById('editGuiaHerramienta').value = data.herramienta || '';
        } else if (coleccion === 'comparativas') {
            document.getElementById('editCompEntidadA').value = data.entidadA || '';
            document.getElementById('editCompEntidadB').value = data.entidadB || '';
            document.getElementById('editCompVentajasA').value = data.ventajasA || '';
            document.getElementById('editCompVentajasB').value = data.ventajasB || '';
            const da = document.getElementById('editCompDesventajasA');
            const dbField = document.getElementById('editCompDesventajasB');
            if (da) da.value = data.desventajasA || '';
            if (dbField) dbField.value = data.desventajasB || '';
        } else if (coleccion === 'glosario') {
            document.getElementById('editGlosTermino').value = data.termino || '';
            document.getElementById('editGlosEjemplo').value = data.ejemplo || '';
            const gc = document.getElementById('editGlosConsejos');
            if (gc) gc.value = data.consejos || '';
        } else if (coleccion === 'tips') {
            const ti = document.getElementById('editTipIcono');
            const tc = document.getElementById('editTipConsejo');
            if (ti) ti.value = data.icono || '💡';
            if (tc) tc.value = data.consejo || data.excerpt || '';
        }

        const contentStr =
            coleccion === 'guias' ? (data.pasos || '') :
            coleccion === 'glosario' ? (data.definicion || '') :
            coleccion === 'comparativas' ? (data.veredicto || '') :
            (data.contenido || '');
        document.getElementById('editContenido').value = contentStr;
        if (editQuill) {
            if (editQuill.clipboard && typeof editQuill.clipboard.dangerouslyPasteHTML === 'function') {
                editQuill.setText('');
                editQuill.clipboard.dangerouslyPasteHTML(0, contentStr);
            } else {
                editQuill.root.innerHTML = contentStr;
            }
        }

        editingDocIdEl.textContent = docId;
        editTargetDocRef = docRef;
        editTargetCollection = coleccion;

        const editImageInput = document.getElementById('editImage');
        const editCurrentImageInfo = document.getElementById('editCurrentImageInfo');
        if (editImageInput) editImageInput.value = '';
        if (editCurrentImageInfo) {
            const currentImg = data.imageUrl || '';
            if (currentImg.includes('firebasestorage.googleapis.com')) {
                editCurrentImageInfo.textContent = '⚠️ Portada actual en Firebase Storage (bloqueada/402). Sube una nueva imagen aquí para migrarla a Cloudinary.';
                editCurrentImageInfo.style.color = '#f59e0b';
            } else if (currentImg.includes('res.cloudinary.com')) {
                editCurrentImageInfo.textContent = '✅ Portada actual alojada en Cloudinary.';
                editCurrentImageInfo.style.color = '#34d399';
            } else if (currentImg) {
                editCurrentImageInfo.textContent = 'ℹ️ Portada actual externa (URL configurada).';
                editCurrentImageInfo.style.color = '';
            } else {
                editCurrentImageInfo.textContent = 'ℹ️ Sin portada personalizada (usando imagen por defecto).';
                editCurrentImageInfo.style.color = '';
            }
        }

        editFormWrapper.classList.remove('hidden');
        updateEditWordMeter();
        mostrarEditStatus(editSearchStatus, '✅ Documento cargado. Edita los campos y guarda.', 'status-success');
        editFormWrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });

    } catch (err) {
        console.error('Error buscando documento:', err);
        mostrarEditStatus(editSearchStatus, 'Error al buscar en Firestore. Verifica el ID.', 'error-msg');
    } finally {
        if (btnBuscarDoc) {
            btnBuscarDoc.disabled = false;
            btnBuscarDoc.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Buscar';
        }
    }
}

// Buscar documento por ID de Firestore
btnBuscarDoc?.addEventListener('click', () => {
    const coleccion = document.getElementById('editCollection').value;
    const docId     = document.getElementById('editDocId').value.trim();
    cargarDocumentoParaEditar(coleccion, docId);
});

// Guardar cambios (actualizar con fecha de hoy para SEO Evergreen)
btnGuardarEdit.addEventListener('click', async () => {
    if (!editTargetDocRef) return;

    const editRule = MIN_WORDS_BY_TYPE[editTargetCollection];
    const editWords = getEditWordCount(editTargetCollection);
    if (editRule && editWords < editRule.min) {
        mostrarEditStatus(
            editSaveStatus,
            `❌ No se puede guardar todavía: el artículo tiene ${editWords} palabras y el mínimo para ${editRule.label} es de ${editRule.min} palabras.`,
            'error-msg'
        );
        updateEditWordMeter();
        return;
    }

    btnGuardarEdit.disabled = true;
    mostrarEditStatus(editSaveStatus, 'Guardando cambios...', 'status-loading');

    if (editQuill) {
        document.getElementById('editContenido').value = editQuill.root.innerHTML;
    }

    const contenidoEditado = document.getElementById('editContenido').value;
    const badgeVal = document.getElementById('editBadge')?.value.trim() || '';
    const nuevosDatos = {
        title:     document.getElementById('editTitle').value,
        badge:     badgeVal,
        tags:      badgeVal,
        metaDesc:  document.getElementById('editExcerpt').value,
        excerpt:   document.getElementById('editExcerpt').value,
        updatedAt: serverTimestamp()  // ⭐ Fecha de hoy → Google premia el contenido actualizado
    };

    // Guardar en los campos correctos según el tipo de colección
    if (editTargetCollection === 'noticias') {
        nuevosDatos.contenido = contenidoEditado;
        nuevosDatos.fuenteUrl = document.getElementById('editNoticiaFuente')?.value || '';
    } else if (editTargetCollection === 'resumenes') {
        nuevosDatos.contenido = contenidoEditado;
        nuevosDatos.bibliografia = document.getElementById('editResumenBiblio').value;
    } else if (editTargetCollection === 'guias') {
        nuevosDatos.pasos = contenidoEditado;
        nuevosDatos.nivel = document.getElementById('editGuiaNivel').value;
        nuevosDatos.tiempo = document.getElementById('editGuiaTiempo').value;
        nuevosDatos.herramienta = document.getElementById('editGuiaHerramienta').value;
    } else if (editTargetCollection === 'comparativas') {
        nuevosDatos.veredicto = contenidoEditado;
        nuevosDatos.entidadA = document.getElementById('editCompEntidadA').value;
        nuevosDatos.entidadB = document.getElementById('editCompEntidadB').value;
        nuevosDatos.ventajasA = document.getElementById('editCompVentajasA').value;
        nuevosDatos.ventajasB = document.getElementById('editCompVentajasB').value;
        nuevosDatos.desventajasA = document.getElementById('editCompDesventajasA')?.value || '';
        nuevosDatos.desventajasB = document.getElementById('editCompDesventajasB')?.value || '';
    } else if (editTargetCollection === 'glosario') {
        nuevosDatos.definicion = contenidoEditado;
        nuevosDatos.termino = document.getElementById('editGlosTermino').value;
        nuevosDatos.ejemplo = document.getElementById('editGlosEjemplo').value;
        nuevosDatos.consejos = document.getElementById('editGlosConsejos')?.value || '';
    } else if (editTargetCollection === 'tips') {
        nuevosDatos.idea = nuevosDatos.title;
        nuevosDatos.icono = document.getElementById('editTipIcono')?.value || '💡';
        nuevosDatos.consejo = document.getElementById('editTipConsejo')?.value || '';
        nuevosDatos.excerpt = nuevosDatos.consejo;
    } else {
        nuevosDatos.contenido = contenidoEditado;
    }

    try {
        const editImageFile = document.getElementById('editImage')?.files?.[0];
        if (editImageFile) {
            mostrarEditStatus(editSaveStatus, 'Subiendo nueva imagen a Cloudinary...', 'status-loading');
            nuevosDatos.imageUrl = await uploadImageToCloudinary(editImageFile);
            mostrarEditStatus(editSaveStatus, 'Guardando cambios en Firestore...', 'status-loading');
        }

        await updateDoc(editTargetDocRef, nuevosDatos);
        mostrarEditStatus(editSaveStatus, '✅ ¡Contenido actualizado en Firestore! Ejecuta "npm run deploy" para actualizar los HTML estáticos y el sitemap.', 'status-success');
        cargarListaArticulos();
        cargarMetricasDashboard();
        setTimeout(() => resetEditForm(), 3000);
    } catch (err) {
        console.error('Error actualizando:', err);
        mostrarEditStatus(editSaveStatus, `❌ Error al guardar: ${err.message || 'Intenta de nuevo.'}`, 'error-msg');
    } finally {
        btnGuardarEdit.disabled = false;
    }
});

// Cancelar edición
btnCancelarEdit.addEventListener('click', resetEditForm);

function resetEditForm() {
    editFormWrapper.classList.add('hidden');
    editSearchStatus.classList.add('hidden');
    editSaveStatus.classList.add('hidden');
    document.getElementById('editDocId').value = '';
    document.getElementById('editContenido').value = '';
    const editImageInput = document.getElementById('editImage');
    if (editImageInput) editImageInput.value = '';
    const editCurrentImageInfo = document.getElementById('editCurrentImageInfo');
    if (editCurrentImageInfo) editCurrentImageInfo.textContent = '';
    if (editQuill) editQuill.root.innerHTML = '';
    editTargetDocRef = null;
    editTargetCollection = null;
}

function mostrarEditStatus(el, msg, cls) {
    el.textContent = msg;
    el.className = cls;
    el.classList.remove('hidden');
}

// --- 5. CARGAR MENSAJES DE CONTACTO ---
async function cargarMensajes() {
    const container = document.getElementById('mensajesContainer');
    if(!container) return;
    container.innerHTML = '<p class="text-muted"><i class="fa-solid fa-spinner fa-spin"></i> Cargando mensajes...</p>';
    
    try {
        const snapshot = await getDocs(collection(db, "mensajes_contacto"));
        
        if(snapshot.empty) {
            container.innerHTML = '<p class="text-muted">No hay mensajes de contacto aún.</p>';
            return;
        }

        const getMsgTime = (fecha) => {
            if (!fecha) return 0;
            if (typeof fecha.toDate === 'function') return fecha.toDate().getTime();
            const parsed = Date.parse(fecha);
            return Number.isNaN(parsed) ? 0 : parsed;
        };

        const docsOrdenados = [...snapshot.docs].sort((a, b) => getMsgTime(b.data().fecha) - getMsgTime(a.data().fecha));
        
        let html = '';
        docsOrdenados.forEach(docSnap => {
            const data = docSnap.data();
            const msgMs = getMsgTime(data.fecha);
            const date = msgMs ? new Date(msgMs).toLocaleString('es-CO') : 'Fecha desconocida';
            const nombreSafe = escapeHtml(data.nombre || 'Sin nombre');
            const emailSafe = escapeHtml(data.email || '');
            const asuntoSafe = escapeHtml(data.asunto || 'Sin asunto');
            const mensajeSafe = escapeHtml(data.mensaje || '');
            const dateSafe = escapeHtml(date);
            html += `
                <div style="background: rgba(255,255,255,0.02); padding: 1.5rem; border-radius: 12px; border: 1px solid var(--glass-border);">
                    <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.5rem; flex-wrap: wrap; gap: 0.5rem;">
                        <div>
                            <strong style="color: var(--text-main); font-size: 1.1rem;">${nombreSafe}</strong> <br>
                            <a href="mailto:${encodeURIComponent(data.email || '')}" style="color: var(--accent-color); font-size: 0.9rem; text-decoration: none;">
                                <i class="fa-solid fa-envelope" style="margin-right: 5px;"></i>${emailSafe}
                            </a>
                        </div>
                        <span style="color: var(--text-muted); font-size: 0.8rem;"><i class="fa-regular fa-clock"></i> ${dateSafe}</span>
                    </div>
                    <h4 style="margin-top: 1rem; margin-bottom: 0.5rem; color: var(--text-main); font-weight: 600;">Asunto: ${asuntoSafe}</h4>
                    <p style="color: var(--text-muted); white-space: pre-wrap; font-size: 0.95rem; line-height: 1.5;">${mensajeSafe}</p>
                </div>
            `;
        });
        container.innerHTML = html;
        
    } catch(err) {
        console.error("Error cargando mensajes", err);
        container.innerHTML = '<p class="error-msg">Error al cargar los mensajes. Revisa tu conexión a Firebase.</p>';
    }
}

document.getElementById('btnLoadMensajes')?.addEventListener('click', cargarMensajes);

// --- 6. CARGAR SUSCRIPTORES Y EXPORTAR CSV ---
let cachedSubscribers = [];

async function cargarSuscriptores() {
    const container = document.getElementById('suscriptoresContainer');
    if(!container) return;
    container.innerHTML = '<p class="text-muted"><i class="fa-solid fa-spinner fa-spin"></i> Cargando suscriptores...</p>';
    
    try {
        const q = query(collection(db, "suscriptores"), orderBy("subscribedAt", "desc"));
        const snapshot = await getDocs(q);
        cachedSubscribers = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        
        if(snapshot.empty) {
            container.innerHTML = '<p class="text-muted">No hay suscriptores aún.</p>';
            return;
        }
        
        let count = 0;
        let html = '<div style="display: flex; gap: 0.8rem; flex-wrap: wrap; margin-top: 1rem;">';
        snapshot.forEach(docSnap => {
            count++;
            const data = docSnap.data();
            const dateStr = data.subscribedAt && data.subscribedAt.toDate 
                ? new Date(data.subscribedAt.toDate()).toLocaleDateString() 
                : 'N/A';
            const emailSafe = escapeHtml(data.email || '');
            const srcSafe = escapeHtml(data.source || 'Directo');
            const dateSafe = escapeHtml(dateStr);
            html += `
                <div style="background: rgba(255,255,255,0.02); padding: 0.8rem 1.2rem; border-radius: 8px; border: 1px solid var(--glass-border); display: flex; flex-direction: column; min-width: 250px;">
                    <strong style="color: var(--text-main); word-break: break-all;">${emailSafe}</strong>
                    <span style="color: var(--text-muted); font-size: 0.8rem; margin-top: 4px;">Suscrito: ${dateSafe} | Vía: ${srcSafe}</span>
                </div>
            `;
        });
        html += '</div>';
        
        const countHeader = `<p style="color: var(--accent-color); font-size: 1.1rem; margin-bottom: 0;">Total registrados: <strong>${count}</strong></p>`;
        container.innerHTML = countHeader + html;
        
    } catch(err) {
        console.error("Error cargando suscriptores", err);
        container.innerHTML = '<p class="error-msg">Error al cargar suscriptores. Revisa si se necesita habilitar el índice compuesto en Firebase.</p>';
    }
}

document.getElementById('btnLoadSuscriptores')?.addEventListener('click', cargarSuscriptores);

document.getElementById('btnExportCsv')?.addEventListener('click', () => {
    if (!cachedSubscribers.length) {
        alert('No hay suscriptores cargados para exportar.');
        return;
    }
    const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['email', 'estado', 'fecha_suscripcion', 'origen']];
    for (const s of cachedSubscribers) {
        const dateIso = s.subscribedAt && s.subscribedAt.toDate
            ? s.subscribedAt.toDate().toISOString().split('T')[0]
            : '';
        rows.push([
            s.email || '',
            s.active === false ? 'inactivo' : 'activo',
            dateIso,
            s.source || 'directo'
        ]);
    }
    const csvContent = '\uFEFF' + rows.map(r => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `suscriptores_tuedufin_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
});

// --- DASHBOARD DE MÉTRICAS ---
async function cargarMetricasDashboard() {
    const totalEl = document.getElementById('metricTotalDocs');
    if (!totalEl) return;

    const articleCols = ['noticias', 'resumenes', 'guias', 'comparativas', 'glosario'];
    try {
        const [artSnaps, tipsSnap, subsSnap, msgSnap] = await Promise.all([
            Promise.all(articleCols.map(c => getDocs(collection(db, c)))),
            getDocs(collection(db, 'tips')),
            getDocs(collection(db, 'suscriptores')),
            getDocs(collection(db, 'mensajes_contacto'))
        ]);

        let totalArt = 0, cloudCount = 0, storageCount = 0;
        const counts = {};
        artSnaps.forEach((snap, i) => {
            const col = articleCols[i];
            counts[col] = snap.size;
            totalArt += snap.size;
            snap.forEach(d => {
                const img = d.data().imageUrl || '';
                if (img.includes('res.cloudinary.com')) cloudCount++;
                else if (img.includes('firebasestorage.googleapis.com')) storageCount++;
            });
        });

        let activeSubs = 0;
        subsSnap.forEach(d => { if (d.data().active !== false) activeSubs++; });
        const inactiveSubs = subsSnap.size - activeSubs;

        totalEl.textContent = totalArt + tipsSnap.size;
        document.getElementById('metricDocsBreakdown').textContent =
            `Not:${counts.noticias} · Res:${counts.resumenes} · Guí:${counts.guias} · Com:${counts.comparativas} · Glo:${counts.glosario} · Tips:${tipsSnap.size}`;
        document.getElementById('metricCloudinaryCount').textContent = `${cloudCount} / ${totalArt}`;
        document.getElementById('metricStoragePending').textContent = storageCount > 0
            ? `${storageCount} pendientes en Storage (402)`
            : '¡Todas migradas!';
        document.getElementById('metricSubsActive').textContent = activeSubs;
        document.getElementById('metricSubsTotal').textContent = `Total: ${subsSnap.size} (${inactiveSubs} bajas)`;
        document.getElementById('metricMessagesCount').textContent = msgSnap.size;
    } catch (err) {
        console.error('Error cargando métricas del dashboard:', err);
    }
}

document.getElementById('btnRefreshMetrics')?.addEventListener('click', cargarMetricasDashboard);

// --- 7. ENVÍO MASIVO A SUSCRIPTORES ---
const btnEnviarMasivo = document.getElementById('btnEnviarMasivo');

if (btnEnviarMasivo) {
    btnEnviarMasivo.addEventListener('click', async () => {
        const masivoAsunto = document.getElementById('masivoAsunto').value.trim();
        const masivoContenido = document.getElementById('masivoContenido').value.trim();

        if (!masivoAsunto || !masivoContenido) {
            alert('Por favor, completa el asunto y el contenido antes de enviar.');
            return;
        }

        const confirmacion = confirm(`¿Estás seguro de enviar esta noticia a TODOS los suscriptores activos?`);
        if (!confirmacion) return;

        btnEnviarMasivo.disabled = true;
        btnEnviarMasivo.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando envíos...';

        try {
            // 1. Llamamos a todos los suscriptores activos
            const snapshot = await getDocs(query(collection(db, "suscriptores"), where("active", "==", true)));
            
            if (snapshot.empty) {
                alert("No hay suscriptores activos en la lista.");
                return;
            }

            let enviados = 0;

            // 2. Por cada suscriptor, creamos una orden de envío en la carpeta "mail"
            for (const docSnap of snapshot.docs) {
                const datosUsuario = docSnap.data();
                const correoDestino = datosUsuario.email;

                if (correoDestino) {
                    const urlBaja = `https://tuedufin.com/baja.html?id=${docSnap.id}`;
                    const footerBaja = `
                        <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #edf2f7; text-align: center; font-size: 12px; font-family: sans-serif; color: #9ca3af;">
                            Recibes este correo porque te suscribiste a TuEduFin.<br>
                            <a href="${urlBaja}" style="color: #4f46e5; text-decoration: none; margin-top: 10px; display: inline-block;">Darse de baja de esta lista</a>
                        </div>
                    `;
                    
                    // Si el admin puso {{url_baja}} en su plantilla lo reemplazamos, si no pegamos el footer al final
                    const htmlFinal = masivoContenido.includes('{{url_baja}}')
                        ? masivoContenido.replace(/\{\{url_baja\}\}/g, urlBaja)
                        : masivoContenido + footerBaja;

                    await addDoc(collection(db, "mail"), {
                        to: [correoDestino],
                        message: {
                            subject: masivoAsunto,
                            html: htmlFinal
                        }
                    });
                    enviados++;
                }
            }

            console.log(`¡Éxito! Se encolaron ${enviados} correos para envío.`);
            alert(`✅ Noticia enviada y encolada para ${enviados} suscriptores.`);
            
            // Limpiar formulario
            document.getElementById('masivoAsunto').value = '';
            document.getElementById('masivoContenido').value = '';

        } catch (error) {
            console.error("Error enviando correos masivos: ", error);
            alert("Error al intentar enviar el correo. Revisa la consola.");
        } finally {
            btnEnviarMasivo.disabled = false;
            btnEnviarMasivo.innerHTML = '<i class="fa-solid fa-bolt"></i> Enviar Masivo Ahora';
        }
    });
}

// --- 8. PLANTILLAS DEL BOLETÍN ---
let plantillasDisponibles = [];

async function cargarPlantillas() {
    const templateSelector = document.getElementById('templateSelector');
    if (!templateSelector) return;
    
    try {
        const q = query(collection(db, "plantillas_boletin"), orderBy("nombre", "asc"));
        const snapshot = await getDocs(q);
        
        plantillasDisponibles = [];
        
        // Mantener la opción original
        templateSelector.innerHTML = '<option value="">-- Redactar desde cero --</option>';
        
        snapshot.forEach(doc => {
            const data = doc.data();
            data.id = doc.id;
            plantillasDisponibles.push(data);
            
            const option = document.createElement('option');
            option.value = data.id;
            option.textContent = data.nombre;
            templateSelector.appendChild(option);
        });
        
    } catch (err) {
        console.error("Error cargando plantillas:", err);
    }
}

// Escuchar cambios en el selector
document.getElementById('templateSelector')?.addEventListener('change', (e) => {
    const selectedId = e.target.value;
    const masivoAsunto = document.getElementById('masivoAsunto');
    const masivoContenido = document.getElementById('masivoContenido');
    
    if (!selectedId) {
        masivoAsunto.value = '';
        masivoContenido.value = '';
        return;
    }
    
    const plantilla = plantillasDisponibles.find(p => p.id === selectedId);
    if (plantilla) {
        masivoAsunto.value = plantilla.asunto_predeterminado || '';
        masivoContenido.value = plantilla.codigo_html || '';
    }
});

// Guardar nueva plantilla
const saveTemplateModal = document.getElementById('saveTemplateModal');
const nombrePlantillaInput = document.getElementById('nombrePlantillaInput');
const btnCerrarSaveTemplate = document.getElementById('btnCerrarSaveTemplate');
const btnCancelarSaveTemplate = document.getElementById('btnCancelarSaveTemplate');
const btnConfirmarSaveTemplate = document.getElementById('btnConfirmarSaveTemplate');

document.getElementById('btnGuardarPlantilla')?.addEventListener('click', () => {
    const masivoAsunto = document.getElementById('masivoAsunto').value.trim();
    const masivoContenido = document.getElementById('masivoContenido').value.trim();
    
    if (!masivoAsunto || !masivoContenido) {
        alert("Por favor, llena el Asunto y el Contenido antes de guardarlo como plantilla.");
        return;
    }
    
    // Mostrar modal
    nombrePlantillaInput.value = '';
    if (saveTemplateModal) saveTemplateModal.style.display = 'flex';
});

const closeSaveTemplateModal = () => {
    if (saveTemplateModal) saveTemplateModal.style.display = 'none';
};

if (btnCerrarSaveTemplate) btnCerrarSaveTemplate.addEventListener('click', closeSaveTemplateModal);
if (btnCancelarSaveTemplate) btnCancelarSaveTemplate.addEventListener('click', closeSaveTemplateModal);

if (btnConfirmarSaveTemplate) {
    btnConfirmarSaveTemplate.addEventListener('click', async () => {
        const nombrePlantilla = nombrePlantillaInput.value.trim();
        if (!nombrePlantilla) {
            alert('Debes ingresar un nombre para la plantilla.');
            return;
        }

        const masivoAsunto = document.getElementById('masivoAsunto').value.trim();
        const masivoContenido = document.getElementById('masivoContenido').value.trim();
        const btnGuardar = document.getElementById('btnGuardarPlantilla');
        
        closeSaveTemplateModal();
        
        btnGuardar.disabled = true;
        btnGuardar.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
        
        try {
            await addDoc(collection(db, "plantillas_boletin"), {
                nombre: nombrePlantilla,
                asunto_predeterminado: masivoAsunto,
                codigo_html: masivoContenido,
                creado_en: serverTimestamp()
            });
            
            alert("Plantilla guardada exitosamente.");
            cargarPlantillas(); // Recargar el dropdown
            
        } catch (err) {
            console.error("Error al guardar la plantilla:", err);
            alert("Ocurrió un error al guardar la plantilla.");
        } finally {
            btnGuardar.disabled = false;
            btnGuardar.innerHTML = '<i class="fa-solid fa-save"></i> Guardar Plantilla';
        }
    });
}

// Previsualización de Plantilla
const btnPrevisualizar = document.getElementById('btnPrevisualizar');
const previewModal = document.getElementById('previewModal');
const btnCerrarPreview = document.getElementById('btnCerrarPreview');

if (btnPrevisualizar) {
    btnPrevisualizar.addEventListener('click', () => {
        const masivoAsunto = document.getElementById('masivoAsunto').value.trim() || '(Sin Asunto)';
        const masivoContenido = document.getElementById('masivoContenido').value.trim();
        
        if (!masivoContenido) {
            alert('El contenido está vacío. Escribe algo para previsualizar.');
            return;
        }

        document.getElementById('previewAsuntoText').innerText = "Asunto: " + masivoAsunto;
        
        // Inyectamos el HTML en un shadow DOM o simplemente dentro del div 
        // aislandolo de los estilos del admin.
        const container = document.getElementById('previewHtmlContainer');
        container.innerHTML = '';
        
        // Usaremos un iframe con sandbox estricto para evitar ejecución de scripts
        const iframe = document.createElement('iframe');
        iframe.setAttribute('sandbox', '');
        iframe.style.width = '100%';
        iframe.style.height = '60vh';
        iframe.style.border = 'none';
        iframe.srcdoc = masivoContenido;
        container.appendChild(iframe);
        
        // Mostramos el modal
        previewModal.style.display = 'flex';
    });
}

if (btnCerrarPreview) {
    btnCerrarPreview.addEventListener('click', () => {
        previewModal.style.display = 'none';
    });
}
