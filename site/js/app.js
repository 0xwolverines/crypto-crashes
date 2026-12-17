import { icon, tokenIcon, gauge, sparkline } from "./visuals.js";
import { getLang, initLang, setLang, t } from "./i18n.js";
import { startQuotes } from "./quotes.mjs";
import {
  bearSeries,
  buildRatio,
  drawBears,
  drawHalving,
  drawPriceChart,
  drawRatio,
  drawRatioWater,
  drawTvl,
  drawUnderwater,
  halvingEras,
  missingHalvings,
  ratioSummary,
} from "./charts.js";

const state = {
  data: null,
  coin: "BTC",
  live: {},
  liveStatus: "connecting",
  cardSort: "depth",
  highlight: null,
  problems: [],
  llama: null,
  llamaStatus: "loading",
};

const ro = new ResizeObserver(() => scheduleDraw());
let drawQueued = false;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function fmtPx(n) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = Number(n);
  const abs = Math.abs(v);
  const d = abs >= 100 ? 2 : abs >= 1 ? 3 : abs >= 0.1 ? 4 : abs >= 0.01 ? 5 : 8;
  return v.toLocaleString("en-US", {
    minimumFractionDigits: Math.min(2, d),
    maximumFractionDigits: d,
  });
}

function fmtRatio(n) {
  if (!(Number(n) > 0)) return "—";
  if (n >= 0.01) return fmtPx(n);
  return Number(n).toPrecision(4);
}

