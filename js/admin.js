import { db } from './firebase-config.js';
import { sanitizeHtml } from './sanitize.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import { collection, addDoc, getDoc, doc, setDoc, updateDoc, deleteDoc, serverTimestamp, getDocs, query, orderBy, where } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
const auth = getAuth();

// Diálogo modal nativo (<dialog>) reutilizable para confirmaciones, avisos y entrada de datos
(function initConfirmDialogHandlers() {
    const dialog = document.getElementById('confirmActionDialog');
    if (!dialog) return;

    document.getElementById('confirmCancelBtn')?.addEventListener('click', () => {
        dialog.close('cancel');
    });

    if ('closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
    dialog.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) dialog.close('cancel'); });
})();

function openModalDialog({
    mode = 'confirm', // 'confirm' | 'alert' | 'prompt'
    title = 'Confirmar acción',
    message = '',
    detail = '',
    confirmText = 'Aceptar',
    cancelText = 'Cancelar',
    confirmIcon = 'fa-check',
    variant = 'primary', // 'danger' | 'primary' | 'success' | 'warning'
    defaultValue = '',
    placeholder = ''
} = {}) {
    const dialog = document.getElementById('confirmActionDialog');
    if (!dialog || typeof dialog.showModal !== 'function') {
        if (mode === 'prompt') return Promise.resolve(window.prompt(`${title}\n\n${message}`, defaultValue));
        if (mode === 'alert') {
            window.alert(detail ? `${title}\n\n${message}\n${detail}` : `${title}\n\n${message}`);
            return Promise.resolve(true);
        }
        return Promise.resolve(window.confirm(detail ? `${title}\n\n${message}\n${detail}` : `${title}\n\n${message}`));
    }

    const titleEl = document.getElementById('confirmActionTitle');
    const descEl = document.getElementById('confirmActionDesc');
    const detailEl = document.getElementById('confirmActionDetail');
    const iconEl = document.getElementById('confirmActionIcon');
    const inputWrap = document.getElementById('confirmActionInputWrap');
    const inputEl = document.getElementById('confirmActionInput');
    const cancelBtn = document.getElementById('confirmCancelBtn');
    const confirmBtn = document.getElementById('confirmActionBtn');

    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = message;
    if (detailEl) {
        if (detail) {
            detailEl.textContent = detail;
            detailEl.classList.remove('hidden');
        } else {
            detailEl.textContent = '';
            detailEl.classList.add('hidden');
        }
    }

    const iconMap = {
        danger: { cls: 'is-danger', icon: 'fa-triangle-exclamation', btn: 'confirm-btn-danger' },
        warning: { cls: 'is-warning', icon: 'fa-circle-exclamation', btn: 'confirm-btn-primary' },
        success: { cls: 'is-success', icon: 'fa-circle-check', btn: 'confirm-btn-success' },
        primary: { cls: 'is-primary', icon: 'fa-circle-info', btn: 'confirm-btn-primary' }
    };
    const style = iconMap[variant] || iconMap.primary;

    if (iconEl) {
        iconEl.className = `confirm-dialog-icon ${style.cls}`;
        iconEl.innerHTML = `<i class="fa-solid ${style.icon}"></i>`;
    }
    if (cancelBtn) {
        cancelBtn.textContent = cancelText;
        cancelBtn.classList.toggle('hidden', mode === 'alert');
    }
    if (confirmBtn) {
        confirmBtn.className = `btn ${style.btn}`;
        confirmBtn.innerHTML = confirmIcon
            ? `<i class="fa-solid ${confirmIcon}"></i> ${escapeHtml(confirmText)}`
            : escapeHtml(confirmText);
    }
    if (inputWrap && inputEl) {
        const isPrompt = mode === 'prompt';
        inputWrap.classList.toggle('hidden', !isPrompt);
        inputEl.value = isPrompt ? defaultValue : '';
        inputEl.placeholder = isPrompt ? placeholder : '';
    }

    dialog.returnValue = '';
    dialog.showModal();

    if (mode === 'prompt' && inputEl) {
        inputEl.focus();
        inputEl.select();
    } else if (mode === 'alert' && confirmBtn) {
        confirmBtn.focus();
    } else if (cancelBtn) {
        cancelBtn.focus();
    }

    return new Promise((resolve) => {
        dialog.addEventListener('close', () => {
            const confirmed = dialog.returnValue === 'confirm';
            dialog.returnValue = '';
            if (mode === 'prompt') {
                resolve(confirmed ? (inputEl?.value ?? '') : null);
            } else {
                resolve(confirmed);
            }
        }, { once: true });
    });
}

function openConfirmDialog({
    title = 'Confirmar acción',
    message = '¿Deseas continuar?',
    detail = '',
    confirmText = 'Eliminar',
    confirmIcon = 'fa-trash-can',
    variant = 'danger'
} = {}) {
    return openModalDialog({
        mode: 'confirm',
        title,
        message,
        detail,
        confirmText,
        confirmIcon,
        variant
    });
}

function openAlertDialog({
    title = 'Aviso',
    message = '',
    detail = '',
    variant = 'info',
    buttonText = 'Entendido'
} = {}) {
    const mappedVariant = variant === 'error' ? 'danger' : variant === 'info' ? 'primary' : variant;
    const icon = mappedVariant === 'success' ? 'fa-check' : '';
    return openModalDialog({
        mode: 'alert',
        title,
        message,
        detail,
        confirmText: buttonText,
        confirmIcon: icon,
        variant: mappedVariant
    });
}

function openPromptDialog({
    title = 'Ingresar valor',
    message = '',
    defaultValue = '',
    placeholder = '',
    confirmText = 'Aceptar',
    confirmIcon = 'fa-check'
} = {}) {
    return openModalDialog({
        mode: 'prompt',
        title,
        message,
        defaultValue,
        placeholder,
        confirmText,
        confirmIcon,
        variant: 'primary'
    });
}

// Configuración de Cloudinary mantenida únicamente en el panel admin (no en páginas públicas).
// Recomendación: restringir dominios permitidos y tamaño/formatos en el Upload Preset de Cloudinary.
const CLOUDINARY_CONFIG = {
    cloudName: "plwqph71",
    uploadPreset: "tienda_velas",
    folder: "tuedufin"
};

