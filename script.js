// ===========================
//  SATS Web App — Script v3
// ===========================

let currentPrice  = 0;
let chartInstance = null;
let historyChartInstance = null;
let holdings = { btc: 0.02843917, avgBuyPrice: 62400 };

// ── Helpers ───────────────────────────────────────
const fmt        = (n, dec = 2) => n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtCompact = n => {
    if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
    if (n >= 1e9)  return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6)  return `$${(n / 1e6).toFixed(2)}M`;
    return `$${fmt(n)}`;
};
const el = id => document.getElementById(id);

// ── Sample payouts data ────────────────────────────
const PAYOUTS = [
    { id: "TXN-0041", date: "2026-02-24", type: "Sell", btc: 0.1420, price: 67820, usd:  9630.44, status: "Completed" },
    { id: "TXN-0040", date: "2026-02-20", type: "Buy",  btc: 0.2500, price: 65100, usd: -16275.00, status: "Completed" },
    { id: "TXN-0039", date: "2026-02-15", type: "Sell", btc: 0.0800, price: 66300, usd:  5304.00, status: "Completed" },
    { id: "TXN-0038", date: "2026-02-10", type: "Buy",  btc: 0.5000, price: 63400, usd: -31700.00, status: "Completed" },
    { id: "TXN-0037", date: "2026-02-05", type: "Sell", btc: 0.3000, price: 61800, usd: 18540.00, status: "Pending"   },
    { id: "TXN-0036", date: "2026-01-28", type: "Buy",  btc: 0.1000, price: 59200, usd:  -5920.00, status: "Completed" },
    { id: "TXN-0035", date: "2026-01-14", type: "Sell", btc: 0.0500, price: 58000, usd:  2900.00, status: "Completed" },
];

// ── Navigation ────────────────────────────────────
function setupNav() {
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab    = btn.dataset.tab;
            const toggle = btn.dataset.toggle;

            if (toggle) {
                const sub = el(toggle);
                sub.classList.toggle('open');
                btn.classList.toggle('open');
            }

            if (!tab) return;

            document.querySelectorAll('.nav-btn:not(.nav-sub)').forEach(b => b.classList.remove('active'));
            if (!btn.classList.contains('nav-sub')) btn.classList.add('active');

            if (btn.classList.contains('nav-sub')) {
                const sub = btn.dataset.sub;
                document.querySelectorAll('.nav-sub').forEach(b => b.classList.remove('active-sub'));
                btn.classList.add('active-sub');
                switchReportSub(sub);
            }

            showTab(tab);
        });
    });

    document.querySelectorAll('.report-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.report-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            switchReportSub(btn.dataset.sub);
        });
    });
}

function showTab(name) {
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
    const pane = el(`tab-${name}`);
    if (pane) pane.classList.add('active');

    if (name === 'reports') renderPayoutsTable(PAYOUTS);
    if (name === 'news') initNewsTab();
}

function switchReportSub(sub) {
    document.querySelectorAll('.report-pane').forEach(p => p.classList.remove('active'));
    const pane = el(`report-${sub}`);
    if (pane) pane.classList.add('active');
    el('reports-page-title').textContent = sub === 'payouts' ? 'Payouts' : 'Price History';

    document.querySelectorAll('.nav-sub').forEach(b => {
        b.classList.toggle('active-sub', b.dataset.sub === sub);
    });
    document.querySelectorAll('.report-tab').forEach(b => {
        b.classList.toggle('active', b.dataset.sub === sub);
    });

    if (sub === 'history') fetchHistoryChart(365);
}

// ── Connection status ─────────────────────────────
let dataSource   = 'connecting';
let wsActive     = false;
let pollInterval = null;

function setConnectionStatus(status) {
    dataSource = status;
    const map = {
        connecting: { color: '#f59e0b', text: 'Connecting…' },
        live:       { color: '#10b981', text: 'Live'        },
        polling:    { color: '#f59e0b', text: 'Refreshing'  },
        stale:      { color: '#ef4444', text: 'Offline'     },
    };
    const s = map[status] || map.stale;
    const dot = el('conn-dot'); const lbl = el('conn-label');
    if (dot) dot.style.background = s.color;
    if (lbl) lbl.textContent = s.text;
    const dotSm = el('conn-dot-sm');
    if (dotSm) dotSm.style.background = s.color;
}

