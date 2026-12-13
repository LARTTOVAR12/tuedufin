// Configuración de Firebase y Cloudinary para TuEduFin
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCgn7MX0dnsZ2bbjukPFwCiTeXj7u5Akko",
  authDomain: "edufin-app-2026lt.firebaseapp.com",
  projectId: "edufin-app-2026lt",
  storageBucket: "edufin-app-2026lt.firebasestorage.app",
  messagingSenderId: "1095016177766",
  appId: "1:1095016177766:web:25947bee73293e8a098da7"
};

export const CLOUDINARY_CONFIG = {
  cloudName: "plwqph71",
  uploadPreset: "tienda_velas",
  folder: "tuedufin"
};

// Configuración opcional de EmailJS para correo de bienvenida gratuito (sin plan Blaze)
// Completa tus IDs de https://dashboard.emailjs.com/ y cambia enabled a true
export const EMAILJS_CONFIG = {
  enabled: false,
  publicKey: "",
  serviceId: "",
  templateId: ""
};

// Inicializar Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