function formatBytesKB(bytes) {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function compressImageToWebP(file, { maxWidth = 1200, quality = 0.82 } = {}) {
    // Conservar GIFs animados y SVGs sin rasterizar
    if (!file || file.type === 'image/gif' || file.type === 'image/svg+xml') {
        return file;
    }

    let width = 0;
    let height = 0;
    let drawable = null;
    let cleanup = null;

    try {
        if (typeof createImageBitmap === 'function') {
            const bitmap = await createImageBitmap(file);
            width = bitmap.width;
            height = bitmap.height;
            drawable = bitmap;
            cleanup = () => bitmap.close();
        } else {
            const objectUrl = URL.createObjectURL(file);
            const img = await new Promise((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = reject;
                el.src = objectUrl;
            });
            width = img.naturalWidth || img.width;
            height = img.naturalHeight || img.height;
            drawable = img;
            cleanup = () => URL.revokeObjectURL(objectUrl);
        }

        if (!width || !height) return file;

        const needsResize = width > maxWidth;
        const targetW = needsResize ? maxWidth : width;
        const targetH = needsResize ? Math.round((height * maxWidth) / width) : height;

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return file;
        ctx.drawImage(drawable, 0, 0, targetW, targetH);

        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
        if (!blob || blob.type !== 'image/webp') return file;

        // Usar WebP si ahorra peso o si se redimensionó
        if (blob.size < file.size || needsResize) {
            const baseName = (file.name || 'imagen').replace(/\.[^.]+$/, '');
            return new File([blob], `${baseName}.webp`, { type: 'image/webp', lastModified: Date.now() });
        }
        return file;
    } catch (err) {
        console.warn('Compresión WebP omitida, subiendo archivo original:', err);
        return file;
    } finally {
        if (cleanup) cleanup();
    }
}

async function uploadImageToCloudinary(file, onStatus) {
    if (!file.type || !file.type.startsWith('image/')) {
        throw new Error('El archivo seleccionado no es una imagen válida.');
    }
    if (file.size > 20 * 1024 * 1024) {
        throw new Error('La imagen original supera el máximo permitido de 20 MB.');
    }

    if (typeof onStatus === 'function') {
        onStatus('Optimizando imagen a WebP...');
    }
    const optimizedFile = await compressImageToWebP(file);

    if (optimizedFile.size > 5 * 1024 * 1024) {
        throw new Error('La imagen optimizada aún supera el límite de 5 MB.');
    }

    const savingsMsg = optimizedFile !== file
        ? `WebP (${formatBytesKB(file.size)} → ${formatBytesKB(optimizedFile.size)})`
        : formatBytesKB(file.size);
    console.info(`[Cloudinary] Subiendo ${optimizedFile.name}: ${savingsMsg}`);
    if (typeof onStatus === 'function') {
        onStatus(`Subiendo ${savingsMsg} a Cloudinary...`);
    }

    const formData = new FormData();
    formData.append('file', optimizedFile);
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

function updateCharCounter(el, len, minOk, maxOk) {
    if (!el) return;
    el.textContent = `${len} / ${maxOk}`;
    el.classList.remove('is-ok', 'is-warn', 'is-over');
    if (len === 0) return;
    if (len > maxOk) el.classList.add('is-over');
    else if (len >= minOk) el.classList.add('is-ok');
    else el.classList.add('is-warn');
}

function updateSerpPreview(mode = 'create') {
    const isEdit = mode === 'edit';
    const titleVal = (document.getElementById(isEdit ? 'editTitle' : 'postTitle')?.value || '').trim();
    const slugVal  = (document.getElementById(isEdit ? 'editSlug' : 'postSlug')?.value || '').trim();
    const metaVal  = (document.getElementById(isEdit ? 'editExcerpt' : 'postMeta')?.value || '').trim();

    updateCharCounter(document.getElementById(isEdit ? 'editTitleCount' : 'postTitleCount'), titleVal.length, 30, 60);
    updateCharCounter(document.getElementById(isEdit ? 'editExcerptCount' : 'postMetaCount'), metaVal.length, 110, 160);

    const effectiveSlug = slugifyAdmin(slugVal) || slugifyAdmin(titleVal) || 'tu-articulo';
    const urlEl   = document.getElementById(isEdit ? 'editSerpUrl' : 'createSerpUrl');
    const titleEl = document.getElementById(isEdit ? 'editSerpTitle' : 'createSerpTitle');
    const descEl  = document.getElementById(isEdit ? 'editSerpDesc' : 'createSerpDesc');

    if (urlEl) {
        urlEl.textContent = `https://tuedufin.com › articulos › ${effectiveSlug}.html`;
    }
    if (titleEl) {
        const displayTitle = titleVal ? `${titleVal} - TuEduFin` : 'Título del artículo - TuEduFin';
        titleEl.textContent = displayTitle.length > 68 ? `${displayTitle.slice(0, 65)}...` : displayTitle;
    }
    if (descEl) {
        descEl.textContent = metaVal || 'Escribe una meta-descripción clara de 120 a 160 caracteres para mejorar el CTR en Google.';
    }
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
                await openAlertDialog({
                    title: 'Error al subir imagen',
                    message: 'No se pudo subir la imagen a Cloudinary.',
                    detail: err.message || '',
                    variant: 'error'
                });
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
        updateSerpPreview('create');
    });
    postTitleInput?.addEventListener('input', () => {
        if (!slugManuallyEdited && postSlugInput) {
            postSlugInput.value = slugifyAdmin(postTitleInput.value);
        }
        updateSerpPreview('create');
    });
    document.getElementById('postMeta')?.addEventListener('input', () => updateSerpPreview('create'));

    // SERP en vivo y botón regenerar slug en modo Edición
    ['editTitle', 'editSlug', 'editExcerpt'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', () => updateSerpPreview('edit'));
    });
    document.getElementById('btnRegenEditSlug')?.addEventListener('click', () => {
        const titleVal = document.getElementById('editTitle')?.value || '';
        const slugEl = document.getElementById('editSlug');
        if (slugEl && titleVal.trim()) {
            slugEl.value = slugifyAdmin(titleVal);
            updateSerpPreview('edit');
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
            updateSerpPreview('create');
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
            btn.addEventListener('click', async () => {
                const q = target === 'noticia' ? noticiaQuill : editQuill;
                if (!q) return;
                const tableMod = q.getModule('table');
                if (!tableMod) return;
                const action = btn.dataset.tableAction;
                q.focus();
                if (action === 'insert') {
                    const input = await openPromptDialog({
                        title: 'Insertar tabla',
                        message: 'Indica cuántas filas y columnas deseas (ejemplo: 3x3).',
                        defaultValue: '3x3',
                        placeholder: '3x3',
                        confirmText: 'Insertar tabla',
                        confirmIcon: 'fa-table'
                    });
                    if (!input) return;
                    q.focus();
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

const ADMIN_TAB_STORAGE_KEY = 'tuedufin_admin_tab';
const ADMIN_TAB_SECTIONS = {
    metrics: 'adminMetricsSection',
    create: 'dashboardSection',
    edit: 'editSection',
    messages: 'mensajesSection',
    subscribers: 'suscripcionesSection'
};

function switchAdminTab(tabKey = 'metrics') {
    const validKey = ADMIN_TAB_SECTIONS[tabKey] ? tabKey : 'metrics';
    Object.entries(ADMIN_TAB_SECTIONS).forEach(([key, secId]) => {
        document.getElementById(secId)?.classList.toggle('hidden', key !== validKey);
    });
    document.querySelectorAll('#adminTabsBar .admin-tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.adminTab === validKey);
    });
    try {
        sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, validKey);
    } catch (_) {}
}

document.getElementById('adminTabsBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.admin-tab-btn');
    if (!btn) return;
    switchAdminTab(btn.dataset.adminTab);
});

onAuthStateChanged(auth, (user) => {
    if (user) {
        // Usuario logueado
        loginSection.classList.add('hidden');
        document.getElementById('adminTabsBar')?.classList.remove('hidden');
        btnLogout.classList.remove('hidden');

        let initialTab = 'metrics';
        try {
            const savedTab = sessionStorage.getItem(ADMIN_TAB_STORAGE_KEY);
            if (savedTab && ADMIN_TAB_SECTIONS[savedTab]) initialTab = savedTab;
        } catch (_) {}
        switchAdminTab(initialTab);
        
        cargarMensajes();
        cargarSuscriptores();
        if (typeof cargarMetricasDashboard === 'function') cargarMetricasDashboard();
        if (typeof cargarListaArticulos === 'function') cargarListaArticulos();
        if (typeof cargarPlantillas === 'function') cargarPlantillas();
        if (typeof cargarConfigParametros === 'function') cargarConfigParametros();
    } else {
        // No hay usuario
        loginSection.classList.remove('hidden');
        document.getElementById('adminTabsBar')?.classList.add('hidden');
        Object.values(ADMIN_TAB_SECTIONS).forEach((secId) => {
            document.getElementById(secId)?.classList.add('hidden');
        });
        if (typeof resetEditForm === 'function' && document.getElementById('editFormWrapper')) {
            resetEditForm();
        }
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
            document.getElementById('createSerpPreview')?.classList.add('hidden');
            document.querySelector('label[for="postTitle"]').textContent = "Título Interno (Solo ref)";
            document.getElementById('postTitle').required = false;
        } else {
            slugContainer.classList.remove('hidden');
            imageContainer.classList.remove('hidden');
            metaContainer.classList.remove('hidden');
            tagsContainer.classList.remove('hidden');
            richGroup?.classList.remove('hidden');
            document.getElementById('createSerpPreview')?.classList.remove('hidden');
            if (richLabel && richLabels[type]) richLabel.textContent = richLabels[type];
            document.querySelector('label[for="postTitle"]').textContent = "Título Principal";
            document.getElementById('postTitle').required = true;
        }
        updatePublishWordMeter();
        updateSerpPreview('create');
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
        
        // Manejar subida de imagen vía Cloudinary (con compresión automática a WebP)
        const imageFile = document.getElementById('postImage').files[0];
        if (imageFile) {
            try {
                data.imageUrl = await uploadImageToCloudinary(imageFile, (msg) => {
                    publishStatus.textContent = msg;
                });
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
        publishStatus.textContent = "¡Contenido publicado en Firestore! Ejecuta \"npm run deploy\" para actualizar los HTML estáticos y el sitemap. 🎉";
        publishStatus.className = "status-msg status-success";
        
        // Limpiar formulario, borrador y reiniciar state visual
        clearSavedDraft();
        slugManuallyEdited = false;
        contentForm.reset();
        if (noticiaQuill) noticiaQuill.root.innerHTML = '';
        postType.dispatchEvent(new Event('change'));
        cargarMetricasDashboard();
        cargarListaArticulos();
        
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
                    <a href="articulos/${encodeURIComponent(slugifyAdmin(art.slug) || slugifyAdmin(art.title) || art.id)}.html" target="_blank" rel="noopener" class="btn" style="padding:0.4rem 0.7rem; font-size:0.82rem; background:rgba(255,255,255,0.08); text-decoration:none;">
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
            const confirmed = await openConfirmDialog({
                title: '¿Eliminar artículo?',
                message: 'Esta publicación se borrará permanentemente de la base de datos y no se puede deshacer.',
                detail: `${title} (${col})`,
                confirmText: 'Sí, eliminar'
            });
            if (!confirmed) {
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
                await openAlertDialog({ title: 'Error al eliminar', message: 'No se pudo eliminar el artículo. Revisa la consola.', variant: 'error' });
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
    document.getElementById('editSlugGroup')?.classList.toggle('hidden', isTip);
    document.getElementById('editSerpPreview')?.classList.toggle('hidden', isTip);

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
        const editSlugEl = document.getElementById('editSlug');
        if (editSlugEl) editSlugEl.value = data.slug || slugifyAdmin(data.title) || docId;
        document.getElementById('editBadge').value    = data.badge || data.tags || '';
        document.getElementById('editExcerpt').value  = data.metaDesc || data.excerpt || '';

        toggleEditExtraFields(coleccion);
        updateSerpPreview('edit');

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

    if (editTargetCollection !== 'tips') {
        const slugClean = slugifyAdmin(document.getElementById('editSlug')?.value || nuevosDatos.title);
        if (slugClean) nuevosDatos.slug = slugClean;
    }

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
            nuevosDatos.imageUrl = await uploadImageToCloudinary(editImageFile, (msg) => {
                mostrarEditStatus(editSaveStatus, msg, 'status-loading');
            });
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
    const editSlugEl = document.getElementById('editSlug');
    if (editSlugEl) editSlugEl.value = '';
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

// --- 5. CARGAR Y GESTIONAR MENSAJES DE CONTACTO ---
let cachedMessages = [];
let activeMsgFilter = 'all';

function updateUnreadMessagesUI() {
    const total = cachedMessages.length;
    const unread = cachedMessages.filter(m => !m.leido).length;
    const read = total - unread;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    setTxt('msgCountAll', total);
    setTxt('msgCountUnread', unread);
    setTxt('msgCountRead', read);
    setTxt('metricMessagesCount', total);

    const metricUnread = document.getElementById('metricMessagesUnread');
    if (metricUnread) {
        metricUnread.textContent = unread > 0 ? `${unread} sin leer` : 'Todos leídos';
    }

    const badge = document.getElementById('unreadMessagesBadge');
    if (badge) {
        badge.textContent = String(unread);
        badge.classList.toggle('hidden', unread === 0);
    }

    const summary = document.getElementById('mensajesSummaryText');
    if (summary) {
        summary.textContent = unread > 0
            ? `Tienes ${unread} mensaje${unread === 1 ? '' : 's'} sin leer de ${total} recibidos.`
            : `Todos los mensajes están al día (${total} en total).`;
    }
}

function renderMensajes() {
    const container = document.getElementById('mensajesContainer');
    if (!container) return;

    const filtered = cachedMessages.filter(m => {
        if (activeMsgFilter === 'unread') return !m.leido;
        if (activeMsgFilter === 'read') return Boolean(m.leido);
        return true;
    });

    if (!filtered.length) {
        const msg = cachedMessages.length === 0
            ? 'No hay mensajes de contacto aún.'
            : activeMsgFilter === 'unread'
                ? '🎉 No tienes mensajes pendientes sin leer.'
                : 'No hay mensajes en este filtro.';
        container.innerHTML = `<p class="text-muted">${msg}</p>`;
        return;
    }

    let html = '';
    for (const data of filtered) {
        const date = data._ms ? new Date(data._ms).toLocaleString('es-CO') : 'Fecha desconocida';
        const idSafe = escapeHtml(data.id);
        const nombreSafe = escapeHtml(data.nombre || 'Sin nombre');
        const emailSafe = escapeHtml(data.email || '');
        const asuntoSafe = escapeHtml(data.asunto || 'Sin asunto');
        const mensajeSafe = escapeHtml(data.mensaje || '');
        const dateSafe = escapeHtml(date);
        const isRead = Boolean(data.leido);
        const replyHref = `mailto:${encodeURIComponent(data.email || '')}?subject=${encodeURIComponent('Re: ' + (data.asunto || 'Contacto TuEduFin'))}`;

        html += `
            <div class="msg-card ${isRead ? '' : 'is-unread'}">
                <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.5rem; flex-wrap: wrap; gap: 0.5rem;">
                    <div>
                        <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                            <strong style="color: var(--text-main); font-size: 1.05rem;">${nombreSafe}</strong>
                            <span class="seo-pill ${isRead ? 'seo-pill-ok' : 'seo-pill-info'}">${isRead ? '✅ Leído' : '🔵 Sin leer'}</span>
                        </div>
                        <a href="${replyHref}" style="color: var(--accent-color); font-size: 0.88rem; text-decoration: none;">
                            <i class="fa-solid fa-envelope" style="margin-right: 5px;"></i>${emailSafe}
                        </a>
                    </div>
                    <span style="color: var(--text-muted); font-size: 0.8rem;"><i class="fa-regular fa-clock"></i> ${dateSafe}</span>
                </div>
                <h4 style="margin-top: 0.85rem; margin-bottom: 0.45rem; color: var(--text-main); font-weight: 600;">Asunto: ${asuntoSafe}</h4>
                <p style="color: var(--text-muted); white-space: pre-wrap; font-size: 0.94rem; line-height: 1.55;">${mensajeSafe}</p>
                <div class="msg-actions">
                    <button type="button" class="btn btn-sm btn-msg-toggle-read" data-id="${idSafe}" data-read="${isRead ? 'true' : 'false'}" style="background: rgba(59,130,246,0.14); color: #60a5fa; border: 1px solid rgba(59,130,246,0.28);">
                        <i class="fa-solid ${isRead ? 'fa-envelope' : 'fa-check-double'}"></i> ${isRead ? 'Marcar sin leer' : 'Marcar leído'}
                    </button>
                    <a href="${replyHref}" class="btn btn-sm" style="background: rgba(16,185,129,0.14); color: #34d399; border: 1px solid rgba(16,185,129,0.28); text-decoration: none;">
                        <i class="fa-solid fa-reply"></i> Responder
                    </a>
                    <button type="button" class="btn btn-sm btn-msg-delete" data-id="${idSafe}" data-name="${nombreSafe}" style="background: rgba(239,68,68,0.14); color: #f87171; border: 1px solid rgba(239,68,68,0.28); margin-left: auto;">
                        <i class="fa-solid fa-trash-can"></i> Eliminar
                    </button>
                </div>
            </div>
        `;
    }
    container.innerHTML = html;

    container.querySelectorAll('.btn-msg-toggle-read').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.id;
            const nextRead = btn.dataset.read !== 'true';
            btn.disabled = true;
            try {
                await updateDoc(doc(db, 'mensajes_contacto', id), { leido: nextRead });
                const item = cachedMessages.find(m => m.id === id);
                if (item) item.leido = nextRead;
                updateUnreadMessagesUI();
                renderMensajes();
            } catch (err) {
                console.error('Error actualizando estado del mensaje:', err);
                await openAlertDialog({ title: 'Error al actualizar', message: 'No se pudo actualizar el estado del mensaje.', variant: 'error' });
                btn.disabled = false;
            }
        });
    });

    container.querySelectorAll('.btn-msg-delete').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.id;
            const name = btn.dataset.name || 'este remitente';
            const msg = cachedMessages.find(m => m.id === id);
            const detailParts = [name];
            if (msg?.email) detailParts.push(msg.email);
            if (msg?.asunto) detailParts.push(`Asunto: ${msg.asunto}`);
            const confirmed = await openConfirmDialog({
                title: '¿Eliminar mensaje?',
                message: 'El mensaje de contacto se eliminará permanentemente y no podrás recuperarlo.',
                detail: detailParts.join(' · '),
                confirmText: 'Eliminar mensaje'
            });
            if (!confirmed) return;
            btn.disabled = true;
            try {
                await deleteDoc(doc(db, 'mensajes_contacto', id));
                cachedMessages = cachedMessages.filter(m => m.id !== id);
                updateUnreadMessagesUI();
                renderMensajes();
            } catch (err) {
                console.error('Error eliminando mensaje:', err);
                await openAlertDialog({ title: 'Error al eliminar', message: 'No se pudo eliminar el mensaje.', variant: 'error' });
                btn.disabled = false;
            }
        });
    });
}