// ── Shared price update ───────────────────────────
function applyTicker({ price, change24h, high24h, low24h, vol24hUSD }) {
    const prev = currentPrice;
    currentPrice = price;

    const priceEl = el('price-display');
    priceEl.textContent = `$${fmt(currentPrice)}`;

    const chartPriceEl = el('chart-price-display');
    if (chartPriceEl) chartPriceEl.textContent = `$${fmt(currentPrice)}`;

    if (prev && prev !== currentPrice) {
        priceEl.classList.remove('flash-up', 'flash-down');
        void priceEl.offsetWidth;
        priceEl.classList.add(currentPrice > prev ? 'flash-up' : 'flash-down');
    }

    if (change24h !== undefined) {
        const isUp   = change24h >= 0;
        const cls    = `price-badge ${isUp ? 'up' : 'down'}`;
        const label  = `${isUp ? '▲' : '▼'} ${Math.abs(change24h).toFixed(2)}%`;
        const badge  = el('price-change');
        const badge2 = el('chart-price-change');
        badge.textContent  = label; badge.className  = cls;
        if (badge2) { badge2.textContent = label; badge2.className = cls; }
    }

    if (vol24hUSD) el('stat-vol').textContent  = fmtCompact(vol24hUSD);
    if (high24h)   el('stat-high').textContent = `$${fmt(high24h, 0)}`;
    if (low24h)    el('stat-low').textContent  = `$${fmt(low24h, 0)}`;

    const now = new Date();
    const ts  = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}:${now.getSeconds().toString().padStart(2,'0')}`;
    const tsEl = el('price-timestamp');
    if (tsEl) tsEl.textContent = `Live · ${ts}`;

    updatePortfolio();
    syncChatTicker();
}

// ── 1. Immediate REST fetch ───────────────────────
async function fetchPriceREST() {
    try {
        const res  = await fetch(
            'https://api.coingecko.com/api/v3/simple/price' +
            '?ids=bitcoin&vs_currencies=usd' +
            '&include_24hr_change=true&include_24hr_vol=true' +
            '&include_high_24h=true&include_low_24h=true',
            { cache: 'no-store' }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json();
        const b = d.bitcoin;
        applyTicker({
            price:      b.usd,
            change24h:  b.usd_24h_change,
            high24h:    b.usd_24h_high,
            low24h:     b.usd_24h_low,
            vol24hUSD:  b.usd_24h_vol,
        });
        return true;
    } catch (e) {
        console.warn('REST price fetch failed:', e.message);
        return false;
    }
}

// ── 2. Binance WebSocket ──────────────────────────
function connectBinance() {
    setConnectionStatus('connecting');
    let ws;

    try {
        ws = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@ticker');
    } catch {
        startPollingFallback();
        return;
    }

    const timeout = setTimeout(() => {
        if (!wsActive) {
            ws.close();
            startPollingFallback();
        }
    }, 6000);

    ws.onopen = () => {
        wsActive = true;
        clearTimeout(timeout);
        setConnectionStatus('live');
        if (pollInterval) { clearInterval(pollInterval); pollInterval = null; }
    };

    ws.onmessage = ({ data }) => {
        const d = JSON.parse(data);
        applyTicker({
            price:     parseFloat(d.c),
            change24h: parseFloat(d.P),
            high24h:   parseFloat(d.h),
            low24h:    parseFloat(d.l),
            vol24hUSD: parseFloat(d.q),
        });
    };

    ws.onerror = () => { clearTimeout(timeout); wsActive = false; };

    ws.onclose = () => {
        clearTimeout(timeout);
        wsActive = false;
        setConnectionStatus(currentPrice ? 'polling' : 'stale');
        if (!pollInterval) startPollingFallback();
        setTimeout(() => { if (!wsActive) connectBinance(); }, 8000);
    };
}

// ── 3. Polling fallback ───────────────────────────
function startPollingFallback() {
    if (pollInterval) return;
    setConnectionStatus('polling');
    pollInterval = setInterval(async () => {
        const ok = await fetchPriceREST();
        setConnectionStatus(ok ? 'polling' : 'stale');
    }, 30_000);
}

// ── Portfolio PnL ─────────────────────────────────
function updatePortfolio() {
    if (!currentPrice) return;
    const val   = holdings.btc * currentPrice;
    const cost  = holdings.btc * holdings.avgBuyPrice;
    const pnl   = val - cost;
    const pct   = ((pnl / cost) * 100).toFixed(2);
    const sign  = pnl >= 0 ? '+' : '';
    const color = pnl >= 0 ? 'green' : 'red';

    el('portfolio-value').textContent = `$${fmt(val)}`;
    el('btc-balance').textContent     = `${holdings.btc.toFixed(8)} BTC`;
    const pnlEl = el('portfolio-pnl');
    pnlEl.textContent = `${sign}$${fmt(Math.abs(pnl))}  (${sign}${pct}%)`;
    pnlEl.className   = `balance-pnl ${color}`;

    const investVal = el('invest-value');
    const investBtc = el('invest-btc');
    if (investVal) investVal.textContent = `$${fmt(val)}`;
    if (investBtc) investBtc.textContent = `${holdings.btc.toFixed(8)} BTC`;

    const bought = PAYOUTS.filter(p => p.type === 'Buy').reduce((s, p) => s + Math.abs(p.usd), 0);
    const sold   = PAYOUTS.filter(p => p.type === 'Sell').reduce((s, p) => s + Math.abs(p.usd), 0);
    if (el('invest-bought')) el('invest-bought').textContent = `$${fmt(bought)}`;
    if (el('invest-sold'))   el('invest-sold').textContent   = `$${fmt(sold)}`;
    if (el('invest-avg'))    el('invest-avg').textContent    = `$${fmt(holdings.avgBuyPrice)}`;
    const investPnl = el('invest-pnl');
    if (investPnl) {
        investPnl.textContent = `${sign}$${fmt(Math.abs(pnl))} (${sign}${pct}%)`;
        investPnl.className   = `mono ${color}`;
    }
}

// ── Mempool.space Fees ────────────────────────────
async function fetchMempoolFees() {
    try {
        const res  = await fetch('https://mempool.space/api/v1/fees/recommended');
        if (!res.ok) throw new Error();
        const fees = await res.json();
        el('stat-fee').textContent = `${fees.fastestFee} sat/vB`;
    } catch {
        el('stat-fee').textContent = '—';
    }
}

// ── CoinGecko — Market Cap + Fear & Greed ─────────
async function fetchGlobalStats() {
    try {
        const res  = await fetch(
            'https://api.coingecko.com/api/v3/simple/price' +
            '?ids=bitcoin&vs_currencies=usd&include_market_cap=true',
            { cache: 'no-store' }
        );
        if (res.ok) {
            const d = await res.json();
            const mcap = d?.bitcoin?.usd_market_cap;
            if (mcap) el('stat-mcap').textContent = fmtCompact(mcap);
        }
    } catch {}

    try {
        const res = await fetch('https://api.alternative.me/fng/?limit=1');
        if (res.ok) {
            const d  = await res.json();
            const fg = d?.data?.[0];
            if (fg) {
                el('stat-fg').textContent = `${fg.value} · ${fg.value_classification}`;
                el('stat-fg').className   = parseInt(fg.value) >= 50 ? 'stat-green' : 'stat-red';
            }
        }
    } catch {}
}

// ── Historical Chart ──────────────────────────────
async function fetchChart(days = 1) {
    try {
        const res  = await fetch(`https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=${days}`);
        const data = await res.json();
        renderChart(data.prices.map(p => p[1]));
    } catch (e) { console.error('Chart error:', e); }
}

function renderChart(priceData) {
    const ctx   = el('btcChart').getContext('2d');
    const isUp  = priceData[priceData.length - 1] >= priceData[0];
    const color = isUp ? '#10b981' : '#ef4444';

    const gradient = ctx.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, isUp ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');

    const step    = Math.max(1, Math.floor(priceData.length / 150));
    const sampled = priceData.filter((_, i) => i % step === 0);

    if (chartInstance) {
        chartInstance.data.datasets[0].data            = sampled;
        chartInstance.data.datasets[0].borderColor      = color;
        chartInstance.data.datasets[0].backgroundColor = gradient;
        chartInstance.update();
        return;
    }

    chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: sampled.map(() => ''),
            datasets: [{ data: sampled, borderColor: color, borderWidth: 2,
                pointRadius: 0, fill: true, backgroundColor: gradient, tension: 0.2 }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { display: false }, y: { display: false } },
            interaction: { mode: 'index', intersect: false }
        }
    });
}

// ── History chart ─────────────────────────────────
async function fetchHistoryChart(days = 365) {
    try {
        const res  = await fetch(`https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=${days}`);
        const data = await res.json();
        renderHistoryChart(data.prices);
    } catch {}
}

function renderHistoryChart(rawPrices) {
    const labels = rawPrices.map(p => {
        const d = new Date(p[0]);
        return `${d.getMonth()+1}/${d.getDate()}`;
    });
    const prices = rawPrices.map(p => p[1]);

    const ctx = el('historyChart').getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 360);
    gradient.addColorStop(0, 'rgba(201, 104, 0, 0.2)');   // updated to #C96800
    gradient.addColorStop(1, 'rgba(201, 104, 0, 0)');

    if (historyChartInstance) { historyChartInstance.destroy(); }

    historyChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [{ data: prices, borderColor: '#C96800', borderWidth: 2,
                pointRadius: 0, fill: true, backgroundColor: gradient, tension: 0.1 }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: {
                callbacks: { label: ctx => `$${fmt(ctx.raw, 0)}` }
            }},
            scales: {
                x: { ticks: { maxTicksLimit: 8, color: '#94a3b8', font: { size: 11 } }, grid: { display: false } },
                y: { ticks: { callback: v => `$${fmtCompact(v).replace('$','').trim()}k`, color: '#94a3b8', font: { size: 11 } },
                     grid: { color: 'rgba(0,0,0,0.04)' } }
            }
        }
    });
}

// ── Chart filters ─────────────────────────────────
document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        fetchChart(btn.dataset.days);
    });
});

// ── Payouts table ─────────────────────────────────
function renderPayoutsTable(data) {
    const tbody = el('payouts-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    let totalIn = 0, totalInBtc = 0, totalOut = 0, totalOutBtc = 0;

    data.forEach(row => {
        const isSell = row.type === 'Sell';
        if (isSell) { totalIn  += row.usd; totalInBtc  += row.btc; }
        else        { totalOut += Math.abs(row.usd); totalOutBtc += row.btc; }

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td class="mono" style="color:var(--text-muted)">${row.id}</td>
            <td style="color:var(--text-muted)">${formatDate(row.date)}</td>
            <td><span class="badge ${isSell ? 'badge-sell' : 'badge-buy'}">${row.type}</span></td>
            <td class="mono">${row.btc.toFixed(8)} BTC</td>
            <td class="mono" style="color:var(--text-muted)">$${fmt(row.price, 0)}</td>
            <td class="mono ${row.usd >= 0 ? 'green' : 'red'}">${row.usd >= 0 ? '+' : ''}$${fmt(Math.abs(row.usd))}</td>
            <td><span class="badge ${row.status === 'Completed' ? 'badge-confirmed' : 'badge-pending'}">${row.status}</span></td>
        `;
        tbody.appendChild(tr);
    });

    const pnl    = totalIn - totalOut;
    const pnlPct = totalOut > 0 ? ((pnl / totalOut) * 100).toFixed(2) : '0.00';
    el('sum-received').textContent     = `$${fmt(totalIn)}`;
    el('sum-received-btc').textContent = `${totalInBtc.toFixed(8)} BTC sold`;
    el('sum-spent').textContent        = `$${fmt(totalOut)}`;
    el('sum-spent-btc').textContent    = `${totalOutBtc.toFixed(8)} BTC bought`;
    el('sum-pnl').textContent          = `${pnl >= 0 ? '+' : ''}$${fmt(Math.abs(pnl))}`;
    el('sum-pnl').className            = `summary-value ${pnl >= 0 ? 'green' : 'red'}`;
    el('sum-pnl-pct').textContent      = `${pnl >= 0 ? '+' : ''}${pnlPct}% return`;
    el('sum-txns').textContent         = data.length;
}

