const functions = require("firebase-functions");
const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

admin.initializeApp();
const db = admin.firestore();

const COLECCIONES = ["noticias", "resumenes", "guias", "comparativas", "glosario"];
const BASE_URL = "https://tuedufin.com";
const DEFAULT_IMAGE = "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&q=80&w=1200";

const escapeHtml = (str) => {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const sanitizeImageUrl = (url) => {
  if (typeof url !== "string") return DEFAULT_IMAGE;
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/["'()<>]/g, "");
  }
  return DEFAULT_IMAGE;
};

// Extras para parsear tipos de Firestore
const formatText = (text) => {
  if (!text) return "";
  if (text.includes("<p>") || text.includes("<br>")) return text;
  const formatted = text.replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>");
  return `<p>${formatted}</p>`;
};

exports.renderArticle = functions.https.onRequest(async (req, res) => {
  try {
    // La URL será algo como /articulos/ID.html o /ID.html dependiendo de la reescritura
    const match = req.path.match(/\/([^/.]+)(\.html)?$/);
    if (!match) {
      return res.status(404).send("Artículo no encontrado");
    }

    const id = match[1];

    // Buscar en todas las colecciones en paralelo para reducir latencia
    const snapshots = await Promise.all(
      COLECCIONES.map((col) => db.collection(col).doc(id).get())
    );

    let articleData = null;
    let tipo = null;

    for (let i = 0; i < snapshots.length; i++) {
      if (snapshots[i].exists) {
        articleData = snapshots[i].data();
        tipo = COLECCIONES[i];
        break;
      }
    }

    if (!articleData) {
      return res.status(404).send("Artículo no encontrado en la base de datos");
    }

    // Preparar plantilla base
    const templatePath = path.join(__dirname, "template.html");
    if (!fs.existsSync(templatePath)) {
      return res.status(500).send("Error interno: Plantilla no encontrada");
    }
    let templateHtml = fs.readFileSync(templatePath, "utf8");

    // Ajustar base href y remover script cliente de artículo
    templateHtml = templateHtml.replace("<head>", '<head>\n    <base href="/">');
    templateHtml = templateHtml.replace(
      '<script type="module" src="js/articulo.js"></script>',
      "<!-- js/articulo.js removido (Generado via SSR) -->"
    );

    // Extraer y sanear metadatos
    const rawTitle = articleData.title || "";
    const rawExcerpt = articleData.excerpt || articleData.metaDesc || "";
    const title = escapeHtml(rawTitle);
    const excerpt = escapeHtml(rawExcerpt);
    const imageUrl = sanitizeImageUrl(articleData.imageUrl);
    const badge = escapeHtml(articleData.badge || articleData.tags || "Contenido");

    let fechaTexto = "Fecha desconocida";
    if (articleData.createdAt) {
      const dateObj = articleData.createdAt.toDate
        ? articleData.createdAt.toDate()
        : new Date(articleData.createdAt);
      fechaTexto = dateObj.toLocaleDateString("es-ES", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    }

    let contentFormatted = "";

    if (tipo === "noticias" || tipo === "resumenes") {
      contentFormatted = formatText(articleData.contenido);
      if (tipo === "resumenes" && articleData.bibliografia) {
        contentFormatted += `<h3 style="margin-top: 2rem; color: var(--primary-color);">Bibliografía y Fuentes</h3>
                             <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 8px;">
                                 ${formatText(articleData.bibliografia)}
                             </div>`;
      }
    } else if (tipo === "guias") {
      contentFormatted = `
          <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; margin-bottom: 2rem; border-left: 4px solid var(--accent-color);">
              <p style="margin-bottom: 0.5rem;"><strong><i class="fa-solid fa-chart-line"></i> Nivel de dificultad:</strong> ${escapeHtml(articleData.nivel || "N/A")}</p>
              <p style="margin-bottom: 0.5rem;"><strong><i class="fa-solid fa-clock"></i> Tiempo estimado (min):</strong> ${escapeHtml(articleData.tiempo || "N/A")}</p>
              <p style="margin-bottom: 0;"><strong><i class="fa-solid fa-screwdriver-wrench"></i> Herramienta recomendada:</strong> ${escapeHtml(articleData.herramienta || "N/A")}</p>
          </div>
          <h3 style="color: var(--primary-color); margin-bottom: 1rem;">Pasos a seguir</h3>
          <div>${formatText(articleData.pasos)}</div>
      `;
    } else if (tipo === "comparativas") {
      contentFormatted = `
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 2rem; margin-bottom: 2rem;">
              <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--primary-color);">
                  <h3 style="color: var(--primary-color); text-align: center;">${escapeHtml(articleData.entidadA || "Opción A")}</h3>
                  <div style="margin-top: 1rem;">${formatText(articleData.ventajasA)}</div>
              </div>
              <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-radius: 12px; border-top: 4px solid var(--secondary-color);">
                  <h3 style="color: var(--secondary-color); text-align: center;">${escapeHtml(articleData.entidadB || "Opción B")}</h3>
                  <div style="margin-top: 1rem;">${formatText(articleData.ventajasB)}</div>
              </div>
          </div>
          <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid #10b981; padding: 1.5rem; border-radius: 12px; margin-top: 2rem;">
              <h3 style="color: #10b981; margin-bottom: 1rem;"><i class="fa-solid fa-gavel"></i> Veredicto Final</h3>
              <div>${formatText(articleData.veredicto)}</div>
          </div>
      `;
    } else if (tipo === "glosario") {
      contentFormatted = `
          <h2 style="color: var(--primary-color); margin-bottom: 1.5rem;">¿Qué es ${escapeHtml(articleData.termino || rawTitle)}?</h2>
          <div style="font-size: 1.15rem; line-height: 1.7; margin-bottom: 2rem;">
              ${formatText(articleData.definicion)}
          </div>

          <h3 style="margin-top: 2rem; color: var(--secondary-color); margin-bottom: 1rem;"><i class="fa-solid fa-lightbulb"></i> Ejemplo práctico</h3>
          <div style="background: rgba(255,255,255,0.05); padding: 1.5rem; border-left: 4px solid var(--secondary-color); border-radius: 0 12px 12px 0;">
              ${formatText(articleData.ejemplo)}
          </div>
      `;
    }

    const articleHTML = `
        <div class="article-hero" style="background-image: linear-gradient(to top, rgba(15,23,42,1) 0%, rgba(15,23,42,0) 100%), url('${imageUrl}');">
            <div style="position: relative; z-index: 2;">
                <span class="badge" style="margin-bottom: 1rem; display:inline-block;">${badge}</span>
                <h1>${title}</h1>
                <p style="color: #94a3b8;"><i class="fa-regular fa-calendar"></i> Publicado el ${escapeHtml(fechaTexto)}</p>
            </div>
        </div>

        <div class="article-content">
            <p class="text-muted" style="font-size:1.3rem; margin-bottom: 2rem; padding-left: 1rem; border-left: 4px solid var(--primary-color);">
                <em>${excerpt}</em>
            </p>
            <div class="article-body-content ql-editor" style="padding: 0;">
                ${contentFormatted}
            </div>
        </div>
    `;

    // Generar HTML Final
    const pageUrl = `${BASE_URL}/articulos/${encodeURIComponent(id)}.html`;
    let finalHtml = templateHtml;

    // SEO: Reemplazar el título
    finalHtml = finalHtml.replace(/<title>.*?<\/title>/, `<title>${title} - TuEduFin</title>`);

    // SEO: Meta etiquetas
    const metaTags = `
    <meta name="description" content="${excerpt}">
    <link rel="canonical" href="${pageUrl}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${excerpt}">
    <meta property="og:image" content="${imageUrl}">
    <meta property="og:url" content="${pageUrl}">
    `;
    finalHtml = finalHtml.replace("</head>", `${metaTags}\n</head>`);

    // Reemplazar el Skeleton Loading con el contenido Real usando delimitadores explícitos
    if (finalHtml.includes("<!-- SSR_ARTICLE_START -->") && finalHtml.includes("<!-- SSR_ARTICLE_END -->")) {
      finalHtml = finalHtml.replace(
        /<!-- SSR_ARTICLE_START -->[\s\S]*?<!-- SSR_ARTICLE_END -->/,
        `<!-- SSR_ARTICLE_START -->\n            <div id="article-container">\n${articleHTML}\n            </div>\n            <!-- SSR_ARTICLE_END -->`
      );
    } else {
      finalHtml = finalHtml.replace(
        /<div id="article-container">[\s\S]*?<!-- AdSense in-article -->/,
        `<div id="article-container">\n${articleHTML}\n</div>\n            <!-- AdSense in-article -->`
      );
    }

    // Links sociales estáticos
    const shareUrl = encodeURIComponent(pageUrl);
    const shareTitle = encodeURIComponent(rawTitle);
    finalHtml = finalHtml.replace('href="#" id="share-facebook"', `href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" id="share-facebook"`);
    finalHtml = finalHtml.replace('href="#" id="share-twitter"', `href="https://twitter.com/intent/tweet?text=${shareTitle}&url=${shareUrl}" id="share-twitter"`);
    finalHtml = finalHtml.replace('href="#" id="share-whatsapp"', `href="https://api.whatsapp.com/send?text=${shareTitle}%20-%20${shareUrl}" id="share-whatsapp"`);

    // Configurar Caché en CDN (1 hora en navegador, 24 horas en CDN)
    res.set("Cache-Control", "public, max-age=3600, s-maxage=86400");

    res.status(200).send(finalHtml);
  } catch (error) {
    console.error("Error en renderArticle:", error);
    res.status(500).send("Error interno generando el artículo.");
  }
});

// Trigger seguro en backend para enviar correo de bienvenida al crear un suscriptor
exports.sendWelcomeEmail = functions.firestore.onDocumentCreated("suscriptores/{docId}", async (event) => {
  const snap = event.data;
  if (!snap) return;

  const data = snap.data();
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return;
  }

  const subId = encodeURIComponent(event.params.docId);

  await db.collection("mail").add({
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
          Explorar TuEduFin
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
        <a href="https://tuedufin.com/baja.html?id=${subId}" style="color: #4f46e5; text-decoration: none; font-size: 12px;">Darse de baja</a>
      </p>
    </div>
  </div>
</div>
      `,
    },
  });
});