document.getElementById('msgFilterRow')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.seo-filter-btn');
    if (!btn) return;
    activeMsgFilter = btn.dataset.msgFilter || 'all';
    document.querySelectorAll('#msgFilterRow .seo-filter-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
    });
    renderMensajes();
});

async function cargarMensajes() {
    const container = document.getElementById('mensajesContainer');
    if (!container) return;
    container.innerHTML = '<p class="text-muted"><i class="fa-solid fa-spinner fa-spin"></i> Cargando mensajes...</p>';

    try {
        const snapshot = await getDocs(collection(db, "mensajes_contacto"));
        const getMsgTime = (fecha) => {
            if (!fecha) return 0;
            if (typeof fecha.toDate === 'function') return fecha.toDate().getTime();
            const parsed = Date.parse(fecha);
            return Number.isNaN(parsed) ? 0 : parsed;
        };

        cachedMessages = snapshot.docs
            .map(d => {
                const data = d.data();
                return { id: d.id, ...data, _ms: getMsgTime(data.fecha) };
            })
            .sort((a, b) => b._ms - a._ms);

        updateUnreadMessagesUI();
        renderMensajes();
    } catch (err) {
        console.error("Error cargando mensajes", err);
        container.innerHTML = '<p class="error-msg">Error al cargar los mensajes. Revisa tu conexión a Firebase.</p>';
    }
}