// ── Recent orders table ───────────────────────────
function renderOrdersTable() {
    const tbody = el('orders-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    PAYOUTS.slice(0, 5).forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td class="mono">$${fmt(Math.abs(row.usd))}</td>
            <td class="mono">${row.btc.toFixed(5)} BTC</td>
            <td>Market order</td>
            <td class="mono">$${fmt(row.price, 0)}</td>
            <td>${formatDate(row.date)}</td>
            <td><span class="badge badge-confirmed">Confirmed</span></td>
        `;
        tbody.appendChild(tr);
    });
}

function formatDate(str) {
    const d = new Date(str);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

el('payout-search').addEventListener('input', filterPayouts);
el('payout-filter').addEventListener('change', filterPayouts);

function filterPayouts() {
    const q    = el('payout-search').value.toLowerCase();
    const type = el('payout-filter').value;
    const filtered = PAYOUTS.filter(p => {
        const matchType = type === 'all' || p.type === type;
        const matchQ    = !q || p.id.toLowerCase().includes(q) || p.date.includes(q);
        return matchType && matchQ;
    });
    renderPayoutsTable(filtered);
}

el('export-btn').addEventListener('click', () => {
    const headers = ['ID', 'Date', 'Type', 'BTC Amount', 'Price at Sale', 'USD Value', 'Status'];
    const rows    = PAYOUTS.map(p => [p.id, p.date, p.type, p.btc, p.price, p.usd, p.status]);
    const csv     = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob    = new Blob([csv], { type: 'text/csv' });
    const url     = URL.createObjectURL(blob);
    const a       = document.createElement('a'); a.href = url; a.download = 'sats-payouts.csv'; a.click();
    URL.revokeObjectURL(url);
});

// ══════════════════════════════════════════════════
//  NEWS TAB
// ══════════════════════════════════════════════════

let allNewsItems     = [];
let activeNewsFilter = 'all';
let newsLoaded       = false;

// Keywords used to classify articles into filter categories
const NEWS_CATEGORIES = {
    bitcoin:    ['bitcoin', 'btc', 'satoshi', 'lightning network', 'halving'],
    market:     ['market', 'price', 'rally', 'bull', 'bear', 'ath', 'trading', 'etf', 'fund', 'invest'],
    regulation: ['regulation', 'sec', 'cftc', 'law', 'legal', 'ban', 'government', 'policy', 'tax', 'compliance'],
    technology: ['blockchain', 'protocol', 'upgrade', 'layer', 'tech', 'software', 'node', 'mining', 'hash'],
};

function classifyArticle(title, desc) {
    const text = (title + ' ' + (desc || '')).toLowerCase();
    for (const [cat, keywords] of Object.entries(NEWS_CATEGORIES)) {
        if (keywords.some(k => text.includes(k))) return cat;
    }
    return 'other';
}

function timeAgo(dateStr) {
    const now  = Date.now();
    const then = new Date(dateStr).getTime();
    const diff = Math.floor((now - then) / 1000);
    if (diff < 60)   return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

async function fetchNews() {
    showNewsState('loading');

    try {
        // CoinGecko public news endpoint — no API key required
        const res = await fetch('https://api.coingecko.com/api/v3/news', { cache: 'no-store' });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();

        // CoinGecko returns { data: [...] }
        const items = (json.data || json || []).slice(0, 60);

        if (!items.length) throw new Error('Empty response');

        allNewsItems = items.map(item => ({
            id:          item.id || Math.random(),
            title:       item.title || item.name || 'Untitled',
            description: item.description || item.text || '',
            url:         item.url || item.link || '#',
            thumb:       item.thumb_2x || item.image || item.thumbnail || null,
            source:      item.news_site || item.author || item.source || 'CoinGecko',
            publishedAt: item.updated_at
                            ? new Date(item.updated_at * 1000).toISOString()
                            : (item.created_at ? new Date(item.created_at * 1000).toISOString() : new Date().toISOString()),
            category:    classifyArticle(item.title || '', item.description || ''),
        }));

        newsLoaded = true;
        updateNewsBadge(allNewsItems.length);
        renderNews();
        updateNewsTimestamp();
        showNewsState('grid');
    } catch (err) {
        console.warn('News fetch failed:', err.message);
        showNewsState('error');
    }
}

function showNewsState(state) {
    el('news-loading').style.display = state === 'loading' ? 'grid' : 'none';
    el('news-grid').style.display    = state === 'grid'    ? 'grid' : 'none';
    el('news-error').style.display   = state === 'error'   ? 'flex' : 'none';
}

function renderNews() {
    const grid = el('news-grid');
    grid.innerHTML = '';

    const filtered = activeNewsFilter === 'all'
        ? allNewsItems
        : allNewsItems.filter(n => n.category === activeNewsFilter);

    if (!filtered.length) {
        grid.innerHTML = `<div class="news-empty">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 0-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8z"/></svg>
            <p>No articles in this category yet</p>
        </div>`;
        return;
    }

    filtered.forEach((item, i) => {
        const card = document.createElement('article');
        card.className = 'news-card';
        card.style.animationDelay = `${i * 0.04}s`;

        const catLabel = item.category.charAt(0).toUpperCase() + item.category.slice(1);
        const shortDesc = item.description
            ? item.description.replace(/<[^>]*>/g, '').slice(0, 120) + (item.description.length > 120 ? '…' : '')
            : '';

        card.innerHTML = `
            ${item.thumb
                ? `<div class="news-card-img">
                       <img src="${item.thumb}" alt="" loading="lazy" onerror="this.parentElement.style.display='none'">
                   </div>`
                : `<div class="news-card-img-placeholder">
                       <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 0-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8z"/></svg>
                   </div>`
            }
            <div class="news-card-body">
                <div class="news-card-meta">
                    <span class="news-cat-badge news-cat-${item.category}">${catLabel}</span>
                    <span class="news-source">${item.source}</span>
                    <span class="news-dot">·</span>
                    <span class="news-time">${timeAgo(item.publishedAt)}</span>
                </div>
                <h3 class="news-card-title">${item.title}</h3>
                ${shortDesc ? `<p class="news-card-desc">${shortDesc}</p>` : ''}
                <a class="news-read-link" href="${item.url}" target="_blank" rel="noopener noreferrer">
                    Read article
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
                </a>
            </div>
        `;

        grid.appendChild(card);
    });
}

function updateNewsTimestamp() {
    const now = new Date();
    const ts  = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const upd = el('news-updated-text');
    if (upd) upd.textContent = `Updated at ${ts}`;
}

function updateNewsBadge(count) {
    const badge = el('news-badge');
    if (badge) {
        badge.textContent = count > 0 ? (count > 99 ? '99+' : count) : '';
        badge.style.display = count > 0 ? 'inline-flex' : 'none';
    }
}

// Filter buttons
document.querySelectorAll('.news-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.news-filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeNewsFilter = btn.dataset.filter;
        if (newsLoaded) renderNews();
    });
});

// Refresh & retry buttons
el('news-refresh-btn')?.addEventListener('click', () => {
    newsLoaded = false;
    fetchNews();
});
el('news-retry-btn')?.addEventListener('click', () => {
    newsLoaded = false;
    fetchNews();
});

// Only load news when the tab is first opened
function initNewsTab() {
    if (!newsLoaded) fetchNews();
}

// Auto-refresh news every 5 minutes when on the tab
setInterval(() => {
    const newsPane = el('tab-news');
    if (newsPane && newsPane.classList.contains('active')) {
        fetchNews();
    }
}, 5 * 60 * 1000);

// ── AI Chat ───────────────────────────────────────
const chatInput = el('chat-input');
const chatSend  = el('chat-send');
const chatMsgs  = el('chat-messages');
let aiConversation = [];

function syncChatTicker() {
    const t = el('chat-ticker-price');
    if (t && currentPrice) t.textContent = `$${fmt(currentPrice)}`;
}
setInterval(syncChatTicker, 2000);

document.querySelectorAll('.suggestion-chip').forEach(chip => {
    chip.addEventListener('click', () => {
        chatInput.value = chip.dataset.q;
        const sugg = el('chat-suggestions');
        if (sugg) sugg.style.display = 'none';
        sendChat();
    });
});

chatSend.addEventListener('click', sendChat);
chatInput.addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });

async function sendChat() {
    const text = chatInput.value.trim();
    if (!text) return;
    chatInput.value = '';

    appendMessage('user', text);
    aiConversation.push({ role: 'user', content: text });

    const typingEl = appendMessage('assistant', '…', true);

    const profile     = loadProfile();
    const portVal     = holdings.btc * currentPrice;
    const portCost    = holdings.btc * holdings.avgBuyPrice;
    const portPnL     = portVal - portCost;
    const portPnLPct  = portCost > 0 ? ((portPnL / portCost) * 100).toFixed(2) : '0';
    const fgText      = el('stat-fg')?.textContent || 'unknown';
    const feeText     = el('stat-fee')?.textContent || 'unknown';
    const volText     = el('stat-vol')?.textContent || 'unknown';
    const highText    = el('stat-high')?.textContent || 'unknown';
    const lowText     = el('stat-low')?.textContent || 'unknown';
    const userName    = profile.name || 'the user';

    // Include latest news headlines in AI context if loaded
    const newsContext = allNewsItems.length > 0
        ? '\n\n## LATEST BITCOIN NEWS HEADLINES\n' +
          allNewsItems.slice(0, 8).map((n, i) => `${i+1}. ${n.title} (${n.source})`).join('\n')
        : '';

    const systemPrompt = `You are the AI Bitcoin Advisor for SATS — a premium Bitcoin brokerage platform.
Your name is "SATS Advisor". You are friendly, concise, and data-driven.

## YOUR ROLE
- Answer questions about Bitcoin markets, price action, and macroeconomics
- Analyse the user's portfolio and give personalised insights
- Explain platform features (Buy, Sell, Auto-Invest, Payouts, Reports, News Feed)
- Educate users about Bitcoin fundamentals, DCA strategies, and risk management
- Never recommend altcoins — SATS is Bitcoin-only

## LIVE MARKET DATA
- BTC/USD Price: $${currentPrice ? fmt(currentPrice) : 'unavailable'}
- 24h High: ${highText} · 24h Low: ${lowText}
- 24h Volume: ${volText}
- Network Fee: ${feeText}
- Fear & Greed Index: ${fgText}

## USER PORTFOLIO
- Name: ${userName}
- BTC Holdings: ${holdings.btc} BTC
- Average Buy Price: $${fmt(holdings.avgBuyPrice)}
- Current Value: $${portVal ? fmt(portVal) : '0'}
- Unrealised P&L: ${portPnL >= 0 ? '+' : ''}$${fmt(Math.abs(portPnL))} (${portPnL >= 0 ? '+' : ''}${portPnLPct}%)
${newsContext}

## TONE & FORMAT
- Keep responses under 120 words unless detail is requested
- Use numbers and percentages — be specific
- Give real analysis with appropriate caveats
- Address user as ${profile.name ? profile.name.split(' ')[0] : 'there'} occasionally`;

    try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: 'claude-sonnet-4-20250514',
                max_tokens: 1000,
                system: systemPrompt,
                messages: aiConversation,
            })
        });
        const data  = await res.json();
        const reply = data.content?.map(c => c.text || '').join('') || 'Sorry, I had trouble responding.';
        typingEl.innerHTML = '';
        typingEl.textContent = reply;
        typingEl.classList.remove('typing');
        aiConversation.push({ role: 'assistant', content: reply });
    } catch {
        typingEl.innerHTML = '';
        typingEl.textContent = 'Connection error — please try again.';
        typingEl.classList.remove('typing');
    }

    chatMsgs.scrollTop = chatMsgs.scrollHeight;
}

function appendMessage(role, text, isTyping = false) {
    const now    = new Date();
    const time   = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
    const isUser = role === 'user';

    const row = document.createElement('div');
    row.className = `chat-msg ${role}`;

    const avatar = document.createElement('div');
    avatar.className = 'chat-avatar';
    if (!isUser) {
        avatar.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>`;
    } else {
        const profile = loadProfile();
        if (profile.photo) {
            avatar.style.backgroundImage    = `url(${profile.photo})`;
            avatar.style.backgroundSize     = 'cover';
            avatar.style.backgroundPosition = 'center';
        } else if (profile.name) {
            const initials = profile.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2);
            avatar.textContent = initials;
            avatar.style.color = 'var(--accent)';
            avatar.style.fontSize = '11px';
            avatar.style.fontWeight = '700';
        } else {
            avatar.textContent = 'You';
        }
    }

    const wrap   = document.createElement('div');
    wrap.className = 'chat-bubble-wrap';

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble' + (isTyping ? ' typing' : '');

    if (isTyping) {
        bubble.innerHTML = `<span class="dot-pulse"><span></span><span></span><span></span></span>`;
    } else {
        bubble.textContent = text;
    }

    const ts = document.createElement('div');
    ts.className = 'chat-time';
    ts.textContent = time;

    wrap.appendChild(bubble);
    wrap.appendChild(ts);

    if (isUser) {
        row.appendChild(wrap);
        row.appendChild(avatar);
    } else {
        row.appendChild(avatar);
        row.appendChild(wrap);
    }

    chatMsgs.appendChild(row);
    chatMsgs.scrollTop = chatMsgs.scrollHeight;
    return bubble;
}

