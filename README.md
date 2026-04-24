# TuEduFin 📈

Bienvenido a **TuEduFin**, una plataforma web moderna y escalable dedicada a la educación financiera, economía práctica y el ahorro. Su diseño visual se basa en el concepto contemporáneo de *Glassmorphism* (elementos de aspecto cristalino y fondos difuminados), el cual ofrece una interfaz de usuario atractiva y visualmente llamativa.

## 🎯 ¿Qué es esta función web?

TuEduFin es un portal de contenido dinámico (CMS - Content Management System propio). En él los usuarios pueden educarse financieramente a través de diversos formatos de aprendizaje. Posee una base de datos soportada por **Firebase** (Firestore y Cloud Storage) que permite extraer, guardar y renderizar datos en tiempo real sin requerir un backend monolítico tradicional de servidor.

### Principales módulos de la plataforma:
- **Lector de Artículos Dinámico:** Presenta noticias y guías con imágenes integradas que varían según el "slug" desde la base de datos de manera dinámica en la página.
- **Panel de Administrador Avanzado:** Un sistema interno restringido por correo electrónico y contraseña donde el administrador del sitio puede publicar y estructurar rápidamente diferentes tipos de post, sin necesidad de tocar el código (ej. Resúmenes Académicos, Guías Prácticas, Comparativas o Tip Rápido).
- **Adecuamiento para Google AdSense:** Todo el SEO de la plataforma, incluyendo metadatos, estructuración y sus documentos legales (Privacidad, Cookies, Contacto) están hechos específicamente para cumplir con las rigurosas normativas de AdSense para monetizar la publicidad.

## ⚙️ ¿Para qué sirve?

1. **Monetización (AdSense):** Aumentar el tráfico orgánico educando sobre decisiones financieras cotidianas para rentabilizar la web con anuncios.
2. **Educación Estructurada:** Dividir el contenido orgánico en categorías específicas para el usuario: *Tips ultra cortos, Guias Paso a Paso, Glosarios y Novedades*.
3. **Escalabilidad Sin Mantenimiento:** Al no depender de una plataforma CMS pesada ni gestionar bases de datos de servidores de backend, el administrador puede almacenar la información directamente en Google Firebase a un costo mínimo y un mantenimiento de servidores casi nulo.

## 🚀 ¿Por qué se hizo de esta manera (Tecnologías elegidas)?

- **HTML5 y CSS3 Vanilla:** La estructura semántica y de estilos minimiza el tiempo de carga ya que prescindimos de librerías de estilos gigantes. Es crucial para el puntaje SEO de Google Core Web Vitals y para mantener el estilo exacto de "Glassmorphism" con animaciones suaves.
- **JavaScript Modular (ES6):** El manejo de todo el flujo, la carga del DOM y la comunicación con la base de datos se basa en JS integrado e importando librerías estrictamente necesarias para el Auth y la Data de Firebase.
- **Firebase Firestore:** ¿Por qué NoSQL? La estructura de los tipos de publicaciones (Noticias, Comparativas, Consejos, Glosario) son radicalmente distintas en campos de datos entre sí. Firestore permite insertar datos flexibles según el autor e inyectarlos de forma rápida al DOM de `index.html` y `articulo.html`.

## 📂 Organización de Directorios

- `/css/`: Estilos globales y diseño del Admin.
- `/js/`:
  - `app.js`: Obtiene e imprime datos en pantalla (Página Principal).
  - `admin.js`: Controla la autenticación, maneja el formulario inteligente y la subida de datos/imagenes.
  - `articulo.js`: Carga individualmente un artículo guiado por el ID para la lectura completa.
  - `firebase-config.js`: Centraliza las credenciales de conexión con el backend asombroso de Google.
- `/Archivos HTML`: Páginas modulares para inicio, roles de administrador, artículos de lectura y requerimientos de términos legales.

---
_Hecho para revolucionar la educación financiera de manera accesible y tecnológica._