document.getElementById('btnLoadMensajes')?.addEventListener('click', cargarMensajes);

// --- 6. CARGAR, GESTIONAR SUSCRIPTORES Y EXPORTAR CSV ---
let cachedSubscribers = [];

function updateSubscriberMetricsUI() {
    const total = cachedSubscribers.length;
    const active = cachedSubscribers.filter(s => s.active !== false).length;
    const inactive = total - active;
    const activeEl = document.getElementById('metricSubsActive');
    const totalEl = document.getElementById('metricSubsTotal');
    if (activeEl) activeEl.textContent = String(active);
    if (totalEl) totalEl.textContent = `Total: ${total} (${inactive} bajas)`;
}

function renderSuscriptores() {
    const container = document.getElementById('suscriptoresContainer');
    if (!container) return;

    const term = (document.getElementById('subSearchInput')?.value || '').trim().toLowerCase();
    const statusFilter = document.getElementById('subFilterStatus')?.value || 'all';

    const filtrados = cachedSubscribers.filter((s) => {
        const isActive = s.active !== false;
        if (statusFilter === 'active' && !isActive) return false;
        if (statusFilter === 'inactive' && isActive) return false;
        if (term) {
            const hay = `${s.email || ''} ${s.source || ''}`.toLowerCase();
            if (!hay.includes(term)) return false;
        }
        return true;
    });

    const activeTotal = cachedSubscribers.filter(s => s.active !== false).length;
    const countHeader = `<p style="color: var(--accent-color); font-size: 0.98rem; margin-bottom: 0.5rem;">Mostrando <strong>${filtrados.length}</strong> de <strong>${cachedSubscribers.length}</strong> registrados (${activeTotal} activos)</p>`;

    if (!filtrados.length) {
        container.innerHTML = countHeader + '<p class="text-muted">No hay suscriptores que coincidan con el filtro.</p>';
        return;
    }

    let html = '<div style="display: grid; gap: 0.6rem;">';
    for (const data of filtrados) {
        const dateStr = data.subscribedAt && data.subscribedAt.toDate
            ? new Date(data.subscribedAt.toDate()).toLocaleDateString('es-CO')
            : 'N/A';
        const isActive = data.active !== false;
        const idSafe = escapeHtml(data.id);
        const emailSafe = escapeHtml(data.email || '');
        const srcSafe = escapeHtml(data.source || 'Directo');
        const dateSafe = escapeHtml(dateStr);

        html += `
            <div class="sub-card ${isActive ? '' : 'is-inactive'}">
                <div style="flex: 1; min-width: 220px;">
                    <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                        <strong style="color: var(--text-main); word-break: break-all;">${emailSafe}</strong>
                        <span class="seo-pill ${isActive ? 'seo-pill-ok' : 'seo-pill-err'}">${isActive ? '✅ Activo' : '⛔ Baja'}</span>
                    </div>
                    <span style="color: var(--text-muted); font-size: 0.8rem; display: block; margin-top: 3px;">Suscrito: ${dateSafe} · Vía: ${srcSafe}</span>
                </div>
                <div style="display: flex; gap: 0.45rem; align-items: center;">
                    <button type="button" class="btn btn-sm btn-sub-toggle" data-id="${idSafe}" data-active="${isActive ? 'true' : 'false'}" style="background: rgba(59,130,246,0.14); color: #60a5fa; border: 1px solid rgba(59,130,246,0.28);">
                        <i class="fa-solid ${isActive ? 'fa-user-slash' : 'fa-user-check'}"></i> ${isActive ? 'Dar de baja' : 'Reactivar'}
                    </button>
                    <button type="button" class="btn btn-sm btn-sub-delete" data-id="${idSafe}" data-email="${emailSafe}" style="background: rgba(239,68,68,0.14); color: #f87171; border: 1px solid rgba(239,68,68,0.28);" title="Eliminar suscriptor">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </div>
        `;
    }
    html += '</div>';
    container.innerHTML = countHeader + html;

    container.querySelectorAll('.btn-sub-toggle').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.id;
            const nextActive = btn.dataset.active !== 'true';
            btn.disabled = true;
            try {
                await updateDoc(doc(db, 'suscriptores', id), { active: nextActive });
                const sub = cachedSubscribers.find(s => s.id === id);
                if (sub) sub.active = nextActive;
                updateSubscriberMetricsUI();
                renderSuscriptores();
            } catch (err) {
                console.error('Error actualizando suscriptor:', err);
                await openAlertDialog({ title: 'Error al actualizar', message: 'No se pudo actualizar el estado del suscriptor.', variant: 'error' });
                btn.disabled = false;
            }
        });
    });

    container.querySelectorAll('.btn-sub-delete').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.id;
            const email = btn.dataset.email || id;
            const confirmed = await openConfirmDialog({
                title: '¿Eliminar suscriptor?',
                message: 'Este correo será eliminado permanentemente de la lista del boletín.',
                detail: email,
                confirmText: 'Eliminar suscriptor'
            });
            if (!confirmed) return;
            btn.disabled = true;
            try {
                await deleteDoc(doc(db, 'suscriptores', id));
                cachedSubscribers = cachedSubscribers.filter(s => s.id !== id);
                updateSubscriberMetricsUI();
                renderSuscriptores();
            } catch (err) {
                console.error('Error eliminando suscriptor:', err);
                await openAlertDialog({ title: 'Error al eliminar', message: 'No se pudo eliminar el suscriptor.', variant: 'error' });
                btn.disabled = false;
            }
        });
    });
}

