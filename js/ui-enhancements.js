/**
 * ui-enhancements.js — Modo Claro/Oscuro, Favoritos (Leer después) y Control de Fuente
 * 100% cliente con localStorage (sin necesidad de login ni backend).
 */

const THEME_KEY = 'tuedufin_theme';
const BOOKMARKS_KEY = 'tuedufin_bookmarks';
const FONT_SIZE_KEY = 'tuedufin_font_size';

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ─── 1. MODO CLARO / OSCURO ───────────────────────────────────────────
export function getSavedTheme() {
    try {
        return localStorage.getItem(THEME_KEY) || 'dark';
    } catch {
        return 'dark';
    }
}

export function applyTheme(theme) {
    const isLight = theme === 'light';
    document.documentElement.classList.toggle('theme-light', isLight);
    try {
        localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
    } catch (_) {}
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
        btn.innerHTML = isLight
            ? '<i class="fa-solid fa-moon"></i>'
            : '<i class="fa-solid fa-sun"></i>';
        btn.setAttribute('aria-label', isLight ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
        btn.title = isLight ? 'Modo oscuro' : 'Modo claro';
    }
}

// ─── 2. FAVORITOS / GUARDAR PARA LEER DESPUÉS ─────────────────────────
export function getBookmarks() {
    try {
        const raw = localStorage.getItem(BOOKMARKS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function saveBookmarks(list) {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(list));
    updateBookmarkCountBadge();
    syncBookmarkButtons();
}

export function isBookmarked(id) {
    return getBookmarks().some(item => item.id === id);
}

export function toggleBookmark(item) {
    if (!item || !item.id) return false;
    const list = getBookmarks();
    const idx = list.findIndex(b => b.id === item.id);
    let added = false;
    if (idx >= 0) {
        list.splice(idx, 1);
    } else {
        list.unshift({
            id: item.id,
            title: item.title || 'Artículo',
            url: item.url || `articulos/${encodeURIComponent(item.id)}.html`,
            badge: item.badge || 'Artículo',
            savedAt: Date.now()
        });
        added = true;
    }
    saveBookmarks(list);
    renderBookmarksDrawer();
    return added;
}

function updateBookmarkCountBadge() {
    const countEl = document.getElementById('bookmarksCountBadge');
    if (countEl) {
        const count = getBookmarks().length;
        countEl.textContent = count;
        countEl.style.display = count > 0 ? 'inline-flex' : 'none';
    }
}

export function syncBookmarkButtons() {
    const savedIds = new Set(getBookmarks().map(b => b.id));
    document.querySelectorAll('.btn-bookmark-toggle').forEach(btn => {
        const saved = savedIds.has(btn.dataset.id);
        btn.classList.toggle('is-saved', saved);
        btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
        btn.title = saved ? 'Quitar de guardados' : 'Guardar para leer después';
        const icon = btn.querySelector('i');
        if (icon) {
            icon.className = saved ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark';
        }
        const label = btn.querySelector('.bm-label');
        if (label) {
            label.textContent = saved ? 'Guardado' : 'Guardar';
        }
    });
}

function renderBookmarksDrawer() {
    const listEl = document.getElementById('bookmarksDrawerList');
    if (!listEl) return;

    const list = getBookmarks();
    if (!list.length) {
        listEl.innerHTML = `
            <div style="text-align:center; padding: 2rem 1rem; color: var(--text-muted);">
                <i class="fa-regular fa-bookmark" style="font-size: 2.2rem; margin-bottom: 0.75rem; opacity: 0.6;"></i>
                <p>Aún no has guardado artículos.</p>
                <p style="font-size:0.85rem; margin-top:0.4rem;">Usa el ícono <i class="fa-regular fa-bookmark"></i> en cualquier artículo para leerlo después.</p>
            </div>
        `;
        return;
    }

    let html = '';
    for (const item of list) {
        html += `
            <div class="bm-drawer-item">
                <a href="${escapeHtml(item.url)}" class="bm-drawer-link">
                    <span class="bm-drawer-badge">${escapeHtml(item.badge || 'Artículo')}</span>
                    <strong>${escapeHtml(item.title)}</strong>
                </a>
                <button type="button" class="bm-remove-btn" data-remove-id="${escapeHtml(item.id)}" aria-label="Quitar de guardados" title="Quitar">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `;
    }
    listEl.innerHTML = html;

    listEl.querySelectorAll('.bm-remove-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.removeId;
            const updated = getBookmarks().filter(b => b.id !== id);
            saveBookmarks(updated);
            renderBookmarksDrawer();
        });
    });
}

