#!/usr/bin/env python3
"""Build data/market.json from completed UTC daily closes.

History never includes the UTC day still in progress. A failed fetch or a
failed validation leaves the previous file untouched.
"""

from __future__ import annotations

import argparse
import calendar
import json
import math
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "market.json"
LLAMA_OUT = ROOT / "data" / "defillama.json"
LLAMA_HIST = "https://api.llama.fi/v2/historicalChainTvl"
LLAMA_CHAINS = "https://api.llama.fi/v2/chains"
LLAMA_FEES = "https://api.llama.fi/overview/fees?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true"
LLAMA_REVENUE = LLAMA_FEES + "&dataType=dailyRevenue"
LLAMA_HACKS = "https://api.llama.fi/hacks"
CHAIN_COINS = (
    ("Ethereum", "ETH"),
    ("Bitcoin", "BTC"),
    ("Solana", "SOL"),
    ("Tron", "TRX"),
    ("BSC", "BNB"),
    ("Cardano", "ADA"),
    ("XRPL", "XRP"),
    ("Zcash", "ZEC"),
    ("Doge", "DOGE"),
)

BINANCE = "https://data-api.binance.vision/api/v3/klines"
COINMETRICS = "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics"
FEAR_GREED = "https://api.alternative.me/fng/?limit=2"
SWITCH = date(2017, 8, 17)
SMA_WINDOW = 1400
MIN_BARS = 700
MAX_GAPS = 25
CYCLE_MIN_DD = 10.0  # percent; shallower swings are not cycles
BEIJING = timezone(timedelta(hours=8))

ORDER = ["BTC", "ETH", "BNB", "XRP", "SOL", "TRX", "ZEC", "DOGE", "LINK", "ADA"]
META = {
    "BTC": ("BTCUSDT", "Bitcoin", "比特币"),
    "ETH": ("ETHUSDT", "Ethereum", "以太坊"),
    "BNB": ("BNBUSDT", "BNB", "币安币"),
    "XRP": ("XRPUSDT", "XRP", "瑞波币"),
    "SOL": ("SOLUSDT", "Solana", "Solana"),
    "TRX": ("TRXUSDT", "TRON", "波场"),
    "ZEC": ("ZECUSDT", "Zcash", "大零币"),
    "DOGE": ("DOGEUSDT", "Dogecoin", "狗狗币"),
    "LINK": ("LINKUSDT", "Chainlink", "Chainlink"),
    "ADA": ("ADAUSDT", "Cardano", "艾达币"),
}

UA = {"User-Agent": "crypto-crash-history/1.0 (daily-close study)", "Accept": "application/json"}


def q(v: float, places: int = 8) -> float:
    x = float(v)
    if not math.isfinite(x):
        raise ValueError("non-finite number")
    return float(f"{x:.{places}f}")


def r2(v: float) -> float:
    return round(float(v), 2)


def r1(v: float) -> float:
    return round(float(v), 1)


def median(xs: list[float]) -> float | None:
    if not xs:
        return None
    s = sorted(xs)
    n = len(s)
    mid = n // 2
    if n % 2:
        return float(s[mid])
    return (s[mid - 1] + s[mid]) / 2.0


def mean(xs: list[float]) -> float | None:
    if not xs:
        return None
    return float(sum(xs) / len(xs))


def add_years(d: date, years: int) -> date:
    try:
        return d.replace(year=d.year + years)
    except ValueError:
        return d.replace(year=d.year + years, day=28)


def first_on_or_after(dates: list[date], target: date) -> int | None:
    lo, hi = 0, len(dates)
    while lo < hi:
        mid = (lo + hi) // 2
        if dates[mid] < target:
            lo = mid + 1
        else:
            hi = mid
    if lo >= len(dates):
        return None
    return lo


def get_json(url: str, timeout: int = 90, attempts: int = 4):
    last: Exception | None = None
    for i in range(attempts):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
            return json.loads(raw.decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code not in (429, 500, 502, 503, 504):
                body = exc.read()[:240]
                raise RuntimeError(f"HTTP {exc.code} {url.split('?')[0]} {body!r}") from exc
            time.sleep(1.2 * (2**i))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
            last = exc
            time.sleep(1.2 * (2**i))
    raise RuntimeError(f"request failed {url.split('?')[0]}: {last}")


def utc_midnight(now: datetime) -> datetime:
    now = now.astimezone(timezone.utc)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def fetch_binance(symbol: str, midnight_ms: int) -> list[tuple[date, float]]:
    rows: list[tuple[date, float]] = []
    seen: set[int] = set()
    start = 0
    pages = 0
    while pages < 20:
        pages += 1
        url = f"{BINANCE}?symbol={symbol}&interval=1d&limit=1000&startTime={start}"
        batch = get_json(url, timeout=60)
        if isinstance(batch, dict):
            raise RuntimeError(f"{symbol} kline error: {batch.get('msg', batch)}")
        if not isinstance(batch, list) or not batch:
            break
        for k in batch:
            open_ms = int(k[0])
            close_ms = int(k[6])
            if open_ms in seen:
                continue
            seen.add(open_ms)
            if close_ms >= midnight_ms:
                continue
            px = float(k[4])
            if not math.isfinite(px) or px <= 0:
                raise RuntimeError(f"{symbol} non-positive close at {open_ms}")
            d = datetime.fromtimestamp(open_ms / 1000, timezone.utc).date()
            rows.append((d, q(px)))
        last_open = int(batch[-1][0])
        nxt = last_open + 1
        if nxt <= start:
            break
        start = nxt
        if len(batch) < 1000 or last_open >= midnight_ms:
            break
        time.sleep(0.05)
    rows.sort(key=lambda r: r[0])
    dedup: list[tuple[date, float]] = []
    for d, px in rows:
        if dedup and dedup[-1][0] == d:
            continue
        dedup.append((d, px))
    if len(dedup) < MIN_BARS:
        raise RuntimeError(f"{symbol} only {len(dedup)} completed daily closes")
    return dedup


def fetch_coinmetrics() -> list[dict]:
    url = (
        COINMETRICS
        + "?assets=btc&metrics=PriceUSD,CapMrktCurUSD,CapMVRVCur,SplyCur"
        + "&frequency=1d&page_size=10000&paging_from=start&start_time=2010-01-01"
    )
    rows: list[dict] = []
    seen: set[date] = set()
    token_seen: set[str] = set()
    for _ in range(12):
        payload = get_json(url, timeout=120)
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, list) or not data:
            break
        for raw in data:
            day = date.fromisoformat(str(raw.get("time", ""))[:10])
            if day in seen:
                continue
            seen.add(day)

            def num(key: str) -> float | None:
                v = raw.get(key)
                if v is None or v in ("", "None"):
                    return None
                try:
                    x = float(v)
                except (TypeError, ValueError):
                    return None
                if not math.isfinite(x) or x <= 0:
                    return None
                return x

            rows.append(
                {
                    "date": day,
                    "close": num("PriceUSD"),
                    "cap": num("CapMrktCurUSD"),
                    "mvrv": num("CapMVRVCur"),
                    "supply": num("SplyCur"),
                }
            )
        nxt = payload.get("next_page_url")
        token = str(payload.get("next_page_token") or "")
        if not nxt or token in token_seen:
            break
        token_seen.add(token)
        url = str(nxt)
    rows.sort(key=lambda r: r["date"])
    return rows