document.getElementById('subSearchInput')?.addEventListener('input', renderSuscriptores);
document.getElementById('subFilterStatus')?.addEventListener('change', renderSuscriptores);

async function cargarSuscriptores() {
    const container = document.getElementById('suscriptoresContainer');
    if (!container) return;
    container.innerHTML = '<p class="text-muted"><i class="fa-solid fa-spinner fa-spin"></i> Cargando suscriptores...</p>';

    try {
        const q = query(collection(db, "suscriptores"), orderBy("subscribedAt", "desc"));
        const snapshot = await getDocs(q);
        cachedSubscribers = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        updateSubscriberMetricsUI();
        renderSuscriptores();
    } catch (err) {
        console.error("Error cargando suscriptores", err);
        container.innerHTML = '<p class="error-msg">Error al cargar suscriptores. Revisa si se necesita habilitar el índice compuesto en Firebase.</p>';
    }
}

document.getElementById('btnLoadSuscriptores')?.addEventListener('click', cargarSuscriptores);

document.getElementById('btnExportCsv')?.addEventListener('click', () => {
    if (!cachedSubscribers.length) {
        openAlertDialog({ title: 'Sin datos para exportar', message: 'No hay suscriptores cargados para exportar.', variant: 'warning' });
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

// --- DASHBOARD DE MÉTRICAS Y AUDITOR DE SALUD SEO ---
const SEO_COL_LABELS = {
    noticias: 'Noticia',
    resumenes: 'Resumen',
    guias: 'Guía',
    comparativas: 'Comparativa',
    glosario: 'Glosario'
};

let cachedSeoAuditItems = [];
let activeSeoFilter = 'issues';

function evaluarSaludSeoArticulo(col, id, art) {
    const rule = MIN_WORDS_BY_TYPE[col] || { min: 400 };
    const words = getDocWordCount(col, art);
    const img = String(art.imageUrl || '');
    const meta = String(art.metaDesc || art.excerpt || '').trim();
    const hasExplicitSlug = Boolean(String(art.slug || '').trim());
    const mainHtml = col === 'guias'
        ? (art.pasos || '')
        : col === 'glosario'
            ? (art.definicion || '')
            : col === 'comparativas'
                ? (art.veredicto || '')
                : (art.contenido || '');

    const issues = [];
    const flags = { short: false, image: false, meta: false, headings: false, slug: false };

    if (words < rule.min) {
        flags.short = true;
        issues.push({ cls: 'seo-pill-err', text: `📏 ${words}/${rule.min} pal.` });
    }
    if (!img.includes('res.cloudinary.com')) {
        flags.image = true;
        const label = img.includes('firebasestorage.googleapis.com')
            ? '⚠️ Storage 402'
            : '🖼️ Sin Cloudinary';
        issues.push({ cls: 'seo-pill-warn', text: label });
    }
    if (meta.length < 100 || meta.length > 160) {
        flags.meta = true;
        issues.push({ cls: 'seo-pill-warn', text: `📝 Meta ${meta.length} car.` });
    }
    // Comparativas y Glosario ya generan subtítulos H2 automáticamente en la plantilla
    if ((col === 'noticias' || col === 'resumenes' || col === 'guias') && !/<h[23]\b/i.test(mainHtml)) {
        flags.headings = true;
        issues.push({ cls: 'seo-pill-info', text: '📑 Sin H2/H3' });
    }
    if (!hasExplicitSlug) {
        flags.slug = true;
        issues.push({ cls: 'seo-pill-info', text: '🔗 Sin slug fijo' });
    }

    return {
        id,
        collection: col,
        title: art.title || '(Sin título)',
        words,
        minWords: rule.min,
        issues,
        flags,
        isReady: issues.length === 0
    };
}

function renderSeoAuditList() {
    const listEl = document.getElementById('seoAuditList');
    if (!listEl) return;

    const filtered = cachedSeoAuditItems.filter((item) => {
        if (activeSeoFilter === 'ok') return item.isReady;
        if (activeSeoFilter === 'issues') return !item.isReady;
        return Boolean(item.flags[activeSeoFilter]);
    });

    if (!filtered.length) {
        const emptyMsg = activeSeoFilter === 'ok'
            ? 'Aún no hay artículos 100% libres de alertas SEO.'
            : '🎉 ¡Excelente! No hay artículos con este problema.';
        listEl.innerHTML = `<p class="text-muted" style="font-size: 0.85rem; padding: 0.5rem 0;">${emptyMsg}</p>`;
        return;
    }

    let html = '';
    for (const item of filtered) {
        const colLabel = SEO_COL_LABELS[item.collection] || item.collection;
        const pillsHtml = item.isReady
            ? '<span class="seo-pill seo-pill-ok">✅ Listo para AdSense</span>'
            : item.issues.map(iss => `<span class="seo-pill ${iss.cls}">${escapeHtml(iss.text)}</span>`).join('');

        html += `
            <div class="seo-audit-item">
                <div style="flex: 1; min-width: 220px;">
                    <div style="font-weight: 600; color: var(--text-main); font-size: 0.9rem;">
                        <span class="seo-pill seo-pill-info" style="margin-right: 0.4rem;">${escapeHtml(colLabel)}</span>
                        ${escapeHtml(item.title)}
                    </div>
                    <div style="display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.45rem;">
                        ${pillsHtml}
                    </div>
                </div>
                <button type="button" class="btn btn-primary btn-sm btn-seo-fix" data-col="${escapeHtml(item.collection)}" data-id="${escapeHtml(item.id)}" style="white-space: nowrap;">
                    <i class="fa-solid fa-pen"></i> Editar
                </button>
            </div>
        `;
    }
    listEl.innerHTML = html;

    listEl.querySelectorAll('.btn-seo-fix').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const col = btn.dataset.col;
            const id = btn.dataset.id;
            if (editCollectionEl && editCollectionEl.value !== col) {
                editCollectionEl.value = col;
                cargarListaArticulos();
            }
            const docInput = document.getElementById('editDocId');
            if (docInput) docInput.value = id;
            switchAdminTab('edit');
            await cargarDocumentoParaEditar(col, id);
        });
    });
}

