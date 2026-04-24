import { db } from './firebase-config.js';
import { doc, getDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', async () => {
    // Extraer el ID desde la URL, ej: ?id=XYZ123
    const params = new URLSearchParams(window.location.search);
    const idToUnsib = params.get('id');
    
    // Referencias del DOM
    const loader = document.getElementById('baja-loader');
    const icon = document.getElementById('baja-icon');
    const title = document.getElementById('baja-title');
    const content = document.getElementById('baja-content');

    if (!idToUnsib) {
        loader.classList.add('hidden');
        icon.classList.remove('hidden');
        icon.className = 'fa-solid fa-triangle-exclamation baja-icon text-warn';
        title.innerText = 'Enlace inválido';
        content.innerText = 'Por favor, asegúrate de haber clicado el enlace completo desde tu correo electrónico.';
        return;
    }

    try {
        const docRef = doc(db, "suscriptores", idToUnsib);
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists()) {
            loader.classList.add('hidden');
            icon.classList.remove('hidden');
            icon.className = 'fa-solid fa-circle-xmark baja-icon text-error';
            title.innerText = 'Suscriptor no encontrado';
            content.innerText = `No encontramos ninguna suscripción activa con ese identificador. Es posible que ya hayas sido dado de baja.`;
            return;
        }

        const emailToUnsib = docSnap.data().email || 'tu correo';

        await updateDoc(docRef, { active: false });

        // Mostrar éxito
        loader.classList.add('hidden');
        icon.classList.remove('hidden');
        icon.className = 'fa-solid fa-envelope-circle-check baja-icon text-success';
        title.innerText = 'Lamentamos verte partir 🥺';
        content.innerHTML = `Tu suscripción con el correo <strong>${emailToUnsib}</strong> ha sido cancelada.<br><br>Ya no recibirás correos de nosotros ni estarás en las listas de envío masivo.`;
        
    } catch(err) {
        console.error('Error procesando baja', err);
        loader.classList.add('hidden');
        icon.classList.remove('hidden');
        icon.className = 'fa-solid fa-bomb baja-icon text-error';
        title.innerText = 'Ups, ocurrió un error';
        content.innerText = 'Ocurrió un error en el servidor al intentar retirarte de la lista. Por favor inténtalo más tarde.';
    }
});