function mountHeaderToolsAndDrawer() {
    const navContent = document.querySelector('.glass-header .nav-content');
    if (!navContent || document.getElementById('headerUiTools')) return;

    const tools = document.createElement('div');
    tools.id = 'headerUiTools';
    tools.className = 'header-ui-tools';
    tools.innerHTML = `
        <button type="button" id="bookmarksDrawerBtn" class="ui-icon-btn" aria-label="Mis artículos guardados" title="Artículos guardados">
            <i class="fa-regular fa-bookmark"></i>
            <span id="bookmarksCountBadge" class="bm-count-badge" style="display:none;">0</span>
        </button>
        <button type="button" id="themeToggleBtn" class="ui-icon-btn" aria-label="Cambiar tema" title="Cambiar tema">
            <i class="fa-solid fa-sun"></i>
        </button>
    `;

    const hamburger = navContent.querySelector('.nav-hamburger');
    if (hamburger) {
        navContent.insertBefore(tools, hamburger);
    } else {
        navContent.appendChild(tools);
    }

    // Drawer modal para favoritos
    if (!document.getElementById('bookmarksModal')) {
        const modal = document.createElement('div');
        modal.id = 'bookmarksModal';
        modal.className = 'bm-modal-backdrop hidden';
        modal.innerHTML = `
            <div class="bm-modal-panel glass-card" role="dialog" aria-modal="true" aria-labelledby="bmModalTitle">
                <div class="bm-modal-header">
                    <h3 id="bmModalTitle"><i class="fa-solid fa-bookmark" style="color: var(--accent-color);"></i> Mis Artículos Guardados</h3>
                    <button type="button" id="closeBookmarksModal" class="ui-icon-btn" aria-label="Cerrar">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div id="bookmarksDrawerList" class="bm-drawer-list"></div>
                <div class="bm-modal-footer">
                    <button type="button" id="clearAllBookmarksBtn" class="btn" style="font-size:0.82rem; padding:0.45rem 0.9rem; background:rgba(239,68,68,0.15); color:#f87171;">
                        <i class="fa-solid fa-trash"></i> Vaciar guardados
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const closeModal = () => modal.classList.add('hidden');
        document.getElementById('closeBookmarksModal')?.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
        const openClearBookmarksConfirm = () => new Promise((resolve) => {
            let dialog = document.getElementById('uiConfirmDialog');
            if (!dialog) {
                dialog = document.createElement('dialog');
                dialog.id = 'uiConfirmDialog';
                dialog.className = 'ui-confirm-dialog';
                dialog.setAttribute('closedby', 'any');
                dialog.setAttribute('aria-labelledby', 'uiConfirmTitle');
                dialog.setAttribute('aria-describedby', 'uiConfirmDesc');
                dialog.innerHTML = `
                    <h1 id="uiConfirmTitle" class="ui-confirm-title">¿Vaciar artículos guardados?</h1>
                    <p id="uiConfirmDesc" class="ui-confirm-desc">Se eliminarán todos los artículos de tu lista de lectura guardada en este navegador.</p>
                    <form method="dialog" class="ui-confirm-actions">
                        <button type="submit" value="cancel" class="btn ui-confirm-cancel" autofocus>Cancelar</button>
                        <button type="submit" value="confirm" class="btn ui-confirm-danger">
                            <i class="fa-solid fa-trash-can"></i> Vaciar lista
                        </button>
                    </form>
                `;
                document.body.appendChild(dialog);
                if (!('closedBy' in HTMLDialogElement.prototype)) {
                    const isOutside = (ev) => {
                        const r = dialog.getBoundingClientRect();
                        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
                    };
                    let pressedOutside = false;
                    dialog.addEventListener('pointerdown', (ev) => { pressedOutside = isOutside(ev); });
                    dialog.addEventListener('pointerup', (ev) => { if (pressedOutside && isOutside(ev)) dialog.close('cancel'); });
                }
            }
            if (typeof dialog.showModal !== 'function') {
                resolve(window.confirm('¿Vaciar todos tus artículos guardados?'));
                return;
            }
            dialog.returnValue = '';
            dialog.showModal();
            dialog.addEventListener('close', () => {
                const ok = dialog.returnValue === 'confirm';
                dialog.returnValue = '';
                resolve(ok);
            }, { once: true });
        });

        document.getElementById('clearAllBookmarksBtn')?.addEventListener('click', async () => {
            if (!getBookmarks().length) return;
            const confirmed = await openClearBookmarksConfirm();
            if (confirmed) {
                saveBookmarks([]);
                renderBookmarksDrawer();
            }
        });
    }

    document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
        const next = getSavedTheme() === 'light' ? 'dark' : 'light';
        applyTheme(next);
    });

    document.getElementById('bookmarksDrawerBtn')?.addEventListener('click', () => {
        renderBookmarksDrawer();
        document.getElementById('bookmarksModal')?.classList.remove('hidden');
    });

    applyTheme(getSavedTheme());
    updateBookmarkCountBadge();
}

// Delegación global para botones de marcador en tarjetas o artículos
function bindGlobalBookmarkDelegation() {
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-bookmark-toggle');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        toggleBookmark({
            id: btn.dataset.id,
            title: btn.dataset.title,
            url: btn.dataset.url,
            badge: btn.dataset.badge
        });
    });
}

// ─── 3. CONTROL DE TAMAÑO DE FUENTE EN ARTÍCULOS ──────────────────────
export function initFontSizeControls() {
    const decBtn = document.getElementById('fontDecBtn');
    const incBtn = document.getElementById('fontIncBtn');
    const resetBtn = document.getElementById('fontResetBtn');
    if (!decBtn || !incBtn) return;

    let size = parseFloat(localStorage.getItem(FONT_SIZE_KEY)) || 1.15;
    const applySize = () => {
        size = Math.min(1.55, Math.max(0.95, Math.round(size * 100) / 100));
        localStorage.setItem(FONT_SIZE_KEY, String(size));
        document.documentElement.style.setProperty('--article-font-size', `${size}rem`);
    };

    applySize();
    decBtn.addEventListener('click', () => { size -= 0.1; applySize(); });
    incBtn.addEventListener('click', () => { size += 0.1; applySize(); });
    resetBtn?.addEventListener('click', () => { size = 1.15; applySize(); });
}

// ─── INIT AUTOMÁTICO ──────────────────────────────────────────────────
applyTheme(getSavedTheme());

window.addEventListener('storage', (e) => {
    if (e.key === THEME_KEY) {
        applyTheme(e.newValue || 'dark');
    } else if (e.key === BOOKMARKS_KEY) {
        updateBookmarkCountBadge();
        syncBookmarkButtons();
        renderBookmarksDrawer();
    }
});

if ('serviceWorker' in navigator && !window.location.pathname.startsWith('/admin')) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
}

document.addEventListener('DOMContentLoaded', () => {
    mountHeaderToolsAndDrawer();
    bindGlobalBookmarkDelegation();
    syncBookmarkButtons();
    initFontSizeControls();
});