function renderSeoAuditSummary() {
    const total = cachedSeoAuditItems.length;
    const readyCount = cachedSeoAuditItems.filter(i => i.isReady).length;
    const issuesCount = total - readyCount;
    const shortCount = cachedSeoAuditItems.filter(i => i.flags.short).length;
    const imageCount = cachedSeoAuditItems.filter(i => i.flags.image).length;
    const metaCount = cachedSeoAuditItems.filter(i => i.flags.meta).length;
    const headingsCount = cachedSeoAuditItems.filter(i => i.flags.headings).length;
    const slugCount = cachedSeoAuditItems.filter(i => i.flags.slug).length;
    const pct = total > 0 ? Math.round((readyCount / total) * 100) : 0;

    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
    setText('seoCountIssues', issuesCount);
    setText('seoCountShort', shortCount);
    setText('seoCountImage', imageCount);
    setText('seoCountMeta', metaCount);
    setText('seoCountHeadings', headingsCount);
    setText('seoCountSlug', slugCount);
    setText('seoCountOk', readyCount);

    const summaryEl = document.getElementById('seoAuditSummary');
    if (summaryEl) {
        summaryEl.textContent = `${readyCount} de ${total} artículos cumplen todos los criterios SEO/AdSense (${shortCount} cortos, ${imageCount} sin Cloudinary).`;
    }
    const badgeEl = document.getElementById('seoHealthScoreBadge');
    if (badgeEl) {
        badgeEl.textContent = `${pct}% Salud SEO`;
        badgeEl.className = `seo-pill ${pct >= 80 ? 'seo-pill-ok' : pct >= 50 ? 'seo-pill-warn' : 'seo-pill-err'}`;
    }
    const barEl = document.getElementById('seoHealthBar');
    if (barEl) barEl.style.width = `${pct}%`;

    renderSeoAuditList();
}

