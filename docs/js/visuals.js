// Native SVG keeps symbols sharp at both rail and chart sizes.
const paths = {
  calendar: "M6 5h12a3 3 0 0 1 3 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a3 3 0 0 1 3-3ZM7 3v5m10-5v5M3 11h18",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M21 14A9 9 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z",
  gauge: "M3 18a10 10 0 1 1 18 0ZM12 14l5-6M5 12h1m12 0h1M9 7l-.5-1",
  fall: "M2 5l8 9 4-4 8 9m-6 0h6v-6",
  high: "M1.5 19 9 6l4 7 3-5 7 11ZM6.8 10l2 1.5 1.9-1.5",
  table: "M3 5q0-2 2-2h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2ZM3 10h18M11 3v18",
  layers: "M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  trace: "M2 13h5l3-9 4 16 3-10 2 3h3",
  book: "M12 6Q7 2 2 5v14q5-3 10 1 5-4 10-1V5q-5-3-10 1v14",
};

export function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

function adaDots() {
  const rings = [[7, 3, 0], [12, 1.6, 30], [16.5, 1.45, 0], [16.5, 1.1, 30], [21, 1, 30]];
  return rings.map(([distance, r, angle]) => Array.from({ length: 6 }, (_, i) =>
    `<circle cx="24" cy="${24 - distance}" r="${r}" transform="rotate(${angle + i * 60} 24 24)"/>`
  ).join("")).join("");
}

const coins = {
  BTC: ["#ff9416", `<path fill-rule="evenodd" transform="rotate(14 24 24)" d="M14 12h6V7h3v5h3V7h3v5.4c7 1 8 8 3 10.6 7 2 6 12-3 13v5h-3v-5h-3v5h-3v-5h-6v-3l3-1V16l-3-1Zm9 4v6c8 0 9-6 0-6Zm0 10v6c10 0 10-6 0-6Z"/>`],
  ETH: ["#5365a3", `<path d="M24 4 12 24l12 7 12-7Z"/><path fill="#a9b9ed" d="M24 4v27l12-7Z"/><path fill="#6576af" d="m12 24 12-6v13Z"/><path fill="#39487f" d="m36 24-12-6v13Z"/><path d="m12 26.5 12 17 12-17-12 7Z"/><path fill="#b4c4ef" d="m24 33.5 12-7-12 17Z"/>`],
  BNB: ["#f7b506", `<path d="m24 6 11 11-4 4-7-7-7 7-4-4Zm0 36L13 31l4-4 7 7 7-7 4 4ZM6 24l4-4 4 4-4 4Zm14 0 4-4 4 4-4 4Zm14 0 4-4 4 4-4 4Z"/>`],
  XRP: ["#202731", `<path d="M7 12h6l8 8q3 3 6 0l8-8h6L30 23q-6 5-12 0Zm0 25 11-11q6-5 12 0l11 11h-6l-8-8q-3-3-6 0l-8 8Z"/>`],
  SOL: ["#05060b", `<path fill="#29efbd" d="M13 11h27l-6 6H7Z"/><path fill="#4daafa" d="M7 21h27l6 6H13Z"/><path fill="#a267fc" d="M13 31h27l-6 6H7Z"/>`],
  TRX: ["#e7142b", `<path fill="none" stroke="white" stroke-width="1.6" stroke-linejoin="round" d="m8 9 25 5 6 6-19 21ZM8 9l15 14-3 18m3-18 16-3m-16 3 10-9"/>`],
  ZEC: ["#f5b72f", `<circle cx="24" cy="24" r="21" fill="none" stroke="#151618" stroke-width="2"/><path fill="#141518" d="M15 12h7V8h4v4h7v5L22 31h11v5h-7v4h-4v-4h-7v-5l11-14H15Z"/>`],
  DOGE: ["#c7a43e", `<path fill-rule="evenodd" d="M14 10h9c18 0 18 28 0 28h-9V26h-4v-4h4Zm6 5v7h6v4h-6v7h3c11 0 11-18 0-18Z"/>`],
  LINK: ["#225eea", `<path fill-rule="evenodd" d="M24 6 40 15v18l-16 9-16-9V15Zm0 7-10 6v10l10 6 10-6V19Z"/>`],
  ADA: ["#0c3068", adaDots()],
};

export function tokenIcon(id) {
  const token = coins[id];
  if (!Array.isArray(token)) return "";
  return `<svg aria-hidden="true" viewBox="0 0 48 48" class="token" fill="white"><circle cx="24" cy="24" r="24" fill="${token[0]}"/>${token[1]}</svg>`;
}

export function gauge(value) {
  const ticks = Array.from({ length: 76 }, (_, i) => {
    const hue = i < 36 ? 352 + i * 1.52 : 47 + (i - 36) * 3.1;
    const saturation = i < 36 ? 92 : 76 - 30 * Math.sin((i - 36) * Math.PI / 39);
    return `<path d="M10 122h22" stroke="hsl(${hue} ${saturation}% ${i < 45 ? 64 : 58}%)" stroke-width="2.85" transform="rotate(${180 * i / 75} 122 122)"/>`;
  }).join("");
  const angle = Math.min(100, Math.max(0, value)) * 1.8;
  return `<svg class="dial" aria-hidden="true" viewBox="0 0 244 132">
    ${ticks}
    <g class="needle" transform="rotate(${angle} 122 122)">
      <path d="M6 122 52 117a5 5 0 0 1 0 10Z" fill="currentColor"/>
    </g>
  </svg>`;
}

// Display one trailing year of unmodified closes, breaking the line at gaps.
export function sparkline(coin) {
  const last = Date.parse(coin.end);
  const year = 365 * 86400000;
  const i0 = coin.dates.findIndex(d => Date.parse(d) >= last - year);
  const prices = coin.closes.slice(i0);
  const low = Math.min(...prices);
  const range = Math.max(...prices) - low || 1;
  let previous = -Infinity;
  const path = prices.map((price, i) => {
    const date = Date.parse(coin.dates[i0 + i]);
    const cmd = date - previous > 86400000 ? "M" : "L";
    previous = date;
    const x = 120 * (1 - (last - date) / year);
    const y = 29 - (price - low) * 26 / range;
    return `${cmd}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join("");
  return `<svg class="spark" viewBox="0 0 120 32" preserveAspectRatio="none" aria-hidden="true">
    <path d="${path}" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
  </svg>`;
}