function fmtPct(x, digits = 1) {
  if (x == null || !Number.isFinite(Number(x))) return "—";
  const n = Number(x);
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(n).toFixed(digits)}%`;
}

function fmtAbsPct(x, digits = 1) {
  if (x == null || !Number.isFinite(Number(x))) return "—";
  return `${Math.abs(Number(x)).toFixed(digits)}%`;
}

function fmtRet(x) {
  if (x == null || !Number.isFinite(Number(x))) return "—";
  const n = Number(x);
  const d = Math.abs(n) >= 100 ? 0 : 1;
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  const body = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
  return `${sign}${body}%`;
}

function fmtUsd(n) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = Number(n);
  const sign = v < 0 ? "−" : "";
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function term(group, value) {
  if (!value) return "—";
  const key = `${group}.${value}`;
  const translated = t(key);
  return translated === key ? value : translated;
}

function fmtFull(n) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function daysLabel(n, empty = "—") {
  if (n == null || !Number.isFinite(Number(n))) return empty;
  const num = Number(n);
  const v = Math.abs(num - Math.round(num)) < 0.05 ? String(Math.round(num)) : num.toFixed(1);
  if (getLang() === "zh") return `${v} 天`;
  if (Math.abs(num - 1) < 0.001) return "1 day";
  return `${v} days`;
}

function coinName(c) {
  return getLang() === "zh" ? c.name_zh : c.name_en;
}

function coinAlt(c) {
  return getLang() === "zh" ? c.name_en : c.name_zh;
}

function current() {
  return state.data?.coins[state.coin];
}

function coinFromHash() {
  const id = location.hash.replace(/^#/, "").toUpperCase();
  if (state.data?.coins[id]) return id;
  return state.data?.order?.[0] || "BTC";
}

function storedTheme() {
  try {
    const value = localStorage.getItem("cch-theme");
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
}

function resolvedTheme() {
  return storedTheme() || "dark";
}

function applyTheme(mode) {
  const theme = mode === "light" ? "light" : "dark";
  const meta = document.querySelector('meta[name="color-scheme"]');
  try {
    localStorage.setItem("cch-theme", theme);
  } catch {
    /* storage can be blocked; the meta tag still updates */
  }
  if (meta) meta.content = theme;
  document.documentElement.dataset.theme = theme;
  const color = document.querySelector('meta[name="theme-color"]');
  if (color) color.content = theme === "dark" ? "#060b12" : "#edf3f8";
}

function initTheme() {
  applyTheme(resolvedTheme());
  window.addEventListener("storage", (ev) => {
    if (ev.key !== "cch-theme") return;
    applyTheme(resolvedTheme());
    if (state.data) paint();
  });
}

function toggleTheme() {
  applyTheme(resolvedTheme() === "dark" ? "light" : "dark");
}

function checkIntegrity(data) {
  const problems = [];
  if (!data || data.version !== 1 || !Array.isArray(data.order)) {
    problems.push("file");
    return problems;
  }
  for (const id of data.order) {
    const c = data.coins?.[id];
    if (!c || c.dates.length !== c.closes.length || c.n !== c.dates.length) {
      problems.push(`${id} length`);
      continue;
    }
    let max = -Infinity;
    let maxDate = null;
    for (let i = 0; i < c.closes.length; i++) {
      const px = c.closes[i];
      if (!(px > 0) || !Number.isFinite(px)) problems.push(`${id} close`);
      if (px > max) {
        max = px;
        maxDate = c.dates[i];
      }
    }
    if (Math.abs(max - c.ath.close) > 1e-4) problems.push(`${id} ath`);
    if (maxDate !== c.ath.date) problems.push(`${id} ath date`);
    const last = c.closes[c.closes.length - 1];
    const dd = (last / c.ath.close - 1) * 100;
    if (Math.abs(dd - c.current_dd_pct) > 0.06) problems.push(`${id} dd`);
    if (c.end !== data.history_through) problems.push(`${id} end`);
    if (c.sma1400 != null && c.closes.length >= 1400) {
      let sum = 0;
      for (let i = c.closes.length - 1400; i < c.closes.length; i++) sum += c.closes[i];
      const sma = sum / 1400;
      const tol = Math.max(0.05, Math.abs(c.sma1400) * 1e-6);
      if (Math.abs(sma - c.sma1400) > tol) problems.push(`${id} sma`);
    }
  }
  return problems;
}

function fgLabel(name) {
  if (!name) return "";
  const key = `fg.${name}`;
  const value = t(key);
  return value === key ? name : value;
}

function fgClass(v) {
  if (v == null) return "";
  if (v <= 45) return "fg-fear";
  if (v >= 55) return "fg-greed";
  return "";
}

const tickerKeys = {
  stream: "tickerStream", snapshot: "tickerSnapshot", stale: "tickerStale",
  connecting: "tickerConnecting", unavailable: "tickerError", offline: "tickerOffline",
};

function liveQuote(id) {
  const q = state.live[id];
  return q && q.mode !== "stale" ? q : null;
}

function quoteDisplay(id) {
  const q = state.live[id];
  return q ? fmtPx(q.price) : missingQuote();
}

function quoteQualifier(id) {
  const mode = state.live[id]?.mode;
  return mode && mode !== "stream" ? t(tickerKeys[mode]) : "";
}

function selectedQuoteMode(q) {
  if (state.liveStatus === "offline") return "offline";
  return q?.mode || (state.liveStatus === "connecting" ? "connecting" : "unavailable");
}

function quoteTime(q) {
  if (!q) return "";
  const iso = new Date(q.at).toISOString();
  const sameDay = iso.slice(0, 10) === new Date().toISOString().slice(0, 10);
  return `${sameDay ? "" : iso.slice(0, 10) + " "}${iso.slice(11, 19)} UTC`;
}

function marketQuoteHtml() {
  const coin = current();
  const q = state.live[coin.id];
  const fresh = liveQuote(coin.id);
  const mode = selectedQuoteMode(q);
  return `<span class="feed-tag" data-feed="${mode}">${esc(t(tickerKeys[mode]))}</span>
    <span class="feed-asset">${esc(coin.id)} / ${esc(coin.quote)}</span>
    <strong>${esc(quoteDisplay(coin.id))}</strong>
    ${fresh?.chg == null ? "" : `<span class="chg ${fresh.chg < 0 ? "down" : fresh.chg > 0 ? "up" : ""}">${esc(fmtPct(fresh.chg))}</span>`}
    ${q ? `<time datetime="${new Date(q.at).toISOString()}">${esc(quoteTime(q))}</time>` : ""}`;
}

function chartQuoteHtml() {
  const coin = current();
  const q = state.live[coin.id];
  const mode = selectedQuoteMode(q);
  const fresh = mode === "stream" || mode === "snapshot";
  const label = mode === "stream" ? t("chartNow")
    : fresh ? t("chartSnapshot") : q ? t("chartPrevious") : t("chartNoQuote");
  return `<span class="chart-quote-label">${esc(label)}</span>
    ${q ? `<strong>${esc(fmtPx(q.price))}</strong>
      <time datetime="${new Date(q.at).toISOString()}">${esc(quoteTime(q))}</time>` : ""}
    ${fresh ? "" : `<span class="chart-quote-status">${esc(t(tickerKeys[mode]))}</span>`}`;
}

function positionChartQuote(canvas) {
  const marker = document.getElementById("chart-quote-marker");
  if (!marker) return;
  const coin = current();
  const q = state.live[coin.id];
  const mode = selectedQuoteMode(q);
  const point = (mode === "stream" || mode === "snapshot") && q
    ? canvas?._quotePoint?.(q.price) : null;
  marker.hidden = !point;
  if (!point) return;
  marker.dataset.feed = mode;
  marker.style.left = `${point.x}px`;
  marker.style.top = `${point.y}px`;
}

function feedSummary() {
  const total = state.data.order.length;
  const counts = { stream: 0, snapshot: 0 };
  for (const id of state.data.order) {
    const q = liveQuote(id);
    if (q) counts[q.mode] += 1;
  }
  return [
    counts.stream && t("tickerStreamCount", { count: counts.stream, total }),
    counts.snapshot && t("tickerSnapshotCount", { count: counts.snapshot, total }),
  ].filter(Boolean).join(" · ") || t(tickerKeys[state.liveStatus]);
}

const sections = [
  ["top", "navMarket"], ["detail", "navAnalysis"], ["defi", "navDefi"], ["method", "navMethod"],
];

function paintHeader() {
  const data = state.data;
  const dark = document.documentElement.dataset.theme === "dark";
  const themeLabel = esc(t(dark ? "themeToLight" : "themeToDark"));
  document.title = t("meta.title");
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute("content", t("meta.desc"));
  document.getElementById("top").innerHTML = `
    <div class="mast-top">
      <h1><img src="favicon.svg" alt="" width="40" height="32">${esc(t("title"))}</h1>
      <nav class="section-nav" aria-label="${esc(t("marketNav"))}">
        ${sections.map(([id, key]) => `<button type="button" data-jump="${id}">${esc(t(key))}</button>`).join("")}
      </nav>
      <div class="tools">
        <time datetime="${esc(data.history_through)}" title="${esc(t("kicker"))}">${icon("calendar")}${esc(data.history_through)} UTC</time>
        <div class="seg" role="group" aria-label="${esc(t("langName"))}">
          <button type="button" data-lang-set="zh" aria-pressed="${getLang() === "zh"}">中文</button>
          <button type="button" data-lang-set="en" aria-pressed="${getLang() === "en"}">EN</button>
        </div>
        <button type="button" class="theme-btn" id="theme" aria-label="${themeLabel}" title="${themeLabel}">${icon(dark ? "sun" : "moon")}</button>
      </div>
    </div>`;
}

function quoteHtml(id) {
  const coin = state.data.coins[id];
  const q = liveQuote(id);
  const label = `${id} · ${coinName(coin)} · ${t("colDd")} ${fmtPct(coin.current_dd_pct)}`;
  return `<button type="button" class="quote" data-pick="${esc(id)}" aria-label="${esc(label)}"${id === state.coin ? ' aria-current="true"' : ""}>
    ${tokenIcon(id)}
    <span class="sym">${esc(id)}</span>
    <span class="dd ${coin.current_dd_pct < 0 ? "down" : ""}">${esc(fmtPct(coin.current_dd_pct))}</span>
    <span class="quote-pop">
      <b>${esc(coinName(coin))}</b> · ${esc(t("tableLive"))}
      <span class="quote-line"><span data-live-px="${esc(id)}">${esc(quoteDisplay(id))}</span>
        <span class="chg ${q?.chg < 0 ? "down" : q?.chg > 0 ? "up" : ""}" data-live-chg="${esc(id)}">${q?.chg == null ? "" : esc(fmtPct(q.chg))}</span>
      </span>
      <small class="subl" data-live-note="${esc(id)}">${esc(quoteQualifier(id))}</small>
    </span>
  </button>`;
}

function missingQuote() {
  return t(state.liveStatus === "connecting" ? "livePending" : "liveNa");
}

function paintMarket() {
  const coin = current();
  const fg = state.data.fear_greed;
  const metrics = [
    ["high", "colAth", fmtPx(coin.ath.close)],
    ["calendar", "colDays", String(coin.days_since_ath)],
    ["fall", "colMax", fmtPct(coin.max_dd.dd_pct)],
  ];
  document.getElementById("market").innerHTML = `
    <div class="quotes glass" role="group" aria-label="${esc(t("quotesLabel"))}">
      ${state.data.order.map(quoteHtml).join("")}
    </div>
    <div class="market-feed glass" id="market-feed" aria-label="${esc(t("tableLive"))}">${marketQuoteHtml()}</div>
    <div class="terminal">
      <section class="price-panel glass">
        <div class="chart-head">
          <div class="asset">
            ${tokenIcon(coin.id)}
            <div><h2>${esc(coinName(coin))}</h2><span>${esc(coin.id)} / ${esc(coin.quote)}</span></div>
            <div class="close"><strong>${esc(fmtPx(coin.last.close))}</strong><span>${esc(t("daily"))} <time>${esc(coin.last.date)} UTC</time></span></div>
          </div>
          <div class="keys">
            <span>${esc(t("close"))}</span><span>${esc(t("shortMa"))}</span>
            <span>${esc(t("band"))}</span><span>${esc(t("log"))}</span>
          </div>
        </div>
        <div class="chart-quote" id="chart-quote">${chartQuoteHtml()}</div>
        <div class="chart-card"><canvas class="chart" id="chart-price" role="img" aria-label="${esc(t("sectionPrice"))}" aria-describedby="price-note"></canvas>
          <span id="chart-quote-marker" class="chart-quote-marker" aria-hidden="true" hidden></span>
        </div>
        <div class="readings">
          ${metrics.map(([glyph, key, val]) => `<div>${icon(glyph)}<span>${esc(t(key))}</span><b class="${key === "colMax" ? "down" : ""}">${esc(val)}</b></div>`).join("")}
        </div>
      </section>
      <aside class="sentiment glass">
        <div class="panel-head"><h2>${icon("gauge")}${esc(t("fgTitle"))}</h2><span>${fg?.previous_value == null ? "" : esc(t("fgYesterday", { value: fg.previous_value }))}</span></div>
        ${fg?.value == null ? `<p class="note">${esc(t("fgUnavailable"))}</p>` : `
          <div class="meter">
            ${gauge(fg.value)}
            <div class="reading"><b>${esc(fg.value)}</b><span class="${fgClass(fg.value)}">${esc(fgLabel(fg.classification))}</span></div>
          </div>`}
      </aside>
      <section class="water-panel glass">
        <div class="panel-head"><h2>${icon("fall")}${esc(t("colDd"))}</h2><span>${esc(coin.id)}</span></div>
        <strong class="down">${esc(fmtPct(coin.current_dd_pct))}</strong>
        <div class="chart-card"><canvas class="chart" id="chart-water" role="img" aria-label="${esc(t("sectionWater"))}" aria-describedby="water-note"></canvas></div>
      </section>
    </div>`;
}

function paintOverview() {
  const data = state.data;
  const rows = data.order.map((id) => {
    const c = data.coins[id];
    const q = liveQuote(id);
    const vsClass = c.vs_sma_pct > 0 ? "up" : c.vs_sma_pct < 0 ? "down" : "";
    const chgClass = q?.chg < 0 ? "down" : q?.chg > 0 ? "up" : "";
    return `<tr data-coin="${esc(id)}" aria-selected="${id === state.coin}">
      <th scope="row"><button type="button" class="rowlink" data-pick="${esc(id)}" title="${esc(coinName(c))}">${tokenIcon(id)}${esc(id)}</button></th>
      <td>${sparkline(c)}</td>
      <td>${esc(fmtPx(c.last.close))}</td>
      <td><span data-live-px="${esc(id)}">${esc(quoteDisplay(id))}</span>
        <span class="chg ${chgClass}" data-live-chg="${esc(id)}">${q?.chg == null ? "" : esc(fmtPct(q.chg))}</span>
        <small class="subl" data-live-note="${esc(id)}">${esc(quoteQualifier(id))}</small></td>
      <td>${esc(fmtPx(c.ath.close))}<span class="subl">${esc(c.ath.date)}</span></td>
      <td class="${c.current_dd_pct < 0 ? "down" : ""}">${esc(fmtPct(c.current_dd_pct))}<i class="bar" style="--fill:${Math.min(100, Math.abs(c.current_dd_pct))}%"></i></td>
      <td class="down">${esc(fmtPct(c.max_dd.dd_pct))}<span class="subl">${esc(c.max_dd.trough_date.slice(0, 4))}</span></td>
      <td>${esc(c.days_since_ath)}</td>
      <td>${c.sma1400 == null ? "—" : esc(fmtPx(c.sma1400))}<span class="subl ${vsClass}">${c.vs_sma_pct == null ? "—" : esc(fmtPct(c.vs_sma_pct))}</span></td>
      <td>${esc(c.start)}</td>
    </tr>`;
  }).join("");
  const columns = ["colCoin", "spark", "close", "tableLive", "colAth", "colDd", "peakMax", "colDays", "shortMa", "colStart"];
  document.getElementById("overview").innerHTML = `
    <div class="glass comparison">
      <div class="panel-head"><h2 id="overview-heading">${icon("table")}${esc(t("overviewTitle"))}</h2>
        <span id="ticker-status" role="status">${esc(feedSummary())}</span>
      </div>
      <div class="table-scroll" tabindex="0" role="region" aria-labelledby="overview-heading">
        <table>
          <caption>${esc(t("tableCaption"))}</caption>
          <thead><tr>${columns.map(key => `<th scope="col">${esc(t(key))}${key === "close" ? " (USDT)" : ""}${key === "shortMa" ? `<span class="subl">${esc(t("colVs"))}</span>` : ""}</th>`).join("")}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <details class="data-notes">
        <summary>${esc(t("marketInfo"))}</summary>
        <p>${esc(t("deck"))}</p>
        <p>${esc(t("overviewNote"))}</p>
        <p>${esc(t("tickerNote"))}</p>
        <p id="price-note">${esc(t("priceNote"))}</p>
        <p id="water-note">${esc(t("waterNote"))}</p>
        <p class="asof">${esc(t("asof", { through: data.history_through, utc: data.generated_at_utc, bj: data.generated_at_beijing }))}</p>
      </details>
    </div>`;
}

function revealSelection(selector) {
  const rail = document.querySelector(selector);
  const active = rail.querySelector('[aria-current="true"]');
  if (!active || rail.scrollWidth <= rail.clientWidth) return;
  rail.scrollLeft = active.offsetLeft - (rail.clientWidth - active.offsetWidth) / 2;
}

function paintPills() {
  const nav = document.getElementById("pills");
  nav.setAttribute("aria-label", t("coinsNav"));
  nav.innerHTML = `<div class="pills-bar">${state.data.order.map((id) =>
    `<button type="button" data-pick="${esc(id)}"${id === state.coin ? ' aria-current="true"' : ""}>${esc(id)}</button>`
  ).join("")}</div>`;
}

function factHtml(coin) {
  const flatTop = coin.current_dd_pct === 0 && coin.days_since_ath === 0;
  const fact1 = flatTop
    ? t("fact1flat", { athDate: coin.ath.date, ath: fmtPx(coin.ath.close) })
    : t("fact1sub", {
      athDate: coin.ath.date,
      ath: fmtPx(coin.ath.close),
      lastDate: coin.last.date,
      last: fmtPx(coin.last.close),
      days: daysLabel(coin.days_since_ath),
    });
  let rank;
  if (flatTop) rank = t("rankFlat");
  else if (!coin.recovery.completed) rank = t("rankZero");
  else if (coin.recovery.deeper_completed > 0) {
    rank = t("rankSome", { n: coin.recovery.completed, k: coin.recovery.deeper_completed });
  } else rank = t("rankNone", { n: coin.recovery.completed });

  const rec = coin.recovery;
  let fact3body;
  if (rec.median_days == null) fact3body = `<p>${esc(t("fact3none"))}</p>`;
  else {
    let same = "";
    if (coin.current_dd_pct <= -10) {
      same = rec.same_or_deeper_completed > 0
        ? t("fact3same", {
          k: rec.same_or_deeper_completed,
          days: daysLabel(rec.same_or_deeper_median_days),
          mean: daysLabel(rec.same_or_deeper_mean_days),
        })
        : t("fact3sameNone");
    }
    fact3body = `
      <p class="metric">${esc(daysLabel(rec.median_days))}</p>
      <p>${esc(t("fact3mean", { days: daysLabel(rec.mean_days) }))}</p>
      <p>${esc(t("fact3sub", { n: rec.completed }))}</p>
      ${same ? `<p>${esc(same)}</p>` : ""}`;
  }
  return `
    <div class="facts">
      <div class="fact">
        <h3>${esc(t("fact1"))}</h3>
        <p class="metric down">${esc(fmtPct(coin.current_dd_pct))}</p>
        <p>${esc(fact1)}</p>
      </div>
      <div class="fact">
        <h3>${esc(t("fact2"))}</h3>
        <p class="metric down">${esc(fmtPct(coin.max_dd.dd_pct))}</p>
        <p>${esc(t("fact2sub", {
          peak: coin.max_dd.peak_date,
          trough: coin.max_dd.trough_date,
          days: daysLabel(coin.max_dd.days_to_trough),
          from: fmtPx(coin.max_dd.peak_close),
          to: fmtPx(coin.max_dd.trough_close),
        }))}</p>
        <p>${esc(rank)}</p>
      </div>
      <div class="fact">
        <h3>${esc(t("fact3"))}</h3>
        ${fact3body}
      </div>
    </div>`;
}

function ladderRows(coin) {
  const ath = coin.ath.close;
  const rows = [{ kind: "ath", price: ath, dd: 0, date: coin.ath.date }];
  if (coin.prev_ath) {
    rows.push({
      kind: "prev",
      price: coin.prev_ath.close,
      dd: (coin.prev_ath.close / ath - 1) * 100,
      date: coin.prev_ath.date,
    });
  }
  if (coin.sma1400) {
    rows.push({
      kind: "sma",
      price: coin.sma1400,
      dd: (coin.sma1400 / ath - 1) * 100,
    });
  }
  const oc = state.data.bitcoin_onchain;
  if (coin.id === "BTC" && oc?.available && oc.realized_price > 0) {
    rows.push({
      kind: "realized",
      price: oc.realized_price,
      dd: (oc.realized_price / ath - 1) * 100,
      date: oc.as_of,
    });
  }
  const depths = coin.cycles
    .filter((c) => c.recovered && c.dd_pct <= -50)
    .sort((a, b) => a.dd_pct - b.dd_pct)
    .slice(0, 8);
  for (const c of depths) {
    rows.push({
      kind: "depth",
      price: ath * (1 + c.dd_pct / 100),
      dd: c.dd_pct,
      date: c.trough_date,
      max: Math.abs(c.dd_pct - coin.max_dd.dd_pct) < 0.051,
    });
  }
  const open = coin.cycles.find((c) => !c.recovered);
  if (open && open.dd_pct <= -20) {
    rows.push({
      kind: "currentLow",
      price: ath * (1 + open.dd_pct / 100),
      dd: open.dd_pct,
      date: open.trough_date,
      max: Math.abs(open.dd_pct - coin.max_dd.dd_pct) < 0.051,
    });
  }
  rows.push({ kind: "last", price: coin.last.close, dd: coin.current_dd_pct, date: coin.last.date });
  const live = liveQuote(coin.id);
  if (live) rows.push({
    kind: "live", price: live.price, dd: (live.price / ath - 1) * 100,
    snapshotAt: live.mode === "snapshot" ? live.at : null,
  });
  rows.sort((a, b) => b.price - a.price);
  return rows;
}

function rungLabel(row) {
  if (row.kind === "ath") return t("rungAth", { date: row.date });
  if (row.kind === "prev") return t("rungPrev", { date: row.date });
  if (row.kind === "sma") return t("rungSma");
  if (row.kind === "realized") return t("rungRealized", { date: row.date });
  if (row.kind === "depth") return t("rungDepth", { dd: fmtPct(row.dd), date: row.date });
  if (row.kind === "currentLow") return t("rungCurrent", { date: row.date });
  if (row.kind === "last") return t("rungLast", { date: row.date });
  return row.snapshotAt ? t("rungSnapshot", { time: quoteTime({ at: row.snapshotAt }) }) : t("rungLive");
}

function ladderHtml(coin) {
  const live = liveQuote(coin.id);
  const items = ladderRows(coin).map((row) => {
    const dim = live && row.kind !== "live" && row.price > live.price * 1.005;
    const cls = [row.kind === "live" ? "live" : "", dim ? "dim" : "", row.max ? "max" : ""].filter(Boolean).join(" ");
    let rel = "";
    if (live && row.kind !== "live") {
      const gap = (row.price / live.price - 1) * 100;
      const snapshot = live.mode === "snapshot";
      if (Math.abs(gap) < 0.15) rel = t(snapshot ? "atSnapshot" : "atLive");
      else if (gap > 0) rel = t(snapshot ? "aboveSnapshot" : "aboveLive", { pct: fmtAbsPct(gap) });
      else rel = t(snapshot ? "belowSnapshot" : "belowLive", { pct: fmtAbsPct(gap) });
    }
    const tag = row.max ? `<span class="mark">${esc(t("tagMax"))}</span>` : "";
    return `<li class="${cls}">
      <div>
        <div>${esc(rungLabel(row))}${tag}</div>
        <div class="meta">${esc(t("fromHigh", { pct: fmtPct(row.dd) }))}${rel ? ` · ${esc(rel)}` : ""}</div>
      </div>
      <div class="px">${esc(fmtPx(row.price))}</div>
    </li>`;
  }).join("");
  return `<ol class="ladder">${items}</ol>`;
}

function liveLineHtml(coin) {
  const q = liveQuote(coin.id);
  const close = `<p>${esc(t("lastCloseLine", { date: coin.last.date, price: fmtPx(coin.last.close) }))}</p>`;
  if (!q) {
    return close + `<p>${esc(t(tickerKeys[selectedQuoteMode(state.live[coin.id])]))}</p>`;
  }
  const low = q.low ? `<p>${esc(t("liveLow", { low: fmtPx(q.low) }))}</p>` : "";
  return `${close}<p><strong>${esc(t(tickerKeys[q.mode]))}</strong> · ${esc(quoteTime(q))}</p><p>${esc(t("liveLine", {
    price: fmtPx(q.price),
    chg: q.chg == null ? "—" : fmtPct(q.chg),
    dd: fmtPct((q.price / coin.ath.close - 1) * 100),
  }))}</p>${low}`;
}

function riskHtml(coin) {
  const open = coin.current_dd_pct < -1;
  let line;
  if (coin.id === "BTC") line = open ? t("riskBtcOpen") : t("riskBtcFlat");
  else line = open ? t("riskAltOpen") : t("riskAltFlat");
  return `<p class="risk">${esc(line)} ${esc(t("advice"))}</p>`;
}

function cardsHtml(coin) {
  let rows = coin.cycles.filter((c) => c.dd_pct <= -30);
  rows = [...rows].sort((a, b) => (
    state.cardSort === "date"
      ? (a.peak_date < b.peak_date ? 1 : -1)
      : a.dd_pct - b.dd_pct
  ));
  if (!rows.length) return `<p class="note">${esc(t("noCards"))}</p>`;
  return rows.map((c) => `
    <details class="crash">
      <summary>
        <span><strong class="down">${esc(fmtPct(c.dd_pct))}</strong> <span class="subl">${esc(c.peak_date)} → ${esc(c.trough_date)}</span></span>
        <span class="state ${c.recovered ? "up" : "down"}">${esc(c.recovered ? t("recovered") : t("notRecovered"))}</span>
      </summary>
      <div class="crash-body">
        <div><span>${esc(t("lblPeak"))}</span><b>${esc(fmtPx(c.peak_close))}</b><span>${esc(c.peak_date)}</span></div>
        <div><span>${esc(t("lblTrough"))}</span><b>${esc(fmtPx(c.trough_close))}</b><span>${esc(c.trough_date)}</span></div>
        <div><span>${esc(t("lblDown"))}</span><b>${esc(daysLabel(c.days_to_trough))}</b></div>
        <div><span>${esc(t("lblRecover"))}</span><b>${esc(c.recovered ? daysLabel(c.recovery_days) : t("notRecovered"))}</b><span>${esc(c.recover_date || "")}</span></div>
      </div>
    </details>`).join("");
}

function heatStyle(pct) {
  const mag = Math.min(1, Math.abs(pct) / 40);
  const mix = Math.round((0.14 + mag * 0.42) * 100);
  const sign = pct > 0 ? "up" : pct < 0 ? "down" : "";
  return { sign, mix: `${mix}%` };
}

function heatHtml(coin) {
  const by = new Map(coin.monthly.map((r) => [`${r.year}-${r.month}`, r]));
  const y0 = Number(coin.start.slice(0, 4));
  const y1 = Number(coin.end.slice(0, 4));
  let html = `<div class="heat"><span></span>${
    Array.from({ length: 12 }, (_, i) => `<span class="mh">${i + 1}</span>`).join("")
  }`;
  for (let y = y0; y <= y1; y++) {
    html += `<span class="yr">${y}</span>`;
    for (let m = 1; m <= 12; m++) {
      const r = by.get(`${y}-${m}`);
      if (!r) {
        html += `<span class="cell blank"></span>`;
        continue;
      }
      const text = `${r.ret_pct > 0 ? "+" : r.ret_pct < 0 ? "−" : ""}${Math.abs(r.ret_pct).toFixed(0)}`;
      const title = `${fmtPct(r.ret_pct)}${r.partial ? " *" : ""}`;
      const heat = heatStyle(r.ret_pct);
      html += `<span class="cell ${heat.sign}${r.partial ? " partial" : ""}" style="--heat:${heat.mix}" title="${esc(title)}">${esc(text)}</span>`;
    }
  }
  html += `</div>`;
  return `<div class="heat-scroll">${html}</div><p class="note tight">${esc(t("monthCaption"))}</p>`;
}

function worstHtml(coin) {
  if (!coin.worst_days.length) return `<p class="note">${esc(t("worstEmpty"))}</p>`;
  return `<ol class="drops">${coin.worst_days.map((d) => `
    <li>
      <span>${esc(d.date)}</span>
      <span class="down">${esc(fmtPct(d.ret_pct))}</span>
      <span class="subl">${esc(fmtPx(d.prev_close))} → ${esc(fmtPx(d.close))}</span>
    </li>`).join("")}</ol>`;
}

function depthHtml(coin) {
  return ["30", "50", "70"].map((thr) => {
    const head = coin.depth[thr]["1"];
    if (!head.trades) {
      return `<div class="depth"><h3>−${thr}%</h3><p class="note">${esc(t("depthNone"))}</p></div>`;
    }
    const horizons = ["1", "2", "4"].map((h) => {
      const cell = coin.depth[thr][h];
      return `<div>
        <span>${esc(t(`h${h}`))}</span>
        <b>${esc(fmtRet(cell.median_pct))}</b>
        <span>${esc(t("medianWord"))} · ${esc(t("meanWord"))} ${esc(fmtRet(cell.mean_pct))}</span>
        <span>${esc(t("unfinishedLine", { n: cell.unfinished, m: cell.matured }))}</span>
      </div>`;
    }).join("");
    return `<div class="depth">
      <div class="depth-h"><h3>−${thr}%</h3><span>${esc(t("tradesLine", { trades: head.trades, cycles: head.cycles }))}</span></div>
      <div class="horizons">${horizons}</div>
    </div>`;
  }).join("");
}

function sampleHtml(coin) {
  const years = (Date.parse(`${coin.end}T00:00:00Z`) - Date.parse(`${coin.start}T00:00:00Z`)) / (86400000 * 365.25);
  const sma = coin.sma1400 == null ? t("smaNot", { n: coin.n }) : t("smaReady");
  const warnings = [];
  if (coin.recovery.completed < 3) warnings.push(t("warnCycles"));
  if (coin.gaps > 5) warnings.push(t("warnGaps", { gaps: coin.gaps }));
  if (years < 4) warnings.push(t("warnYears"));
  const sources = coin.sources.map((src) =>
    `<li><a href="${esc(src.href)}" rel="noopener noreferrer">${esc(src.name)}</a> · ${esc(src.from)} → ${esc(src.to)}</li>`
  ).join("");
  return `
    <div class="sample">
      <h3>${esc(t("sampleTitle"))}</h3>
      <p>${esc(t("sampleBody", {
        start: coin.start,
        end: coin.end,
        n: coin.n.toLocaleString("en-US"),
        gaps: coin.gaps,
        sma,
        c10: coin.cycles.length,
        done: coin.recovery.completed,
      }))}</p>
      ${warnings.map((w) => `<p>${esc(w)}</p>`).join("")}
      <ul class="sources">${sources}</ul>
    </div>`;
}

function methodHtml() {
  const s = state.data.sources;
  const links = [
    ["Binance klines", s.binance_klines],
    ["Binance 24h ticker", s.binance_ticker],
    ["Coin Metrics Community", s.coinmetrics],
    ["alternative.me Fear & Greed", s.fear_greed],
  ].map(([name, href]) => `<li><a href="${esc(href)}" rel="noopener noreferrer">${esc(name)}</a></li>`).join("");
  const j = state.data.bitcoin_join;
  const splice = j.coinmetrics_price_used
    ? t("methodSplice", {
      switch: j.switch_date,
      from: j.coinmetrics_from,
      to: j.coinmetrics_to,
      jump: fmtPct(j.splice_jump_pct, 2),
    })
    : t("methodSpliceFallback", {
      switch: j.switch_date,
      reason: t(`reason.${j.fallback_reason || "unreachable"}`),
    });
  const oc = state.data.bitcoin_onchain;
  const onchain = oc.available
    ? t("methodOnchain", {
      cap: fmtFull(oc.market_cap_usd),
      mvrv: String(oc.mvrv),
      supply: Number(oc.supply).toLocaleString("en-US", { maximumFractionDigits: 4 }),
      px: fmtPx(oc.realized_price),
      date: oc.as_of,
      stale: oc.stale ? t("methodStale") : "",
    })
    : t("methodOnchainMissing", { reason: t(`reason.${oc.reason || "unreachable"}`) });
  const paras = ["methodLead", "methodClock"];
  return `
    <div class="method">
      ${paras.map((k) => `<p>${esc(t(k))}</p>`).join("")}
      <p>${esc(splice)}</p>
      <p>${esc(onchain)}</p>
      ${["methodMa", "methodCycle", "methodCharts", "methodMonth", "methodDepth", "methodLive", "methodInclusion", "methodZero"]
        .map((k) => `<p>${esc(t(k))}</p>`).join("")}
      <h3>${esc(t("sourcesTitle"))}</h3>
      <ul class="sources">${links}</ul>
    </div>`;
}

function bearsBlock(coin) {
  const items = bearSeries(coin);
  const past = items.filter((it) => !it.current);
  const rec = coin.recovery;
  let stats;
  if (rec.deep50_completed > 0) {
    stats = t("bearsStats", {
      n: rec.deep50_completed,
      median: daysLabel(rec.deep50_median_days),
      mean: daysLabel(rec.deep50_mean_days),
    });
  } else stats = t("bearsStatsNone");
  let extra = "";
  if (!items.length) extra = `<p class="note">${esc(t("bearsEmpty"))}</p>`;
  else if (coin.current_dd_pct > -1 && past.length) extra = `<p class="note">${esc(t("bearsFlat"))}</p>`;
  const legend = items.map((it) => {
    const label = it.current
      ? (getLang() === "zh" ? "当前" : "Current")
      : `${it.peakDate.slice(0, 7)} ${fmtPct(it.dd)}`;
    const color = it.current ? "var(--down)" : it.color;
    const on = state.highlight === it.id ? " on" : "";
    return `<li><button type="button" class="${on}" aria-pressed="${!!on}" data-bear="${esc(it.id)}"><i class="swatch" style="background:${color}"></i>${esc(label)}</button></li>`;
  }).join("");
  return `
    <p class="note">${esc(t("bearsNote"))}</p>
    <p class="note tight">${esc(stats)}</p>
    ${extra}
    ${items.length ? `<div class="chart-card"><canvas class="chart" id="chart-bears" role="img" aria-label="${esc(t("sectionBears"))}"></canvas></div><ul class="legend">${legend}</ul>` : ""}`;
}

function specialBlock(coin) {
  if (coin.id === "BTC") {
    const eras = halvingEras(coin);
    const missing = missingHalvings(coin);
    const last = eras[eras.length - 1];
    const now = last
      ? `<p class="note tight">${esc(t("halvingNow", {
        id: last.id,
        date: last.date,
        days: daysLabel(last.days),
        mult: last.multiple.toFixed(2),
      }))}</p>`
      : "";
    const miss = missing.length
      ? `<p class="note">${esc(t("halvingMissing", { dates: missing.join(", ") }))}</p>`
      : "";
    const legend = eras.map((era, i) => {
      const color = era.current ? "var(--ink)" : `var(--series-${(i % 8) + 1})`;
      return `<li><span class="swatch" style="background:${color}"></span> H${era.id} · ${esc(era.date)} · ${esc(daysLabel(era.days))} · ${era.multiple.toFixed(2)}×</li>`;
    }).join("");
      return `
      <section class="block">
        <h2>${esc(t("sectionHalving"))}</h2>
        <p class="note">${esc(t("halvingNote"))}</p>
        ${now}${miss}
        <div class="chart-card"><canvas class="chart" id="chart-halving" role="img" aria-label="${esc(t("sectionHalving"))}"></canvas></div>
        <ul class="legend">${legend}</ul>
      </section>`;
  }
  const ratio = buildRatio(coin, state.data.coins.BTC, state.data.bitcoin_join.switch_date);
  const summary = ratioSummary(ratio);
  if (!summary) return `<section class="block"><h2>${esc(t("sectionRatio"))}</h2><p class="note">${esc(t("ratioShort"))}</p></section>`;
  const sma = summary.sma == null
    ? t("ratioSmaNa")
    : `${t("ratioMa")} ${fmtPct(summary.vs)}`;
  return `
    <section class="block">
      <h2>${esc(t("sectionRatio"))} · ${esc(coin.id)}/BTC</h2>
      <p class="note">${esc(t("ratioNote"))}</p>
      <div class="stats-row">
        <div><span>${esc(t("ratioLast"))}</span><b>${esc(fmtRatio(summary.last))}</b></div>
        <div><span>${esc(t("ratioAth"))}</span><b>${esc(fmtRatio(summary.ath))}</b><span class="subl">${esc(summary.athDate)}</span></div>
        <div><span>${esc(t("ratioDd"))}</span><b class="down">${esc(fmtPct(summary.dd))}</b></div>
        <div><span>${esc(t("colMa"))}</span><b>${esc(sma)}</b></div>
      </div>
      <div class="chart-card"><canvas class="chart" id="chart-ratio" role="img" aria-label="${esc(t("sectionRatio"))}"></canvas></div>
      <h3>${esc(t("ratioDd"))}</h3>
      <div class="chart-card"><canvas class="chart short" id="chart-ratio-water" role="img" aria-label="${esc(t("ratioDd"))}"></canvas></div>
    </section>`;
}

function paintDetail() {
  const coin = current();
  const sort = state.cardSort;
  document.getElementById("detail").innerHTML = `
    <header class="coinhead">
      ${tokenIcon(coin.id)}
      <div>
        <h2>${esc(coinName(coin))}</h2>
        <p class="pair">${esc(coinAlt(coin))} · ${esc(t("pair", { symbol: coin.symbol, quote: coin.quote }))}</p>
      </div>
    </header>
    <div class="live-line" id="live-line">${liveLineHtml(coin)}</div>
    <section class="block">
      <h2>${icon("trace")}${esc(t("sectionFacts"))}</h2>
      ${factHtml(coin)}
    </section>
    <section class="block">
      <h2>${esc(t("sectionLadder"))}</h2>
      <p class="note">${esc(t("ladderNote"))}</p>
      <div id="ladder-mount">${ladderHtml(coin)}</div>
      ${riskHtml(coin)}
    </section>
    <section class="block">
      <h2>${esc(t("sectionBears"))}</h2>
      ${bearsBlock(coin)}
    </section>
    ${specialBlock(coin)}
    <section class="block">
      <h2>${esc(t("sectionCards"))}</h2>
      <p class="note">${esc(t("cardsNote"))}</p>
      <div class="sorts">
        <div class="seg" role="group" aria-label="${esc(t("sectionCards"))}">
          <button type="button" data-sort="depth" aria-pressed="${sort === "depth"}">${esc(t("sortDepth"))}</button>
          <button type="button" data-sort="date" aria-pressed="${sort === "date"}">${esc(t("sortDate"))}</button>
        </div>
      </div>
      ${cardsHtml(coin)}
    </section>
    <section class="block">
      <h2>${esc(t("sectionHeat"))}</h2>
      <div class="split">
        <div>
          <h3>${esc(t("heatTitle"))}</h3>
          <p class="note">${esc(t("heatNote"))}</p>
          ${heatHtml(coin)}
        </div>
        <div>
          <h3>${esc(t("worstTitle"))}</h3>
          <p class="note">${esc(t("worstNote"))}</p>
          ${worstHtml(coin)}
        </div>
      </div>
    </section>
    <section class="block">
      <h2>${esc(t("sectionDepth"))}</h2>
      <p class="note">${esc(t("depthNote"))}</p>
      ${depthHtml(coin)}
    </section>`;
  document.getElementById("method").innerHTML = `
    <h2>${icon("book")}${esc(t("sectionMethod"))}</h2>
    ${sampleHtml(coin)}
    ${methodHtml()}`;
}

function priorSnapshot(section) {
  return section?.ok && section.preserved === true
    ? ` <span class="feed-tag" data-feed="stale">${esc(t("defiPreserved"))}</span>`
    : "";
}

function paintDefi() {
  const mount = document.getElementById("defi");
  if (!mount) return;
  const llama = state.llama;
  if (state.llamaStatus === "loading") {
    mount.innerHTML = `<h2 id="defi-heading">${icon("layers")}${esc(t("defiTitle"))}</h2><p class="note">${esc(t("defiLoading"))}</p>`;
    return;
  }
  if (!llama || !llama.tvl) {
    mount.innerHTML = `<h2 id="defi-heading">${icon("layers")}${esc(t("defiTitle"))}</h2><p class="note">${esc(t("defiMissing"))}</p>`;
    return;
  }
  const tvl = llama.tvl;
  const fees = llama.fees || { ok: false };
  const hacks = llama.hacks || { ok: false };
  const metrics = tvl.ok
    ? `<div class="facts">
        <div class="fact"><h3>${esc(t("defiTvl"))}${priorSnapshot(tvl)}</h3><p class="metric">${esc(fmtUsd(tvl.current))}</p><p>${esc(tvl.current_date || "")}</p></div>
        <div class="fact"><h3>${esc(t("defiPeak"))}</h3><p class="metric">${esc(fmtUsd(tvl.peak))}</p><p>${esc(tvl.peak_date || "")}</p></div>
        <div class="fact"><h3>${esc(t("defiDd"))}</h3><p class="metric down">${esc(fmtPct(tvl.drawdown_pct))}</p><p>${esc(t("defiDdNote"))}</p></div>
      </div>`
    : `<p class="note">${esc(t("defiMissing"))}</p>`;
  const chainRows = (tvl.chains || []).map((row) => {
    const share = tvl.current > 0 ? (row.tvl / tvl.current) * 100 : null;
    return `<tr>
      <th scope="row"><span class="chain">${tokenIcon(row.coin)}${esc(row.name)} <small>${esc(row.coin)}</small></span></th>
      <td data-label="${esc(t("defiColTvl"))}">${esc(fmtUsd(row.tvl))}</td>
      <td data-label="${esc(t("defiColShare"))}">${share == null ? "—" : esc(fmtPct(share).replace(/^\+/, ""))}</td>
    </tr>`;
  }).join("");
  const chains = tvl.ok
    ? `<h3>${esc(t("defiChains"))}${priorSnapshot(tvl)}</h3>
      <p class="note">${esc(t("defiChainNote"))}</p>
      <div class="table-frame"><div class="table-scroll" tabindex="0" role="region" aria-labelledby="defi-chains">
        <table>
          <caption id="defi-chains">${esc(t("defiChains"))}</caption>
          <thead><tr><th>${esc(t("defiColChain"))}</th><th>${esc(t("defiColTvl"))}</th><th>${esc(t("defiColShare"))}</th></tr></thead>
          <tbody>${chainRows}</tbody>
        </table>
      </div></div>`
    : "";
  const curve = tvl.ok
    ? `<h3>${esc(t("defiCurve"))}${priorSnapshot(tvl)}</h3>
      <p class="note">${esc(t("defiCurveNote"))}</p>
      <div class="chart-card"><canvas class="chart" id="chart-tvl" role="img" aria-label="${esc(t("defiCurve"))}"></canvas></div>`
    : "";
  const feeRows = (fees.protocols || []).map((row) => `<tr>
      <th scope="row">${esc(row.name)}<span class="subl">${esc(term("cat", row.category))}</span></th>
      <td data-label="${esc(t("defiColF24"))}">${esc(fmtUsd(row.fees_24h))}</td>
      <td data-label="${esc(t("defiColF7"))}">${esc(fmtUsd(row.fees_7d))}</td>
      <td data-label="${esc(t("defiColF30"))}">${esc(fmtUsd(row.fees_30d))}</td>
      <td data-label="${esc(t("defiColR24"))}">${esc(fmtUsd(row.revenue_24h))}</td>
      <td data-label="${esc(t("defiColR7"))}">${esc(fmtUsd(row.revenue_7d))}</td>
      <td data-label="${esc(t("defiColR30"))}">${esc(fmtUsd(row.revenue_30d))}</td>
    </tr>`).join("");
  const feeBlock = fees.ok
    ? `<h3>${esc(t("defiFees"))}${priorSnapshot(fees)}</h3>
      <p class="note">${esc(t("defiFeesNote"))}</p>
      <div class="table-frame"><div class="table-scroll" tabindex="0" role="region" aria-labelledby="defi-fees">
        <table>
          <caption id="defi-fees">${esc(t("defiFees"))}</caption>
          <thead><tr>
            <th>${esc(t("defiColProtocol"))}</th>
            <th>${esc(t("defiColF24"))}</th><th>${esc(t("defiColF7"))}</th><th>${esc(t("defiColF30"))}</th>
            <th>${esc(t("defiColR24"))}</th><th>${esc(t("defiColR7"))}</th><th>${esc(t("defiColR30"))}</th>
          </tr></thead>
          <tbody>${feeRows}</tbody>
        </table>
      </div></div>`
    : `<h3>${esc(t("defiFees"))}</h3><p class="note">${esc(t("defiMissing"))}</p>`;
  const hackRows = (hacks.incidents || []).map((row) => {
    const chains = (row.chains || []).join(", ");
    const name = row.source
      ? `<a href="${esc(row.source)}" rel="noopener noreferrer">${esc(row.name)}</a>`
      : esc(row.name);
    return `<tr>
      <th scope="row">${name}</th>
      <td data-label="${esc(t("defiColDate"))}">${esc(row.date)}</td>
      <td data-label="${esc(t("defiColChain"))}">${esc(chains || "—")}</td>
      <td class="down" data-label="${esc(t("defiColAmount"))}">${esc(fmtUsd(row.amount_usd))}</td>
      <td data-label="${esc(t("defiColClass"))}">${esc(term("hack", row.classification))}<span class="subl">${esc(term("tech", row.technique))}</span></td>
    </tr>`;
  }).join("");
  const hackBlock = hacks.ok
    ? `<h3>${esc(t("defiHacks"))}${priorSnapshot(hacks)}</h3>
      <p class="note">${esc(t("defiHacksNote"))} <a href="${esc(llama.hacks_url || "https://defillama.com/hacks")}" rel="noopener noreferrer">${esc(t("defiSource"))}</a></p>
      <div class="table-frame"><div class="table-scroll" tabindex="0" role="region" aria-labelledby="defi-hacks">
        <table>
          <caption id="defi-hacks">${esc(t("defiHacks"))}</caption>
          <thead><tr>
            <th>${esc(t("defiColName"))}</th><th>${esc(t("defiColDate"))}</th><th>${esc(t("defiColChain"))}</th>
            <th>${esc(t("defiColAmount"))}</th><th>${esc(t("defiColClass"))}</th>
          </tr></thead>
          <tbody>${hackRows}</tbody>
        </table>
      </div></div>`
    : `<h3>${esc(t("defiHacks"))}</h3><p class="note">${esc(t("defiHacksDown"))}</p>`;
  mount.innerHTML = `
    <h2 id="defi-heading">${icon("layers")}${esc(t("defiTitle"))}</h2>
    <p class="prose">${esc(t("defiDeck"))}</p>
    <p class="asof">${esc(t("defiAsOf", { utc: llama.generated_at_utc, bj: llama.generated_at_beijing }))}</p>
    <p class="note"><a href="${esc(llama.source_url || "https://defillama.com")}" rel="noopener noreferrer">${esc(t("defiSource"))}</a></p>
    ${metrics}
    ${tvl.ok ? `<div class="defi-pair"><section>${curve}</section><section>${chains}</section></div>` : ""}
    ${feeBlock}
    ${hackBlock}`;
}

function paintFooter() {
  const foot = document.getElementById("foot");
  foot.className = "site";
  foot.innerHTML = `<strong>${esc(t("footerName"))}</strong><p>${esc(t("footerWarn"))}</p>`;
}

function scheduleDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    drawAll();
  });
}

function drawAll() {
  const coin = current();
  if (!coin) return;
  const price = document.getElementById("chart-price");
  const water = document.getElementById("chart-water");
  const bears = document.getElementById("chart-bears");
  if (price) {
    drawPriceChart(price, coin, fmtPx);
    positionChartQuote(price);
  }
  if (water) drawUnderwater(water, coin);
  const tvl = document.getElementById("chart-tvl");
  if (tvl && state.llama?.tvl?.ok) drawTvl(tvl, state.llama.tvl);
  if (bears) drawBears(bears, coin, state.highlight);
  if (coin.id === "BTC") {
    const halving = document.getElementById("chart-halving");
    if (halving) drawHalving(halving, coin);
  } else {
    const ratio = buildRatio(coin, state.data.coins.BTC, state.data.bitcoin_join.switch_date);
    const summary = ratioSummary(ratio);
    const rc = document.getElementById("chart-ratio");
    const rw = document.getElementById("chart-ratio-water");
    if (summary && rc) drawRatio(rc, ratio);
    if (summary && rw) drawRatioWater(rw, ratio, summary);
  }
}

function observeCharts() {
  ro.disconnect();
  document.querySelectorAll("canvas.chart").forEach((canvas) => ro.observe(canvas));
}

function syncNavigation() {
  const edge = document.getElementById("top").offsetHeight + 95;
  const active = sections.filter(([id]) => document.getElementById(id).getBoundingClientRect().top <= edge).at(-1);
  for (const btn of document.querySelectorAll("[data-jump]")) {
    if (btn.dataset.jump === active?.[0]) {
      if (!btn.hasAttribute("aria-current")) btn.setAttribute("aria-current", "location");
    } else btn.removeAttribute("aria-current");
  }
}

window.addEventListener("scroll", syncNavigation, { passive: true });

function jumpTo(id) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const target = document.getElementById(id);
  if (id === "top") {
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    return;
  }
  target?.scrollIntoView({
    behavior: reduce ? "auto" : "smooth",
    block: "start",
  });
}

function paint({ scroll = false } = {}) {
  if (!state.data) return;
  const y = window.scrollY;
  const status = document.getElementById("status");
  status.textContent = state.problems.length
    ? t("integrity", { list: state.problems.join(", ") })
    : "";
  status.className = state.problems.length ? "banner" : "status";
  paintHeader();
  paintMarket();
  paintOverview();
  paintPills();
  paintDetail();
  paintDefi();
  paintFooter();
  revealSelection(".quotes");
  revealSelection(".pills-bar");
  observeCharts();
  scheduleDraw();
  syncNavigation();
  if (scroll) {
    const rail = scroll === "detail" ? "#pills" : ".quotes";
    document.querySelector(`${rail} [aria-current]`)?.focus({ preventScroll: true });
    jumpTo(scroll);
  } else {
    window.scrollTo(0, y);
  }
}

// Keep #btc etc. as shareable coin links. Section navigation never overwrites them.
let selectionTarget = "top";

function selectCoin(id, target = "top") {
  selectionTarget = target;
  if (!state.data?.coins[id]) return;
  const hash = `#${id.toLowerCase()}`;
  if (location.hash.toLowerCase() !== hash) {
    location.hash = id.toLowerCase();
    return;
  }
  state.coin = id;
  state.highlight = null;
  paint({ scroll: selectionTarget });
  selectionTarget = "top";
}

