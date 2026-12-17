import test from "node:test";
import assert from "node:assert/strict";
import { readTicker, startQuotes } from "../site/js/quotes.mjs";

const base = Date.UTC(2026, 11, 13, 0, 0);
const wsRow = (now, price = "90000", symbol = "BTCUSDT") =>
  ({ e: "24hrTicker", E: now, s: symbol, c: price, P: "1.5", l: "89000" });
const restRow = (now, price = "90010", symbol = "BTCUSDT") =>
  ({ closeTime: now, symbol, lastPrice: price, priceChangePercent: "-1.5", lowPrice: "88000" });

function rig(fetcher = async () => ({ok:false})) {
  let now = base, loop, last;
  const sockets = [], events = new EventTarget(), requests = [], states = [];
  const doc = Object.assign(new EventTarget(), {visibilityState:"visible"});
  const net = {onLine:true};
  class Socket extends EventTarget {
    constructor(url) { super(); this.url = url; this.closed = false; sockets.push(this); }
    close() { this.closed = true; this.dispatchEvent(new Event("close")); }
    message(data) { this.dispatchEvent(new MessageEvent("message", {data:JSON.stringify({data})})); }
  }
  const env = {
    WebSocket:Socket, AbortController, Date:{now:()=>now}, navigator:net, document:doc,
    setInterval:f=>{loop=f;return 1;}, clearInterval:()=>{loop=undefined;},
    setTimeout:()=>1, clearTimeout:()=>{},
    addEventListener:events.addEventListener.bind(events), removeEventListener:events.removeEventListener.bind(events),
    fetch:(url, options)=>{requests.push([url,options]);return fetcher(now, options);},
  };
  const stop = startQuotes({BTC:"BTCUSDT", ETH:"ETHUSDT"}, (quotes, mode) => {
    last={quotes,mode}; states.push(last);
  },env);
  return {
    sockets, requests, doc, states, stop,
    get now(){return now;}, get last(){return last;},
    advance(ms){now+=ms; loop?.();},
    online(flag){net.onLine=flag;events.dispatchEvent(new Event(flag?"online":"offline"));},
  };
}
const flush = () => new Promise(resolve=>setImmediate(resolve));

test("validates type, timestamps and numeric fields", () => {
  assert.equal(readTicker(wsRow(base), "stream", base).price,90000);
  assert.equal(readTicker({...wsRow(base), P:null, l:null}, "stream", base).chg,null);
  for(const bad of [wsRow(base-20000),wsRow(base+5100),wsRow(base,""),{...wsRow(base),e:"kline"},{...wsRow(base),E:null}]) {
    assert.equal(readTicker(bad,"stream",base),null);
  }
  assert.equal(readTicker(restRow(base-75000),"snapshot",base),null);
  assert.equal(readTicker(restRow(base),"snapshot",base).chg,-1.5);
});

test("updates selected symbols continuously and rejects older, unknown ticks", async () => {
  const r=rig(); await flush();
  assert.match(r.sockets[0].url,/btcusdt@ticker\/ethusdt@ticker$/);
  r.sockets[0].message(wsRow(r.now,"91000")); r.advance(1000);
  assert.equal(r.last.mode,"stream");
  assert.equal(r.last.quotes.BTC.price,91000);
  r.sockets[0].message(wsRow(r.now,"92000"));
  r.sockets[0].message(wsRow(r.now-500,"10"));
  r.sockets[0].message(wsRow(r.now,"123","ADAUSDT"));
  r.advance(1000);
  assert.equal(r.last.quotes.BTC.price,92000);
  assert.deepEqual(Object.keys(r.last.quotes),["BTC"]);
  r.stop();
});

test("fallback is labelled snapshot and late HTTP cannot overwrite current stream", async () => {
  let resolve;
  const r=rig(()=>new Promise(r=>{resolve=r;}));
  r.sockets[0].message(wsRow(r.now,"91000"));
  r.advance(1000);
  resolve({ok:true,json:async()=>[restRow(r.now,"1"),restRow(r.now,"2","ETHUSDT")]});
  await flush();r.advance(1000);
  assert.equal(r.last.quotes.BTC.price,91000);
  assert.equal(r.last.quotes.ETH.mode,"snapshot");
  assert.equal(r.last.quotes.ETH.price,2);
  assert.equal(r.requests.length,1);
  r.stop();
});

test("offline and stale preserve old price, reconnect supplies fresh timestamp", async () => {
  const r=rig();await flush();
  r.sockets[0].message(wsRow(r.now,"91000")); r.advance(1000);
  r.online(false);
  assert.equal(r.last.mode,"offline");
  assert.equal(r.last.quotes.BTC.mode,"stale");
  assert.equal(r.last.quotes.BTC.price,91000);
  assert.equal(r.sockets[0].closed,true);
  r.advance(25000); assert.equal(r.sockets.length,1);
  r.online(true);
  assert.equal(r.sockets.length,2);
  assert.equal(r.last.mode,"stale");
  r.sockets[1].message(wsRow(r.now,"93000"));r.advance(1000);
  assert.equal(r.last.quotes.BTC.mode,"stream");
  assert.equal(r.last.quotes.BTC.price,93000);
  assert.ok(r.last.quotes.BTC.at>base);
  r.stop();
});