document.getElementById('seoAuditFilters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.seo-filter-btn');
    if (!btn) return;
    activeSeoFilter = btn.dataset.seoFilter || 'issues';
    document.querySelectorAll('#seoAuditFilters .seo-filter-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
    });
    renderSeoAuditList();
});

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
        const auditItems = [];
        artSnaps.forEach((snap, i) => {
            const col = articleCols[i];
            counts[col] = snap.size;
            totalArt += snap.size;
            snap.forEach(d => {
                const artData = d.data();
                const img = artData.imageUrl || '';
                if (img.includes('res.cloudinary.com')) cloudCount++;
                else if (img.includes('firebasestorage.googleapis.com')) storageCount++;
                auditItems.push(evaluarSaludSeoArticulo(col, d.id, artData));
            });
        });

        // Ordenar primero los que tienen más alertas (priorizando contenido corto)
        auditItems.sort((a, b) => {
            if (b.flags.short !== a.flags.short) return Number(b.flags.short) - Number(a.flags.short);
            return b.issues.length - a.issues.length;
        });
        cachedSeoAuditItems = auditItems;
        renderSeoAuditSummary();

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
        let unreadMsgs = 0;
        msgSnap.forEach(d => { if (!d.data().leido) unreadMsgs++; });
        document.getElementById('metricMessagesCount').textContent = msgSnap.size;
        const metricUnreadEl = document.getElementById('metricMessagesUnread');
        if (metricUnreadEl) {
            metricUnreadEl.textContent = unreadMsgs > 0 ? `${unreadMsgs} sin leer` : 'Todos leídos';
        }
        const tabBadge = document.getElementById('unreadMessagesBadge');
        if (tabBadge) {
            tabBadge.textContent = String(unreadMsgs);
            tabBadge.classList.toggle('hidden', unreadMsgs === 0);
        }
    } catch (err) {
        console.error('Error cargando métricas del dashboard:', err);
    }
}

document.getElementById('btnRefreshMetrics')?.addEventListener('click', cargarMetricasDashboard);

// --- BACKUP JSON COMPLETO DE FIRESTORE ---
function serializeFirestoreValue(val) {
    if (val === null || val === undefined) return val;
    if (typeof val.toDate === 'function') return val.toDate().toISOString();
    if (Array.isArray(val)) return val.map(serializeFirestoreValue);
    if (typeof val === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            out[k] = serializeFirestoreValue(v);
        }
        return out;
    }
    return val;
}

document.getElementById('btnBackupJson')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnBackupJson');
    if (!btn) return;
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Exportando...';

    const allCols = [
        'noticias', 'resumenes', 'guias', 'comparativas', 'glosario',
        'tips', 'suscriptores', 'mensajes_contacto', 'plantillas_boletin', 'config'
    ];

    try {
        const snaps = await Promise.all(allCols.map(c => getDocs(collection(db, c))));
        const collections = {};
        const counts = {};
        let totalDocs = 0;

        snaps.forEach((snap, idx) => {
            const colName = allCols[idx];
            collections[colName] = snap.docs.map(d => ({
                id: d.id,
                ...serializeFirestoreValue(d.data())
            }));
            counts[colName] = snap.size;
            totalDocs += snap.size;
        });

        const payload = {
            project: 'TuEduFin',
            projectId: 'edufin-app-2026lt',
            exportedAt: new Date().toISOString(),
            totalDocuments: totalDocs,
            counts,
            collections
        };

        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup_tuedufin_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    } catch (err) {
        console.error('Error generando backup JSON:', err);
        await openAlertDialog({ title: 'Error de respaldo', message: 'No se pudo generar el backup JSON. Revisa la consola.', variant: 'error' });
    } finally {
        btn.disabled = false;
        btn.innerHTML = origHtml;
    }
});

// --- PARÁMETROS TRIBUTARIOS GLOBALES (UVT / DIAN / CDT) ---
async function cargarConfigParametros() {
    const uvtEl = document.getElementById('cfgUvt');
    if (!uvtEl) return;
    const statusEl = document.getElementById('cfgSaveStatus');

    try {
        const snap = await getDoc(doc(db, 'config', 'parametros_colombia'));
        if (!snap.exists()) {
            if (statusEl) statusEl.textContent = 'Usando valores por defecto (aún sin guardar en Firestore).';
            return;
        }
        const d = snap.data();
        const setNum = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined) el.value = val; };
        setNum('cfgAnio', d.anio);
        setNum('cfgUvt', d.uvt);
        setNum('cfgGmfUvt', d.gmfExemptUvt);
        setNum('cfgRentaIngresosUvt', d.rentaIngresosUvt);
        setNum('cfgRentaPatrimonioUvt', d.rentaPatrimonioUvt);
        setNum('cfgCdtRetencion', d.cdtWithholdingPct);

        if (statusEl && d.updatedAt?.toDate) {
            statusEl.textContent = `Última actualización: ${d.updatedAt.toDate().toLocaleString('es-CO')}`;
        }
    } catch (err) {
        console.warn('No se pudieron cargar parámetros globales:', err);
    }
}

document.getElementById('btnSaveConfig')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnSaveConfig');
    const statusEl = document.getElementById('cfgSaveStatus');
    const numVal = (id, fallback) => {
        const v = Number(document.getElementById(id)?.value);
        return Number.isFinite(v) && v >= 0 ? v : fallback;
    };

    const payload = {
        anio: Math.round(numVal('cfgAnio', 2026)),
        uvt: Math.round(numVal('cfgUvt', 52374)),
        gmfExemptUvt: Math.round(numVal('cfgGmfUvt', 350)),
        rentaIngresosUvt: Math.round(numVal('cfgRentaIngresosUvt', 1400)),
        rentaPatrimonioUvt: Math.round(numVal('cfgRentaPatrimonioUvt', 4500)),
        cdtWithholdingPct: numVal('cfgCdtRetencion', 4),
        updatedAt: serverTimestamp()
    };

    if (payload.uvt < 1000) {
        await openAlertDialog({ title: 'Valor UVT inválido', message: 'Ingresa un valor de UVT válido en pesos colombianos.', variant: 'warning' });
        return;
    }

    btn.disabled = true;
    if (statusEl) statusEl.textContent = 'Guardando en Firestore...';
    try {
        await setDoc(doc(db, 'config', 'parametros_colombia'), payload, { merge: true });
        if (statusEl) statusEl.textContent = '✅ Parámetros guardados. Las calculadoras los reflejarán al instante.';
    } catch (err) {
        console.error('Error guardando parámetros:', err);
        if (statusEl) statusEl.textContent = '❌ Error al guardar (verifica que las reglas de Firestore estén desplegadas).';
    } finally {
        btn.disabled = false;
    }
});