function updateQuotes(quotes, status) {
  const previous = state.live[state.coin];
  const previousStatus = state.liveStatus;
  state.live = quotes;
  state.liveStatus = status;

  document.querySelectorAll("[data-live-px]").forEach((node) => {
    const value = quoteDisplay(node.dataset.livePx);
    if (node.textContent !== value) node.textContent = value;
  });
  document.querySelectorAll("[data-live-chg]").forEach((node) => {
    const q = liveQuote(node.dataset.liveChg);
    const value = q?.chg == null ? "" : fmtPct(q.chg);
    if (node.textContent !== value) node.textContent = value;
    const cls = `chg${q?.chg > 0 ? " up" : q?.chg < 0 ? " down" : ""}`;
    if (node.className !== cls) node.className = cls;
  });
  document.querySelectorAll("[data-live-note]").forEach((node) => {
    const value = quoteQualifier(node.dataset.liveNote);
    if (node.textContent !== value) node.textContent = value;
  });
  const note = document.getElementById("ticker-status");
  const summary = feedSummary();
  if (note && note.textContent !== summary) note.textContent = summary;
  if (JSON.stringify(previous) !== JSON.stringify(quotes[state.coin]) || previousStatus !== status) {
    const coin = current();
    const feed = document.getElementById("market-feed");
    const line = document.getElementById("live-line");
    const ladder = document.getElementById("ladder-mount");
    if (feed) feed.innerHTML = marketQuoteHtml();
    const chartQuote = document.getElementById("chart-quote");
    if (chartQuote) chartQuote.innerHTML = chartQuoteHtml();
    positionChartQuote(document.getElementById("chart-price"));
    if (line) line.innerHTML = liveLineHtml(coin);
    const next = quotes[coin.id];
    const snapshotTimeChanged = next?.mode === "snapshot" && previous?.at !== next.at;
    if (ladder && (previous?.price !== next?.price || previous?.mode !== next?.mode || snapshotTimeChanged)) {
      ladder.innerHTML = ladderHtml(coin);
    }
  }
}

