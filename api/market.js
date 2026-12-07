// Vercel Serverless Function: GET /api/market
// Gom dữ liệu giá vàng, dầu thô, xăng RBOB và tỷ giá USD/VND từ các nguồn công khai,
// trả về một JSON duy nhất (có cache ở CDN của Vercel 10 phút).

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const SYMBOLS = {
  gold: 'GC=F', // Vàng COMEX, USD/ounce
  brent: 'BZ=F', // Dầu Brent, USD/thùng
  wti: 'CL=F', // Dầu WTI, USD/thùng
  gasoline: 'RB=F', // Xăng RBOB New York, USD/gallon
};

async function getJSON(url, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} từ ${new URL(url).host}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

// Lịch sử giá theo ngày từ Yahoo Finance (1 năm)
async function yahoo(symbol, range = '1y') {
  const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
  let data;
  try {
    data = await getJSON('https://query1.finance.yahoo.com' + path);
  } catch {
    data = await getJSON('https://query2.finance.yahoo.com' + path);
  }
  const res = data?.chart?.result?.[0];
  if (!res) throw new Error(`Không có dữ liệu cho ${symbol}`);
  const ts = res.timestamp || [];
  const close = res.indicators?.quote?.[0]?.close || [];
  const points = [];
  ts.forEach((t, i) => {
    const v = close[i];
    if (v != null && Number.isFinite(v)) points.push([t * 1000, Math.round(v * 10000) / 10000]);
  });
  const meta = res.meta || {};
  const price = meta.regularMarketPrice ?? points.at(-1)?.[1];
  // Nếu điểm cuối là phiên hiện tại thì so với điểm áp chót
  if (points.length) points[points.length - 1][1] = price;
  return {
    symbol,
    currency: meta.currency || 'USD',
    price,
    prev: points.length > 1 ? points.at(-2)[1] : null,
    time: (meta.regularMarketTime || 0) * 1000,
    points,
  };
}

async function goldSpot() {
  const d = await getJSON('https://api.gold-api.com/price/XAU');
  return { price: d.price, time: Date.parse(d.updatedAt) || Date.now() };
}

async function usdVnd() {
  const d = await getJSON('https://open.er-api.com/v6/latest/USD');
  if (d.result !== 'success' || !d.rates?.VND) throw new Error('Không lấy được tỷ giá');
  return { rate: d.rates.VND, time: (d.time_last_update_unix || 0) * 1000 };
}

export default async function handler(req, res) {
  const keys = Object.keys(SYMBOLS);
  const settled = await Promise.allSettled([
    ...keys.map((k) => yahoo(SYMBOLS[k])),
    goldSpot(),
    usdVnd(),
  ]);

  const out = { generatedAt: Date.now(), errors: {} };
  keys.forEach((k, i) => {
    const s = settled[i];
    if (s.status === 'fulfilled') out[k] = s.value;
    else out.errors[k] = String(s.reason?.message || s.reason);
  });
  const [spot, fx] = settled.slice(keys.length);
  if (spot.status === 'fulfilled') out.goldSpot = spot.value;
  else out.errors.goldSpot = String(spot.reason?.message || spot.reason);
  if (fx.status === 'fulfilled') out.fx = fx.value;
  else out.errors.fx = String(fx.reason?.message || fx.reason);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1800');
  res.end(JSON.stringify(out));
}