// --- 7. ENVÍO MASIVO A SUSCRIPTORES ---
const btnEnviarMasivo = document.getElementById('btnEnviarMasivo');

if (btnEnviarMasivo) {
    btnEnviarMasivo.addEventListener('click', async () => {
        const masivoAsunto = document.getElementById('masivoAsunto').value.trim();
        const masivoContenido = document.getElementById('masivoContenido').value.trim();

        if (!masivoAsunto || !masivoContenido) {
            await openAlertDialog({ title: 'Campos incompletos', message: 'Por favor, completa el asunto y el contenido antes de enviar.', variant: 'warning' });
            return;
        }

        const confirmacion = await openConfirmDialog({
            title: '¿Enviar boletín masivo?',
            message: 'Se enviará este correo a todos los suscriptores activos registrados.',
            detail: `Asunto: ${masivoAsunto}`,
            confirmText: 'Sí, enviar ahora',
            confirmIcon: 'fa-paper-plane',
            variant: 'primary'
        });
        if (!confirmacion) return;

        btnEnviarMasivo.disabled = true;
        btnEnviarMasivo.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando envíos...';

        try {
            // 1. Llamamos a todos los suscriptores activos
            const snapshot = await getDocs(query(collection(db, "suscriptores"), where("active", "==", true)));
            
            if (snapshot.empty) {
                await openAlertDialog({ title: 'Lista vacía', message: 'No hay suscriptores activos en la lista.', variant: 'warning' });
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
            await openAlertDialog({
                title: 'Boletín enviado',
                message: `Noticia enviada y encolada correctamente para ${enviados} ${enviados === 1 ? 'suscriptor' : 'suscriptores'}.`,
                variant: 'success',
                buttonText: 'Aceptar'
            });
            
            // Limpiar formulario
            document.getElementById('masivoAsunto').value = '';
            document.getElementById('masivoContenido').value = '';

        } catch (error) {
            console.error("Error enviando correos masivos: ", error);
            await openAlertDialog({ title: 'Error al enviar', message: 'Error al intentar enviar el correo. Revisa la consola.', variant: 'error' });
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
        updateTemplateActionButtons();
        
    } catch (err) {
        console.error("Error cargando plantillas:", err);
    }
}

function updateTemplateActionButtons() {
    const selectedId = document.getElementById('templateSelector')?.value || '';
    document.getElementById('btnActualizarPlantilla')?.classList.toggle('hidden', !selectedId);
    document.getElementById('btnEliminarPlantilla')?.classList.toggle('hidden', !selectedId);
}

// Escuchar cambios en el selector
document.getElementById('templateSelector')?.addEventListener('change', (e) => {
    const selectedId = e.target.value;
    const masivoAsunto = document.getElementById('masivoAsunto');
    const masivoContenido = document.getElementById('masivoContenido');
    updateTemplateActionButtons();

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

// Actualizar plantilla existente
document.getElementById('btnActualizarPlantilla')?.addEventListener('click', async () => {
    const selector = document.getElementById('templateSelector');
    const selectedId = selector?.value;
    if (!selectedId) return;

    const masivoAsunto = document.getElementById('masivoAsunto').value.trim();
    const masivoContenido = document.getElementById('masivoContenido').value.trim();
    if (!masivoAsunto || !masivoContenido) {
        await openAlertDialog({ title: 'Campos incompletos', message: 'Completa el Asunto y el Contenido para actualizar la plantilla.', variant: 'warning' });
        return;
    }

    const btn = document.getElementById('btnActualizarPlantilla');
    btn.disabled = true;
    try {
        await updateDoc(doc(db, 'plantillas_boletin', selectedId), {
            asunto_predeterminado: masivoAsunto,
            codigo_html: masivoContenido,
            actualizado_en: serverTimestamp()
        });
        await cargarPlantillas();
        if (selector) selector.value = selectedId;
        updateTemplateActionButtons();
        await openAlertDialog({ title: 'Plantilla actualizada', message: 'Los cambios de la plantilla se guardaron correctamente.', variant: 'success', buttonText: 'Aceptar' });
    } catch (err) {
        console.error('Error actualizando plantilla:', err);
        await openAlertDialog({ title: 'Error al actualizar', message: 'No se pudo actualizar la plantilla.', variant: 'error' });
    } finally {
        btn.disabled = false;
    }
});

// Eliminar plantilla seleccionada
document.getElementById('btnEliminarPlantilla')?.addEventListener('click', async () => {
    const selector = document.getElementById('templateSelector');
    const selectedId = selector?.value;
    if (!selectedId) return;

    const plantilla = plantillasDisponibles.find(p => p.id === selectedId);
    const nombre = plantilla?.nombre || 'esta plantilla';
    const confirmed = await openConfirmDialog({
        title: '¿Eliminar plantilla?',
        message: 'Esta plantilla guardada se eliminará permanentemente.',
        detail: nombre,
        confirmText: 'Eliminar plantilla'
    });
    if (!confirmed) return;

    const btn = document.getElementById('btnEliminarPlantilla');
    btn.disabled = true;
    try {
        await deleteDoc(doc(db, 'plantillas_boletin', selectedId));
        document.getElementById('masivoAsunto').value = '';
        document.getElementById('masivoContenido').value = '';
        await cargarPlantillas();
        updateTemplateActionButtons();
    } catch (err) {
        console.error('Error eliminando plantilla:', err);
        await openAlertDialog({ title: 'Error al eliminar', message: 'No se pudo eliminar la plantilla.', variant: 'error' });
    } finally {
        btn.disabled = false;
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
        openAlertDialog({ title: 'Campos incompletos', message: 'Por favor, llena el Asunto y el Contenido antes de guardarlo como plantilla.', variant: 'warning' });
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
            await openAlertDialog({ title: 'Nombre requerido', message: 'Debes ingresar un nombre para la plantilla.', variant: 'warning' });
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
            
            await openAlertDialog({ title: 'Plantilla guardada', message: 'La plantilla se guardó exitosamente y ya está disponible en tu lista.', variant: 'success', buttonText: 'Aceptar' });
            cargarPlantillas(); // Recargar el dropdown
            
        } catch (err) {
            console.error("Error al guardar la plantilla:", err);
            await openAlertDialog({ title: 'Error al guardar', message: 'Ocurrió un error al guardar la plantilla.', variant: 'error' });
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
            openAlertDialog({ title: 'Contenido vacío', message: 'El contenido está vacío. Escribe algo para previsualizar.', variant: 'warning' });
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