let stopQuotes;
window.addEventListener("pagehide", () => {
  stopQuotes?.();
  stopQuotes = undefined;
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && state.data && !stopQuotes) beginQuotes();
});

function beginQuotes() {
  const symbols = Object.fromEntries(state.data.order.map((id) => [id, state.data.coins[id].symbol]));
  stopQuotes = startQuotes(symbols, updateQuotes);
}

document.addEventListener("click", (ev) => {
  const btn = ev.target.closest("button");
  if (!btn) {
    const tr = ev.target.closest("tr[data-coin]");
    if (tr) selectCoin(tr.dataset.coin);
    return;
  }
  if (btn.dataset.jump) {
    jumpTo(btn.dataset.jump);
    return;
  }
  if (btn.dataset.langSet) {
    setLang(btn.dataset.langSet);
    paint();
    document.querySelector("[data-lang-set][aria-pressed=true]").focus({ preventScroll: true });
    return;
  }
  if (btn.id === "theme") {
    toggleTheme();
    paint();
    document.getElementById("theme").focus({ preventScroll: true });
    return;
  }
  if (btn.dataset.pick) {
    selectCoin(btn.dataset.pick, btn.closest("#pills") ? "detail" : "top");
    return;
  }
  if (btn.dataset.sort) {
    state.cardSort = btn.dataset.sort;
    paint();
    document.querySelector("[data-sort][aria-pressed=true]").focus({ preventScroll: true });
    return;
  }
  if (btn.dataset.bear != null) {
    state.highlight = state.highlight === btn.dataset.bear ? null : btn.dataset.bear;
    const canvas = document.getElementById("chart-bears");
    if (canvas && current()) drawBears(canvas, current(), state.highlight);
    document.querySelectorAll("[data-bear]").forEach((node) => {
      const selected = node.dataset.bear === state.highlight;
      node.classList.toggle("on", selected);
      node.setAttribute("aria-pressed", String(selected));
    });
  }
});

