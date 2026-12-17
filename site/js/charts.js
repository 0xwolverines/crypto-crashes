const DAY = 86400000;

function seriesColor(index) {
  return cssVar(`--series-${(index % 8) + 1}`);
}

function chartType(width) {
  const size = width < 300 ? 10 : width < 570 ? 11 : 12;
  const face = cssVar("--font-mono");
  return { size, font: `${size}px ${face}` };
}

function withAlpha(color, alpha) {
  return `${color}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
}

function fillUnder(ctx, segs, xOf, yOf, bottom, color) {
  ctx.save();
  for (const seg of segs) {
    if (seg.length < 2) continue;
    const top = Math.min(...seg.map((p) => yOf(p.v)));
    const grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, withAlpha(color, 0.32));
    grad.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(xOf(seg[0].t), bottom);
    for (const p of seg) ctx.lineTo(xOf(p.t), yOf(p.v));
    ctx.lineTo(xOf(seg[seg.length - 1].t), bottom);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function strokeGlow(ctx, segs, xOf, yOf, color, width) {
  ctx.save();
  ctx.shadowColor = withAlpha(color, 0.35);
  ctx.shadowBlur = 6;
  strokeSegs(ctx, segs, xOf, yOf, color, width);
  ctx.restore();
}

export const HALVINGS = [
  { id: 1, date: "2012-11-28" },
  { id: 2, date: "2016-07-09" },
  { id: 3, date: "2020-05-11" },
  { id: 4, date: "2024-04-20" },
];

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#102033";
}

function prep(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 8 || h < 8) return null;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const type = chartType(w);
  ctx.font = type.font;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  return { ctx, w, h, fontSize: type.size };
}

function parseT(d) {
  return Date.parse(`${d}T00:00:00Z`);
}

function segments(dates, values, gapDays = 3) {
  const segs = [];
  let cur = [];
  for (let i = 0; i < dates.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) {
      if (cur.length) segs.push(cur);
      cur = [];
      continue;
    }
    const t = parseT(dates[i]);
    if (cur.length && t - cur[cur.length - 1].t > gapDays * DAY) {
      segs.push(cur);
      cur = [];
    }
    cur.push({ t, v, i, date: dates[i] });
  }
  if (cur.length) segs.push(cur);
  return segs;
}

function xScale(t0, t1, x0, x1) {
  const span = t1 - t0;
  if (!(span > 0)) return () => (x0 + x1) / 2;
  return (t) => x0 + ((t - t0) / span) * (x1 - x0);
}

function yLin(v0, v1, y0, y1) {
  const span = v1 - v0;
  if (span === 0) return () => (y0 + y1) / 2;
  return (v) => y0 + ((v1 - v) / span) * (y1 - y0);
}

function yLog(v0, v1, y0, y1) {
  const a = Math.log(v0);
  const b = Math.log(v1);
  if (!(b > a) || !(v0 > 0)) return () => (y0 + y1) / 2;
  return (v) => y0 + ((b - Math.log(Math.max(v, v0))) / (b - a)) * (y1 - y0);
}

function strokeSegs(ctx, segs, xOf, yOf, color, width) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const seg of segs) {
    if (!seg.length) continue;
    if (seg.length === 1) {
      const x = xOf(seg[0].t);
      const y = yOf(seg[0].v);
      ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
      continue;
    }
    ctx.moveTo(xOf(seg[0].t), yOf(seg[0].v));
    for (let i = 1; i < seg.length; i++) ctx.lineTo(xOf(seg[i].t), yOf(seg[i].v));
  }
  ctx.stroke();
  ctx.restore();
}

function yearTicks(t0, t1, plotW) {
  const y0 = new Date(t0).getUTCFullYear();
  const y1 = new Date(t1).getUTCFullYear();
  const span = Math.max(1, y1 - y0);
  let step = 1;
  if ((plotW < 520 && span > 5) || span > 10) step = 2;
  if ((plotW < 420 && span > 10) || span > 18) step = 4;
  while (plotW * step / span < 37) step++;
  const ticks = [];
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
    const t = Date.UTC(y, 0, 1);
    if (t >= t0 && t <= t1) ticks.push({ t, label: String(y) });
  }
  if (!ticks.length) ticks.push({ t: t0, label: String(y0) });
  return ticks;
}

function logTicks(min, max) {
  const ticks = [];
  if (!(min > 0) || !(max > min)) return ticks;
  let p = 10 ** Math.floor(Math.log10(min));
  for (let guard = 0; guard < 50 && p <= max * 1.001; guard++) {
    for (const m of [1, 2, 5]) {
      const v = m * p;
      if (v >= min && v <= max) ticks.push(v);
    }
    p *= 10;
  }
  if (ticks.length > 10) return ticks.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-6);
  if (ticks.length > 6) return ticks.filter((_, i) => i % 2 === 0);
  return ticks;
}

export function fmtAxisPrice(v) {
  const abs = Math.abs(v);
  let text;
  if (abs >= 1000) text = abs.toLocaleString("en-US", { maximumFractionDigits: 0 });
  else if (abs >= 100) text = abs.toFixed(0);
  else if (abs >= 1) text = abs.toFixed(2);
  else if (abs >= 0.01) text = abs.toFixed(4);
  else text = abs.toPrecision(2);
  return text.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

function fmtSigned(v, digits = 1) {
  if (!Number.isFinite(v)) return "—";
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(digits)}%`;
}

