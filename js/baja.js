import { db } from './firebase-config.js';
import { doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', async () => {
    // Extraer el ID desde la URL, ej: ?id=XYZ123
    const params = new URLSearchParams(window.location.search);
    const idToUnsib = params.get('id')?.trim();

    // Referencias del DOM
    const loader = document.getElementById('baja-loader');
    const icon = document.getElementById('baja-icon');
    const title = document.getElementById('baja-title');
    const content = document.getElementById('baja-content');

    if (!idToUnsib) {
        loader.classList.add('hidden');
        icon.classList.remove('hidden');
        icon.className = 'fa-solid fa-triangle-exclamation baja-icon text-warn';
        title.textContent = 'Enlace inválido';
        content.textContent = 'Por favor, asegúrate de haber clicado el enlace completo desde tu correo electrónico.';
        return;
    }

    try {
        const docRef = doc(db, "suscriptores", idToUnsib);
        // Actualización directa sin lectura previa para no exponer PII públicamente
        await updateDoc(docRef, { active: false });

        // Mostrar éxito
        loader.classList.add('hidden');
        icon.classList.remove('hidden');
        icon.className = 'fa-solid fa-envelope-circle-check baja-icon text-success';
        title.textContent = 'Lamentamos verte partir 🥺';
        content.textContent = 'Tu suscripción ha sido cancelada correctamente. Ya no recibirás correos de nosotros ni estarás en las listas de envío masivo.';

    } catch (err) {
        console.error('Error procesando baja', err);
        loader.classList.add('hidden');
        icon.classList.remove('hidden');

        if (err.code === 'not-found') {
            icon.className = 'fa-solid fa-circle-xmark baja-icon text-error';
            title.textContent = 'Suscriptor no encontrado';
            content.textContent = 'No encontramos ninguna suscripción activa con ese identificador. Es posible que ya hayas sido dado de baja.';
            return;
        }

        icon.className = 'fa-solid fa-bomb baja-icon text-error';
        title.textContent = 'Ups, ocurrió un error';
        content.textContent = 'Ocurrió un error en el servidor al intentar retirarte de la lista. Por favor inténtalo más tarde.';
    }
});
