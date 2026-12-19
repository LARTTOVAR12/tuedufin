import { db } from './firebase-config.js';
import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', () => {
    const contactForm = document.getElementById('contactForm');
    const formLoadedAt = Date.now();
    const MIN_HUMAN_MS = 1500;

    if (contactForm) {
        // Remover el atributo onsubmit del html original si existiera
        contactForm.removeAttribute('onsubmit');

        contactForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            // Protección anti-spam básica (honeypot + tiempo mínimo de llenado)
            const honeypot = (document.getElementById('website')?.value || '').trim();
            if (honeypot || (Date.now() - formLoadedAt) < MIN_HUMAN_MS) {
                Swal.fire({
                    customClass: {
                        popup: 'swal-dark-theme',
                        confirmButton: 'swal-btn-confirm'
                    },
                    icon: 'success',
                    title: '¡Mensaje Enviado!',
                    text: 'Gracias por tu mensaje. Nos pondremos en contacto pronto.',
                    confirmButtonText: 'Aceptar'
                });
                contactForm.reset();
                return;
            }

            const submitBtn = contactForm.querySelector('.submit-btn');
            const originalBtnText = submitBtn.innerHTML;
            submitBtn.innerHTML = 'Enviando... <i class="fa-solid fa-spinner fa-spin" style="margin-left: 0.5rem;"></i>';
            submitBtn.disabled = true;

            const nombre = document.getElementById('name').value.trim().slice(0, 150);
            const email = document.getElementById('email').value.trim().toLowerCase().slice(0, 254);
            const asunto = document.getElementById('asunto').value.trim().slice(0, 200);
            const mensaje = document.getElementById('mensaje').value.trim().slice(0, 5000);

            if (!nombre || !asunto || !mensaje || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
                Swal.fire({
                    customClass: {
                        popup: 'swal-dark-theme',
                        confirmButton: 'swal-btn-confirm'
                    },
                    icon: 'warning',
                    title: 'Datos incompletos',
                    text: 'Por favor verifica que todos los campos y tu correo electrónico sean válidos.',
                    confirmButtonText: 'Aceptar'
                });
                submitBtn.innerHTML = originalBtnText;
                submitBtn.disabled = false;
                return;
            }

            try {
                await addDoc(collection(db, "mensajes_contacto"), {
                    nombre,
                    email,
                    asunto,
                    mensaje,
                    fecha: serverTimestamp(),
                    leido: false
                });

                Swal.fire({
                    customClass: {
                        popup: 'swal-dark-theme',
                        confirmButton: 'swal-btn-confirm'
                    },
                    icon: 'success',
                    title: '¡Mensaje Enviado!',
                    text: 'Gracias por tu mensaje. Nos pondremos en contacto pronto.',
                    confirmButtonText: 'Aceptar'
                });
                contactForm.reset();
            } catch (error) {
                console.error("Error al enviar el mensaje: ", error);

                Swal.fire({
                    customClass: {
                        popup: 'swal-dark-theme',
                        confirmButton: 'swal-btn-confirm'
                    },
                    icon: 'error',
                    title: 'Error',
                    text: 'Hubo un error al enviar el mensaje. Por favor, inténtalo de nuevo más tarde.',
                    confirmButtonText: 'Aceptar'
                });
            } finally {
                submitBtn.innerHTML = originalBtnText;
                submitBtn.disabled = false;
            }
        });
    }
});
