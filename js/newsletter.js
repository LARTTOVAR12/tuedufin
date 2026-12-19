/**
 * newsletter.js — Captura de Suscriptores al Boletín
 *
 * Guarda el email en la colección Firestore "suscriptores".
 * El correo de bienvenida se envía desde el backend mediante Cloud Function (sendWelcomeEmail).
 */

import { db, EMAILJS_CONFIG } from './firebase-config.js';
import {
    collection, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

async function sendWelcomeViaEmailJS(email, subscriberId) {
    if (!EMAILJS_CONFIG?.enabled || !EMAILJS_CONFIG.publicKey || !EMAILJS_CONFIG.serviceId || !EMAILJS_CONFIG.templateId) {
        return;
    }

    try {
        const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                service_id: EMAILJS_CONFIG.serviceId,
                template_id: EMAILJS_CONFIG.templateId,
                user_id: EMAILJS_CONFIG.publicKey,
                template_params: {
                    to_email: email,
                    site_url: 'https://tuedufin.com',
                    unsubscribe_url: `https://tuedufin.com/baja.html?id=${encodeURIComponent(subscriberId)}`
                }
            })
        });
        if (!res.ok) {
            console.warn('EmailJS no pudo enviar el correo de bienvenida:', res.status);
        }
    } catch (err) {
        console.warn('Error llamando a EmailJS:', err);
    }
}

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

        // Evitar envíos duplicados del mismo correo desde el mismo navegador
        const SUBS_CACHE_KEY = 'tuedufin_subscribed_emails';
        let subscribedEmails = [];
        try {
            const raw = localStorage.getItem(SUBS_CACHE_KEY);
            subscribedEmails = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(subscribedEmails)) subscribedEmails = [];
        } catch {
            subscribedEmails = [];
        }
        if (subscribedEmails.includes(email)) {
            showStatus(statusEl, '✅ Este correo ya está suscrito a nuestro boletín.', 'success');
            return;
        }

        // Estado cargando
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        showStatus(statusEl, 'Enviando...', 'loading');

        try {
            // Guardar nuevo suscriptor en Firestore
            const subRef = await addDoc(collection(db, 'suscriptores'), {
                email,
                subscribedAt: serverTimestamp(),
                source: window.location.pathname.slice(0, 200),
                active: true
            });

            try {
                subscribedEmails.push(email);
                localStorage.setItem(SUBS_CACHE_KEY, JSON.stringify(subscribedEmails.slice(-20)));
            } catch (_) {}

            // Enviar correo de bienvenida vía EmailJS si está habilitado
            sendWelcomeViaEmailJS(email, subRef.id);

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
    return email.length >= 5 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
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
