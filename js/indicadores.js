/**
 * indicadores.js — Widget de Indicadores Económicos en Tiempo Real
 * 
 * APIs gratuitas usadas (sin key, CORS-friendly):
 * - TRM Colombia: api.datos.gov.co (datos abiertos del gobierno)
 * - Bitcoin: api.coingecko.com (gratis, sin registro)
 * - Tasa representativa del mercado (TRM) fallback via exchangerate-api
 */

const TICKER_ID = 'indicators-ticker';

// Formatos
const fmtCOP = v => '$' + Math.round(v).toLocaleString('es-CO');
const fmtUSD = v => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── Datos de indicadores ──────────────────────────────────────────────────
let indicators = [
    { id: 'trm',     icon: '🇺🇸', label: 'TRM (Dólar)',    value: '...',    change: null },
    { id: 'bitcoin', icon: '₿',   label: 'Bitcoin (USD)',  value: '...',    change: null },
    { id: 'btccop',  icon: '💰',  label: 'Bitcoin (COP)',  value: '...',    change: null },
    { id: 'eth',     icon: '🔷',  label: 'Ethereum (USD)', value: '...',    change: null },
];

// ─── Renderizar ticker ─────────────────────────────────────────────────────
export function renderTicker() {
    const ticker = document.getElementById(TICKER_ID);
    if (!ticker) return;

    const inner = indicators.map(ind => {
        const changeClass = ind.change === null ? '' : ind.change >= 0 ? 'ind-up' : 'ind-down';
        const changeIcon  = ind.change === null ? '' : ind.change >= 0 ? '▲' : '▼';
        const changeText  = ind.change !== null ? `<span class="ind-change ${changeClass}">${changeIcon} ${Math.abs(ind.change).toFixed(2)}%</span>` : '';
        return `
            <div class="ind-item">
                <span class="ind-icon">${ind.icon}</span>
                <span class="ind-label">${ind.label}:</span>
                <span class="ind-value">${ind.value}</span>
                ${changeText}
            </div>
        `;
    }).join('<span class="ind-sep">|</span>');

    // Duplicar para scroll infinito
    ticker.innerHTML = `<div class="ind-track">${inner}${inner}</div>`;
}

// ─── Obtener TRM (datos.gov.co) ────────────────────────────────────────────
async function fetchTRM() {
    try {
        const r = await fetch(
            'https://www.datos.gov.co/resource/mcec-87by.json?$limit=1&$order=vigenciadesde DESC',
            { signal: AbortSignal.timeout(5000) }
        );
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (data.length && data[0].valor) {
            const trm = parseFloat(data[0].valor);
            indicators.find(i => i.id === 'trm').value = fmtCOP(trm) + ' COP';
        }
    } catch {
        // Fallback: exchangerate-api (no key, rate-limited)
        try {
            const r2 = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(5000) });
            const d2 = await r2.json();
            if (d2.rates && d2.rates.COP) {
                const trm = d2.rates.COP;
                indicators.find(i => i.id === 'trm').value = fmtCOP(trm) + ' COP';
            }
        } catch {
            indicators.find(i => i.id === 'trm').value = 'N/D';
        }
    }
}

// ─── Obtener precios cripto (CoinGecko, gratis sin key) ──────────────────
async function fetchCrypto() {
    try {
        const r = await fetch(
            'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd,cop&include_24hr_change=true',
            { signal: AbortSignal.timeout(6000) }
        );
        if (!r.ok) throw new Error();
        const data = await r.json();

        if (data.bitcoin) {
            const btcUSD = data.bitcoin.usd;
            const btcCOP = data.bitcoin.cop;
            const btcChg = data.bitcoin.usd_24h_change;

            indicators.find(i => i.id === 'bitcoin').value  = fmtUSD(btcUSD) + ' USD';
            indicators.find(i => i.id === 'bitcoin').change = btcChg;
            indicators.find(i => i.id === 'btccop').value   = fmtCOP(btcCOP) + ' COP';
            indicators.find(i => i.id === 'btccop').change  = btcChg;
        }

        if (data.ethereum) {
            const ethUSD = data.ethereum.usd;
            const ethChg = data.ethereum.usd_24h_change;
            indicators.find(i => i.id === 'eth').value  = fmtUSD(ethUSD) + ' USD';
            indicators.find(i => i.id === 'eth').change = ethChg;
        }
    } catch {
        ['bitcoin','btccop','eth'].forEach(id => {
            indicators.find(i => i.id === id).value = 'N/D';
        });
    }
}

// ─── Inicializar y actualizar ─────────────────────────────────────────────
export async function initIndicators() {
    renderTicker(); // Muestra "..." inmediatamente
    await Promise.allSettled([fetchTRM(), fetchCrypto()]);
    renderTicker(); // Actualiza con datos reales

    // Refrescar cada 5 minutos
    setInterval(async () => {
        await Promise.allSettled([fetchTRM(), fetchCrypto()]);
        renderTicker();
    }, 5 * 60 * 1000);
}
