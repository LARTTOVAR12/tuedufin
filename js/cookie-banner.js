(function () {
    var STORAGE_KEY = 'tuedufin_cookie_consent_v1';

    function applyConsent(choice) {
        var granted = choice === 'all';
        var state = granted ? 'granted' : 'denied';
        window.dataLayer = window.dataLayer || [];
        function gtag() { window.dataLayer.push(arguments); }
        var fn = typeof window.gtag === 'function' ? window.gtag : gtag;
        fn('consent', 'update', {
            ad_storage: state,
            ad_user_data: state,
            ad_personalization: state,
            analytics_storage: state,
            functionality_storage: 'granted',
            security_storage: 'granted'
        });
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.requestNonPersonalizedAds = granted ? 0 : 1;
    }

    function getSavedChoice() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            return parsed && (parsed.choice === 'all' || parsed.choice === 'essential') ? parsed.choice : null;
        } catch (_) {
            return null;
        }
    }

    function injectStyles() {
        if (document.getElementById('cookie-consent-style')) return;
        var style = document.createElement('style');
        style.id = 'cookie-consent-style';
        style.textContent =
            '#cookie-consent-banner{' +
                'position:fixed;left:1rem;right:1rem;bottom:1rem;z-index:3000;' +
                'max-width:960px;margin:0 auto;padding:1.1rem 1.4rem;' +
                'background:rgba(15,23,42,0.95);backdrop-filter:blur(14px);' +
                'border:1px solid rgba(255,255,255,0.14);border-radius:16px;' +
                'box-shadow:0 12px 32px rgba(0,0,0,0.45);' +
                'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;' +
                'color:#e2e8f0;font-family:"Outfit",system-ui,sans-serif;font-size:0.9rem;line-height:1.5;' +
            '}' +
            '#cookie-consent-banner p{margin:0;flex:1 1 320px;color:#cbd5e1;}' +
            '#cookie-consent-banner a{color:#60a5fa;text-decoration:underline;}' +
            '#cookie-consent-banner .cb-actions{display:flex;gap:0.6rem;flex-wrap:wrap;}' +
            '#cookie-consent-banner button{' +
                'border:none;border-radius:10px;padding:0.55rem 1.05rem;cursor:pointer;' +
                'font-family:inherit;font-size:0.86rem;font-weight:600;transition:opacity 0.2s,transform 0.15s;' +
            '}' +
            '#cookie-consent-banner button:hover{opacity:0.92;transform:translateY(-1px);}' +
            '#cookie-consent-banner .cb-accept{background:#3b82f6;color:#fff;}' +
            '#cookie-consent-banner .cb-essential{background:rgba(255,255,255,0.1);color:#e2e8f0;border:1px solid rgba(255,255,255,0.18);}';
        document.head.appendChild(style);
    }

    function showBanner() {
        if (document.getElementById('cookie-consent-banner')) return;
        injectStyles();

        var banner = document.createElement('div');
        banner.id = 'cookie-consent-banner';
        banner.setAttribute('role', 'dialog');
        banner.setAttribute('aria-label', 'Aviso de cookies');
        banner.innerHTML =
            '<p>Usamos cookies propias y de terceros (Google Analytics y Google AdSense) para analizar el tráfico y mostrar anuncios. Consulta nuestra ' +
            '<a href="/cookies.html">Política de Cookies</a> y <a href="/privacidad.html">Política de Privacidad</a>.</p>' +
            '<div class="cb-actions">' +
                '<button type="button" class="cb-essential" id="cbEssentialBtn">Solo esenciales</button>' +
                '<button type="button" class="cb-accept" id="cbAcceptBtn">Aceptar</button>' +
            '</div>';

        document.body.appendChild(banner);

        function saveChoice(choice) {
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify({
                    choice: choice,
                    updatedAt: new Date().toISOString()
                }));
            } catch (_) {}
            applyConsent(choice);
            banner.remove();
        }

        document.getElementById('cbAcceptBtn').addEventListener('click', function () {
            saveChoice('all');
        });
        document.getElementById('cbEssentialBtn').addEventListener('click', function () {
            saveChoice('essential');
        });
    }

    // Permitir reabrir preferencias de cookies desde cookies.html u otros enlaces
    window.openCookiePreferences = function () {
        showBanner();
    };

    var savedChoice = getSavedChoice();
    if (savedChoice) {
        applyConsent(savedChoice);
        return;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', showBanner);
    } else {
        showBanner();
    }
})();
