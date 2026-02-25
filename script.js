// ===========================
//  SATS Bitcoin App — Script
// ===========================

// ── State ─────────────────────────────────────────
let currentPrice  = 0;
let chartInstance = null;
let activeDays    = 1;
let modalMode     = 'buy';
let binanceWS     = null;
let mempoolFees   = null;
let selectedFeeTier = 'fastest';

let holdings = { btc: 0.02843917 };

// ── Helpers ───────────────────────────────────────
const fmt = (n, dec = 2) =>
    n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });

const fmtCompact = n => {
    if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
    if (n >= 1e9)  return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6)  return `$${(n / 1e6).toFixed(2)}M`;
    return `$${fmt(n)}`;
};

// ── Tab Navigation ────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.app-shell').forEach(s => s.classList.add('hidden'));
        document.getElementById(`tab-${target}`).classList.remove('hidden');
    });
});

// ── Binance WebSocket ─────────────────────────────
function connectBinance() {
    if (binanceWS) binanceWS.close();

    binanceWS = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@ticker');

    binanceWS.onopen = () => {
        setLiveStatus(true);
    };

    binanceWS.onmessage = ({ data }) => {
        const d = JSON.parse(data);

        currentPrice = parseFloat(d.c);           // current price
        const change24h  = parseFloat(d.P);       // 24h % change
        const high24h    = parseFloat(d.h);
        const low24h     = parseFloat(d.l);
        const vol24h     = parseFloat(d.q);       // quote (USD) volume

        // Price display
        document.getElementById('price-display').textContent = `$${fmt(currentPrice)}`;

        const isUp = change24h >= 0;
        const changeEl = document.getElementById('price-change');
        changeEl.textContent = `${isUp ? '▲' : '▼'} ${Math.abs(change24h).toFixed(2)}% today`;
        changeEl.style.color = isUp ? '#5a9e7a' : '#9e5a5a';

        // Stats row
        document.getElementById('stat-vol').textContent  = fmtCompact(vol24h);
        document.getElementById('stat-high').textContent = `$${fmt(high24h, 0)}`;
        document.getElementById('stat-low').textContent  = `$${fmt(low24h, 0)}`;

        // Portfolio
        updatePortfolio(isUp, change24h);
    };

    binanceWS.onerror = () => setLiveStatus(false);
    binanceWS.onclose = () => {
        setLiveStatus(false);
        // Reconnect after 3s
        setTimeout(connectBinance, 3000);
    };
}

function setLiveStatus(online) {
    const dot   = document.getElementById('live-dot');
    const label = document.getElementById('live-label');
    dot.classList.toggle('dot-live', online);
    label.textContent = online ? 'LIVE' : 'OFFLINE';
}

// ── Portfolio ─────────────────────────────────────
function updatePortfolio(isUp, pct) {
    const val = holdings.btc * currentPrice;
    document.getElementById('portfolio-value').textContent = `$${fmt(val)}`;
    document.getElementById('btc-balance').textContent     = `${holdings.btc.toFixed(8)} BTC`;

    if (pct !== undefined) {
        const tag = document.getElementById('portfolio-change');
        tag.textContent = `${isUp ? '+' : ''}${pct.toFixed(2)}%`;
        tag.className   = 'change-tag' + (isUp ? '' : ' negative');
    }
}

// ── Mempool.space Fees ────────────────────────────
async function fetchMempoolFees() {
    try {
        const res  = await fetch('https://mempool.space/api/v1/fees/recommended');
        mempoolFees = await res.json();

        document.getElementById('stat-fee').textContent =
            `${mempoolFees.fastestFee} sat/vB`;

        // Update modal fee display
        document.getElementById('fee-fastest').textContent  = `${mempoolFees.fastestFee} sat/vB`;
        document.getElementById('fee-halfHour').textContent = `${mempoolFees.halfHourFee} sat/vB`;
        document.getElementById('fee-hour').textContent     = `${mempoolFees.hourFee} sat/vB`;
    } catch (e) {
        document.getElementById('stat-fee').textContent = '—';
        console.error('Mempool fee error:', e);
    }
}