test("a paused tab does not spawn retries and resumes after stale socket",async()=>{
  const r=rig();await flush();
  r.sockets[0].message(wsRow(r.now));r.advance(1000);
  r.doc.visibilityState="hidden";r.doc.dispatchEvent(new Event("visibilitychange"));
  r.advance(60000);
  assert.equal(r.sockets.length,1);
  assert.equal(r.last.quotes.BTC.mode,"stale");
  r.doc.visibilityState="visible";r.doc.dispatchEvent(new Event("visibilitychange"));
  r.advance(1000);
  assert.equal(r.sockets.length,2);
  assert.equal(r.sockets[0].closed,true);
  r.stop();
});

test("HTTP retry is bounded and snapshots become stale",async()=>{
  let calls=0;
  const r=rig(async now=>++calls===1?{ok:true,json:async()=>[restRow(now)]}:{ok:false});
  await flush();r.advance(1000);
  assert.equal(r.last.mode,"snapshot");
  r.advance(28000);assert.equal(calls,1);
  r.advance(1000);assert.equal(calls,2);
  await flush();r.advance(46000);
  assert.equal(r.last.mode,"stale");
  assert.equal(r.last.quotes.BTC.price,90010);
  r.stop();
});

test("socket error clears live state promptly and a reconnected socket needs its own tick", async () => {
  const r=rig();await flush();
  r.sockets[0].message(wsRow(r.now));
  r.advance(1000);
  assert.equal(r.last.quotes.BTC.mode,"stream");
  r.sockets[0].dispatchEvent(new Event("error"));
  r.advance(1000);
  assert.equal(r.sockets.length,2);
  assert.equal(r.last.quotes.BTC.mode,"stale");
  r.sockets[1].message(wsRow(r.now,"3500","ETHUSDT")); r.advance(1000);
  assert.equal(r.last.quotes.ETH.mode,"stream");
  assert.equal(r.last.quotes.BTC.mode,"stale");
  r.stop();
});

// Execute the production rendering helpers without the browser's boot/network.
test("mixed sources render separate counts and a timestamped snapshot ladder in both languages", async () => {
  const { readFile } = await import("node:fs/promises");
  const { runInNewContext } = await import("node:vm");
  const read = path => readFile(new URL(path, import.meta.url), "utf8");
  const [i18n, app, market] = await Promise.all([
    read("../site/js/i18n.js"), read("../site/js/app.js"), read("../data/market.json"),
  ]);
  const ladder = {}, chartQuote = {}, marker = { dataset: {}, style: {} };
  const chart = { _quotePoint: price => price < 95000 ? { x: 380, y: price / 1000 } : null };
  const nodes = { "ladder-mount": ladder, "chart-price": chart, "chart-quote": chartQuote, "chart-quote-marker": marker };
  const document = {
    documentElement: {}, addEventListener() {}, querySelectorAll: () => [],
    getElementById: id => nodes[id] ?? null,
  };
  const ui = runInNewContext(
    i18n.replace(/^export /gm, "") +
    app.replace(/^import [\s\S]*? from "[^"]+";\n/gm, "").replace(/\nboot\(\);\s*$/, "") +
    "\n({state, setLang, updateQuotes, feedSummary})",
    {document, window:{addEventListener() {}}, localStorage:{setItem() {}}, ResizeObserver: class {}},
  );
  ui.state.data = JSON.parse(market);
  ui.state.data.order = ["BTC", "ETH"];
  const snapshot = {mode:"snapshot", price:90000, at:base};
  const stream = {mode:"stream", price:3000, at:base};
  ui.updateQuotes({BTC:snapshot, ETH:stream}, "stream");
  assert.equal(ui.feedSummary(), "Live quotes 1/2 · Snapshots 1/2");
  assert.match(ladder.innerHTML, /Snapshot · (?:2026-12-13 )?00:00:00 UTC/);
  assert.match(ladder.innerHTML, /above the snapshot|below the snapshot/);
  assert.match(chartQuote.innerHTML, /Snapshot price/);
  assert.equal(marker.hidden, false);
  assert.equal(marker.dataset.feed, "snapshot");
  assert.equal(marker.style.top, "90px");
  ui.setLang("zh");
  ui.updateQuotes({BTC:{...snapshot, at:base+1000}, ETH:stream}, "stream");
  assert.equal(ui.feedSummary(), "实时报价 1/2 · 定时快照 1/2");
  assert.match(ladder.innerHTML, /定时快照 · (?:2026-12-13 )?00:00:01 UTC/);
  assert.match(ladder.innerHTML, /高于快照价|低于快照价/);
  ui.updateQuotes({BTC:{...snapshot, mode:"stale"}, ETH:{...stream, mode:"stale"}}, "offline");
  assert.equal(ui.feedSummary(), "网络离线");
  assert.doesNotMatch(ladder.innerHTML, /定时快照|快照价/);
  assert.match(chartQuote.innerHTML, /上次报价/);
  assert.doesNotMatch(chartQuote.innerHTML, /当前价|快照价/);
  assert.equal(marker.hidden, true);
  ui.updateQuotes({BTC:{...stream, price:96000}}, "stream");
  assert.match(chartQuote.innerHTML, /当前价/);
  assert.equal(marker.hidden, true, "out-of-range quotes do not pin to a false Y value");
  ui.updateQuotes({BTC:{...stream, price:91000}}, "stream");
  assert.equal(marker.hidden, false);
  assert.equal(marker.dataset.feed, "stream");
  assert.equal(marker.style.top, "91px");
  ui.updateQuotes({}, "unavailable");
  assert.match(chartQuote.innerHTML, /暂无报价/);
  assert.equal(marker.hidden, true);
});
