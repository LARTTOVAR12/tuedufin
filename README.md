# TuEduFin 📈

Plataforma web de educación financiera, noticias económicas, guías prácticas y calculadoras gratuitas enfocada en Colombia (**tuedufin.com**). Construida con arquitectura estática/híbrida de alto rendimiento sobre **Firebase Hosting** y **Cloud Firestore** (compatible con plan Spark, sin servidor backend obligatorio).

## 🚀 Funcionalidades Principales

- **Generador Estático (SSG) + SEO Avanzado:** `build-articles.js` consulta Firestore vía API REST pública, pre-renderiza cada artículo en `/articulos/<slug>.html` con redirecciones limpias desde IDs antiguos, genera metadatos completos (Open Graph, Twitter Card, `canonical`, JSON-LD `Article`, `BreadcrumbList`, `HowTo` y `DefinedTerm`), tabla de contenidos automática, CTAs contextuales hacia calculadoras, portada pre-renderizada (`index.html`) y `sitemap.xml`.
- **Calculadoras Financieras Gratuitas (`calculadoras.html`):**
  - Presupuesto Regla 50/30/20
  - Simulador de CDT e Interés Compuesto (con aportes mensuales y retención en la fuente del 4%)
  - Simulador de Crédito / Cuotas (conversión E.A. a M.V.)
  - Fondo de Emergencia
  - Calculadora de 4×1000 (GMF) y Conversor UVT ↔ COP
  - Test de Salud Financiera (0–100)
  - Consulta de Topes y Turno de Renta DIAN
- **Hemeroteca (`noticias.html`):** Archivo filtrable por categoría (`noticias`, `resumenes`, `guias`, `comparativas`, `glosario`) con búsqueda en vivo y paginación.
- **Panel de Administración (`admin.html`):** Protegido con Firebase Auth + Firestore Security Rules, editor enriquecido Quill v2 (con soporte de tablas e imágenes en Cloudinary), contador de palabras para estándares SEO/AdSense, autoguardado de borradores, vista previa sanitizada, métricas, gestión de mensajes de contacto, suscriptores (exportación CSV) y plantillas de boletín.
- **PWA y Experiencia de Lectura:** Service Worker (`sw.js`), `manifest.json`, modo claro/oscuro sincronizado entre pestañas, artículos guardados en `localStorage`, control de tamaño de letra (`A-`/`A`/`A+`) e indicadores económicos en vivo (TRM y criptomonedas).
- **Seguridad y Privacidad:** Reglas estrictas en `firestore.rules` y `storage.rules` (default deny, validación de tipos/longitudes y timestamps de servidor `request.time`), sanitización HTML contra XSS (`js/sanitize.js` y SSG), protección anti-spam en contacto/newsletter y **Google Consent Mode v2** integrado con el aviso de cookies (`js/cookie-banner.js`).

## 📂 Estructura del Proyecto

- `index.html`, `noticias.html`, `calculadoras.html`, `articulo.html` — Páginas principales y plantilla base de artículos.
- `nosotros.html`, `contacto.html`, `privacidad.html`, `cookies.html`, `terminos.html`, `baja.html` — Páginas institucionales, legales y baja de boletín.
- `admin.html` — Panel de administración (excluido con `noindex` y `robots.txt`).
- `js/` — Lógica modular ES6 (`app.js`, `articulo.js`, `hemeroteca.js`, `admin.js`, `ui-enhancements.js`, `sanitize.js`, `cookie-banner.js`, `indicadores.js`, `newsletter.js`, `contacto.js`, `baja.js`, `firebase-config.js`).
- `css/` — Estilos globales (`styles-v2.css`) y del panel (`admin.css`).
- `build-articles.js` — Generador estático de `/articulos/*.html`, portada `index.html` y `sitemap.xml`.
- `generate-sitemap.js` — Regenerador independiente de `sitemap.xml` (alineado por slugs con `build-articles.js`).
- `firestore.rules`, `storage.rules`, `firebase.json` — Configuración y seguridad de Firebase.
- `sw.js`, `manifest.json`, `robots.txt`, `ads.txt` — PWA, indexación y monetización.

## 🛠️ Comandos Útiles

```bash
# Pre-renderizar artículos estáticos (/articulos/*.html), index.html y sitemap.xml
npm run build

# Regenerar solo sitemap.xml (con slugs amigables)
npm run sitemap

# Construir y desplegar solo Firebase Hosting
npm run deploy

# Construir y desplegar Hosting + reglas de Firestore y Storage
npm run deploy:all
```

> **Nota:** Después de publicar o editar artículos desde `admin.html`, ejecuta `npm run deploy` o dispara el workflow `.github/workflows/deploy-hosting.yml` en GitHub Actions (requiere el secreto `FIREBASE_SERVICE_ACCOUNT_EDUFIN_APP_2026LT` en GitHub → Settings → Secrets → Actions).
