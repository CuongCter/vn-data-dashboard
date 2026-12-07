// Bảng dữ liệu hằng ngày — thời tiết (Open-Meteo, gọi trực tiếp) + giá cả (/api/market)

const $ = (s, r = document) => r.querySelector(s);
const tip = $('#tip');
const TZ = 'Asia/Ho_Chi_Minh';
const REFRESH_MS = 10 * 60 * 1000;
const OZ_TO_LUONG = 37.5 / 31.1034768; // 1 lượng = 37,5 g; 1 troy ounce = 31,1035 g
const GALLON_L = 3.785411784;

const CITIES = [
  { id: 'hn', name: 'Hà Nội', lat: 21.0285, lon: 105.8542 },
  { id: 'hcm', name: 'TP. Hồ Chí Minh', lat: 10.7769, lon: 106.7009 },
  { id: 'dn', name: 'Đà Nẵng', lat: 16.0544, lon: 108.2022 },
  { id: 'hp', name: 'Hải Phòng', lat: 20.8449, lon: 106.6881 },
  { id: 'ct', name: 'Cần Thơ', lat: 10.0452, lon: 105.7469 },
  { id: 'hue', name: 'Huế', lat: 16.4637, lon: 107.5909 },
  { id: 'nt', name: 'Nha Trang', lat: 12.2388, lon: 109.1967 },
  { id: 'dl', name: 'Đà Lạt', lat: 11.9404, lon: 108.4583 },
];

const WMO = {
  0: ['Trời quang', '☀️'], 1: ['Ít mây', '🌤️'], 2: ['Có mây', '⛅'], 3: ['Nhiều mây', '☁️'],
  45: ['Sương mù', '🌫️'], 48: ['Sương mù', '🌫️'],
  51: ['Mưa phùn nhẹ', '🌦️'], 53: ['Mưa phùn', '🌦️'], 55: ['Mưa phùn dày', '🌧️'],
  56: ['Mưa phùn lạnh', '🌧️'], 57: ['Mưa phùn lạnh', '🌧️'],
  61: ['Mưa nhỏ', '🌦️'], 63: ['Mưa vừa', '🌧️'], 65: ['Mưa to', '🌧️'],
  66: ['Mưa lạnh', '🌧️'], 67: ['Mưa lạnh to', '🌧️'],
  71: ['Tuyết nhẹ', '🌨️'], 73: ['Tuyết', '🌨️'], 75: ['Tuyết dày', '🌨️'], 77: ['Hạt tuyết', '🌨️'],
  80: ['Mưa rào nhẹ', '🌦️'], 81: ['Mưa rào', '🌧️'], 82: ['Mưa rào rất to', '⛈️'],
  85: ['Mưa tuyết', '🌨️'], 86: ['Mưa tuyết to', '🌨️'],
  95: ['Dông', '⛈️'], 96: ['Dông, mưa đá', '⛈️'], 99: ['Dông, mưa đá lớn', '⛈️'],
};
const wmo = (c) => WMO[c] || ['—', '🌡️'];