// ── Profile ───────────────────────────────────────
const PROFILE_KEY = 'sats_profile';

function loadProfile() {
    try {
        const saved = localStorage.getItem(PROFILE_KEY);
        if (saved) return JSON.parse(saved);
    } catch {}
    return { name: '', nick: '', email: '', currency: 'USD', photo: null };
}

function saveProfile(data) {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(data));
}

function applyProfile(data) {
    el('sidebar-profile-name').textContent = data.name  || 'Your Name';
    el('sidebar-profile-nick').textContent = data.nick  ? `@${data.nick}` : '@nickname';

    const sidebarAv = el('sidebar-avatar');
    if (data.photo) {
        sidebarAv.style.backgroundImage = `url(${data.photo})`;
        sidebarAv.style.backgroundSize  = 'cover';
        sidebarAv.style.backgroundPosition = 'center';
        sidebarAv.innerHTML = '';
    } else if (data.name) {
        const initials = data.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
        sidebarAv.style.backgroundImage = '';
        sidebarAv.innerHTML = `<span style="font-size:13px;font-weight:700;color:var(--accent)">${initials}</span>`;
    } else {
        sidebarAv.style.backgroundImage = '';
        sidebarAv.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    }
}

function populateProfileForm() {
    const data = loadProfile();
    el('field-name').value     = data.name     || '';
    el('field-nick').value     = data.nick     || '';
    el('field-email').value    = data.email    || '';
    el('field-currency').value = data.currency || 'USD';
    updateProfileAvatarUI(data);
    updateProfilePreview();
    applyProfile(data);
}

