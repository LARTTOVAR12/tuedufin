/**
 * sanitize.js — Sanitizador HTML en navegador (protección XSS para contenido Quill)
 *
 * Usa DOMParser nativo con lista blanca de etiquetas, atributos, protocolos y estilos seguros.
 */

const ALLOWED_TAGS = new Set([
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'sub', 'sup',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
    'a', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'colgroup', 'col',
    'span', 'div', 'hr', 'figure', 'figcaption', 'aside', 'details', 'summary', 'iframe'
]);

const DROP_WITH_CONTENT = new Set([
    'script', 'style', 'object', 'embed', 'applet', 'form', 'input', 'textarea',
    'select', 'button', 'meta', 'link', 'base', 'svg', 'math', 'template', 'noscript'
]);

const GLOBAL_ATTRS = new Set(['class', 'id', 'title', 'dir', 'lang', 'aria-label', 'aria-hidden']);

const TAG_ATTRS = {
    a: new Set(['href', 'target', 'rel']),
    img: new Set(['src', 'alt', 'width', 'height', 'loading', 'decoding']),
    iframe: new Set(['src', 'width', 'height', 'title', 'allow', 'allowfullscreen', 'frameborder', 'loading']),
    td: new Set(['colspan', 'rowspan']),
    th: new Set(['colspan', 'rowspan', 'scope']),
    col: new Set(['span']),
    colgroup: new Set(['span']),
    details: new Set(['open'])
};

const SAFE_IFRAME_HOSTS = new Set([
    'www.youtube.com',
    'youtube.com',
    'www.youtube-nocookie.com',
    'player.vimeo.com'
]);

const SAFE_CSS_PROPS = new Set([
    'color', 'background', 'background-color', 'text-align', 'text-decoration',
    'font-size', 'font-weight', 'font-style', 'line-height', 'white-space',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius',
    'display', 'grid-template-columns', 'gap', 'flex', 'flex-wrap', 'justify-content', 'align-items',
    'width', 'max-width', 'min-width', 'height'
]);

function isSafeHref(url) {
    const val = String(url || '').trim();
    if (!val) return false;
    if (val.startsWith('#') || val.startsWith('/')) return true;
    return /^(https?:|mailto:)/i.test(val);
}

function isSafeImgSrc(url) {
    const val = String(url || '').trim();
    if (!val) return false;
    if (val.startsWith('/')) return true;
    if (/^https?:\/\//i.test(val)) return true;
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(val);
}

function isSafeIframeSrc(url) {
    try {
        const parsed = new URL(String(url || '').trim());
        return parsed.protocol === 'https:' && SAFE_IFRAME_HOSTS.has(parsed.hostname.toLowerCase());
    } catch {
        return false;
    }
}

function sanitizeStyleAttr(styleText) {
    const safeDecls = [];
    const parts = String(styleText || '').split(';');
    for (const part of parts) {
        const idx = part.indexOf(':');
        if (idx === -1) continue;
        const prop = part.slice(0, idx).trim().toLowerCase();
        const val = part.slice(idx + 1).trim();
        if (!SAFE_CSS_PROPS.has(prop) || !val) continue;
        if (/expression|javascript:|vbscript:|url\s*\(|@import|behavior|-moz-binding/i.test(val)) continue;
        safeDecls.push(`${prop}: ${val}`);
    }
    return safeDecls.join('; ');
}

function sanitizeNode(node) {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toLowerCase();

    if (DROP_WITH_CONTENT.has(tag)) {
        node.remove();
        return;
    }

    if (!ALLOWED_TAGS.has(tag)) {
        // Desenvolver etiqueta desconocida conservando hijos seguros
        const parent = node.parentNode;
        if (!parent) return;
        const children = Array.from(node.childNodes);
        for (const child of children) {
            parent.insertBefore(child, node);
            sanitizeNode(child);
        }
        node.remove();
        return;
    }

    // Validar iframe antes de procesar atributos
    if (tag === 'iframe') {
        const src = node.getAttribute('src') || '';
        if (!isSafeIframeSrc(src)) {
            node.remove();
            return;
        }
    }

    const allowedForTag = TAG_ATTRS[tag];
    for (const attr of Array.from(node.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
            node.removeAttribute(attr.name);
            continue;
        }
        if (name === 'style') {
            const cleanStyle = sanitizeStyleAttr(attr.value);
            if (cleanStyle) node.setAttribute('style', cleanStyle);
            else node.removeAttribute('style');
            continue;
        }
        if (!GLOBAL_ATTRS.has(name) && !(allowedForTag && allowedForTag.has(name))) {
            node.removeAttribute(attr.name);
            continue;
        }
        if (tag === 'a' && name === 'href' && !isSafeHref(attr.value)) {
            node.removeAttribute('href');
        }
        if (tag === 'img' && name === 'src' && !isSafeImgSrc(attr.value)) {
            node.removeAttribute('src');
        }
    }

    if (tag === 'a' && node.getAttribute('target') === '_blank') {
        const existingRel = (node.getAttribute('rel') || '').split(/\s+/).filter(Boolean);
        const relSet = new Set(existingRel);
        relSet.add('noopener');
        relSet.add('noreferrer');
        node.setAttribute('rel', Array.from(relSet).join(' '));
    }

    if (tag === 'iframe') {
        node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        node.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
    }

    for (const child of Array.from(node.childNodes)) {
        sanitizeNode(child);
    }
}

export function sanitizeHtml(dirtyHtml) {
    if (!dirtyHtml) return '';
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(dirtyHtml), 'text/html');
    for (const child of Array.from(doc.body.childNodes)) {
        sanitizeNode(child);
    }
    return doc.body.innerHTML;
}