function gridH(ctx, yOf, values, x0, x1, label) {
  ctx.save();
  ctx.strokeStyle = cssVar("--grid");
  ctx.setLineDash([2, 4]);
  ctx.fillStyle = cssVar("--muted");
  ctx.lineWidth = 1;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const v of values) {
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.fillText(label(v), x0 - 6, y);
  }
  ctx.restore();
}

function xLabels(ctx, ticks, xOf, y1, y0) {
  ctx.save();
  ctx.fillStyle = cssVar("--muted");
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.strokeStyle = cssVar("--grid");
  ctx.setLineDash([2, 5]);
  ctx.lineWidth = 0.8;
  for (const tick of ticks) {
    const x = xOf(tick.t);
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
    ctx.stroke();
    ctx.fillText(tick.label, x, y1 + 9);
  }
  ctx.restore();
}

function dayLabels(f, dayTicks, xOfDay) {
  const { ctx, y1 } = f;
  ctx.save();
  ctx.fillStyle = cssVar("--muted");
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  let prev = -Infinity;
  for (const d of dayTicks) {
    const x = xOfDay(d);
    if (x - prev < f.fontSize * 3) continue;
    ctx.fillText(String(d), x, y1 + 9);
    prev = x;
  }
  ctx.restore();
}

function installTip(canvas) {
  if (canvas._tipBound) return;
  canvas._tipBound = true;
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  const guide = document.createElement("div");
  guide.className = "hairline";
  guide.hidden = true;
  canvas.parentElement.append(guide, tip);
  const hide = () => {
    guide.hidden = tip.hidden = true;
  };
  // Keep a tapped reading visible briefly after the finger lifts.
  let dismiss;
  canvas.addEventListener("pointerleave", (ev) => {
    if (ev.pointerType === "touch") dismiss = setTimeout(hide, 2400);
    else hide();
  });
  canvas.addEventListener("pointercancel", hide);
  canvas.addEventListener("pointerdown", show);
  canvas.addEventListener("pointermove", show);
  function show(ev) {
    clearTimeout(dismiss);
    const hit = canvas._hit;
    if (!hit || !hit.points.length) return hide();
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    if (x < hit.x0 || x > hit.x1 || y < hit.y0 || y > hit.y1) return hide();
    const t = hit.t0 + ((x - hit.x0) / Math.max(1, hit.x1 - hit.x0)) * (hit.t1 - hit.t0);
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < hit.points.length; i++) {
      const d = Math.abs(hit.points[i].t - t);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    tip.textContent = hit.format(hit.points[best]);
    tip.hidden = false;
    const left = x + tip.offsetWidth + 14 <= rect.width ? x + 12 : x - tip.offsetWidth - 12;
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${Math.max(0, Math.min(rect.height - tip.offsetHeight, y - tip.offsetHeight / 2))}px`;
    guide.hidden = false;
    guide.style.left = `${x}px`;
    guide.style.top = `${hit.y0}px`;
    guide.style.height = `${hit.y1 - hit.y0}px`;
  }
}

export function runningDrawdown(closes) {
  const dd = new Array(closes.length);
  let ath = closes[0];
  for (let i = 0; i < closes.length; i++) {
    if (closes[i] > ath) ath = closes[i];
    dd[i] = (closes[i] / ath - 1) * 100;
  }
  return dd;
}

export function rollingSma(values, window = 1400) {
  const out = new Array(values.length).fill(null);
  if (values.length < window) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

function frame(canvas) {
  const box = prep(canvas);
  if (!box) return null;
  const isPercent = /water|bears/.test(canvas.id);
  const padL = Math.ceil(box.fontSize * (isPercent ? 3.9 : 5.5));
  const padR = box.w < 500 ? 15 : 19;
  const padT = canvas.id === "chart-price" ? 21 : 12;
  const padB = box.fontSize + 13;
  return {
    ...box,
    x0: padL,
    x1: box.w - padR,
    y0: padT,
    y1: box.h - padB,
  };
}

function endpoint(ctx, x, y, color, label = "") {
  ctx.save();
  ctx.fillStyle = withAlpha(color, 0.22);
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, 2 * Math.PI);
  ctx.fill();
  if (label) {
    const maxX = ctx.canvas.clientWidth - ctx.measureText(label).width - 3;
    ctx.textAlign = "left";
    ctx.fillText(label, Math.max(0, Math.min(maxX, x - ctx.measureText(label).width / 2)), y - 12);
  }
  ctx.restore();
}

export function drawPriceChart(canvas, coin, formatPrice = fmtAxisPrice) {
  canvas._quotePoint = null;
  const f = frame(canvas);
  if (!f) return;
  const { ctx, x0, x1, y0, y1 } = f;
  const times = coin.dates.map(parseT);
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const xOf = xScale(t0, t1, x0, x1);
  const sma = rollingSma(coin.closes);
  let min = Infinity;
  let max = -Infinity;
  for (const c of coin.closes) {
    if (c < min) min = c;
    if (c > max) max = c;
  }
  for (const v of sma) {
    if (v > 0 && v < min) min = v;
    if (v > max) max = v;
  }
  const logMin = Math.log(min);
  const logMax = Math.log(max);
  const pad = Math.max(0.05, (logMax - logMin) * 0.06);
  const yMin = Math.exp(logMin - pad);
  const yMax = Math.exp(logMax + pad);
  const yOf = yLog(yMin, yMax, y0, y1);
  // Use the existing log scale without adding a data point or expanding its range.
  canvas._quotePoint = (price) => Number.isFinite(price) && price >= yMin && price <= yMax
    ? { x: x1 + 6, y: yOf(price) } : null;

  const bands = ctx.createLinearGradient(0, y0, 0, y1);
  bands.addColorStop(0, cssVar("--shade"));
  bands.addColorStop(1, withAlpha(cssVar("--down"), 0.025));
  ctx.fillStyle = bands;
  for (const cycle of coin.cycles) {
    if (cycle.dd_pct > -30) continue;
    const xa = xOf(parseT(cycle.peak_date));
    const xb = xOf(parseT(cycle.recover_date || coin.end));
    ctx.fillRect(Math.min(xa, xb), y0, Math.max(1, Math.abs(xb - xa)), y1 - y0);
  }
  gridH(ctx, yOf, logTicks(yMin, yMax), x0, x1, fmtAxisPrice);
  xLabels(ctx, yearTicks(t0, t1, x1 - x0), xOf, y1, y0);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  const priceSegs = segments(coin.dates, coin.closes);
  const priceColor = cssVar("--accent");
  fillUnder(ctx, priceSegs, xOf, yOf, y1, priceColor);
  strokeGlow(ctx, priceSegs, xOf, yOf, priceColor, f.w < 520 ? 1.05 : 1.45);
  const smaDates = [];
  const smaVals = [];
  for (let i = 0; i < sma.length; i++) {
    if (sma[i] != null) {
      smaDates.push(coin.dates[i]);
      smaVals.push(sma[i]);
    }
  }
  strokeSegs(ctx, segments(smaDates, smaVals), xOf, yOf, cssVar("--ma"), 1.9);
  ctx.restore();

  endpoint(ctx, x1, yOf(coin.closes.at(-1)), priceColor);
  if (coin.ath) {
    endpoint(ctx, xOf(parseT(coin.ath.date)), yOf(coin.ath.close), cssVar("--ink"), `ATH ${formatPrice(coin.ath.close)}`);
  }
  const dd = runningDrawdown(coin.closes);
  canvas._hit = {
    x0, x1, y0, y1, t0, t1,
    points: coin.dates.map((date, i) => ({
      t: times[i],
      date,
      close: coin.closes[i],
      dd: dd[i],
      sma: sma[i],
    })),
    format(p) {
      const smaTxt = p.sma == null ? "" : `\nSMA ${formatPrice(p.sma)}`;
      return `${p.date}\n${formatPrice(p.close)}\n${fmtSigned(p.dd)}${smaTxt}`;
    },
  };
  installTip(canvas);
}

function drawDdSeries(canvas, dates, dd) {
  const f = frame(canvas);
  if (!f) return;
  const { ctx, x0, x1, y0, y1 } = f;
  const times = dates.map(parseT);
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const xOf = xScale(t0, t1, x0, x1);
  let min = 0;
  for (const v of dd) if (v < min) min = v;
  min = Math.min(-10, min - Math.abs(min) * 0.04);
  const yOf = yLin(min, 0, y0, y1);
  const ticks = [];
  const step = min < -60 ? 20 : 10;
  for (let v = 0; v >= min; v -= step) ticks.push(v);
  gridH(ctx, yOf, ticks, x0, x1, (v) => fmtSigned(v, 0));
  xLabels(ctx, yearTicks(t0, t1, x1 - x0), xOf, y1, y0);

  const segs = segments(dates, dd, 3);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  const zero = yOf(0);
  const fill = ctx.createLinearGradient(0, y0, 0, y1);
  fill.addColorStop(0, withAlpha(cssVar("--down"), 0.68));
  fill.addColorStop(1, withAlpha(cssVar("--down"), 0.10));
  ctx.fillStyle = fill;
  for (const seg of segs) {
    if (seg.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(xOf(seg[0].t), zero);
    for (const p of seg) ctx.lineTo(xOf(p.t), yOf(p.v));
    ctx.lineTo(xOf(seg[seg.length - 1].t), zero);
    ctx.closePath();
    ctx.fill();
  }
  strokeGlow(ctx, segs, xOf, yOf, cssVar("--down"), f.w < 520 ? 1 : 1.35);
  ctx.restore();
  endpoint(ctx, x1, yOf(dd.at(-1)), cssVar("--down"));
  canvas._hit = {
    x0, x1, y0, y1, t0, t1,
    points: dates.map((date, i) => ({ t: times[i], date, dd: dd[i] })),
    format: (p) => `${p.date}\n${fmtSigned(p.dd)}`,
  };
  installTip(canvas);
}

export function drawUnderwater(canvas, coin) {
  drawDdSeries(canvas, coin.dates, runningDrawdown(coin.closes));
}

export function bearSeries(coin) {
  const past = coin.cycles.filter((c) => c.recovered && c.dd_pct <= -50);
  const items = past.map((c, i) => ({
    id: c.peak_date,
    peakDate: c.peak_date,
    endDate: c.recover_date,
    dd: c.dd_pct,
    current: false,
    color: seriesColor(i),
  }));
  if (coin.current_dd_pct <= -1) {
    items.push({
      id: "current",
      peakDate: coin.ath.date,
      endDate: coin.end,
      dd: coin.current_dd_pct,
      current: true,
      color: cssVar("--down"),
    });
  }
  return items;
}

function pathFromPeak(coin, peakDate, endDate) {
  const i0 = coin.dates.indexOf(peakDate);
  const i1 = coin.dates.indexOf(endDate);
  if (i0 < 0 || i1 < i0) return [];
  const peak = coin.closes[i0];
  const t0 = parseT(peakDate);
  const pts = [];
  for (let i = i0; i <= i1; i++) {
    pts.push({
      day: Math.round((parseT(coin.dates[i]) - t0) / DAY),
      dd: (coin.closes[i] / peak - 1) * 100,
      date: coin.dates[i],
    });
  }
  return pts;
}

export function drawBears(canvas, coin, highlight) {
  const f = frame(canvas);
  if (!f) return;
  const { ctx, x0, x1, y0, y1 } = f;
  const items = bearSeries(coin).map((item) => ({
    ...item,
    pts: pathFromPeak(coin, item.peakDate, item.endDate),
  }));
  if (!items.length) return;
  let min = 0;
  let max = 0;
  let maxDay = 30;
  for (const item of items) {
    for (const p of item.pts) {
      if (p.dd < min) min = p.dd;
      if (p.dd > max) max = p.dd;
      if (p.day > maxDay) maxDay = p.day;
    }
  }
  min = Math.min(-10, min * 1.05);
  max = Math.max(4, max * 1.04);
  const xOfDay = (day) => x0 + (day / maxDay) * (x1 - x0);
  const yOf = yLin(min, max, y0, y1);
  const ticks = [];
  const step = min < -60 ? 20 : 10;
  for (let v = 0; v >= min; v -= step) ticks.push(v);
  if (max > 8) ticks.push(Math.round(max / 10) * 10);
  gridH(ctx, yOf, ticks.filter((v) => v <= max), x0, x1, (v) => fmtSigned(v, 0));
  const dayTicks = [0, 90, 180, 365, 540, 730, 1095, 1460].filter((d) => d <= maxDay);
  dayLabels(f, dayTicks, xOfDay);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  const ordered = [...items.filter((it) => !it.current), ...items.filter((it) => it.current)];
  for (const item of ordered) {
    const dim = highlight && highlight !== item.id;
    ctx.globalAlpha = dim ? 0.18 : 1;
    ctx.strokeStyle = item.current ? cssVar("--down") : item.color;
    ctx.lineWidth = item.current ? 2.3 : 1.25;
    ctx.beginPath();
    item.pts.forEach((p, i) => {
      const x = xOfDay(p.day);
      const y = yOf(p.dd);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  ctx.restore();

  const flat = [];
  for (const item of items) {
    for (const p of item.pts) flat.push({ t: p.day, date: p.date, dd: p.dd, id: item.id });
  }
  canvas._hit = {
    x0, x1, y0, y1, t0: 0, t1: maxDay, points: flat,
    format(p) {
      const item = items.find((it) => it.id === p.id);
      const name = item?.current ? "current" : item?.peakDate || "";
      return `${name}\n${p.date}\nday ${p.t}\n${fmtSigned(p.dd)}`;
    },
  };
  installTip(canvas);
}

export function missingHalvings(coin) {
  const have = new Set(coin.dates);
  return HALVINGS.filter((h) => h.date >= coin.start && h.date <= coin.end && !have.has(h.date)).map((h) => h.date);
}

export function halvingEras(coin) {
  const idx = new Map(coin.dates.map((d, i) => [d, i]));
  const eras = [];
  for (let h = 0; h < HALVINGS.length; h++) {
    const { id, date } = HALVINGS[h];
    if (!idx.has(date)) continue;
    const i0 = idx.get(date);
    let i1 = coin.dates.length - 1;
    const next = HALVINGS[h + 1];
    if (next && idx.has(next.date)) i1 = idx.get(next.date) - 1;
    if (i1 < i0) continue;
    const base = coin.closes[i0];
    if (!(base > 0)) continue;
    const t0 = parseT(date);
    const points = [];
    for (let i = i0; i <= i1; i++) {
      points.push({
        day: Math.round((parseT(coin.dates[i]) - t0) / DAY),
        mult: coin.closes[i] / base,
      });
    }
    const last = points[points.length - 1];
    eras.push({ id, date, points, days: last.day, multiple: last.mult, current: h === HALVINGS.length - 1 || !next || !idx.has(next.date) && h === eras.length });
  }
  if (eras.length) eras[eras.length - 1].current = true;
  return eras;
}

export function drawHalving(canvas, coin) {
  const f = frame(canvas);
  if (!f) return;
  const eras = halvingEras(coin);
  const { ctx, x0, x1, y0, y1 } = f;
  if (!eras.length) return;
  let maxDay = 1;
  let min = Infinity;
  let max = -Infinity;
  for (const era of eras) {
    for (const p of era.points) {
      if (p.day > maxDay) maxDay = p.day;
      if (p.mult < min) min = p.mult;
      if (p.mult > max) max = p.mult;
    }
  }
  min = Math.min(min, 1);
  const pad = 0.08;
  const yOf = yLog(min / (1 + pad), max * (1 + pad), y0, y1);
  const xOfDay = (day) => x0 + (day / maxDay) * (x1 - x0);
  gridH(ctx, yOf, logTicks(min / (1 + pad), max * (1 + pad)), x0, x1, (v) => `${fmtAxisPrice(v)}×`);
  const dayTicks = [0, 180, 365, 730, 1095].filter((d) => d <= maxDay);
  dayLabels(f, dayTicks, xOfDay);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  eras.forEach((era, i) => {
    ctx.strokeStyle = era.current ? cssVar("--ink") : seriesColor(i);
    ctx.lineWidth = era.current ? 2.2 : 1.25;
    ctx.beginPath();
    era.points.forEach((p, k) => {
      const x = xOfDay(p.day);
      const y = yOf(p.mult);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
  ctx.restore();
  const points = [];
  for (const era of eras) {
    for (const p of era.points) points.push({ t: p.day, mult: p.mult, id: era.id, date: era.date });
  }
  canvas._hit = {
    x0, x1, y0, y1, t0: 0, t1: maxDay, points,
    format: (p) => `H${p.id} · ${p.date}\nday ${p.t}\n${p.mult.toFixed(2)}×`,
  };
  installTip(canvas);
}

export function buildRatio(coin, btc, switchDate) {
  const map = new Map();
  for (let i = 0; i < btc.dates.length; i++) {
    if (switchDate && btc.dates[i] < switchDate) continue;
    map.set(btc.dates[i], btc.closes[i]);
  }
  const dates = [];
  const values = [];
  for (let i = 0; i < coin.dates.length; i++) {
    const d = coin.dates[i];
    if (switchDate && d < switchDate) continue;
    const b = map.get(d);
    if (b > 0 && coin.closes[i] > 0) {
      dates.push(d);
      values.push(coin.closes[i] / b);
    }
  }
  return { dates, values };
}

export function ratioSummary(ratio) {
  const { dates, values } = ratio;
  if (dates.length < 2) return null;
  let ath = values[0];
  let athDate = dates[0];
  let maxDd = 0;
  const dd = new Array(values.length);
  for (let i = 0; i < values.length; i++) {
    if (values[i] > ath) {
      ath = values[i];
      athDate = dates[i];
    }
    dd[i] = (values[i] / ath - 1) * 100;
    if (dd[i] < maxDd) maxDd = dd[i];
  }
  let sma = null;
  let vs = null;
  if (values.length >= 1400) {
    let sum = 0;
    for (let i = values.length - 1400; i < values.length; i++) sum += values[i];
    sma = sum / 1400;
    vs = (values[values.length - 1] / sma - 1) * 100;
  }
  return {
    n: dates.length,
    start: dates[0],
    end: dates[dates.length - 1],
    last: values[values.length - 1],
    ath,
    athDate,
    dd: dd[dd.length - 1],
    maxDd,
    sma,
    vs,
    ddSeries: dd,
  };
}

export function drawRatio(canvas, ratio) {
  const fake = {
    dates: ratio.dates,
    closes: ratio.values,
    cycles: [],
    end: ratio.dates[ratio.dates.length - 1],
  };
  drawPriceChart(canvas, fake);
}

export function drawRatioWater(canvas, ratio, summary) {
  drawDdSeries(canvas, ratio.dates, summary.ddSeries);
}

function fmtAxisUsd(v) {
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${(abs / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `${(abs / 1e9).toFixed(abs >= 10e9 ? 0 : 1)}B`;
  if (abs >= 1e6) return `${(abs / 1e6).toFixed(0)}M`;
  return fmtAxisPrice(abs);
}

export function drawTvl(canvas, series) {
  const f = frame(canvas);
  if (!f || !series?.history?.length) return;
  const { ctx, x0, x1, y0, y1 } = f;
  const dates = series.history.map((p) => p.date);
  const values = series.history.map((p) => p.tvl);
  const times = dates.map(parseT);
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const xOf = xScale(t0, t1, x0, x1);
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v > 0 && v < min) min = v;
    if (v > max) max = v;
  }
  if (!(max > min)) return;
  const logMin = Math.log(min);
  const logMax = Math.log(max);
  const pad = Math.max(0.04, (logMax - logMin) * 0.08);
  const yMin = Math.exp(logMin - pad);
  const yMax = Math.exp(logMax + pad);
  const yOf = yLog(yMin, yMax, y0, y1);
  gridH(ctx, yOf, logTicks(yMin, yMax), x0, x1, fmtAxisUsd);
  xLabels(ctx, yearTicks(t0, t1, x1 - x0), xOf, y1, y0);
  // The TVL curve is sampled weekly, with the peak and latest days retained.
  const segs = segments(dates, values, 7);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  const color = cssVar("--accent");
  fillUnder(ctx, segs, xOf, yOf, y1, color);
  strokeGlow(ctx, segs, xOf, yOf, color, 1.7);
  ctx.restore();
  const peak = series.peak > 0 ? series.peak : max;
  canvas._hit = {
    x0, x1, y0, y1, t0, t1,
    points: dates.map((date, i) => ({ t: times[i], date, tvl: values[i] })),
    format(p) {
      const dd = (p.tvl / peak - 1) * 100;
      return `${p.date}\n${fmtAxisUsd(p.tvl)}\n${fmtSigned(dd)}`;
    },
  };
  installTip(canvas);
}