def fetch_fear_greed(now: datetime) -> dict | None:
    try:
        payload = get_json(FEAR_GREED, timeout=30)
    except Exception as exc:  # noqa: BLE001 — missing index must not blank history
        print(f"Fear & Greed unavailable: {exc}", flush=True)
        return None
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, list) or not data:
        return None

    def one(row: dict) -> dict | None:
        try:
            value = int(row["value"])
            stamp = int(row["timestamp"])
        except (KeyError, TypeError, ValueError):
            return None
        if not 0 <= value <= 100:
            return None
        as_of = datetime.fromtimestamp(stamp, timezone.utc)
        return {
            "value": value,
            "classification": str(row.get("value_classification") or ""),
            "as_of_utc": as_of.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }

    latest = one(data[0])
    if latest is None:
        return None
    if len(data) > 1:
        prev = one(data[1])
        if prev:
            latest["previous_value"] = prev["value"]
            latest["previous_classification"] = prev["classification"]
        else:
            latest["previous_value"] = None
            latest["previous_classification"] = None
    else:
        latest["previous_value"] = None
        latest["previous_classification"] = None
    latest["fetched_at_utc"] = now.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return latest


def onchain_from(rows: list[dict], through: date) -> dict:
    blank = {
        "available": False,
        "realized_price": None,
        "mvrv": None,
        "market_cap_usd": None,
        "supply": None,
        "as_of": None,
        "stale": False,
        "reason": "metrics_missing",
    }
    for row in reversed(rows):
        cap, mvrv, supply = row["cap"], row["mvrv"], row["supply"]
        if not cap or not mvrv or not supply:
            continue
        if row["date"] > through:
            continue
        realized = cap / mvrv / supply
        if not math.isfinite(realized) or realized <= 0:
            continue
        stale = (through - row["date"]).days > 14
        return {
            "available": True,
            "realized_price": q(realized, 2),
            "mvrv": q(mvrv, 8),
            "market_cap_usd": q(cap, 2),
            "supply": q(supply, 4),
            "as_of": row["date"].isoformat(),
            "stale": stale,
            "reason": None,
        }
    return blank


def find_cycles(dates: list[date], closes: list[float], min_dd: float = CYCLE_MIN_DD) -> list[dict]:
    n = len(closes)
    cycles: list[dict] = []
    peak_i = 0
    peak = closes[0]

    def consider(start_i: int, end_inclusive: int, recover_i: int | None) -> None:
        if end_inclusive <= start_i:
            return
        trough_i = start_i + 1
        for j in range(start_i + 2, end_inclusive + 1):
            if closes[j] < closes[trough_i]:
                trough_i = j
        dd = (closes[trough_i] / closes[start_i] - 1.0) * 100.0
        # 1e-8 percent absorbs binary noise around an exact −10/−30/−50.
        if dd > -min_dd + 1e-8:
            return
        recovered = recover_i is not None
        cycles.append(
            {
                "peak_date": dates[start_i].isoformat(),
                "peak_close": closes[start_i],
                "trough_date": dates[trough_i].isoformat(),
                "trough_close": closes[trough_i],
                "recover_date": dates[recover_i].isoformat() if recovered else None,
                "dd_pct": r2(dd),
                "days_to_trough": (dates[trough_i] - dates[start_i]).days,
                "recovery_days": (dates[recover_i] - dates[trough_i]).days if recovered else None,
                "recovered": recovered,
            }
        )

    for i in range(1, n):
        if closes[i] > peak:
            consider(peak_i, i - 1, i)
            peak = closes[i]
            peak_i = i
    if peak_i < n - 1:
        consider(peak_i, n - 1, None)
    return cycles


def max_drawdown(dates: list[date], closes: list[float]) -> dict:
    peak = closes[0]
    peak_i = 0
    best = 0.0
    best_peak = 0
    best_trough = 0
    for i, close in enumerate(closes):
        if close > peak:
            peak = close
            peak_i = i
        dd = (close / peak - 1.0) * 100.0
        if dd < best:
            best = dd
            best_peak = peak_i
            best_trough = i
    recovered = False
    rec_days = None
    rec_date = None
    peak_close = closes[best_peak]
    for j in range(best_trough + 1, len(closes)):
        if closes[j] > peak_close:
            recovered = True
            rec_date = dates[j].isoformat()
            rec_days = (dates[j] - dates[best_trough]).days
            break
    return {
        "dd_pct": r2(best),
        "peak_date": dates[best_peak].isoformat(),
        "peak_close": closes[best_peak],
        "trough_date": dates[best_trough].isoformat(),
        "trough_close": closes[best_trough],
        "days_to_trough": (dates[best_trough] - dates[best_peak]).days,
        "recovered": recovered if best < 0 else True,
        "recovery_days": rec_days,
        "recover_date": rec_date,
    }