function updateProfileAvatarUI(data) {
    const large = el('profile-avatar-large');
    if (data.photo) {
        large.style.backgroundImage    = `url(${data.photo})`;
        large.style.backgroundSize     = 'cover';
        large.style.backgroundPosition = 'center';
        large.innerHTML = '';
    } else if (data.name) {
        const initials = data.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
        large.style.backgroundImage = '';
        large.innerHTML = `<span style="font-size:36px;font-weight:700;color:var(--accent)">${initials}</span>`;
    } else {
        large.style.backgroundImage = '';
        large.innerHTML = `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    }

    const prev = el('preview-avatar');
    if (data.photo) {
        prev.style.backgroundImage    = `url(${data.photo})`;
        prev.style.backgroundSize     = 'cover';
        prev.style.backgroundPosition = 'center';
        prev.innerHTML = '';
    } else if (data.name) {
        const initials = data.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
        prev.style.backgroundImage = '';
        prev.innerHTML = `<span style="font-size:10px;font-weight:700;color:var(--accent)">${initials}</span>`;
    } else {
        prev.style.backgroundImage = '';
        prev.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    }
}

function updateProfilePreview() {
    const name = el('field-name').value.trim();
    const nick = el('field-nick').value.trim();
    el('preview-name').textContent = name || 'Your Name';
    el('preview-nick').textContent = nick ? `@${nick}` : '@nickname';
}

['field-name', 'field-nick'].forEach(id => {
    el(id)?.addEventListener('input', () => {
        updateProfilePreview();
        const data = loadProfile();
        data.name = el('field-name').value.trim();
        data.nick = el('field-nick').value.trim();
        updateProfileAvatarUI(data);
    });
});

el('avatar-input')?.addEventListener('change', function () {
    const file = this.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        const data = loadProfile();
        data.photo = e.target.result;
        saveProfile(data);
        updateProfileAvatarUI(data);
        applyProfile(data);
    };
    reader.readAsDataURL(file);
});

document.querySelectorAll('.account-type-option').forEach(opt => {
    opt.addEventListener('click', () => {
        document.querySelectorAll('.account-type-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        opt.querySelector('input[type=radio]').checked = true;
    });
});

el('profile-save-btn')?.addEventListener('click', () => {
    const data = {
        ...loadProfile(),
        name:     el('field-name').value.trim(),
        nick:     el('field-nick').value.trim(),
        email:    el('field-email').value.trim(),
        currency: el('field-currency').value,
    };
    saveProfile(data);
    applyProfile(data);
    syncHeaderUser();
    const toast = el('save-toast');
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2800);
});

el('sidebar-profile-btn')?.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn:not(.nav-sub)').forEach(b => b.classList.remove('active'));
    showTab('profile');
    populateProfileForm();
});

populateProfileForm();

// ── Trade Panel ───────────────────────────────────
let tradeMode     = 'buy';
let tradeType     = 'onetime';
let selectedFreq  = 'daily';
let lockedPrice   = 0;
let lockCountdown = 15;
let lockTimerRef  = null;

const FEE_RATE = 0.01;

function initTradePanel() {
    document.querySelectorAll('.trade-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.trade-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            tradeMode = btn.dataset.mode;
            updateTradePanelMode();
            recalcTrade();
        });
    });

    el('type-onetime').addEventListener('click', () => setTradeType('onetime'));
    el('type-autoinvest').addEventListener('click', () => setTradeType('autoinvest'));
    el('trade-amount-input').addEventListener('input', recalcTrade);

    document.querySelectorAll('.quick-amt').forEach(btn => {
        btn.addEventListener('click', () => {
            el('trade-amount-input').value = btn.dataset.amt;
            recalcTrade();
        });
    });

    document.querySelectorAll('.ai-freq-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.ai-freq-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedFreq = btn.dataset.freq;
            recalcTrade();
        });
    });

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dd = el('ai-start-date');
    if (dd) dd.value = tomorrow.toISOString().split('T')[0];

    el('trade-cta-btn').addEventListener('click', onTradeCTA);
    startPriceLock();
}

function setTradeType(type) {
    tradeType = type;
    el('type-onetime').classList.toggle('active', type === 'onetime');
    el('type-autoinvest').classList.toggle('active', type === 'autoinvest');
    el('autoinvest-options').classList.toggle('show', type === 'autoinvest');
    recalcTrade();
}

function updateTradePanelMode() {
    const isBuy = tradeMode === 'buy';
    el('trade-amount-label').textContent = isBuy ? 'You spend' : 'You send';
    el('trade-fiat-tag').textContent     = isBuy ? 'USD' : 'BTC';
    el('trade-currency-sym').textContent = isBuy ? '$' : '₿';
    el('trade-amount-input').placeholder = isBuy ? '0.00' : '0.00000000';
    el('trade-amount-input').step        = isBuy ? 'any' : '0.00000001';
    el('trade-btc-equiv').closest('.trade-btc-equiv').querySelector('.trade-equiv-label').textContent = 'You receive ≈';
    const ctaBtn = el('trade-cta-btn');
    ctaBtn.classList.toggle('sell-mode', !isBuy);
    el('trade-quick-amounts').style.display = isBuy ? 'flex' : 'none';
}

function recalcTrade() {
    const rawVal = parseFloat(el('trade-amount-input').value);
    const price  = lockedPrice || currentPrice;
    const ctaBtn = el('trade-cta-btn');

    if (!rawVal || rawVal <= 0 || !price) {
        el('trade-btc-equiv').textContent = '— BTC';
        el('trade-fees').classList.remove('show');
        el('trade-price-lock').classList.remove('show');
        ctaBtn.disabled = true;
        ctaBtn.textContent = 'Enter an amount';
        updateAutoInvestProjection(0);
        return;
    }

    let fiatAmt, btcAmt;
    if (tradeMode === 'buy') {
        fiatAmt = rawVal;
        btcAmt  = (fiatAmt / (1 + FEE_RATE)) / price;
    } else {
        btcAmt  = rawVal;
        fiatAmt = rawVal * price * (1 - FEE_RATE);
    }

    const fee   = tradeMode === 'buy' ? fiatAmt * FEE_RATE : btcAmt * price * FEE_RATE;
    const base  = tradeMode === 'buy' ? fiatAmt - fee : fiatAmt + fee;
    const total = fiatAmt;

    el('trade-btc-equiv').textContent = `${btcAmt.toFixed(8)} BTC`;
    el('fee-amount').textContent   = `$${fmt(tradeMode === 'buy' ? base : fiatAmt)}`;
    el('fee-platform').textContent = `$${fmt(fee, 4)}`;
    el('fee-total').textContent    = `$${fmt(total)}`;
    el('trade-fees').classList.add('show');
    el('trade-price-lock').classList.add('show');

    ctaBtn.disabled = false;
    if (tradeType === 'autoinvest') {
        const freqLabel = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }[selectedFreq];
        ctaBtn.textContent = `Schedule ${freqLabel} Plan`;
    } else {
        ctaBtn.textContent = tradeMode === 'buy'
            ? `Buy $${fmt(fiatAmt)} of BTC`
            : `Sell ${btcAmt.toFixed(6)} BTC`;
    }
    ctaBtn.classList.toggle('sell-mode', tradeMode === 'sell');
    updateAutoInvestProjection(fiatAmt);
}

function updateAutoInvestProjection(fiatAmt) {
    const projEl = el('ai-projection-text');
    if (!projEl || !fiatAmt || tradeType !== 'autoinvest') return;
    const price   = lockedPrice || currentPrice || 1;
    const periods = { daily: 365, weekly: 52, monthly: 12 }[selectedFreq];
    const perPeriod = { daily: 'day', weekly: 'week', monthly: 'month' }[selectedFreq];
    const yearlySpend = fiatAmt * periods;
    const yearlyBtc   = yearlySpend / price;
    projEl.textContent = `At $${fmt(fiatAmt)}/${perPeriod} you'd accumulate ≈ ${yearlyBtc.toFixed(6)} BTC/year ($${fmt(yearlySpend)} total)`;
}

function startPriceLock() {
    lockPrice();
    lockTimerRef = setInterval(lockPrice, 15_000);
}

function lockPrice() {
    lockedPrice   = currentPrice;
    lockCountdown = 15;
    const lockedEl = el('trade-locked-price');
    if (lockedEl && lockedPrice) lockedEl.textContent = `$${fmt(lockedPrice)}`;
    const barEl = el('price-lock-bar');
    if (barEl) {
        barEl.style.transition = 'none';
        barEl.style.width = '100%';
        requestAnimationFrame(() => {
            barEl.style.transition = `width 15s linear`;
            barEl.style.width = '0%';
        });
    }
    clearInterval(window._lockCountdownRef);
    window._lockCountdownRef = setInterval(() => {
        lockCountdown--;
        const timerEl = el('price-lock-timer');
        if (timerEl) timerEl.textContent = `Refreshes in ${lockCountdown}s`;
        if (lockCountdown <= 0) clearInterval(window._lockCountdownRef);
    }, 1_000);
    recalcTrade();
}

function onTradeCTA() {
    const amount = parseFloat(el('trade-amount-input').value);
    if (!amount) return;
    const btn  = el('trade-cta-btn');
    const orig = btn.textContent;

    if (tradeType === 'autoinvest') {
        btn.textContent = '✓ Plan Scheduled!';
        btn.style.background = '#10b981';
        setTimeout(() => {
            btn.textContent = orig;
            btn.style.background = '';
            el('trade-amount-input').value = '';
            recalcTrade();
        }, 2500);
        return;
    }

    btn.textContent = 'Confirming…';
    btn.disabled    = true;
    setTimeout(() => {
        btn.textContent = tradeMode === 'buy' ? '✓ Order Placed!' : '✓ Sale Confirmed!';
        btn.style.background = '#10b981';
        setTimeout(() => {
            btn.textContent  = orig;
            btn.style.background = '';
            btn.disabled = false;
            el('trade-amount-input').value = '';
            recalcTrade();
        }, 2500);
    }, 1200);
}

// ── Trade Modal ───────────────────────────────────
function openTradeModal(mode) {
    const modal = el('trade-modal');
    modal.style.display = 'flex';
    setTimeout(() => modal.classList.add('open'), 10);
    document.querySelectorAll('.trade-tab').forEach(b => b.classList.remove('active'));
    const btn = el(`trade-tab-${mode}`);
    if (btn) { btn.classList.add('active'); tradeMode = mode; updateTradePanelMode(); recalcTrade(); }
}

function closeTradeModal() {
    const modal = el('trade-modal');
    modal.classList.remove('open');
    setTimeout(() => { modal.style.display = 'none'; }, 200);
    el('trade-amount-input').value = '';
    recalcTrade();
}

el('open-buy-btn')?.addEventListener('click', () => openTradeModal('buy'));
el('open-sell-btn')?.addEventListener('click', () => openTradeModal('sell'));
el('modal-close')?.addEventListener('click', closeTradeModal);
el('trade-modal')?.addEventListener('click', e => { if (e.target === el('trade-modal')) closeTradeModal(); });

el('see-all-orders')?.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn:not(.nav-sub)').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
    el('tab-reports')?.classList.add('active');
    renderPayoutsTable(PAYOUTS);
});

function syncHeaderUser() {
    const profile = loadProfile();
    const huEl = el('header-username');
    if (huEl) huEl.textContent = profile.name || 'Your Name';
    const haEl = el('header-avatar');
    if (!haEl) return;
    if (profile.photo) {
        haEl.style.cssText = `background-image:url(${profile.photo});background-size:cover;background-position:center;`;
        haEl.innerHTML = '';
    } else if (profile.name) {
        haEl.style.cssText = '';
        haEl.textContent = profile.name.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
    } else {
        haEl.style.cssText = '';
        haEl.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    }
}

// ── Init ──────────────────────────────────────────
setupNav();
fetchPriceREST().then(ok => {
    if (!ok) setConnectionStatus('stale');
    initTradePanel();
});
connectBinance();
fetchChart(1);
fetchMempoolFees();
fetchGlobalStats();
renderPayoutsTable(PAYOUTS);
renderOrdersTable();
syncHeaderUser();
setInterval(fetchMempoolFees, 30_000);
setInterval(fetchGlobalStats, 120_000);