document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Enter" && ev.key !== " ") return;
  const tr = ev.target.closest?.("tr[data-coin]");
  if (!tr || ev.target !== tr) return;
  ev.preventDefault();
  selectCoin(tr.dataset.coin);
});

window.addEventListener("hashchange", () => {
  if (!state.data || location.hash === "#content") return;
  const id = coinFromHash();
  if (id === state.coin && location.hash) return;
  state.coin = id;
  state.highlight = null;
  paint({ scroll: selectionTarget });
  selectionTarget = "top";
});

async function boot() {
  initLang();
  initTheme();
  const status = document.getElementById("status");
  status.textContent = t("loading");
  try {
    const res = await fetch("data/market.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    state.data = await res.json();
    if (state.data.version !== 1 || !state.data.coins) throw new Error("version");
  } catch {
    status.textContent = t("loadError");
    status.className = "banner";
    return;
  }
  state.problems = checkIntegrity(state.data);
  if (state.problems.length) console.error("data integrity", state.problems.join(", "));
  state.coin = coinFromHash();
  paint();
  beginQuotes();
  fetch("data/defillama.json", { cache: "no-cache" })
    .then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    })
    .then((payload) => {
      if (!payload || payload.version !== 1) throw new Error("version");
      state.llama = payload;
      state.llamaStatus = "ok";
      if (state.data) {
        paintDefi();
        observeCharts();
        scheduleDraw();
      }
    })
    .catch(() => {
      state.llama = null;
      state.llamaStatus = "missing";
      if (state.data) paintDefi();
    });
}

boot();