// ── Historical Chart (CoinGecko) ──────────────────
async function fetchChart(days = 1) {
    try {
        const res  = await fetch(
            `https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=${days}`
        );
        const data = await res.json();
        const prices = data.prices.map(p => p[1]);

        const low  = Math.min(...prices);
        const high = Math.max(...prices);
        document.getElementById('chart-low').textContent  = `Low: $${fmt(low, 0)}`;
        document.getElementById('chart-high').textContent = `High: $${fmt(high, 0)}`;

        renderChart(prices, days);
    } catch (e) {
        console.error('Chart fetch error:', e);
    }
}

function renderChart(priceData, days) {
    const ctx  = document.getElementById('btcChart').getContext('2d');
    const isUp = priceData[priceData.length - 1] >= priceData[0];
    const color = isUp ? '#D07830' : '#9e5a5a';

    const gradient = ctx.createLinearGradient(0, 0, 0, 180);
    gradient.addColorStop(0,   isUp ? 'rgba(210,120,40,0.18)' : 'rgba(158,90,90,0.12)');
    gradient.addColorStop(0.7, isUp ? 'rgba(210,120,40,0.04)' : 'rgba(158,90,90,0.03)');
    gradient.addColorStop(1,   'rgba(0,0,0,0)');

    const maxPoints = 200;
    const step      = Math.max(1, Math.floor(priceData.length / maxPoints));
    const sampled   = priceData.filter((_, i) => i % step === 0);

    if (chartInstance) {
        chartInstance.data.datasets[0].data            = sampled;
        chartInstance.data.datasets[0].borderColor     = color;
        chartInstance.data.datasets[0].backgroundColor = gradient;
        chartInstance.update('none');
        return;
    }

    chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: sampled.map(() => ''),
            datasets: [{
                data: sampled, borderColor: color, borderWidth: 1.5,
                pointRadius: 0, fill: true, backgroundColor: gradient, tension: 0.4
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            animation: { duration: 500, easing: 'easeInOutQuart' },
            plugins: {
                legend: { display: false },
                tooltip: {
                    mode: 'index', intersect: false,
                    backgroundColor: '#1a1a1a',
                    borderColor: 'rgba(210,120,40,0.2)', borderWidth: 1,
                    titleColor: '#3d3a37', bodyColor: '#e8e4df',
                    bodyFont: { family: 'DM Mono', size: 11 },
                    callbacks: { label: c => ` $${fmt(c.parsed.y)}` }
                }
            },
            scales: { x: { display: false }, y: { display: false } },
            interaction: { mode: 'nearest', axis: 'x', intersect: false }
        }
    });
}

// ── Chart Filter Buttons ──────────────────────────
document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeDays = parseInt(btn.dataset.days);
        if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
        fetchChart(activeDays);
    });
});

// ── Fee Selector (Send modal) ─────────────────────
document.querySelectorAll('.fee-opt').forEach(opt => {
    opt.addEventListener('click', () => {
        document.querySelectorAll('.fee-opt').forEach(o => o.classList.remove('active'));
        opt.classList.add('active');
        selectedFeeTier = opt.dataset.tier;
    });
});

// ── Modal ─────────────────────────────────────────
const overlay      = document.getElementById('modal-overlay');
const modalTitle   = document.getElementById('modal-title');
const modalConfirm = document.getElementById('modal-confirm');
const usdInput     = document.getElementById('usd-amount');
const btcEquiv     = document.getElementById('btc-equiv');
const feeSection   = document.getElementById('fee-section');

function openModal(mode) {
    modalMode = mode;
    const labels = { buy: 'Buy Bitcoin', sell: 'Sell Bitcoin', send: 'Send Bitcoin' };
    modalTitle.textContent   = labels[mode];
    modalConfirm.textContent = labels[mode];
    feeSection.style.display = mode === 'send' ? 'block' : 'none';
    overlay.classList.add('open');
    setTimeout(() => usdInput.focus(), 200);
}

