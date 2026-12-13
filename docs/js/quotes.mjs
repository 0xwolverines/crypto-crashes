// Binance market-data-only endpoints. No credentials and no writes.
const STREAM = "wss://data-stream.binance.vision/stream?streams=";
const REST = "https://data-api.binance.vision/api/v3/ticker/24hr?symbols=";
const helloMs = 8_000, streamTtl = 20_000, pollMs = 30_000, pollTtl = 75_000;
const isPositive = (n) => Number.isFinite(n) && n > 0;

function number(value) {
  return (typeof value === "number" || (typeof value === "string" && value.trim() !== ""))
    ? Number(value) : NaN;
}

export function readTicker(row, source, now) {
  const ws = source === "stream";
  if (!row || (ws && row.e !== "24hrTicker")) return null;
  const symbol = ws ? row.s : row.symbol;
  const price = number(ws ? row.c : row.lastPrice);
  const chg = number(ws ? row.P : row.priceChangePercent);
  const low = number(ws ? row.l : row.lowPrice);
  const at = number(ws ? row.E : row.closeTime);
  const ttl = ws ? streamTtl : pollTtl;
  if (typeof symbol !== "string" || !isPositive(price) || !isPositive(at)
      || at > now + 5_000 || now - at >= ttl) return null;
  return { symbol, price, chg: Number.isFinite(chg) ? chg : null,
    low: isPositive(low) ? low : null, at, source };
}

export function startQuotes(symbolMap, onChange, env = globalThis) {
  const bySymbol = new Map(Object.entries(symbolMap).map(([id, symbol]) => [symbol, id]));
  const symbols = [...bySymbol.keys()];
  if (!symbols.length || symbols.some((s) => !/^[A-Z0-9]+$/.test(s))) {
    onChange({}, "unavailable");
    return () => {};
  }
  const rest = REST + encodeURIComponent(JSON.stringify(symbols));
  const stream = STREAM + symbols.map((s) => s.toLowerCase() + "@ticker").join("/");
  const last = new Map();
  let ws, epoch = 0, openingAt = 0, lastStreamAt = -Infinity, nextConnect = 0, attempts = 0;
  let nextPoll = 0, request, stopped = false, signature, initialized = env.Date.now();
  const offline = () => env.navigator.onLine === false;
  const visible = () => env.document.visibilityState !== "hidden";

  function accept(row, source, now) {
    const q = readTicker(row, source, now);
    const id = q && bySymbol.get(q.symbol);
    if (!id) return false;
    const old = last.get(id);
    if (!old || q.at > old.at || (q.at === old.at && source === "stream")) {
      last.set(id, { ...q, epoch: source === "stream" ? epoch : null });
    }
    return true;
  }

  function publish(now) {
    const quotes = {};
    for (const [id, { epoch: wire, ...q }] of last) {
      const fresh = !offline() && (q.source === "stream"
        ? Boolean(ws) && wire === epoch && now - q.at < streamTtl
        : now - q.at < pollTtl);
      quotes[id] = { ...q, mode: fresh ? q.source : "stale" };
    }
    const values = Object.values(quotes);
    const mode = offline() ? "offline"
      : values.some((q) => q.mode === "stream") ? "stream"
      : values.some((q) => q.mode === "snapshot") ? "snapshot"
      : values.length ? "stale" : now - initialized < helloMs ? "connecting" : "unavailable";
    const key = JSON.stringify([mode, quotes]);
    if (key !== signature) {
      signature = key;
      onChange(quotes, mode);
    }
  }

  function disconnect(now) {
    if (ws) {
      const old = ws;
      ws = null;
      old.close();
    }
    nextConnect = now + Math.min(30_000, 1_000 * (2 ** Math.min(attempts++, 5)));
  }

  function connect(now) {
    openingAt = now;
    lastStreamAt = -Infinity;
    let socket;
    try { socket = new env.WebSocket(stream); }
    catch { disconnect(now); return; }
    ws = socket;
    epoch++;
    socket.addEventListener("message", (event) => {
      if (stopped || ws !== socket || offline()) return;
      let payload;
      try { payload = JSON.parse(event.data); } catch { return; }
      const ts = env.Date.now();
      if (accept(payload?.data, "stream", ts)) {
        lastStreamAt = ts;
        attempts = 0;
      }
    });
    const retry = () => { if (ws === socket) disconnect(env.Date.now()); };
    socket.addEventListener("close", retry);
    socket.addEventListener("error", retry);
  }

  async function poll(now) {
    nextPoll = now + pollMs;
    const controller = new env.AbortController();
    request = controller;
    const timeout = env.setTimeout(() => controller.abort(), helloMs);
    try {
      const res = await env.fetch(rest, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) return;
      const rows = await res.json();
      if (stopped || request !== controller || controller.signal.aborted || offline() || !Array.isArray(rows)) return;
      const ts = env.Date.now();
      for (const row of rows) {
        const current = last.get(bySymbol.get(row?.symbol));
        // Don't let a slow REST response replace a healthy streamed quote.
        if (ws && current?.source === "stream" && current.epoch === epoch && ts - current.at < streamTtl) continue;
        accept(row, "snapshot", ts);
      }
    } catch { /* preserve timestamped values; never substitute historical closes */ }
    finally {
      env.clearTimeout(timeout);
      if (request === controller) request = null;
    }
  }

  function tick() {
    if (stopped) return;
    const now = env.Date.now();
    if (offline()) {
      if (ws) disconnect(now);
      if (request) request.abort();
    } else if (visible()) {
      const stalled = lastStreamAt === -Infinity ? now - openingAt >= helloMs : now - lastStreamAt >= streamTtl;
      if (ws && stalled) disconnect(now);
      if (!ws && now >= nextConnect) connect(now);
      const missingStream = [...bySymbol.values()].some((id) => {
        const q = last.get(id);
        return !ws || !q || q.source !== "stream" || q.epoch !== epoch || now - q.at >= streamTtl;
      });
      if (missingStream && !request && now >= nextPoll) void poll(now);
    }
    publish(now);
  }

  function resume() {
    if (visible() && !offline()) {
      nextConnect = nextPoll = 0;
      attempts = 0;
    }
    tick();
  }

  env.addEventListener("online", resume);
  env.addEventListener("offline", tick);
  env.document.addEventListener("visibilitychange", resume);
  const loop = env.setInterval(tick, 1_000);
  tick();
  return () => {
    stopped = true;
    env.clearInterval(loop);
    env.removeEventListener("online", resume);
    env.removeEventListener("offline", tick);
    env.document.removeEventListener("visibilitychange", resume);
    disconnect(env.Date.now());
    request?.abort();
  };
}