// ---------- tiện ích ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nfCache = {};
const fmt = (v, d = 0) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const k = d;
  nfCache[k] ??= new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
  return nfCache[k].format(v);
};
const dtf = (opts) => new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, ...opts });
const fDayMonth = dtf({ day: '2-digit', month: '2-digit' });
const fMonthYear = dtf({ month: '2-digit', year: '2-digit' });
const fFullDate = dtf({ weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const fHour = dtf({ hour: '2-digit', minute: '2-digit', hour12: false });
const fWeekday = dtf({ weekday: 'short' });
const fHourDay = dtf({ weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

const store = {
  get(k, def) { try { const v = localStorage.getItem('dash:' + k); return v == null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem('dash:' + k, JSON.stringify(v)); } catch {} },
};

// Giờ địa phương Open-Meteo ("2026-12-07T14:00") -> timestamp
const parseLocal = (s) => Date.parse(s.length === 10 ? `${s}T00:00:00+07:00` : `${s}:00+07:00`);

function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const step0 = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const e = step0 / mag;
  const step = (e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { lo, hi, ticks };
}

function nearest(points, x) {
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (points[mid][0] < x) lo = mid; else hi = mid; }
  return Math.abs(points[lo][0] - x) <= Math.abs(points[hi][0] - x) ? points[lo] : points[hi];
}

// ---------- biểu đồ đường (SVG thuần, có crosshair + tooltip) ----------
function lineChart(el, cfg) {
  el._cfg = cfg;
  if (!el._ro) { el._ro = new ResizeObserver(() => drawChart(el)); el._ro.observe(el); }
  drawChart(el);
}
function chartMessage(el, text) {
  el._cfg = null;
  el.innerHTML = `<div class="msg">${esc(text)}</div>`;
}

function drawChart(el) {
  const cfg = el._cfg;
  if (!cfg) return;
  const W = el.clientWidth, H = el.clientHeight;
  if (!W || !H) return;
  const series = cfg.series.filter((s) => s.points && s.points.length);
  if (!series.length) { el.innerHTML = '<div class="msg">Không có dữ liệu</div>'; return; }
  const multi = series.length > 1;
  const m = { t: 10, r: multi ? 58 : 12, b: 24, l: cfg.left ?? 46 };
  const iw = Math.max(10, W - m.l - m.r), ih = Math.max(10, H - m.t - m.b);

  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const s of series) for (const [x, y] of s.points) {
    if (x < xmin) xmin = x; if (x > xmax) xmax = x;
    if (y < ymin) ymin = y; if (y > ymax) ymax = y;
  }
  const { lo, hi, ticks } = niceTicks(ymin, ymax, 4);
  const X = (x) => m.l + (xmax === xmin ? iw / 2 : ((x - xmin) / (xmax - xmin)) * iw);
  const Y = (y) => m.t + ih - ((y - lo) / (hi - lo)) * ih;

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.label || '')}">`;
  ticks.forEach((t, i) => {
    const y = Y(t).toFixed(1);
    svg += `<line class="${i === 0 ? 'base-line' : 'grid-line'}" x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}"/>`;
    svg += `<text x="${m.l - 8}" y="${+y + 4}" text-anchor="end">${esc(cfg.fmtY(t))}</text>`;
  });
  if (cfg.xTicks) {
    for (const xv of cfg.xTicks(xmin, xmax, iw)) {
      const x = X(xv);
      const anchor = x - m.l < 30 ? 'start' : m.l + iw - x < 30 ? 'end' : 'middle';
      svg += `<line class="grid-line" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${m.t}" y2="${m.t + ih}" stroke-dasharray="2 3"/>`;
      svg += `<text x="${x.toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${esc(cfg.fmtX(xv))}</text>`;
    }
  } else {
    const n = Math.max(2, Math.min(7, Math.floor(iw / 85)));
    for (let i = 0; i < n; i++) {
      const xv = xmin + ((xmax - xmin) * i) / (n - 1);
      const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
      svg += `<text x="${X(xv).toFixed(1)}" y="${H - 6}" text-anchor="${anchor}">${esc(cfg.fmtX(xv))}</text>`;
    }
  }
  for (const s of series) {
    const d = s.points.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
    svg += `<path class="series" d="${d}" style="stroke:${s.color}"/>`;
  }
  const ends = series.map((s) => ({ s, x: X(s.points.at(-1)[0]), y: Y(s.points.at(-1)[1]) }));
  for (const e of ends) svg += `<circle class="dot" cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="4" style="fill:${e.s.color}"/>`;
  if (multi) {
    const labs = ends.map((e) => ({ ...e, ly: e.y })).sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < labs.length; i++) if (labs[i].ly - labs[i - 1].ly < 14) labs[i].ly = labs[i - 1].ly + 14;
    for (const e of labs) svg += `<text class="end-label" x="${(e.x + 8).toFixed(1)}" y="${(e.ly + 4).toFixed(1)}">${esc(e.s.short || e.s.name)}</text>`;
  }
  svg += `<line class="cross" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" visibility="hidden"/>`;
  for (const s of series) svg += `<circle class="dot hov" r="4.5" style="fill:${s.color}" visibility="hidden"/>`;
  svg += `<rect class="hit" x="${m.l - 6}" y="0" width="${iw + 12}" height="${H}" fill="transparent"/></svg>`;
  el.innerHTML = svg;

  const svgEl = el.querySelector('svg');
  const cross = svgEl.querySelector('.cross');
  const hov = [...svgEl.querySelectorAll('.hov')];
  const hit = svgEl.querySelector('.hit');
  const hide = () => {
    cross.setAttribute('visibility', 'hidden');
    hov.forEach((h) => h.setAttribute('visibility', 'hidden'));
    tip.hidden = true;
  };
  const move = (ev) => {
    const r = svgEl.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (W / r.width);
    const xv = xmin + ((px - m.l) / iw) * (xmax - xmin);
    const base = nearest(series[0].points, xv);
    const xp = X(base[0]).toFixed(1);
    cross.setAttribute('x1', xp); cross.setAttribute('x2', xp); cross.setAttribute('visibility', 'visible');
    const rows = series.map((s, i) => {
      const p = nearest(s.points, base[0]);
      hov[i].setAttribute('cx', X(p[0]).toFixed(1)); hov[i].setAttribute('cy', Y(p[1]).toFixed(1));
      hov[i].setAttribute('visibility', 'visible');
      return `<div class="t-row"><span><i style="background:${s.color}"></i>${esc(s.name)}</span><b>${esc((cfg.fmtTip || cfg.fmtY)(p[1]))}</b></div>`;
    }).join('');
    const extra = cfg.tipExtra ? cfg.tipExtra(base[0]) : '';
    tip.innerHTML = `<div class="t-head">${esc((cfg.fmtTipX || cfg.fmtX)(base[0]))}</div>${rows}${extra}`;
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = ev.clientX + 14;
    if (left + tw > innerWidth - 8) left = ev.clientX - tw - 14;
    let top = ev.clientY - th - 12;
    if (top < 8) top = ev.clientY + 16;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = top + 'px';
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', hide);
}