def month_returns(dates: list[date], closes: list[float]) -> list[dict]:
    last: dict[tuple[int, int], tuple[date, float]] = {}
    for d, close in zip(dates, closes):
        last[(d.year, d.month)] = (d, close)
    keys = sorted(last)
    if not keys:
        return []
    end = dates[-1]
    out = []
    for i in range(1, len(keys)):
        y, m = keys[i]
        py, pm = keys[i - 1]
        exp = (y - 1, 12) if m == 1 else (y, m - 1)
        if (py, pm) != exp:
            continue
        prev_close = last[(py, pm)][1]
        cur_d, cur_c = last[(y, m)]
        partial = (y, m) == (end.year, end.month) and cur_d.day < calendar.monthrange(y, m)[1]
        out.append(
            {
                "year": y,
                "month": m,
                "ret_pct": r2((cur_c / prev_close - 1.0) * 100.0),
                "partial": partial,
            }
        )
    return out


def worst_days(dates: list[date], closes: list[float], limit: int = 15) -> list[dict]:
    rows = []
    for i in range(1, len(closes)):
        if (dates[i] - dates[i - 1]).days != 1:
            continue
        ret = (closes[i] / closes[i - 1] - 1.0) * 100.0
        if ret >= 0:
            continue
        rows.append(
            {
                "date": dates[i].isoformat(),
                "prev_date": dates[i - 1].isoformat(),
                "prev_close": closes[i - 1],
                "close": closes[i],
                "ret_pct": r2(ret),
            }
        )
    rows.sort(key=lambda r: (r["ret_pct"], r["date"]))
    return rows[:limit]


def depth_table(dates: list[date], closes: list[float]) -> dict:
    """First cross of −30/−50/−70% under the active ATH, fill on the next close."""
    out: dict[str, dict[str, dict]] = {}
    n = len(closes)
    for thr_label, thr_pct in (("30", 30.0), ("50", 50.0), ("70", 70.0)):
        thr = thr_pct / 100.0
        ath = closes[0]
        cycle_id = 0
        armed = True
        signals: list[tuple[int, int]] = []
        for i in range(1, n):
            if closes[i] > ath:
                ath = closes[i]
                cycle_id += 1
                armed = True
                continue
            depth = 1.0 - closes[i] / ath
            if depth + 1e-12 >= thr and armed:
                if i + 1 < n:
                    signals.append((cycle_id, i + 1))
                armed = False
            elif depth < thr:
                armed = True
        horizons: dict[str, dict] = {}
        for years_s in ("1", "2", "4"):
            years = int(years_s)
            rets: list[float] = []
            unfinished = 0
            for _cid, fill_i in signals:
                target = add_years(dates[fill_i], years)
                exit_i = first_on_or_after(dates, target)
                if exit_i is None:
                    unfinished += 1
                    continue
                ret = (closes[exit_i] / closes[fill_i] - 1.0) * 100.0
                rets.append(ret)
            med = median(rets)
            avg = mean(rets)
            horizons[years_s] = {
                "median_pct": None if med is None else r2(med),
                "mean_pct": None if avg is None else r2(avg),
                "trades": len(signals),
                "cycles": len({cid for cid, _ in signals}),
                "unfinished": unfinished,
                "matured": len(rets),
            }
            if horizons[years_s]["matured"] + unfinished != len(signals):
                raise RuntimeError("depth horizon accounting")
        out[thr_label] = horizons
    return out


def analyze(dates: list[date], closes: list[float]) -> dict:
    if len(dates) != len(closes) or not closes:
        raise ValueError("empty series")
    ath_i = max(range(len(closes)), key=lambda i: (closes[i], -i))
    # First print of the maximum, not the last tie.
    ath_close = closes[ath_i]
    for i, close in enumerate(closes):
        if close == ath_close:
            ath_i = i
            break
    prev = None
    if ath_i > 0:
        prev_close = max(closes[:ath_i])
        prev_i = closes.index(prev_close)
        prev = {"date": dates[prev_i].isoformat(), "close": closes[prev_i]}
    last_i = len(closes) - 1
    current = r2((closes[last_i] / closes[ath_i] - 1.0) * 100.0)
    sma = None
    vs = None
    if len(closes) >= SMA_WINDOW:
        sma = q(sum(closes[-SMA_WINDOW:]) / SMA_WINDOW)
        vs = r2((closes[last_i] / sma - 1.0) * 100.0)
    cycles = find_cycles(dates, closes, CYCLE_MIN_DD)
    completed = [c for c in cycles if c["recovered"]]
    rec_days = [c["recovery_days"] for c in completed]
    same = [c for c in completed if c["dd_pct"] <= current]
    same_days = [c["recovery_days"] for c in same]
    deep = [c for c in completed if c["dd_pct"] <= -50]
    deep_days = [c["recovery_days"] for c in deep]
    med = median(rec_days)
    avg = mean(rec_days)
    smed = median(same_days)
    savg = mean(same_days)
    dmed = median(deep_days)
    davg = mean(deep_days)
    return {
        "ath": {"date": dates[ath_i].isoformat(), "close": closes[ath_i]},
        "prev_ath": prev,
        "last": {"date": dates[last_i].isoformat(), "close": closes[last_i]},
        "current_dd_pct": current,
        "days_since_ath": (dates[last_i] - dates[ath_i]).days,
        "sma1400": sma,
        "vs_sma_pct": vs,
        "max_dd": max_drawdown(dates, closes),
        "recovery": {
            "min_dd_pct": CYCLE_MIN_DD,
            "completed": len(completed),
            "open": sum(1 for c in cycles if not c["recovered"]),
            "median_days": None if med is None else r1(med),
            "mean_days": None if avg is None else r1(avg),
            "deeper_completed": sum(1 for c in completed if c["dd_pct"] < current),
            "same_or_deeper_completed": len(same),
            "same_or_deeper_median_days": None if smed is None else r1(smed),
            "same_or_deeper_mean_days": None if savg is None else r1(savg),
            "deep50_completed": len(deep),
            "deep50_median_days": None if dmed is None else r1(dmed),
            "deep50_mean_days": None if davg is None else r1(davg),
        },
        "cycles": cycles,
        "monthly": month_returns(dates, closes),
        "worst_days": worst_days(dates, closes),
        "depth": depth_table(dates, closes),
    }


