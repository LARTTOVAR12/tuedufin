/**
 * newsletter.js — Captura de Suscriptores al Boletín
 *
 * Guarda el email en la colección Firestore "suscriptores".
 * El correo de bienvenida se envía desde el backend mediante Cloud Function (sendWelcomeEmail).
 */

import { db } from './firebase-config.js';
import {
    collection, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

export function initNewsletter() {
    const forms = document.querySelectorAll('.newsletter-form');
    forms.forEach(form => setupForm(form));
}

function setupForm(form) {
    const emailInput = form.querySelector('.newsletter-email');
    const statusEl   = form.querySelector('.newsletter-status');
    const btn        = form.querySelector('.newsletter-btn');

    if (!emailInput || !btn) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = emailInput.value.trim().toLowerCase();

        if (!isValidEmail(email)) {
            showStatus(statusEl, '⚠️ Por favor ingresa un correo válido.', 'warn');
            return;
        }

        // Estado cargando
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        showStatus(statusEl, 'Enviando...', 'loading');

        try {
            // Guardar nuevo suscriptor (el correo de bienvenida lo dispara la Cloud Function sendWelcomeEmail)
            await addDoc(collection(db, 'suscriptores'), {
                email,
                subscribedAt: serverTimestamp(),
                source: window.location.pathname.slice(0, 200),
                active: true
            });

            showStatus(statusEl, '🎉 ¡Bienvenido! Recibirás el resumen financiero semanal.', 'success');
            emailInput.value = '';

            // Animación de éxito en el botón
            btn.innerHTML = '<i class="fa-solid fa-check"></i> Suscrito';
            btn.style.background = '#10b981';

        } catch (err) {
            console.error('Error al suscribir:', err);
            showStatus(statusEl, '❌ Error al procesar. Intenta de nuevo.', 'error');
        } finally {
            // Restaurar botón después de un momento
            setTimeout(() => {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Suscribirme Gratis';
                btn.style.background = '';
            }, 4000);
        }
    });
}

function isValidEmail(email) {
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function showStatus(el, msg, type) {
    if (!el) return;

    if (el.timeoutId) {
        clearTimeout(el.timeoutId);
    }

    el.textContent = msg;
    el.className = 'newsletter-status';
    el.classList.add('nl-' + type);
    el.classList.remove('hidden');
    el.style.display = 'block';

    if (type !== 'loading') {
        el.timeoutId = setTimeout(() => {
            el.classList.add('hidden');
            el.style.display = 'none';
        }, 4500);
    }
}
