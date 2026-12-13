import { db, CLOUDINARY_CONFIG } from './firebase-config.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import { collection, addDoc, getDoc, doc, updateDoc, deleteDoc, serverTimestamp, getDocs, query, orderBy, where } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
const auth = getAuth();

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
const publishStatus = document.getElementById('publishStatus');

// Elementos Base
const baseFields = document.getElementById('baseFields');
const specificFields = document.getElementById('specificFields');
const slugContainer = document.getElementById('slugContainer');
const imageContainer = document.getElementById('imageContainer');
const metaContainer = document.getElementById('metaContainer');
const tagsContainer = document.getElementById('tagsContainer');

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
                [{ 'align': [] }],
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
        });
    }

    if(document.getElementById('editContenidoEditor')) {
        editQuill = new Quill('#editContenidoEditor', quillOptions);
        attachCloudinaryImageHandler(editQuill);
        editQuill.on('text-change', function() {
            document.getElementById('editContenido').value = editQuill.root.innerHTML;
        });
    }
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
    btnPublish.classList.add('hidden');
    
    Object.values(typeFieldWrappers).forEach(el => {
        if(el) el.classList.add('hidden');
    });

    if (type) {
        // Mostrar Base y Specifics
        baseFields.classList.remove('hidden');
        specificFields.classList.remove('hidden');
        btnPublish.classList.remove('hidden');

        if(typeFieldWrappers[type]) {
            typeFieldWrappers[type].classList.remove('hidden');
        }

        // Tips no usa slug, imagen, meta, tags
        if (type === 'tips') {
            slugContainer.classList.add('hidden');
            imageContainer.classList.add('hidden');
            metaContainer.classList.add('hidden');
            tagsContainer.classList.add('hidden');
            document.querySelector('label[for="postTitle"]').textContent = "Título Interno (Solo ref)";
            document.getElementById('postTitle').required = false;
        } else {
            slugContainer.classList.remove('hidden');
            imageContainer.classList.remove('hidden');
            metaContainer.classList.remove('hidden');
            tagsContainer.classList.remove('hidden');
            document.querySelector('label[for="postTitle"]').textContent = "Título Principal";
            document.getElementById('postTitle').required = true;
        }
    }
});

// Manejar la publicación del contenido
contentForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if(!postType.value) return;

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

    // Recoger específicos
    if (type === 'noticias') {
        data.fuenteUrl = document.getElementById('noticiaFuente').value || '';
        // Ensure Quill content is saved
        if (noticiaQuill) {
             document.getElementById('noticiaCuerpo').value = noticiaQuill.root.innerHTML;
        }
        data.contenido = document.getElementById('noticiaCuerpo').value || '';
        data.excerpt = data.metaDesc;
    } else if (type === 'resumenes') {
        data.conceptoClave = document.getElementById('resumenConcepto').value || '';
        data.contenido = document.getElementById('resumenContenido').value || '';
        data.bibliografia = document.getElementById('resumenBiblio').value || '';
        data.excerpt = data.conceptoClave;
    } else if (type === 'guias') {
        data.nivel = document.getElementById('guiaNivel').value || '';
        data.tiempo = document.getElementById('guiaTiempo').value || '';
        data.pasos = document.getElementById('guiaPasos').value || '';
        data.herramienta = document.getElementById('guiaHerramienta').value || '';
        data.excerpt = data.metaDesc;
    } else if (type === 'comparativas') {
        data.entidadA = document.getElementById('compEntidadA').value || '';
        data.entidadB = document.getElementById('compEntidadB').value || '';
        data.ventajasA = document.getElementById('compVentajasA').value || '';
        data.ventajasB = document.getElementById('compVentajasB').value || '';
        data.veredicto = document.getElementById('compVeredicto').value || '';
        data.excerpt = data.metaDesc;
    } else if (type === 'glosario') {
        data.termino = document.getElementById('glosTermino').value || '';
        data.definicion = document.getElementById('glosDefinicion').value || '';
        data.ejemplo = document.getElementById('glosEjemplo').value || '';
        data.excerpt = data.definicion;
    } else if (type === 'tips') {
        data.idea = document.getElementById('tipIdea').value || '';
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
        
        // Limpiar formulario y reiniciar state visual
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
    document.getElementById('editResumenExtra')?.classList.add('hidden');
    document.getElementById('editGuiaExtra')?.classList.add('hidden');
    document.getElementById('editCompExtra')?.classList.add('hidden');
    document.getElementById('editGlosExtra')?.classList.add('hidden');

    const labelEl = document.getElementById('editContenidoLabel');
    if (coleccion === 'resumenes') {
        document.getElementById('editResumenExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Desarrollo del Resumen';
    } else if (coleccion === 'guias') {
        document.getElementById('editGuiaExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Pasos a Seguir';
    } else if (coleccion === 'comparativas') {
        document.getElementById('editCompExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Veredicto Final';
    } else if (coleccion === 'glosario') {
        document.getElementById('editGlosExtra')?.classList.remove('hidden');
        if (labelEl) labelEl.textContent = 'Definición';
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

        if (coleccion === 'resumenes') {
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
        } else if (coleccion === 'glosario') {
            document.getElementById('editGlosTermino').value = data.termino || '';
            document.getElementById('editGlosEjemplo').value = data.ejemplo || '';
        }

        const contentStr =
            coleccion === 'guias' ? (data.pasos || '') :
            coleccion === 'glosario' ? (data.definicion || '') :
            coleccion === 'comparativas' ? (data.veredicto || '') :
            (data.contenido || '');
        document.getElementById('editContenido').value = contentStr;
        if (editQuill) {
            editQuill.root.innerHTML = contentStr;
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
    if (editTargetCollection === 'resumenes') {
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
    } else if (editTargetCollection === 'glosario') {
        nuevosDatos.definicion = contenidoEditado;
        nuevosDatos.termino = document.getElementById('editGlosTermino').value;
        nuevosDatos.ejemplo = document.getElementById('editGlosEjemplo').value;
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
        mostrarEditStatus(editSaveStatus, '✅ ¡Contenido actualizado con éxito! Google indexará la nueva versión pronto.', 'status-success');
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
        const q = query(collection(db, "mensajes_contacto"), orderBy("fecha", "desc"));
        const snapshot = await getDocs(q);
        
        if(snapshot.empty) {
            container.innerHTML = '<p class="text-muted">No hay mensajes de contacto aún.</p>';
            return;
        }
        
        let html = '';
        snapshot.forEach(docSnap => {
            const data = docSnap.data();
            const date = data.fecha ? new Date(data.fecha).toLocaleString() : 'Fecha desconocida';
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