def series_gaps(dates: list[date]) -> int:
    return (dates[-1] - dates[0]).days + 1 - len(dates)


def assert_close(a, b, path: str) -> None:
    if isinstance(a, bool) or isinstance(b, bool):
        if a is not b and a != b:
            raise ValueError(f"{path}: {a!r} != {b!r}")
        if isinstance(a, bool) != isinstance(b, bool):
            raise ValueError(f"{path}: bool mismatch")
        return
    if a is None or b is None:
        if a != b:
            raise ValueError(f"{path}: {a!r} != {b!r}")
        return
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool):
        if abs(float(a) - float(b)) > 1e-6 + 1e-8 * max(abs(float(a)), abs(float(b))):
            raise ValueError(f"{path}: {a} != {b}")
        return
    if isinstance(a, str):
        if a != b:
            raise ValueError(f"{path}: {a} != {b}")
        return
    if isinstance(a, list):
        if not isinstance(b, list) or len(a) != len(b):
            raise ValueError(f"{path}: length")
        for i, (x, y) in enumerate(zip(a, b)):
            assert_close(x, y, f"{path}[{i}]")
        return
    if isinstance(a, dict):
        if not isinstance(b, dict) or set(a) != set(b):
            extra = set(a) ^ set(b) if isinstance(b, dict) else set()
            raise ValueError(f"{path}: keys {extra}")
        for k in a:
            assert_close(a[k], b[k], f"{path}.{k}")
        return
    if a != b:
        raise ValueError(f"{path}: {a!r} != {b!r}")


