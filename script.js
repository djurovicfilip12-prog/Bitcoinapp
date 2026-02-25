// ===========================
//  SATS Web App — Script
// ===========================

let currentPrice  = 0;
let chartInstance = null;
let holdings = { btc: 0.02843917 };

// ── Helpers ───────────────────────────────────────
const fmt = (n, dec = 2) => n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtCompact = n => {
    if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
    if (n >= 1e9)  return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6)  return `$${(n / 1e6).toFixed(2)}M`;
    return `$${fmt(n)}`;
};

// ── Sidebar Navigation ────────────────────────────
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        
        // Update Buttons
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        // Update Content Panes
        document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        document.getElementById(`tab-${target}`).classList.add('active');
    });
});

// ── Binance WebSocket ─────────────────────────────
function connectBinance() {
    const binanceWS = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@ticker');

    binanceWS.onmessage = ({ data }) => {
        const d = JSON.parse(data);

        currentPrice = parseFloat(d.c);
        const change24h  = parseFloat(d.P);
        const high24h    = parseFloat(d.h);
        const low24h     = parseFloat(d.l);
        const vol24h     = parseFloat(d.q);

        // Price display
        document.getElementById('price-display').textContent = `$${fmt(currentPrice)}`;

        // Badge display
        const isUp = change24h >= 0;
        const changeEl = document.getElementById('price-change');
        changeEl.textContent = `${isUp ? '+' : ''}${change24h.toFixed(2)}%`;
        changeEl.className = `price-badge ${isUp ? 'up' : 'down'}`;

        // Stats
        document.getElementById('stat-vol').textContent  = fmtCompact(vol24h);
        document.getElementById('stat-high').textContent = `$${fmt(high24h, 0)}`;
        document.getElementById('stat-low').textContent  = `$${fmt(low24h, 0)}`;

        // Portfolio
        const val = holdings.btc * currentPrice;
        document.getElementById('portfolio-value').textContent = `$${fmt(val)}`;
        document.getElementById('btc-balance').textContent     = `${holdings.btc.toFixed(8)} BTC`;
    };

    binanceWS.onclose = () => setTimeout(connectBinance, 3000); // Auto-reconnect
}

// ── Mempool.space Fees ────────────────────────────
async function fetchMempoolFees() {
    try {
        const res  = await fetch('https://mempool.space/api/v1/fees/recommended');
        const fees = await res.json();
        document.getElementById('stat-fee').textContent = `${fees.fastestFee} sat/vB`;
    } catch (e) {
        document.getElementById('stat-fee').textContent = '—';
    }
}

// ── Historical Chart (CoinGecko) ──────────────────
async function fetchChart(days = 1) {
    try {
        const res  = await fetch(`https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=${days}`);
        const data = await res.json();
        const prices = data.prices.map(p => p[1]);
        renderChart(prices);
    } catch (e) {
        console.error('Chart error:', e);
    }
}

function renderChart(priceData) {
    const ctx = document.getElementById('btcChart').getContext('2d');
    const isUp = priceData[priceData.length - 1] >= priceData[0];
    
    // Light mode chart colors
    const lineColor = isUp ? '#10b981' : '#ef4444'; // Green or Red
    const gradient = ctx.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, isUp ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');

    const step = Math.max(1, Math.floor(priceData.length / 150));
    const sampled = priceData.filter((_, i) => i % step === 0);

    if (chartInstance) {
        chartInstance.data.datasets[0].data = sampled;
        chartInstance.data.datasets[0].borderColor = lineColor;
        chartInstance.data.datasets[0].backgroundColor = gradient;
        chartInstance.update();
        return;
    }

    chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: sampled.map(() => ''),
            datasets: [{
                data: sampled, borderColor: lineColor, borderWidth: 2,
                pointRadius: 0, fill: true, backgroundColor: gradient, tension: 0.2
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { 
                x: { display: false }, 
                y: { display: false } 
            },
            interaction: { mode: 'index', intersect: false }
        }
    });
}

// Chart Filters
document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        fetchChart(btn.dataset.days);
    });
});

// ── Init ──────────────────────────────────────────
connectBinance();
fetchChart(1);
fetchMempoolFees();
setInterval(fetchMempoolFees, 30000);