function closeModal() {
    overlay.classList.remove('open');
    usdInput.value = '';
    btcEquiv.textContent = '0.00000000';
}

document.getElementById('buy-btn').addEventListener('click',  () => openModal('buy'));
document.getElementById('sell-btn').addEventListener('click', () => openModal('sell'));
document.getElementById('send-btn').addEventListener('click', () => openModal('send'));
document.getElementById('modal-close').addEventListener('click', closeModal);
overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

usdInput.addEventListener('input', () => {
    const usd = parseFloat(usdInput.value) || 0;
    btcEquiv.textContent = currentPrice > 0 ? (usd / currentPrice).toFixed(8) : '0.00000000';
});

document.querySelectorAll('.quick-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        usdInput.value = btn.dataset.val;
        usdInput.dispatchEvent(new Event('input'));
    });
});

modalConfirm.addEventListener('click', () => {
    const usd = parseFloat(usdInput.value) || 0;
    if (!usd || usd <= 0) { usdInput.focus(); return; }
    const btcAmount = usd / currentPrice;

    if (modalMode === 'buy') {
        holdings.btc += btcAmount;
        showToast(`✓ Bought ${btcAmount.toFixed(6)} BTC`);
    } else if (modalMode === 'sell') {
        if (btcAmount > holdings.btc) { showToast('✕ Insufficient balance', true); return; }
        holdings.btc -= btcAmount;
        showToast(`✓ Sold ${btcAmount.toFixed(6)} BTC`);
    } else {
        const feeRate = mempoolFees ? mempoolFees[
            selectedFeeTier === 'fastest' ? 'fastestFee' :
            selectedFeeTier === 'halfHour' ? 'halfHourFee' : 'hourFee'
        ] : '—';
        showToast(`✓ Send initiated · ${feeRate} sat/vB fee`);
    }

    updatePortfolio();
    closeModal();
});

// ── Toast ─────────────────────────────────────────
function showToast(message, isError = false) {
    document.querySelector('.toast')?.remove();
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    Object.assign(toast.style, {
        position: 'fixed', bottom: '90px', left: '50%',
        transform: 'translateX(-50%)',
        padding: '10px 20px', borderRadius: '8px',
        background: isError ? 'rgba(158,90,90,0.12)' : 'rgba(210,120,40,0.1)',
        border: `1px solid ${isError ? 'rgba(158,90,90,0.3)' : 'rgba(210,120,40,0.3)'}`,
        color: isError ? '#9e5a5a' : '#D07830',
        fontFamily: 'Syne, sans-serif', fontWeight: '700', fontSize: '0.82rem',
        backdropFilter: 'blur(8px)', zIndex: '999', whiteSpace: 'nowrap',
        animation: 'fadeToast 2.5s ease forwards',
    });

    if (!document.getElementById('toast-style')) {
        const s = document.createElement('style');
        s.id = 'toast-style';
        s.textContent = `@keyframes fadeToast {
            0%   { opacity:0; transform:translateX(-50%) translateY(8px); }
            15%  { opacity:1; transform:translateX(-50%) translateY(0); }
            75%  { opacity:1; }
            100% { opacity:0; }
        }`;
        document.head.appendChild(s);
    }

    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
}

// ── Misc ──────────────────────────────────────────
document.getElementById('settings-btn').addEventListener('click', () => {
    showToast('⚙ Settings — coming soon');
});

document.getElementById('notify-btn')?.addEventListener('click', () => {
    showToast('✓ You\'ll be notified when Assistant launches');
});

// ── Init ──────────────────────────────────────────
connectBinance();
fetchChart(1);
fetchMempoolFees();
// Refresh fees every 30s
setInterval(fetchMempoolFees, 30000);