import { db, CLOUDINARY_CONFIG } from './firebase-config.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-auth.js";
import { collection, addDoc, getDoc, doc, updateDoc, serverTimestamp, getDocs, query, orderBy, where } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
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
        noticiaQuill.on('text-change', function() {
            document.getElementById('noticiaCuerpo').value = noticiaQuill.root.innerHTML;
        });
    }

    if(document.getElementById('editContenidoEditor')) {
        editQuill = new Quill('#editContenidoEditor', quillOptions);
        editQuill.on('text-change', function() {
            document.getElementById('editContenido').value = editQuill.root.innerHTML;
        });
    }
});

onAuthStateChanged(auth, (user) => {
    if (user) {
        // Usuario logueado
        loginSection.classList.add('hidden');
        dashboardSection.classList.remove('hidden');
        document.getElementById('editSection')?.classList.remove('hidden');
        document.getElementById('mensajesSection')?.classList.remove('hidden');
        document.getElementById('suscripcionesSection')?.classList.remove('hidden');
        btnLogout.classList.remove('hidden');
        
        cargarMensajes();
        cargarSuscriptores();
        if (typeof cargarPlantillas === 'function') cargarPlantillas();
    } else {
        // No hay usuario
        loginSection.classList.remove('hidden');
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

let editTargetDocRef = null; // Referencia al documento que se está editando
let editTargetCollection = null; // Colección del documento en edición

// Buscar documento por ID de Firestore
btnBuscarDoc.addEventListener('click', async () => {
    const coleccion = document.getElementById('editCollection').value;
    const docId     = document.getElementById('editDocId').value.trim();

    if (!docId) {
        mostrarEditStatus(editSearchStatus, '⚠️ Ingresa un ID de documento válido.', 'error-msg');
        return;
    }

    btnBuscarDoc.disabled = true;
    btnBuscarDoc.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    editFormWrapper.classList.add('hidden');
    mostrarEditStatus(editSearchStatus, 'Buscando en Firestore...', 'status-loading');

    try {
        const docRef  = doc(db, coleccion, docId);
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists()) {
            mostrarEditStatus(editSearchStatus, '❌ No se encontró ningún documento con ese ID.', 'error-msg');
            return;
        }

        // Rellenar formulario con datos actuales
        const data = docSnap.data();
        document.getElementById('editTitle').value    = data.title || '';
        document.getElementById('editExcerpt').value  = data.metaDesc || data.excerpt || '';
        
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
        mostrarEditStatus(editSearchStatus, '✅ Documento encontrado. Edita los campos y guarda.', 'status-success');

    } catch (err) {
        console.error('Error buscando documento:', err);
        mostrarEditStatus(editSearchStatus, 'Error al buscar en Firestore. Verifica el ID.', 'error-msg');
    } finally {
        btnBuscarDoc.disabled = false;
        btnBuscarDoc.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Buscar';
    }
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
    const nuevosDatos = {
        title:     document.getElementById('editTitle').value,
        metaDesc:  document.getElementById('editExcerpt').value,
        excerpt:   document.getElementById('editExcerpt').value,
        updatedAt: serverTimestamp()  // ⭐ Fecha de hoy → Google premia el contenido actualizado
    };

    // Guardar en el campo correcto según el tipo de colección
    if (editTargetCollection === 'guias') {
        nuevosDatos.pasos = contenidoEditado;
    } else if (editTargetCollection === 'glosario') {
        nuevosDatos.definicion = contenidoEditado;
    } else if (editTargetCollection === 'comparativas') {
        nuevosDatos.veredicto = contenidoEditado;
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
        setTimeout(() => resetEditForm(), 5000);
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

// --- 6. CARGAR SUSCRIPTORES ---
async function cargarSuscriptores() {
    const container = document.getElementById('suscriptoresContainer');
    if(!container) return;
    container.innerHTML = '<p class="text-muted"><i class="fa-solid fa-spinner fa-spin"></i> Cargando suscriptores...</p>';
    
    try {
        const q = query(collection(db, "suscriptores"), orderBy("subscribedAt", "desc"));
        const snapshot = await getDocs(q);
        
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