def validate_structure(payload: dict) -> None:
    if payload.get("version") != 1:
        raise ValueError("version")
    if payload.get("order") != ORDER:
        raise ValueError("coin order")
    through = date.fromisoformat(payload["history_through"])
    generated = datetime.strptime(payload["generated_at_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(
        tzinfo=timezone.utc
    )
    beijing = datetime.fromisoformat(payload["generated_at_beijing"])
    if beijing.utcoffset() != timedelta(hours=8):
        raise ValueError("beijing offset")
    if abs((beijing - generated).total_seconds()) > 1:
        raise ValueError("beijing clock does not match UTC")
    if through >= generated.date():
        raise ValueError("history includes an unfinished UTC day")
    if set(payload["coins"]) != set(ORDER):
        raise ValueError("coin set")
    join = payload["bitcoin_join"]
    if join["switch_date"] != SWITCH.isoformat():
        raise ValueError("switch date")
    oc = payload["bitcoin_onchain"]
    if oc["available"]:
        back = oc["market_cap_usd"] / oc["mvrv"] / oc["supply"]
        if abs(back - oc["realized_price"]) / oc["realized_price"] > 1e-4:
            raise ValueError(f"realized price {back} != {oc['realized_price']}")
        if date.fromisoformat(oc["as_of"]) > through:
            raise ValueError("on-chain date is after the last close")
    elif oc["realized_price"] is not None or oc["mvrv"] is not None:
        raise ValueError("unavailable on-chain block still has numbers")
    fg = payload["fear_greed"]
    if fg is not None:
        if not isinstance(fg["value"], int) or not 0 <= fg["value"] <= 100:
            raise ValueError("fear and greed")
        if fg["previous_value"] is not None and not 0 <= int(fg["previous_value"]) <= 100:
            raise ValueError("fear and greed previous")
    for cid in ORDER:
        coin = payload["coins"][cid]
        symbol, name_en, name_zh = META[cid]
        if coin["id"] != cid or coin["symbol"] != symbol:
            raise ValueError(f"{cid} identity")
        if coin["name_en"] != name_en or coin["name_zh"] != name_zh:
            raise ValueError(f"{cid} name")
        dates = [date.fromisoformat(d) for d in coin["dates"]]
        closes = [float(c) for c in coin["closes"]]
        if len(dates) != len(closes) or len(dates) < MIN_BARS:
            raise ValueError(f"{cid} has {len(dates)} bars")
        if dates[0].isoformat() != coin["start"] or dates[-1].isoformat() != coin["end"]:
            raise ValueError(f"{cid} range label")
        if dates[-1] != through:
            raise ValueError(f"{cid} ends {dates[-1]}, file through {through}")
        for i in range(1, len(dates)):
            if dates[i] <= dates[i - 1]:
                raise ValueError(f"{cid} date order at {dates[i]}")
        for close in closes:
            if not math.isfinite(close) or close <= 0:
                raise ValueError(f"{cid} bad close")
        gaps = series_gaps(dates)
        if gaps != coin["gaps"] or gaps > MAX_GAPS:
            raise ValueError(f"{cid} gaps {gaps}")
        if coin["n"] != len(dates):
            raise ValueError(f"{cid} n")
        if not coin["sources"]:
            raise ValueError(f"{cid} sources")
        if coin["sources"][0]["from"] != coin["start"] or coin["sources"][-1]["to"] != coin["end"]:
            raise ValueError(f"{cid} source coverage")
        stats = analyze(dates, closes)
        for key in (
            "ath",
            "prev_ath",
            "last",
            "current_dd_pct",
            "days_since_ath",
            "sma1400",
            "vs_sma_pct",
            "max_dd",
            "recovery",
            "cycles",
            "monthly",
            "worst_days",
            "depth",
        ):
            assert_close(coin[key], stats[key], f"{cid}.{key}")
        if stats["recovery"]["open"] > 1:
            raise ValueError(f"{cid} more than one open cycle")
        for horizon in stats["depth"].values():
            for cell in horizon.values():
                if cell["matured"] + cell["unfinished"] != cell["trades"]:
                    raise ValueError(f"{cid} depth accounting")
                if cell["cycles"] > cell["trades"]:
                    raise ValueError(f"{cid} cycles exceed trades")


def validate_freshness(payload: dict, today: date) -> None:
    expect = today - timedelta(days=1)
    if payload["history_through"] != expect.isoformat():
        raise ValueError(f"history {payload['history_through']} is not the last completed UTC day {expect}")


def coin_record(cid: str, dates: list[date], closes: list[float], sources: list[dict]) -> dict:
    symbol, name_en, name_zh = META[cid]
    stats = analyze(dates, closes)
    gaps = series_gaps(dates)
    if gaps > MAX_GAPS:
        raise RuntimeError(f"{cid} has {gaps} missing days; refusing a holey series")
    return {
        "id": cid,
        "symbol": symbol,
        "name_en": name_en,
        "name_zh": name_zh,
        "quote": "USDT",
        "start": dates[0].isoformat(),
        "end": dates[-1].isoformat(),
        "n": len(dates),
        "gaps": gaps,
        "sources": sources,
        **stats,
        "dates": [d.isoformat() for d in dates],
        "closes": closes,
    }


def build(now: datetime) -> dict:
    midnight = utc_midnight(now)
    midnight_ms = int(midnight.timestamp() * 1000)
    through = (midnight.date() - timedelta(days=1))
    print(f"UTC now {now.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}", flush=True)
    print(f"Keeping closes with close_time < {midnight.strftime('%Y-%m-%dT%H:%M:%SZ')}", flush=True)

    binance: dict[str, list[tuple[date, float]]] = {}
    for cid in ORDER:
        symbol = META[cid][0]
        print(f"fetch {symbol}", flush=True)
        binance[cid] = fetch_binance(symbol, midnight_ms)
        first, last = binance[cid][0][0], binance[cid][-1][0]
        print(f"  {symbol} {first} → {last} n={len(binance[cid])}", flush=True)
        if last != through:
            raise RuntimeError(f"{symbol} last close is {last}, want {through}")

    cm_rows: list[dict] | None
    cm_error = None
    try:
        print("fetch Coin Metrics btc", flush=True)
        cm_rows = fetch_coinmetrics()
        print(f"  Coin Metrics rows {len(cm_rows)}", flush=True)
    except Exception as exc:  # noqa: BLE001
        cm_rows = None
        cm_error = "unreachable"
        print(f"Coin Metrics unreachable, Binance-only BTC: {exc}", flush=True)

    onchain = (
        onchain_from(cm_rows, through)
        if cm_rows
        else {
            "available": False,
            "realized_price": None,
            "mvrv": None,
            "market_cap_usd": None,
            "supply": None,
            "as_of": None,
            "stale": False,
            "reason": cm_error or "unreachable",
        }
    )

    btc_bn = binance["BTC"]
    if btc_bn[0][0] != SWITCH:
        print(f"WARNING: first BTCUSDT close is {btc_bn[0][0]}, expected {SWITCH}", flush=True)
    pre: list[tuple[date, float]] = []
    join = {
        "switch_date": SWITCH.isoformat(),
        "binance_first_date": btc_bn[0][0].isoformat(),
        "coinmetrics_price_used": False,
        "coinmetrics_from": None,
        "coinmetrics_to": None,
        "splice_jump_pct": None,
        "pre_switch_gap_days": None,
        "fallback_reason": None,
    }
    if cm_rows is None:
        join["fallback_reason"] = "unreachable"
    else:
        pre = [(r["date"], q(r["close"])) for r in cm_rows if r["date"] < SWITCH and r["close"] is not None]
        pre.sort()
        ok = (
            len(pre) >= 1500
            and pre[0][0] <= date(2011, 1, 1)
            and pre[-1][0] >= SWITCH - timedelta(days=5)
        )
        if not ok:
            join["fallback_reason"] = "incomplete"
            print(
                f"Coin Metrics price history not usable "
                f"(n={len(pre)}, {pre[0][0] if pre else None} → {pre[-1][0] if pre else None})",
                flush=True,
            )
            pre = []
        else:
            join["coinmetrics_price_used"] = True
            join["coinmetrics_from"] = pre[0][0].isoformat()
            join["coinmetrics_to"] = pre[-1][0].isoformat()
            join["pre_switch_gap_days"] = (SWITCH - pre[-1][0]).days - 1
            post = [(d, px) for d, px in btc_bn if d >= SWITCH]
            join["splice_jump_pct"] = r2((post[0][1] / pre[-1][1] - 1.0) * 100.0)
            print(
                f"  BTC splice Coin Metrics {join['coinmetrics_from']} → {join['coinmetrics_to']} "
                f"+ Binance from {SWITCH} jump {join['splice_jump_pct']}%",
                flush=True,
            )

    if join["coinmetrics_price_used"]:
        btc_series = pre + [(d, px) for d, px in btc_bn if d >= SWITCH]
        btc_sources = [
            {
                "name": "Coin Metrics Community PriceUSD",
                "from": join["coinmetrics_from"],
                "to": join["coinmetrics_to"],
                "href": "https://community-api.coinmetrics.io/",
            },
            {
                "name": "Binance BTCUSDT daily close",
                "from": SWITCH.isoformat(),
                "to": btc_bn[-1][0].isoformat(),
                "href": "https://data-api.binance.vision/",
            },
        ]
    else:
        btc_series = [(d, px) for d, px in btc_bn if d >= SWITCH]
        btc_sources = [
            {
                "name": "Binance BTCUSDT daily close",
                "from": btc_series[0][0].isoformat(),
                "to": btc_series[-1][0].isoformat(),
                "href": "https://data-api.binance.vision/",
            }
        ]
        if onchain["available"] is False and onchain["reason"] is None:
            onchain["reason"] = join["fallback_reason"]

    coins = {}
    btc_dates = [d for d, _ in btc_series]
    btc_closes = [px for _, px in btc_series]
    coins["BTC"] = coin_record("BTC", btc_dates, btc_closes, btc_sources)
    for cid in ORDER:
        if cid == "BTC":
            continue
        series = binance[cid]
        sources = [
            {
                "name": f"Binance {META[cid][0]} daily close",
                "from": series[0][0].isoformat(),
                "to": series[-1][0].isoformat(),
                "href": "https://data-api.binance.vision/",
            }
        ]
        coins[cid] = coin_record(cid, [d for d, _ in series], [px for _, px in series], sources)

    fg = fetch_fear_greed(now)
    payload = {
        "version": 1,
        "generated_at_utc": now.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_at_beijing": now.astimezone(BEIJING).strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "history_through": through.isoformat(),
        "order": ORDER,
        "bitcoin_join": join,
        "bitcoin_onchain": onchain,
        "fear_greed": fg,
        "sources": {
            "binance_klines": BINANCE,
            "binance_ticker": "https://data-api.binance.vision/api/v3/ticker/24hr",
            "coinmetrics": COINMETRICS,
            "fear_greed": "https://api.alternative.me/fng/",
        },
        "coins": coins,
    }
    return payload


def atomic_write(payload: dict) -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_suffix(".json.tmp")
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    tmp.write_text(encoded, encoding="utf-8")
    try:
        loaded = json.loads(tmp.read_text(encoding="utf-8"))
        validate_structure(loaded)
    except Exception:
        tmp.unlink(missing_ok=True)
        raise
    tmp.replace(OUT)


def print_summary(payload: dict) -> None:
    join = payload["bitcoin_join"]
    oc = payload["bitcoin_onchain"]
    print(
        f"\nthrough {payload['history_through']}  "
        f"generated {payload['generated_at_utc']}  {payload['generated_at_beijing']}",
        flush=True,
    )
    print(
        f"BTC switch {join['switch_date']}  coinmetrics_price={join['coinmetrics_price_used']}  "
        f"fallback={join['fallback_reason']}",
        flush=True,
    )
    if oc["available"]:
        print(
            f"realized {oc['realized_price']}  mvrv {oc['mvrv']}  as of {oc['as_of']}  "
            f"stale={oc['stale']}",
            flush=True,
        )
    else:
        print(f"on-chain unavailable ({oc['reason']})", flush=True)
    fg = payload["fear_greed"]
    if fg:
        print(f"fear & greed {fg['value']} {fg['classification']}", flush=True)
    print(f"{'COIN':4} {'START':10} {'END':10} {'N':5} {'GAPS':4} {'ATH':10} {'DD%':8} {'MAX%':8} {'SMA':>12}")
    for cid in ORDER:
        c = payload["coins"][cid]
        sma = "—" if c["sma1400"] is None else f"{c['sma1400']:.2f}"
        print(
            f"{cid:4} {c['start']:10} {c['end']:10} {c['n']:5} {c['gaps']:4} "
            f"{c['ath']['date']:10} {c['current_dd_pct']:8.2f} {c['max_dd']['dd_pct']:8.2f} {sma:>12}"
        )


def run_self_tests() -> None:
    assert median([1, 3, 2]) == 2
    assert median([1, 2, 3, 4]) == 2.5
    assert add_years(date(2020, 2, 29), 1) == date(2021, 2, 28)
    dates = [date(2020, 1, 1) + timedelta(days=i) for i in range(7)]
    closes = [100.0, 80.0, 70.0, 90.0, 110.0, 55.0, 60.0]
    cycles = find_cycles(dates, closes, 10)
    assert len(cycles) == 2, cycles
    assert cycles[0]["recovered"] is True
    assert cycles[0]["dd_pct"] == -30.0
    assert cycles[0]["days_to_trough"] == 2
    assert cycles[0]["recovery_days"] == 2
    assert cycles[1]["recovered"] is False
    assert abs(cycles[1]["dd_pct"] - r2((55 / 110 - 1) * 100)) < 1e-9
    shallow = find_cycles(
        [date(2020, 1, 1) + timedelta(days=i) for i in range(4)],
        [100.0, 91.0, 95.0, 101.0],
        10,
    )
    assert shallow == []
    exact = find_cycles(
        [date(2020, 1, 1) + timedelta(days=i) for i in range(4)],
        [100.0, 90.0, 95.0, 101.0],
        10,
    )
    assert len(exact) == 1 and exact[0]["dd_pct"] == -10.0 and exact[0]["recovery_days"] == 2

    stats = depth_table(dates, closes)
    assert stats["30"]["1"]["trades"] == 2
    assert stats["30"]["1"]["cycles"] == 2
    assert stats["30"]["1"]["unfinished"] == 2 and stats["30"]["1"]["matured"] == 0
    recross_dates = [date(2020, 1, 1) + timedelta(days=i) for i in range(5)]
    recross = depth_table(recross_dates, [100.0, 60.0, 80.0, 65.0, 70.0])
    assert recross["30"]["1"]["trades"] == 2
    assert recross["30"]["1"]["cycles"] == 1
    assert recross["50"]["1"]["trades"] == 0

    dates2 = [date(2020, 1, 1), date(2020, 1, 2), date(2020, 1, 3), date(2021, 1, 3)]
    stats2 = depth_table(dates2, [100.0, 60.0, 80.0, 120.0])
    assert stats2["30"]["1"]["trades"] == 1
    assert stats2["30"]["1"]["matured"] == 1
    assert stats2["30"]["1"]["median_pct"] == 50.0
    assert stats2["30"]["2"]["unfinished"] == 1 and stats2["30"]["2"]["matured"] == 0
    assert stats2["50"]["1"]["trades"] == 0

    drops = worst_days([date(2020, 1, 1), date(2020, 1, 2), date(2020, 1, 4)], [100.0, 80.0, 50.0])
    assert len(drops) == 1 and drops[0]["date"] == "2020-01-02" and drops[0]["ret_pct"] == -20.0
    monthly = month_returns(
        [date(2020, 1, 15), date(2020, 1, 31), date(2020, 2, 29), date(2020, 4, 30)],
        [100.0, 110.0, 121.0, 90.0],
    )
    assert len(monthly) == 1 and monthly[0]["month"] == 2 and monthly[0]["ret_pct"] == 10.0
    assert monthly[0]["partial"] is False
    partial = month_returns([date(2020, 1, 31), date(2020, 2, 10)], [100.0, 110.0])
    assert partial[0]["partial"] is True and abs(partial[0]["ret_pct"] - 10) < 1e-9

    sma_closes = [1.0] * 1399 + [1401.0]
    stats_sma = analyze([date(2020, 1, 1) + timedelta(days=i) for i in range(1400)], sma_closes)
    assert abs(stats_sma["sma1400"] - 2.0) < 1e-9
    assert analyze([date(2020, 1, 1), date(2020, 1, 2)], [1.0, 2.0])["sma1400"] is None

    midnight = datetime(2026, 12, 12, tzinfo=timezone.utc)
    midnight_ms = int(midnight.timestamp() * 1000)
    dec11 = int(datetime(2026, 12, 11, 23, 59, 59, 999000, tzinfo=timezone.utc).timestamp() * 1000)
    dec12 = int(datetime(2026, 12, 12, 23, 59, 59, 999000, tzinfo=timezone.utc).timestamp() * 1000)
    assert dec11 < midnight_ms
    assert not dec12 < midnight_ms
    print("self-test ok", flush=True)


def usd_int(value) -> int | None:
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return int(round(number))


def load_llama() -> dict | None:
    if not LLAMA_OUT.is_file():
        return None
    try:
        data = json.loads(LLAMA_OUT.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return data if isinstance(data, dict) else None


def write_llama(payload: dict) -> None:
    LLAMA_OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = LLAMA_OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    try:
        json.loads(tmp.read_text(encoding="utf-8"))
    except Exception:
        tmp.unlink(missing_ok=True)
        raise
    tmp.replace(LLAMA_OUT)


def llama_section(name: str, builder, previous: dict | None) -> dict:
    try:
        section = builder()
        if not isinstance(section, dict) or not section.get("ok"):
            raise RuntimeError(f"{name} incomplete")
        return section
    except Exception as exc:  # noqa: BLE001
        print(f"defillama {name}: {exc}", file=sys.stderr, flush=True)
        prev = (previous or {}).get(name)
        if isinstance(prev, dict) and prev.get("ok"):
            kept = dict(prev)
            kept["preserved"] = True
            return kept
        return {"ok": False, "reason": str(exc)[:180]}


def build_tvl() -> dict:
    hist = get_json(LLAMA_HIST, timeout=60, attempts=3)
    chains = get_json(LLAMA_CHAINS, timeout=60, attempts=3)
    if not isinstance(hist, list):
        raise RuntimeError("tvl history was not a list")
    points: list[tuple[date, float]] = []
    for row in hist:
        if not isinstance(row, dict):
            continue
        try:
            stamp = int(row["date"])
            tvl = float(row["tvl"])
        except (KeyError, TypeError, ValueError):
            continue
        if not math.isfinite(tvl) or tvl <= 0:
            continue
        day = datetime.fromtimestamp(stamp, timezone.utc).date()
        if points and points[-1][0] == day:
            points[-1] = (day, tvl)
        else:
            points.append((day, tvl))
    if len(points) < 30:
        raise RuntimeError(f"only {len(points)} positive TVL days")
    peak_i = max(range(len(points)), key=lambda i: points[i][1])
    peak_day, peak = points[peak_i]
    last_day, current = points[-1]
    keep = set(range(0, len(points), 7))
    keep.add(peak_i)
    keep.add(len(points) - 1)
    history = [
        {"date": points[i][0].isoformat(), "tvl": int(round(points[i][1]))}
        for i in sorted(keep)
    ]
    by_name = {
        str(row.get("name")): row
        for row in chains
        if isinstance(row, dict) and row.get("name")
    } if isinstance(chains, list) else {}
    chain_rows = []
    for name, coin in CHAIN_COINS:
        row = by_name.get(name)
        if not row:
            continue
        tvl = usd_int(row.get("tvl"))
        if tvl is None or tvl <= 0:
            continue
        chain_rows.append({"name": name, "coin": coin, "tvl": tvl})
    if len(chain_rows) < 4:
        raise RuntimeError("mapped chain TVL was incomplete")
    return {
        "ok": True,
        "current": int(round(current)),
        "current_date": last_day.isoformat(),
        "peak": int(round(peak)),
        "peak_date": peak_day.isoformat(),
        "drawdown_pct": round((current / peak - 1) * 100, 2),
        "chains": chain_rows,
        "history": history,
    }


def _fee_protocols(payload) -> list[dict]:
    rows = payload.get("protocols") if isinstance(payload, dict) else None
    if not isinstance(rows, list) or not rows:
        raise RuntimeError("fees payload had no protocols")
    return [row for row in rows if isinstance(row, dict)]


def build_fees() -> dict:
    fees = _fee_protocols(get_json(LLAMA_FEES, timeout=90, attempts=3))
    revenue_by_slug: dict[str, dict] = {}
    try:
        for row in _fee_protocols(get_json(LLAMA_REVENUE, timeout=90, attempts=2)):
            slug = str(row.get("slug") or "")
            if slug:
                revenue_by_slug[slug] = row
    except Exception as exc:  # noqa: BLE001
        print(f"defillama revenue: {exc}", file=sys.stderr, flush=True)
    ranked = []
    for row in fees:
        total = usd_int(row.get("total30d"))
        if total is None or total <= 0:
            continue
        ranked.append((total, row))
    ranked.sort(key=lambda item: item[0], reverse=True)
    protocols = []
    for _total, row in ranked[:12]:
        slug = str(row.get("slug") or "")
        rev = revenue_by_slug.get(slug, {})
        protocols.append({
            "name": str(row.get("displayName") or row.get("name") or slug)[:80],
            "slug": slug,
            "category": str(row.get("category") or "")[:48] or None,
            "fees_24h": usd_int(row.get("total24h")),
            "fees_7d": usd_int(row.get("total7d")),
            "fees_30d": usd_int(row.get("total30d")),
            "revenue_24h": usd_int(rev.get("total24h")),
            "revenue_7d": usd_int(rev.get("total7d")),
            "revenue_30d": usd_int(rev.get("total30d")),
        })
    if len(protocols) < 8:
        raise RuntimeError("too few fee rows")
    return {"ok": True, "protocols": protocols}


def build_hacks() -> dict:
    data = get_json(LLAMA_HACKS, timeout=60, attempts=3)
    if not isinstance(data, list) or not data:
        raise RuntimeError("hacks payload was empty")
    incidents = []
    for row in data:
        if not isinstance(row, dict):
            continue
        amount = usd_int(row.get("amount"))
        if amount is None or amount <= 0:
            continue
        try:
            day = datetime.fromtimestamp(int(row["date"]), timezone.utc).date().isoformat()
        except (KeyError, TypeError, ValueError, OSError):
            continue
        name = str(row.get("name") or "").strip()
        if not name:
            continue
        chains = row.get("chain") or []
        if isinstance(chains, str):
            chains = [chains]
        if not isinstance(chains, list):
            chains = []
        source = row.get("source")
        source_s = source.strip() if isinstance(source, str) else ""
        incidents.append({
            "name": name[:96],
            "date": day,
            "chains": [str(item) for item in chains if item][:6],
            "amount_usd": amount,
            "classification": (str(row.get("classification") or "").strip()[:64] or None),
            "technique": (str(row.get("technique") or "").strip()[:80] or None),
            "source": source_s[:240] or None,
        })
    incidents.sort(key=lambda item: item["amount_usd"], reverse=True)
    top = incidents[:12]
    if len(top) < 5:
        raise RuntimeError("too few hacks")
    return {"ok": True, "incidents": top}


def refresh_defillama(now: datetime) -> int:
    """Refresh data/defillama.json. A failed section keeps the last good copy."""
    previous = load_llama()
    utc_now = now.astimezone(timezone.utc)
    payload = {
        "version": 1,
        "source": "DeFiLlama",
        "source_url": "https://defillama.com",
        "hacks_url": "https://defillama.com/hacks",
        "generated_at_utc": utc_now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generated_at_beijing": utc_now.astimezone(BEIJING).strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "endpoints": {
            "historical_chain_tvl": LLAMA_HIST,
            "chains": LLAMA_CHAINS,
            "fees": LLAMA_FEES,
            "revenue": LLAMA_REVENUE,
            "hacks": LLAMA_HACKS,
        },
    }
    for key, builder in (("tvl", build_tvl), ("fees", build_fees), ("hacks", build_hacks)):
        payload[key] = llama_section(key, builder, previous)
    try:
        write_llama(payload)
    except Exception as exc:  # noqa: BLE001
        print(f"defillama write failed: {exc}", file=sys.stderr, flush=True)
        print("previous defillama.json, if any, was left in place", file=sys.stderr, flush=True)
        return 0
    ready = [key for key in ("tvl", "fees", "hacks") if payload[key].get("ok")]
    print(f"wrote {LLAMA_OUT} sections={','.join(ready) or 'none'}", flush=True)
    tvl = payload["tvl"]
    if tvl.get("ok"):
        print(
            f"tvl {tvl['current']} peak {tvl['peak']} on {tvl['peak_date']} dd {tvl['drawdown_pct']}",
            flush=True,
        )
    return 0


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Refresh completed UTC daily closes.")
    parser.add_argument("--check", action="store_true", help="validate data/market.json and exit")
    parser.add_argument("--llama", action="store_true", help="refresh data/defillama.json only")
    args = parser.parse_args(argv)
    run_self_tests()
    if args.llama:
        return refresh_defillama(datetime.now(timezone.utc))
    if args.check:
        if not OUT.is_file():
            print(f"missing {OUT}", file=sys.stderr)
            return 1
        payload = json.loads(OUT.read_text(encoding="utf-8"))
        validate_structure(payload)
        print_summary(payload)
        print("structure ok", flush=True)
        return 0
    now = datetime.now(timezone.utc)
    try:
        payload = build(now)
        validate_structure(payload)
        validate_freshness(payload, now.astimezone(timezone.utc).date())
        atomic_write(payload)
        written = json.loads(OUT.read_text(encoding="utf-8"))
        validate_structure(written)
        validate_freshness(written, now.astimezone(timezone.utc).date())
    except Exception as exc:  # noqa: BLE001
        print(f"ERROR: {exc}", file=sys.stderr, flush=True)
        print("previous dataset, if any, was left in place", file=sys.stderr, flush=True)
        return 1
    print_summary(written)
    print(f"wrote {OUT}", flush=True)
    try:
        refresh_defillama(now)
    except Exception as exc:  # noqa: BLE001
        print(f"defillama skipped: {exc}", file=sys.stderr, flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