function renderTable(el, cols, rows) {
  el.innerHTML = `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

// ---------- THỜI TIẾT ----------
const citySel = $('#city');
citySel.innerHTML = CITIES.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
citySel.value = store.get('city', 'hn');
if (!CITIES.some((c) => c.id === citySel.value)) citySel.value = 'hn';
citySel.addEventListener('change', () => { store.set('city', citySel.value); loadWeather(); });

function aqiInfo(v) {
  if (v == null) return null;
  if (v <= 50) return ['Tốt', '#0aac23'];
  if (v <= 100) return ['Trung bình', '#fbb315'];
  if (v <= 150) return ['Kém (nhóm nhạy cảm)', '#f18a59'];
  if (v <= 200) return ['Xấu', '#dc3c3d'];
  if (v <= 300) return ['Rất xấu', '#8e44ad'];
  return ['Nguy hại', '#7e0023'];
}

async function loadWeather() {
  const city = CITIES.find((c) => c.id === citySel.value) || CITIES[0];
  const q = new URLSearchParams({
    latitude: city.lat, longitude: city.lon, timezone: 'Asia/Bangkok', forecast_days: 7,
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max',
  });
  const aq = new URLSearchParams({ latitude: city.lat, longitude: city.lon, current: 'us_aqi,pm2_5', timezone: 'Asia/Bangkok' });
  const [wxR, aqR] = await Promise.allSettled([
    fetch('https://api.open-meteo.com/v1/forecast?' + q).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
    fetch('https://air-quality-api.open-meteo.com/v1/air-quality?' + aq).then((r) => (r.ok ? r.json() : null)),
  ]);
  if (wxR.status !== 'fulfilled') {
    $('#wx-now').innerHTML = `<p class="err">Không tải được dữ liệu thời tiết (${esc(wxR.reason?.message)}).</p>`;
    chartMessage($('#wx-chart'), 'Không tải được dữ liệu');
    $('#wx-days').innerHTML = '';
    return;
  }
  const wx = wxR.value;
  const air = aqR.status === 'fulfilled' ? aqR.value?.current : null;
  const c = wx.current;
  const [cond, icon] = wmo(c.weather_code);
  const aqi = aqiInfo(air?.us_aqi);

  $('#wx-now').innerHTML = `
    <p class="city">${esc(city.name)} · lúc ${esc(fHour.format(parseLocal(c.time)))}</p>
    <p class="temp">${fmt(c.temperature_2m, 1)}°</p>
    <p class="cond">${icon} ${esc(cond)}</p>
    <dl>
      <div><dt>Cảm giác như</dt><dd>${fmt(c.apparent_temperature, 1)}°C</dd></div>
      <div><dt>Độ ẩm</dt><dd>${fmt(c.relative_humidity_2m)}%</dd></div>
      <div><dt>Gió</dt><dd>${fmt(c.wind_speed_10m, 1)} km/h</dd></div>
      <div><dt>Lượng mưa</dt><dd>${fmt(c.precipitation, 1)} mm</dd></div>
      <div><dt>Chất lượng không khí (AQI)</dt><dd>${aqi ? `<span class="aqi"><i style="background:${aqi[1]}"></i>${fmt(air.us_aqi)} · ${esc(aqi[0])}</span>` : '—'}</dd></div>
      <div><dt>Bụi mịn PM2.5</dt><dd>${air?.pm2_5 != null ? fmt(air.pm2_5, 1) + ' µg/m³' : '—'}</dd></div>
    </dl>`;

  // 48 giờ tới
  const h = wx.hourly;
  const now = parseLocal(c.time) - 3600e3;
  const pts = [], rain = new Map(), codes = new Map();
  h.time.forEach((t, i) => {
    const ts = parseLocal(t);
    if (ts >= now && pts.length < 49 && h.temperature_2m[i] != null) {
      pts.push([ts, h.temperature_2m[i]]);
      rain.set(ts, h.precipitation_probability?.[i]);
      codes.set(ts, h.weather_code?.[i]);
    }
  });
  lineChart($('#wx-chart'), {
    label: `Nhiệt độ 48 giờ tới tại ${city.name}`,
    left: 34,
    series: [{ name: 'Nhiệt độ', color: 'var(--series-1)', points: pts }],
    fmtY: (v) => fmt(v) + '°',
    fmtTip: (v) => fmt(v, 1) + '°C',
    fmtTipX: (t) => fHourDay.format(t).replace(',', ''),
    // Vạch chia tròn giờ theo giờ Việt Nam (UTC+7): mỗi 6/12 giờ tùy độ rộng
    xTicks: (a, b, w) => {
      const step = (w < 420 ? 12 : 6) * 3600e3;
      const off = 7 * 3600e3;
      const out = [];
      for (let t = Math.ceil((a + off) / step) * step - off; t <= b; t += step) out.push(t);
      return out;
    },
    fmtX: (t) => {
      const hh = new Date(t + 7 * 3600e3).getUTCHours();
      return hh === 0 ? `${fWeekday.format(t)} ${fDayMonth.format(t)}` : `${hh}h`;
    },
    tipExtra: (t) => {
      const [cnd] = wmo(codes.get(t));
      const r = rain.get(t);
      return `<div class="t-row"><span>Khả năng mưa</span><b>${r != null ? fmt(r) + '%' : '—'}</b></div><div class="t-row"><span>${esc(cnd)}</span></div>`;
    },
  });

  // 7 ngày
  const d = wx.daily;
  $('#wx-days').innerHTML = d.time.map((t, i) => {
    const ts = parseLocal(t);
    const [cnd, ic] = wmo(d.weather_code[i]);
    const name = i === 0 ? 'Hôm nay' : `${fWeekday.format(ts)} ${fDayMonth.format(ts)}`;
    return `<div class="day" title="${esc(cnd)}">
      <div class="dname">${esc(name)}</div>
      <div class="icon" aria-hidden="true">${ic}</div>
      <div class="sr-only">${esc(cnd)}</div>
      <div class="range">${fmt(d.temperature_2m_max[i])}° <span>/ ${fmt(d.temperature_2m_min[i])}°</span></div>
      <div class="rain">💧 ${fmt(d.precipitation_probability_max?.[i])}% · ${fmt(d.precipitation_sum?.[i], 1)} mm</div>
    </div>`;
  }).join('');
}

// ---------- GIÁ CẢ ----------
let market = null;
let rangeDays = store.get('range', 90);
const rangeEl = $('#range');
const syncRange = () => rangeEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.days === rangeDays)));
rangeEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-days]');
  if (!b) return;
  rangeDays = +b.dataset.days;
  store.set('range', rangeDays);
  syncRange();
  renderMarket();
});
syncRange();

const RANGE_NAME = { 30: '1 tháng', 90: '3 tháng', 180: '6 tháng', 365: '1 năm' };
const sliceDays = (pts, days) => {
  if (!pts?.length) return [];
  const cut = pts.at(-1)[0] - days * 864e5;
  return pts.filter((p) => p[0] >= cut);
};
const pct = (a, b) => (a != null && b ? ((a - b) / b) * 100 : null);

function deltaHTML(p, suffix) {
  if (p == null || !Number.isFinite(p)) return `<div class="delta flat">—</div>`;
  const cls = Math.abs(p) < 0.005 ? 'flat' : p > 0 ? 'up' : 'down';
  const arrow = cls === 'up' ? '▲' : cls === 'down' ? '▼' : '■';
  const word = cls === 'up' ? 'tăng' : cls === 'down' ? 'giảm' : 'đứng giá';
  return `<div class="delta ${cls}"><span aria-hidden="true">${arrow}</span> <span class="sr-only">${word}</span>${fmt(Math.abs(p), 2)}%${suffix ? ` <span class="muted">${esc(suffix)}</span>` : ''}</div>`;
}
const rangeDelta = (pts) => {
  if (!pts.length) return '';
  const p = pct(pts.at(-1)[1], pts[0][1]);
  if (p == null) return '';
  return `${p >= 0 ? '+' : '−'}${fmt(Math.abs(p), 1)}% trong ${RANGE_NAME[rangeDays]}`;
};

function tile(label, valueHTML, deltaH) {
  return `<div class="tile"><div class="label">${esc(label)}</div><div class="value">${valueHTML}</div>${deltaH}</div>`;
}

// ---------- đơn vị tiền tệ: VNĐ (mặc định) hoặc USD gốc ----------
const BARREL_L = 158.987294928; // 1 thùng dầu = 158,987 lít
const UNITS = {
  gold: {
    usd: { unit: 'USD/ounce', d: 2, axisD: 0, conv: (v) => v },
    vnd: { unit: 'triệu đ/lượng', d: 2, axisD: 0, conv: (v, fx) => (v * OZ_TO_LUONG * fx) / 1e6 },
  },
  oil: {
    usd: { unit: 'USD/thùng', d: 2, axisD: 0, conv: (v) => v },
    vnd: { unit: 'đ/lít', d: 0, axisD: 0, conv: (v, fx) => (v / BARREL_L) * fx },
  },
  gas: {
    usd: { unit: 'USD/gallon', d: 3, axisD: 2, conv: (v) => v },
    vnd: { unit: 'đ/lít', d: 0, axisD: 0, conv: (v, fx) => (v / GALLON_L) * fx },
  },
};
let currency = store.get('cur', 'vnd') === 'usd' ? 'usd' : 'vnd';
const curEl = $('#cur');
const syncCur = () => curEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cur === currency)));
curEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-cur]');
  if (!b) return;
  currency = b.dataset.cur;
  store.set('cur', currency);
  syncCur();
  renderMarket();
});
syncCur();

// Đơn vị đang hiển thị (không có tỷ giá thì buộc về USD) và đơn vị còn lại để tham chiếu
const unitsFor = (kind, fx) => {
  const cur = fx ? currency : 'usd';
  return { main: UNITS[kind][cur], alt: fx ? UNITS[kind][cur === 'vnd' ? 'usd' : 'vnd'] : null };
};

function priceTile(label, kind, usd, pctVal, fx) {
  if (usd == null) return tile(label, '—', deltaHTML(null));
  const { main, alt } = unitsFor(kind, fx);
  const altLine = alt ? `<div class="alt">≈ ${fmt(alt.conv(usd, fx), alt.d)} ${esc(alt.unit)}</div>` : '';
  return tile(label, `${fmt(main.conv(usd, fx), main.d)} <small>${esc(main.unit)}</small>`, altLine + deltaHTML(pctVal, 'phiên trước'));
}

function renderMarket() {
  const m = market;
  if (!m) return;
  const fx = m.fx?.rate;
  const goldPrice = m.goldSpot?.price ?? m.gold?.price;
  const goldPct = m.gold ? pct(m.gold.price, m.gold.prev) : null;

  const tiles = [
    priceTile('Vàng thế giới', 'gold', goldPrice, goldPct, fx),
    priceTile('Dầu Brent', 'oil', m.brent?.price, m.brent && pct(m.brent.price, m.brent.prev), fx),
    priceTile('Dầu WTI', 'oil', m.wti?.price, m.wti && pct(m.wti.price, m.wti.prev), fx),
    priceTile('Xăng RBOB (bán buôn)', 'gas', m.gasoline?.price, m.gasoline && pct(m.gasoline.price, m.gasoline.prev), fx),
    tile('Tỷ giá USD/VND', fx ? `${fmt(fx)} <small>đ</small>` : '—', `<div class="delta flat">cập nhật ${m.fx?.time ? esc(fDayMonth.format(m.fx.time)) : '—'}</div>`),
  ];
  $('#tiles').innerHTML = tiles.join('');
  $('#cur-note').hidden = !(fx && currency === 'vnd');

  const fmtX = (t) => (rangeDays > 180 ? fMonthYear.format(t) : fDayMonth.format(t));
  const fmtTipX = (t) => fFullDate.format(t);

  // Vẽ một biểu đồ giá theo đơn vị đang chọn; tooltip và bảng kèm đơn vị còn lại
  function priceChart(key, kind, title, seriesDefs, errMsg) {
    const { main, alt } = unitsFor(kind, fx);
    const toMain = ([t, v]) => [t, main.conv(v, fx)];
    const raw = seriesDefs.map((s) => ({ ...s, raw: sliceDays(s.points, rangeDays) })).filter((s) => s.raw.length);
    $(`#${key}-unit`).textContent = main.unit;
    $(`#${key}-delta`).textContent = raw.length ? (raw.length > 1 ? raw[0].name + ' ' : '') + rangeDelta(raw[0].raw) : '';
    const legend = $(`#${key}-legend`);
    if (legend) legend.innerHTML = raw.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');
    if (!raw.length) { chartMessage($(`#${key}-chart`), errMsg); $(`#${key}-table`).innerHTML = ''; return; }

    const rawByT = raw.map((s) => new Map(s.raw));
    lineChart($(`#${key}-chart`), {
      label: `${title}, ${main.unit}`,
      left: main.conv(raw[0].raw.at(-1)[1], fx) >= 1000 ? 54 : 46,
      series: raw.map((s) => ({ name: s.name, color: s.color, points: s.raw.map(toMain) })),
      fmtY: (v) => fmt(v, main.axisD),
      fmtTip: (v) => `${fmt(v, main.d)} ${main.unit}`,
      fmtX, fmtTipX,
      tipExtra: alt
        ? (t) => raw.map((s, i) => {
            const v = rawByT[i].get(t);
            return v == null ? '' : `<div class="t-row"><span class="muted">≈ ${raw.length > 1 ? esc(s.name) : 'tương đương'}</span><b class="muted">${fmt(alt.conv(v, fx), alt.d)} ${esc(alt.unit)}</b></div>`;
          }).join('')
        : null,
    });

    // Bảng: mỗi chuỗi một cột theo đơn vị đang chọn; một chuỗi thì thêm cột đơn vị còn lại
    const cols = ['Ngày', ...raw.map((s) => (raw.length > 1 ? `${s.name} (${main.unit})` : main.unit))];
    if (raw.length === 1 && alt) cols.push(alt.unit);
    const rows = [...raw[0].raw].reverse().map(([t, v]) => {
      const r = [fFullDate.format(t), ...raw.map((s, i) => {
        const sv = i === 0 ? v : nearest(s.raw, t)[1];
        return fmt(main.conv(sv, fx), main.d);
      })];
      if (raw.length === 1 && alt) r.push(fmt(alt.conv(v, fx), alt.d));
      return r;
    });
    renderTable($(`#${key}-table`), cols, rows);
  }

  priceChart('gold', 'gold', 'Giá vàng thế giới', [{ name: 'Vàng (COMEX)', color: 'var(--series-1)', points: m.gold?.points }],
    'Không tải được giá vàng' + (m.errors?.gold ? ` (${m.errors.gold})` : ''));
  priceChart('oil', 'oil', 'Giá dầu thô Brent và WTI', [
    { name: 'Brent', color: 'var(--series-1)', points: m.brent?.points },
    { name: 'WTI', color: 'var(--series-2)', points: m.wti?.points },
  ], 'Không tải được giá dầu');
  priceChart('gas', 'gas', 'Giá xăng RBOB', [{ name: 'Xăng RBOB', color: 'var(--series-1)', points: m.gasoline?.points }],
    'Không tải được giá xăng' + (m.errors?.gasoline ? ` (${m.errors.gasoline})` : ''));
}

