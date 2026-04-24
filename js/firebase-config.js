// Aquí irá la configuración de Firebase
// Importa las funciones que necesitas de los SDKs
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.9.0/firebase-storage.js"; // IMÁGENES

// TODO: Reemplaza esto con el objeto de configuración de tu proyecto en Firebase
const firebaseConfig = {
  apiKey: "AIzaSyCgn7MX0dnsZ2bbjukPFwCiTeXj7u5Akko",
  authDomain: "edufin-app-2026lt.firebaseapp.com",
  projectId: "edufin-app-2026lt",
  storageBucket: "edufin-app-2026lt.firebasestorage.app",
  messagingSenderId: "1095016177766",
  appId: "1:1095016177766:web:25947bee73293e8a098da7"
};

// Inicializar Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const storage = getStorage(app); // SE EXPORTA STORAGE
