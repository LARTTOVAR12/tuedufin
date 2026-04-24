/**
 * newsletter.js — Captura de Suscriptores al Boletín
 * 
 * Guarda el email en la colección Firestore "suscriptores".
 * Puede usarse en index.html y articulo.html.
 * 
 * Uso: importa initNewsletter() y llámala en DOMContentLoaded.
 * El HTML debe tener #newsletter-form, #newsletter-email, #newsletter-status.
 */

import { db } from './firebase-config.js';
import {
    collection, addDoc, serverTimestamp,
    query, where, getDocs, limit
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
            // Guardar nuevo suscriptor
            const subRef = await addDoc(collection(db, 'suscriptores'), {
                email,
                subscribedAt: serverTimestamp(),
                source: window.location.pathname, // de qué página se suscribió
                active: true
            });

            // PASO 2: ¡LA MAGIA! Envías la orden a la "bandeja de salida" para Trigger Email
            await addDoc(collection(db, 'mail'), {
                to: [email],
                message: {
                    subject: "🎁 ¡Bienvenido a TuEduFin! Tu guía financiera está aquí",
                    html: `
<div style="background-color: #f4f7fa; padding: 40px 20px; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.05);">
    
    <div style="background-color: #4f46e5; padding: 30px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0; font-size: 28px; letter-spacing: 1px;">TuEduFin</h1>
      <p style="color: #e0e7ff; margin: 5px 0 0 0; font-size: 14px;">Educación financiera a tu alcance</p>
    </div>

    <div style="padding: 40px 30px;">
      <h2 style="color: #1f2937; margin: 0 0 20px 0; font-size: 22px;">¡Hola! Qué gusto saludarte 🚀</h2>
      
      <p style="color: #4b5563; line-height: 1.6; font-size: 16px;">
        Soy <strong>Leider Tovar</strong>, y te doy la bienvenida oficial a TuEduFin. Desde hoy, eres parte de una comunidad en Bogotá que ha decidido tomar el control total de su dinero.
      </p>

      <p style="color: #4b5563; line-height: 1.6; font-size: 16px;">
        En TuEduFin no solo hablamos de números; te damos las herramientas para que entiendas cómo funcionan los impuestos en Colombia, cómo mejorar tu puntaje en Datacrédito y cómo hacer que tus ahorros crezcan de verdad.
      </p>

      <div style="background-color: #f9fafb; border-left: 4px solid #4f46e5; padding: 20px; margin: 30px 0;">
        <p style="margin: 0; color: #374151; font-weight: bold;">Lo que recibirás por ser parte de la lista:</p>
        <ul style="margin: 10px 0 0 0; color: #4b5563; padding-left: 20px; line-height: 1.5;">
          <li>Guías exclusivas sobre inversión y CDTs.</li>
          <li>Alertas sobre cambios en la TRM y economía nacional.</li>
          <li>Estrategias para salir de deudas rápido.</li>
        </ul>
      </div>

      <div style="text-align: center; margin: 40px 0;">
        <a href="https://tuedufin.com" style="background-color: #4f46e5; color: #ffffff; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 4px 10px rgba(79, 70, 229, 0.3);">
          Ir a mi Panel de Usuario
        </a>
      </div>

      <p style="color: #4b5563; line-height: 1.6; font-size: 16px;">
        Para empezar con el pie derecho, te invito a responder este correo contándome: <strong>¿Cuál es el mayor reto financiero que tienes hoy?</strong> Me encantará leerte.
      </p>
    </div>

    <div style="background-color: #f9fafb; padding: 20px; text-align: center; border-top: 1px solid #edf2f7;">
      <p style="color: #9ca3af; font-size: 12px; margin: 0;">
        © 2026 TuEduFin. Todos los derechos reservados.<br>
        Bogotá, Colombia.
      </p>
      <p style="margin: 10px 0 0 0;">
        <a href="https://tuedufin.com/baja.html?id=${subRef.id}" style="color: #4f46e5; text-decoration: none; font-size: 12px;">Darse de baja</a>
      </p>
    </div>
  </div>
</div>
                    `
                }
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
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function showStatus(el, msg, type) {
    if (!el) return;
    
    // Limpiar timeout anterior si existe
    if (el.timeoutId) {
        clearTimeout(el.timeoutId);
    }
    
    el.textContent = msg;
    el.className = 'newsletter-status';
    el.classList.add('nl-' + type);
    el.classList.remove('hidden');
    el.style.display = 'block';

    // Ocultar notificación después de 4.5 segundos (excepto si es tipo loading)
    if (type !== 'loading') {
        el.timeoutId = setTimeout(() => {
            el.classList.add('hidden');
            el.style.display = 'none';
        }, 4500);
    }
}