async function loadMarket() {
  try {
    const r = await fetch('/api/market', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    market = await r.json();
    renderMarket();
  } catch (e) {
    if (!market) {
      $('#tiles').innerHTML = `<p class="err">Không tải được dữ liệu giá (${esc(e.message)}).</p>`;
      ['#gold-chart', '#oil-chart', '#gas-chart'].forEach((s) => chartMessage($(s), 'Không tải được dữ liệu'));
    }
  }
}

// ---------- điều khiển chung ----------
const refreshBtn = $('#refresh');
async function refreshAll() {
  refreshBtn.disabled = true;
  refreshBtn.textContent = 'Đang tải…';
  await Promise.allSettled([loadWeather(), loadMarket()]);
  refreshBtn.disabled = false;
  refreshBtn.textContent = 'Làm mới';
  $('#updated').textContent = 'Cập nhật lúc ' + fHour.format(Date.now());
}
refreshBtn.addEventListener('click', refreshAll);

const root = document.documentElement;
const savedTheme = store.get('theme', null);
if (savedTheme) root.dataset.theme = savedTheme;
$('#theme').addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  store.set('theme', root.dataset.theme);
});

refreshAll();
setInterval(() => { if (!document.hidden) refreshAll(); }, REFRESH_MS);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && market && Date.now() - market.generatedAt > REFRESH_MS) refreshAll();
});
