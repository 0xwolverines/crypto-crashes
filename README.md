# 主流币崩盘史 · Crypto Crash History

A static, bilingual page of close-to-close drawdowns for ten coins with multi-year Binance spot history: BTC, ETH, BNB, XRP, SOL, TRX, ZEC, DOGE, LINK, and ADA.

The page is a historical record, not a recommendation to buy or sell. Crypto assets can go to zero.

## What is counted

Daily history keeps only candles whose close time is before the current UTC midnight. The day still in progress is never written into the drawdown series.

- Prices come from `https://data-api.binance.vision/api/v3/klines` (Binance’s public data mirror).
- The browser subscribes to public spot tickers on `data-stream.binance.vision`. When a stream is unavailable it tries a timestamped REST snapshot on `data-api.binance.vision` every 30 seconds. The page labels previous quotes and never substitutes them for UTC closes.
- Bitcoin closes before 2017-08-17 come from the Coin Metrics Community API (`PriceUSD`). From 2017-08-17 they are Binance `BTCUSDT` closes. The join is direct: dollars are not converted into USDT. The switch date is stored in `data/market.json`. Realized price is `CapMrktCurUSD / CapMVRVCur / SplyCur` on the last Coin Metrics day that has all three fields. If Coin Metrics cannot be read, Bitcoin falls back to Binance-only and on-chain fields are marked unavailable. Missing numbers are left blank.
- Fear & Greed comes from `https://api.alternative.me/fng/?limit=2`.
- DeFiLlama total TVL, chain TVL, protocol fees and revenue, and public hack records are written to `data/defillama.json`. They are not mixed into the daily closes. If one of those public endpoints fails, that section keeps the last good copy and the coin update still finishes. `python3 scripts/update_data.py --llama` refreshes only that file.
- A 200-week average is the simple mean of the last 1,400 completed daily closes.
- A cycle runs from a closing high to the next strictly higher close. Moves shallower than 10% are not cycles. Recovery averages use finished cycles only.
- The updater validates the new JSON before replacing `data/market.json`. A failed fetch keeps the previous file, and the page shows that file’s UTC and Beijing timestamps.

Stablecoins, RWA tokens, delisted names, coins without a Binance spot market, and HYPE (about 78 days on Binance spot) are outside this set. The inclusion note on the page states that in both languages.

## Local preview

```bash
python3 scripts/update_data.py
python3 scripts/build_site.py
python3 -m http.server -d docs 8080
```

Open `http://127.0.0.1:8080`. `scripts/update_data.py --check` re-validates the file already on disk.

The updater uses the Python standard library only (3.11+).

## GitHub Pages

The workflow `.github/workflows/update-data.yml` runs every day at 00:15 UTC (08:15 in Beijing) and can also be started by hand.

1. Push this repository to GitHub.
2. Settings → Actions → General → Workflow permissions → allow GitHub Actions to read and write.
3. Settings → Pages → Build and deployment → Source: GitHub Actions.
4. Run the “Update market data” workflow once, or wait for the schedule.

The job refreshes `data/market.json`, commits it when the series changed, builds `docs/`, commits that folder when it changed, and deploys it. GitHub Pages can serve `/docs` on `main` directly. If the download or the validation fails, the job stops and the previous Pages deployment stays up.

This copy was created as a private Origin draft. GitHub Actions runs only after the project is on GitHub.
