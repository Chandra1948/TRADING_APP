#!/usr/bin/env python3
"""
QuantSurvival Audit v3.0 — Standalone Quantitative Portfolio Engine (Zero Dependencies)
======================================================================================
Exact 1-to-1 Python mirror of the live QuantSurvival Audit Web Dashboard:
  1. Defensive Option S+  (Capital Preservation: 200d ±1.6σ dynamic bounds, 0.65% risk/trade,
                           1st-Exit-Lock + 6.50% T-Bill cash sweep, Actuarial Survival S(5) >= 70%)
  2. Growth Option S+     (Secular Trend Compounding: >EMA200 secular filter, 1.75% risk/trade,
                           200d -1.8σ initial stop [-8.5%, -2.25%], uncapped upside via
                           2.5×ATR14 Chandelier trailing stop armed at +4.5% gain)
  3. Live 2-Year (500d)   Strictly Out-of-Sample Side-by-Side Comparison:
                           Defensive Option S+ (10 × 50d chained) vs. Growth Option S+ (continuous 500d)
                           vs. Equal-Weight Buy & Hold
  4. Actual vs. Predicted 1-Step-Ahead Causal Kinematic Kalman Price Forecast for 50d & 125d cycles
                           (MAE, RMSE, MAPE, R², Directional Accuracy, ±1.6σ Band Coverage, T+1 Target)
  5. Automated 6-Gate     Institutional Pre-Flight Go/No-Go Validator + Multi-Cycle Walk-Forward

Requirements:
  - Python 3.9+ standard library ONLY (zero pip install required!)
  - Scales cleanly from 5 stocks to 1,000+ equities on a standalone laptop.

Usage Examples:
  # 1) Run on a folder of 1,000 CSVs (reads flat AND nested subfolders automatically) & export all CSV reports:
  python3 quant_survival_kalman_portfolio.py --data-dir "/path/to/1000_equities_folder" --export-dir ./audit_output

  # 2) Run on a single multi-stock CSV file (exact match to live dashboard):
  python3 quant_survival_kalman_portfolio.py --data-file "BEL INFY ETC.csv"

  # 3) Run only Growth profile on 125-day cycle with fixed total capital pool (e.g., Rs. 1 Crore):
  python3 quant_survival_kalman_portfolio.py --data-dir ./equities --profile growth --cycle-days 125 --total-capital 10000000

  # 4) Switch exit barriers to fixed (-5.0% SL / +8.0% TP) instead of 200d ±1.6σ dynamic bounds:
  python3 quant_survival_kalman_portfolio.py --data-dir ./equities --barrier-mode fixed
"""

import argparse
import csv
import math
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

# ==============================================================================
# LOCKED QUANTITATIVE CONSTANTS (IDENTICAL TO LIVE DASHBOARD)
# ==============================================================================
DEFAULT_CSV_FILE = "BEL INFY ETC.csv"

FIXED_STOP_LOSS_PCT = -5.0
FIXED_PROFIT_TARGET_PCT = 8.0
BARRIER_LOOKBACK_DAYS = 200
BARRIER_SIGMA_MULTIPLIER = 1.6
BREAKEVEN_TRIGGER_PCT = 3.5
BREAKEVEN_LOCK_PCT = 0.25
STOP_LOSS_COOLDOWN_BARS = 10
DUAL_MOMENTUM_LOOKBACK = 60
DUAL_MOMENTUM_MIN_PCT = 1.5
ANTI_CHASE_MAX_SPREAD_PCT = 4.5
ANTI_CHASE_MAX_RSI = 68.0
MIN_BREADTH_DEPLOY_FRAC = 0.25
RISK_PER_TRADE_PCT = 0.65
SURVIVAL_THRESHOLD = 0.70
RISK_FREE_RATE_PCT = 6.50
TRADING_DAYS_PER_YEAR = 250
CAPITAL_PER_SYMBOL = 100_000.0
NUM_META_FEATURES = 6

STRATEGY_PROFILES: Dict[str, dict] = {
    "DEFENSIVE": {
        "profile": "DEFENSIVE",
        "label": "Defensive (Capital Preservation)",
        "riskPerTradePct": RISK_PER_TRADE_PCT,
        "baseCapCeiling": 0.25,
        "maxSingleCapFloor": 0.22,
        "maxSingleCapHard": 0.35,
        "minBreadthDeployFrac": MIN_BREADTH_DEPLOY_FRAC,
        "breadthMultiplier": 1.25,
        "survivalThreshold": SURVIVAL_THRESHOLD,
        "antiChaseMaxRsi": ANTI_CHASE_MAX_RSI,
        "antiChaseMaxSpreadPct": ANTI_CHASE_MAX_SPREAD_PCT,
        "dualMomentumMinPct": DUAL_MOMENTUM_MIN_PCT,
        "requireAboveEma200": False,
        "slSigmaMultiplier": BARRIER_SIGMA_MULTIPLIER,
        "slMinClampPct": -15.0,
        "slMaxClampPct": -1.0,
        "fixedSlPct": FIXED_STOP_LOSS_PCT,
        "useTrailingStop": False,
        "trailingAtrMult": 0.0,
        "breakevenTriggerPct": BREAKEVEN_TRIGGER_PCT,
        "breakevenLockPct": BREAKEVEN_LOCK_PCT,
        "slCooldownBars": STOP_LOSS_COOLDOWN_BARS,
        "tbHorizon": 20,
        "ddPassCapPct": 3.0,
        "ddFailCapPct": 6.0,
        "worstCyclePassFloorPct": -3.0,
    },
    "GROWTH": {
        "profile": "GROWTH",
        "label": "Growth (Secular Trend Compounding)",
        "riskPerTradePct": 1.75,
        "baseCapCeiling": 0.38,
        "maxSingleCapFloor": 0.34,
        "maxSingleCapHard": 0.40,
        "minBreadthDeployFrac": 0.15,
        "breadthMultiplier": 2.5,
        "survivalThreshold": SURVIVAL_THRESHOLD,
        "antiChaseMaxRsi": 72.0,
        "antiChaseMaxSpreadPct": 6.0,
        "dualMomentumMinPct": 2.0,
        "requireAboveEma200": True,
        "slSigmaMultiplier": 1.8,
        "slMinClampPct": -8.5,
        "slMaxClampPct": -2.25,
        "fixedSlPct": -6.0,
        "useTrailingStop": True,
        "trailingAtrMult": 2.5,
        "breakevenTriggerPct": 4.5,
        "breakevenLockPct": 0.50,
        "slCooldownBars": 6,
        "tbHorizon": 40,
        "ddPassCapPct": 10.0,
        "ddFailCapPct": 16.0,
        "worstCyclePassFloorPct": -6.0,
    },
}


# ==============================================================================
# MATH, FORMATTING & CSV PARSING UTILITIES
# ==============================================================================
def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-clamp(x, -18.0, 18.0)))


def pearson_corr(xs: List[float], ys: List[float]) -> float:
    n = min(len(xs), len(ys))
    if n < 2:
        return 0.0
    mx = sum(xs[:n]) / n
    my = sum(ys[:n]) / n
    num = sum((xs[i] - mx) * (ys[i] - my) for i in range(n))
    dx = sum((xs[i] - mx) ** 2 for i in range(n))
    dy = sum((ys[i] - my) ** 2 for i in range(n))
    den = math.sqrt(dx * dy)
    return num / den if den > 1e-9 else 0.0


def fmt_inr(v: float) -> str:
    sign = "-" if v < 0 else ""
    av = abs(v)
    return f"{sign}Rs.{av:,.0f}"


def fmt_pct(v: float, decimals: int = 2) -> str:
    return f"{'+' if v >= 0 else ''}{v:.{decimals}f}%"


def clean_num(val: object) -> float:
    if val is None:
        return float("nan")
    s = str(val).strip()
    for ch in ("₹", "$", ",", '"', "'", " "):
        s = s.replace(ch, "")
    if not s:
        return float("nan")
    try:
        v = float(s)
        return v if math.isfinite(v) else float("nan")
    except ValueError:
        return float("nan")


def parse_flexible_date(raw: str) -> Optional[Tuple[str, int]]:
    s = raw.strip().strip('"').strip("'")
    if not s:
        return None

    # 1. ISO YYYY-MM-DD or YYYY/MM/DD
    m_iso = re.match(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$", s)
    if m_iso:
        year, month, day = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
        if 1 <= month <= 12 and 1 <= day <= 31:
            try:
                dt = datetime(year, month, day, tzinfo=timezone.utc)
                return dt.strftime("%Y-%m-%d"), int(dt.timestamp() * 1000)
            except ValueError:
                pass

    # 2. M/D/YYYY or D/M/YYYY (matches web dashboard csvParser.ts: M/D/YYYY default, D/M/YYYY if p1 > 12)
    m_slash = re.match(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s.*)?$", s)
    if m_slash:
        p1, p2, year = int(m_slash.group(1)), int(m_slash.group(2)), int(m_slash.group(3))
        if year < 100:
            year += 2000
        month, day = p1, p2
        if p1 > 12 and p2 <= 12:
            day, month = p1, p2
        if 1 <= month <= 12 and 1 <= day <= 31:
            try:
                dt = datetime(year, month, day, tzinfo=timezone.utc)
                return dt.strftime("%Y-%m-%d"), int(dt.timestamp() * 1000)
            except ValueError:
                pass

    # 3. Named month formats (e.g. 01-Oct-2020, 01 Oct 2020, 20201001)
    base = s.split("T")[0].split(" ")[0]
    for candidate in (base, s):
        for fmt in ("%d-%b-%Y", "%d-%b-%y", "%d %b %Y", "%d %B %Y", "%b %d, %Y", "%Y%m%d"):
            try:
                dt = datetime.strptime(candidate, fmt)
                if dt.year < 100:
                    dt = dt.replace(year=2000 + dt.year if dt.year < 70 else 1900 + dt.year)
                dt_utc = datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)
                return dt_utc.strftime("%Y-%m-%d"), int(dt_utc.timestamp() * 1000)
            except ValueError:
                continue
    return None


def find_col(headers: List[str], candidates: List[str]) -> int:
    norm = [re.sub(r"[^a-z0-9]", "", h.lower()) for h in headers]
    for cand in candidates:
        c = re.sub(r"[^a-z0-9]", "", cand.lower())
        for idx, h in enumerate(norm):
            if h == c:
                return idx
    for cand in candidates:
        c = re.sub(r"[^a-z0-9]", "", cand.lower())
        for idx, h in enumerate(norm):
            if c in h:
                return idx
    return -1


def load_csv_files(paths: List[Path], min_rows: int = 65) -> Dict[str, List[dict]]:
    """
    Loads both:
      - Multi-stock CSVs (with Symbol / Ticker / Stock / Scrip / Name column)
      - Single-stock CSVs (1 CSV per equity; automatically uses filename stem as symbol)
    Deduplicates by (symbol, date) and filters out invalid/too-short series.
    """
    by_sym: Dict[str, Dict[str, dict]] = {}
    skipped_files = 0
    for path in paths:
        fallback_sym = re.sub(r"[^A-Z0-9_-]", "", path.stem.upper()) or "EQUITY"
        try:
            with path.open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
                reader = csv.reader(f)
                headers = next(reader, None)
                if not headers:
                    skipped_files += 1
                    continue
                sym_idx = find_col(headers, ["symbol", "ticker", "stock", "company", "scrip", "name"])
                date_idx = find_col(headers, ["date_partition", "date", "timestamp", "datetime", "time"])
                open_idx = find_col(headers, ["open"])
                high_idx = find_col(headers, ["high"])
                low_idx = find_col(headers, ["low"])
                close_idx = find_col(headers, ["close", "adjclose", "ltp", "last"])
                vol_idx = find_col(headers, ["volume", "vol", "qty", "tottrdqty"])
                if date_idx == -1 or close_idx == -1:
                    skipped_files += 1
                    continue

                for row in reader:
                    if len(row) <= max(date_idx, close_idx):
                        continue
                    parsed = parse_flexible_date(row[date_idx])
                    if parsed is None:
                        continue
                    d_str, ts_ms = parsed
                    c = clean_num(row[close_idx])
                    if not math.isfinite(c) or c <= 0:
                        continue
                    o = clean_num(row[open_idx]) if open_idx != -1 and open_idx < len(row) else c
                    h = clean_num(row[high_idx]) if high_idx != -1 and high_idx < len(row) else c
                    lo = clean_num(row[low_idx]) if low_idx != -1 and low_idx < len(row) else c
                    vol = clean_num(row[vol_idx]) if vol_idx != -1 and vol_idx < len(row) else 0.0
                    if not math.isfinite(o) or o <= 0:
                        o = c
                    if not math.isfinite(h) or h <= 0:
                        h = max(o, c)
                    if not math.isfinite(lo) or lo <= 0:
                        lo = min(o, c)
                    h = max(h, o, c)
                    lo = min(lo, o, c)
                    vol = vol if (math.isfinite(vol) and vol >= 0) else 0.0
                    sym = (
                        row[sym_idx].strip().upper()
                        if sym_idx != -1 and sym_idx < len(row) and row[sym_idx].strip()
                        else fallback_sym
                    )
                    by_sym.setdefault(sym, {})[d_str] = {
                        "symbol": sym,
                        "dateStr": d_str,
                        "timestamp": ts_ms,
                        "open": o,
                        "high": h,
                        "low": lo,
                        "close": c,
                        "volume": vol,
                    }
        except OSError:
            skipped_files += 1
            continue

    out: Dict[str, List[dict]] = {}
    for sym, dmap in sorted(by_sym.items()):
        bars = sorted(dmap.values(), key=lambda x: x["timestamp"])
        if len(bars) >= min_rows:
            out[sym] = bars
    return out


# ==============================================================================
# FEATURE ENGINEERING: KINEMATIC KALMAN + EWMA SURVIVAL + DUAL MOMENTUM
# ==============================================================================
def enrich_symbol_bars(raw_bars: List[dict]) -> List[dict]:
    n = len(raw_bars)
    if n == 0:
        return []

    enriched: List[dict] = []
    a9 = 2.0 / 10.0
    a21 = 2.0 / 22.0
    a50 = 2.0 / 51.0
    a200 = 2.0 / 201.0

    b0 = raw_bars[0]
    ema9 = b0["close"]
    ema21 = b0["close"]
    ema50 = b0["close"]
    ema200 = b0["close"]

    atr14 = max(b0["high"] - b0["low"], b0["close"] * 0.015)
    avg_gain = 0.005 * b0["close"]
    avg_loss = 0.005 * b0["close"]

    ewma_var = 0.00035
    lam = 0.94

    # 2-State Kinematic Kalman Filter: x = [p, v]^T
    kp = b0["close"]
    kv = 0.0
    p00 = max(b0["close"] * 0.02, 1.0) ** 2
    p01 = 0.0
    p10 = 0.0
    p11 = max(b0["close"] * 0.01, 0.25) ** 2

    recent_vols: List[float] = []
    ln2_4 = 4.0 * math.log(2.0)
    sqrt_250 = math.sqrt(TRADING_DAYS_PER_YEAR)
    sqrt_5 = math.sqrt(5.0)

    for i, bar in enumerate(raw_bars):
        c = bar["close"]
        h = bar["high"]
        lo = bar["low"]
        vol = bar["volume"]
        prev_close = raw_bars[i - 1]["close"] if i > 0 else bar["open"]
        daily_ret = (c - prev_close) / prev_close if (i > 0 and prev_close > 0) else 0.0
        log_ret = math.log(c / prev_close) if (i > 0 and prev_close > 0 and c > 0) else 0.0

        if i > 0:
            ema9 = a9 * c + (1.0 - a9) * ema9
            ema21 = a21 * c + (1.0 - a21) * ema21
            ema50 = a50 * c + (1.0 - a50) * ema50
            ema200 = a200 * c + (1.0 - a200) * ema200

            tr = max(h - lo, abs(h - prev_close), abs(lo - prev_close))
            atr14 = (13.0 * atr14 + tr) / 14.0

            diff = c - prev_close
            gain = diff if diff > 0 else 0.0
            loss = -diff if diff < 0 else 0.0
            avg_gain = (13.0 * avg_gain + gain) / 14.0
            avg_loss = (13.0 * avg_loss + loss) / 14.0

            ewma_var = lam * ewma_var + (1.0 - lam) * log_ret * log_ret

        rs = avg_gain / avg_loss if avg_loss > 1e-9 else 100.0
        rsi14 = 50.0 if (avg_loss <= 1e-9 and avg_gain <= 1e-9) else 100.0 - 100.0 / (1.0 + rs)

        hl_ratio = math.log(h / lo) if (h > lo and lo > 0) else 0.005
        parkinson_var = max((hl_ratio * hl_ratio) / ln2_4, 1e-8)
        parkinson_vol = math.sqrt(parkinson_var)

        ewma_vol_daily = math.sqrt(max(ewma_var, 1e-8))
        ewma_vol_ann = ewma_vol_daily * sqrt_250

        sigma_eff = 0.7 * ewma_vol_daily + 0.3 * parkinson_vol
        z_stress = max(0.0, (sigma_eff * sqrt_5) / 0.05 - 0.65)
        neg_shock = abs(log_ret) / max(sigma_eff, 0.005) if log_ret < 0 else 0.0
        hazard_rate = (
            0.015
            + 0.045 * (z_stress ** 1.5)
            + (0.035 * (neg_shock - 1.5) if neg_shock > 1.5 else 0.0)
            + (0.015 if c < ema200 else 0.0)
        )
        survival_prob5 = math.exp(-5.0 * hazard_rate)

        # 2-State Kinematic Kalman Filter 1-step-ahead causal prediction & update
        kalman_pred_price = c
        kalman_pred_std = max(c * ewma_vol_daily, 0.01)
        if i > 0:
            p_pred = kp + kv
            v_pred = kv
            kalman_pred_price = p_pred

            qp = max((c * 0.006) ** 2, 1e-4)
            qv = max((c * 0.0025) ** 2, 1e-5)

            pp00 = p00 + p01 + p10 + p11 + qp
            pp01 = p01 + p11
            pp10 = p10 + p11
            pp11 = p11 + qv

            ref_price = max(p_pred, c, 1.0)
            rt = max(parkinson_var * ref_price * ref_price, 1.0)
            innovation = c - p_pred
            s_val = pp00 + rt
            kalman_pred_std = math.sqrt(max(s_val, 1e-6))
            k0 = pp00 / s_val
            k1 = pp10 / s_val

            kp = p_pred + k0 * innovation
            kv = v_pred + k1 * innovation

            p00 = (1.0 - k0) * pp00
            p01 = (1.0 - k0) * pp01
            p10 = pp10 - k1 * pp00
            p11 = pp11 - k1 * pp01

        recent_vols.append(vol)
        if len(recent_vols) > 20:
            recent_vols.pop(0)
        m_vol = sum(recent_vols) / len(recent_vols)
        v_vol = sum((v - m_vol) ** 2 for v in recent_vols) / max(len(recent_vols), 1)
        s_vol = math.sqrt(v_vol)
        vol_z = (vol - m_vol) / s_vol if s_vol > 1.0 else 0.0

        spread_pct = ((c - ema21) / ema21) * 100.0 if ema21 > 0 else 0.0
        kalman_drift_pct = (kv / c) * 100.0 if c > 0 else 0.0
        drift_z = (kv / c) / max(ewma_vol_daily, 1e-4) if c > 0 else 0.0
        parkinson_ratio = parkinson_vol / max(ewma_vol_daily, 1e-6)
        rsi_var = rsi14 - 50.0

        prev60 = raw_bars[i - DUAL_MOMENTUM_LOOKBACK]["close"] if i >= DUAL_MOMENTUM_LOOKBACK else 0.0
        mom60_pct = ((c - prev60) / prev60) * 100.0 if prev60 > 0 else 0.0
        ema21_rising = (ema21 > enriched[i - 5]["ema21"]) if i >= 5 else (ema21 >= ema50)

        h_start = max(0, i - 49)
        high50 = max(raw_bars[j]["high"] for j in range(h_start, i + 1))
        close_to_high50 = c / high50 if high50 > 0 else 1.0

        regime_score = (
            (0.9 if ema9 > ema21 else -0.7)
            + (0.7 if ema21 > ema50 else -0.5)
            + clamp(drift_z * 1.1, -1.5, 1.5)
            + clamp(rsi_var / 18.0, -1.2, 1.2)
            + clamp(vol_z * 0.25, -0.5, 0.5)
        )
        trend_regime_prob = sigmoid(regime_score)

        enriched.append(
            {
                "symbol": bar["symbol"],
                "dateStr": bar["dateStr"],
                "timestamp": bar["timestamp"],
                "open": bar["open"],
                "high": h,
                "low": lo,
                "close": c,
                "volume": vol,
                "index": i,
                "ema9": ema9,
                "ema21": ema21,
                "ema50": ema50,
                "ema200": ema200,
                "high50": high50,
                "closeToHigh50": close_to_high50,
                "atr14": atr14,
                "rsi14": rsi14,
                "parkinsonVol": parkinson_vol,
                "ewmaVolDaily": ewma_vol_daily,
                "ewmaVolAnn": ewma_vol_ann,
                "hazardRate": hazard_rate,
                "survivalProb5": survival_prob5,
                "kalmanPrice": kp,
                "kalmanVelocity": kv,
                "kalmanPredictedPrice": kalman_pred_price,
                "kalmanPredStd": kalman_pred_std,
                "spreadPct": spread_pct,
                "kalmanDriftPct": kalman_drift_pct,
                "driftZ": drift_z,
                "parkinsonRatio": parkinson_ratio,
                "volumeZ": vol_z,
                "rsiVar": rsi_var,
                "trendRegimeProb": trend_regime_prob,
                "dailyReturn": daily_ret,
                "mom60Pct": mom60_pct,
                "ema21Rising": ema21_rising,
            }
        )

    return enriched


# ==============================================================================
# 2-STAGE HIERARCHICAL EMPIRICAL-BAYES PAYOFF-RIDGE ML & 200D ±SIGMA BARRIERS
# ==============================================================================
def extract_raw_meta_features(b: dict) -> List[float]:
    return [
        clamp(b["driftZ"], -2.5, 2.5),
        -clamp(b["ewmaVolAnn"], 0.1, 0.9),
        -clamp(b["parkinsonRatio"] - 1.0, -1.0, 2.0),
        clamp(b["closeToHigh50"], 0.7, 1.0),
        clamp(b["volumeZ"], -2.0, 3.0),
        -abs(b["spreadPct"] - 1.5),
    ]


def compute_feature_stats(raw_rows: List[List[float]]) -> Tuple[List[float], List[float]]:
    means = [0.0] * NUM_META_FEATURES
    stds = [1.0] * NUM_META_FEATURES
    n = len(raw_rows)
    if n == 0:
        return means, stds
    for r in raw_rows:
        for j in range(NUM_META_FEATURES):
            means[j] += r[j]
    for j in range(NUM_META_FEATURES):
        means[j] /= n
    var_acc = [0.0] * NUM_META_FEATURES
    for r in raw_rows:
        for j in range(NUM_META_FEATURES):
            d = r[j] - means[j]
            var_acc[j] += d * d
    for j in range(NUM_META_FEATURES):
        stds[j] = max(math.sqrt(var_acc[j] / max(n, 1)), 1e-4)
    return means, stds


def standardize_features(raw: List[float], means: List[float], stds: List[float]) -> List[float]:
    return [clamp((raw[j] - means[j]) / max(stds[j], 1e-4), -3.0, 3.0) for j in range(NUM_META_FEATURES)]


def solve_linear_system(a_mat: List[List[float]], b_vec: List[float]) -> List[float]:
    m = len(b_vec)
    mat = [row[:] + [b_vec[idx]] for idx, row in enumerate(a_mat)]
    for col in range(m):
        pivot_row = col
        for r in range(col + 1, m):
            if abs(mat[r][col]) > abs(mat[pivot_row][col]):
                pivot_row = r
        if abs(mat[pivot_row][col]) < 1e-10:
            continue
        if pivot_row != col:
            mat[col], mat[pivot_row] = mat[pivot_row], mat[col]
        pv = mat[col][col]
        for c in range(col, m + 1):
            mat[col][c] /= pv
        for r in range(m):
            if r == col:
                continue
            factor = mat[r][col]
            if factor == 0.0:
                continue
            for c in range(col, m + 1):
                mat[r][c] -= factor * mat[col][c]
    return [row[m] if math.isfinite(row[m]) else 0.0 for row in mat]


def fit_payoff_ridge(
    z_rows: List[List[float]],
    y_pct: List[float],
    lam: float,
    prior: Optional[dict] = None,
) -> dict:
    dim = NUM_META_FEATURES + 1
    if not z_rows:
        if prior:
            return {"bias": prior["bias"], "weights": prior["weights"][:]}
        return {"bias": 0.5, "weights": [0.0] * NUM_META_FEATURES}

    a_mat = [[0.0] * dim for _ in range(dim)]
    rhs = [0.0] * dim

    for i, z in enumerate(z_rows):
        x = [1.0] + z
        y = y_pct[i]
        for r in range(dim):
            xr = x[r]
            rhs[r] += xr * y
            ar = a_mat[r]
            for c in range(dim):
                ar[c] += xr * x[c]

    prior_vec = ([prior["bias"]] + prior["weights"]) if prior else [0.0] * dim
    bias_pen = lam * 0.5 if prior else 0.01
    a_mat[0][0] += bias_pen
    rhs[0] += bias_pen * prior_vec[0]
    for j in range(1, dim):
        a_mat[j][j] += lam
        rhs[j] += lam * prior_vec[j]

    sol = solve_linear_system(a_mat, rhs)
    return {"bias": sol[0], "weights": sol[1:]}


def predict_expected_return_pct(
    b: dict, weights: List[float], bias: float, means: List[float], stds: List[float]
) -> float:
    if not weights or len(weights) != NUM_META_FEATURES or not means or len(means) != NUM_META_FEATURES:
        return 0.6
    z = standardize_features(extract_raw_meta_features(b), means, stds)
    pred = bias + sum(weights[j] * z[j] for j in range(NUM_META_FEATURES))
    return clamp(pred, -6.0, 9.0)


def passes_primary_regime(bar: dict, survival_enabled: bool, p: dict) -> Tuple[bool, bool]:
    surv_ok = (not survival_enabled) or (bar["survivalProb5"] >= p["survivalThreshold"])
    if not surv_ok:
        return False, True
    ok = (
        bar["close"] > bar["ema50"]
        and ((not p["requireAboveEma200"]) or (bar["close"] > bar["ema200"]))
        and bar["ema21Rising"]
        and bar["mom60Pct"] >= p["dualMomentumMinPct"]
        and 0.0 <= bar["spreadPct"] <= p["antiChaseMaxSpreadPct"]
        and bar["driftZ"] >= 0.0
        and 50.0 <= bar["rsi14"] <= p["antiChaseMaxRsi"]
    )
    return ok, False


def compute_per_scrip_return_barriers(
    bars: List[dict],
    window_start_ts: int,
    lookback_days: int = BARRIER_LOOKBACK_DAYS,
    sigma_mult: float = BARRIER_SIGMA_MULTIPLIER,
    sl_min_clamp: float = -15.0,
    sl_max_clamp: float = -1.0,
) -> dict:
    end_idx = len(bars)
    for idx, b in enumerate(bars):
        if b["timestamp"] >= window_start_ts:
            end_idx = idx
            break
    start_idx = max(1, end_idx - lookback_days)
    slc = bars[start_idx:end_idx]

    pos_rets: List[float] = []
    neg_rets: List[float] = []
    for b in slc:
        r_pct = b["dailyReturn"] * 100.0
        if not math.isfinite(r_pct):
            continue
        if r_pct > 0:
            pos_rets.append(r_pct)
        elif r_pct < 0:
            neg_rets.append(r_pct)

    def mean_std(arr: List[float], fb_mean: float, fb_std: float) -> Tuple[float, float]:
        if not arr:
            return fb_mean, fb_std
        m = sum(arr) / len(arr)
        if len(arr) < 2:
            return m, fb_std
        v = sum((x - m) ** 2 for x in arr) / (len(arr) - 1)
        return m, math.sqrt(max(v, 0.0))

    pos_m, pos_s = mean_std(pos_rets, 1.5, 1.2)
    neg_m, neg_s = mean_std(neg_rets, -1.4, 1.1)

    upper_tp = round(clamp(pos_m + sigma_mult * pos_s, 1.25, 25.0), 2)
    lower_sl = round(clamp(neg_m - sigma_mult * neg_s, sl_min_clamp, sl_max_clamp), 2)
    be_trig = round(clamp(min(BREAKEVEN_TRIGGER_PCT, upper_tp * 0.55), 0.75, BREAKEVEN_TRIGGER_PCT), 2)

    return {
        "lookbackDays": len(slc),
        "posCount": len(pos_rets),
        "posAvgPct": round(pos_m, 2),
        "posStdPct": round(pos_s, 2),
        "negCount": len(neg_rets),
        "negAvgPct": round(neg_m, 2),
        "negStdPct": round(neg_s, 2),
        "sigmaMultiplier": sigma_mult,
        "upperProfitTargetPct": upper_tp,
        "lowerStopLossPct": lower_sl,
        "breakevenTriggerPct": be_trig,
    }


def extract_independent_trades(
    bars: List[dict],
    window_start_ts: int,
    survival_enabled: bool,
    min_eligible_bars: int,
    stop_loss_pct: float,
    profit_target_pct: float,
    breakeven_trigger_pct: float,
    p: dict,
) -> Tuple[List[dict], int, int]:
    sym = bars[0]["symbol"] if bars else "ASSET"
    tb_horizon = p["tbHorizon"]
    embargo_gap = tb_horizon + 5

    end_train_idx = -1
    for idx, b in enumerate(bars):
        if b["timestamp"] >= window_start_ts:
            end_train_idx = idx
            break
    eff_end = (len(bars) - embargo_gap) if end_train_idx == -1 else max(0, end_train_idx - embargo_gap)
    start_train_idx = min(min_eligible_bars, max(DUAL_MOMENTUM_LOOKBACK, int(eff_end * 0.2)))

    if eff_end - start_train_idx < 25:
        return [], start_train_idx, eff_end

    samples: List[dict] = []
    upper_mult = 1.0 + profit_target_pct / 100.0 + 0.0001
    lower_mult = 1.0 + stop_loss_pct / 100.0
    be_trig_mult = 1.0 + breakeven_trigger_pct / 100.0
    be_stop_mult = 1.0 + p["breakevenLockPct"] / 100.0
    use_trail = p["useTrailingStop"]
    trail_mult = p["trailingAtrMult"]

    i = start_train_idx
    n_bars = len(bars)
    while i < eff_end:
        b = bars[i]
        ok, _ = passes_primary_regime(b, survival_enabled, p)
        if not ok:
            i += 1
            continue

        entry = b["close"]
        upper_target = entry * upper_mult
        lower_stop = entry * lower_mult
        be_trigger = entry * be_trig_mult
        be_stop = entry * be_stop_mult

        realized_ret = 0.0
        peak_price = entry
        trailing_stop = lower_stop
        max_k = min(i + tb_horizon, eff_end + tb_horizon, n_bars - 1)
        exit_k = max_k

        for k in range(i + 1, max_k + 1):
            fwd = bars[k]
            eff_stop = (
                trailing_stop
                if use_trail
                else (be_stop if peak_price >= be_trigger else lower_stop)
            )
            if fwd["low"] <= eff_stop:
                exit_price = min(fwd["open"], eff_stop)
                realized_ret = ((exit_price - entry) / entry) * 100.0
                exit_k = k
                break
            if (not use_trail) and fwd["high"] >= upper_target:
                exit_price = max(fwd["open"], upper_target)
                realized_ret = ((exit_price - entry) / entry) * 100.0
                exit_k = k
                break
            if fwd["high"] > peak_price:
                peak_price = fwd["high"]
            if use_trail and peak_price >= be_trigger:
                chandelier = peak_price - trail_mult * fwd["atr14"]
                trailing_stop = max(trailing_stop, be_stop, chandelier)
            if k == max_k:
                realized_ret = ((fwd["close"] - entry) / entry) * 100.0
                exit_k = k

        samples.append(
            {
                "symbol": sym,
                "bar": b,
                "barIdx": i,
                "rawFeatures": extract_raw_meta_features(b),
                "realizedReturnPct": realized_ret,
                "labelWin": 1 if realized_ret > 0.1 else 0,
            }
        )
        i = max(i + 4, exit_k) + 1

    return samples, start_train_idx, eff_end


def learn_universe_hierarchical_thresholds(
    symbols: List[str],
    enriched_by_sym: Dict[str, List[dict]],
    window_start_ts: int,
    survival_enabled: bool,
    min_eligible_bars: int,
    exit_barrier_mode: str,
    strategy_profile: str = "DEFENSIVE",
) -> Dict[str, dict]:
    p = STRATEGY_PROFILES[strategy_profile]
    embargo_gap = p["tbHorizon"] + 5
    samples_by_sym: Dict[str, List[dict]] = {}
    meta_range_by_sym: Dict[str, Tuple[int, int]] = {}
    barrier_stats_by_sym: Dict[str, dict] = {}
    all_samples: List[dict] = []

    for sym in symbols:
        sym_bars = enriched_by_sym[sym]
        b_stats = compute_per_scrip_return_barriers(
            sym_bars,
            window_start_ts,
            BARRIER_LOOKBACK_DAYS,
            p["slSigmaMultiplier"],
            p["slMinClampPct"],
            p["slMaxClampPct"],
        )
        barrier_stats_by_sym[sym] = b_stats

        eff_sl = b_stats["lowerStopLossPct"] if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else p["fixedSlPct"]
        eff_tp = b_stats["upperProfitTargetPct"] if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else FIXED_PROFIT_TARGET_PCT
        eff_be = (
            p["breakevenTriggerPct"]
            if p["useTrailingStop"]
            else (b_stats["breakevenTriggerPct"] if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else BREAKEVEN_TRIGGER_PCT)
        )

        samps, st_idx, eff_end = extract_independent_trades(
            sym_bars, window_start_ts, survival_enabled, min_eligible_bars, eff_sl, eff_tp, eff_be, p
        )
        samples_by_sym[sym] = samps
        meta_range_by_sym[sym] = (st_idx, eff_end)
        all_samples.extend(samps)

    pooled_means, pooled_stds = compute_feature_stats([s["rawFeatures"] for s in all_samples])
    pooled_z = [standardize_features(s["rawFeatures"], pooled_means, pooled_stds) for s in all_samples]
    pooled_y = [s["realizedReturnPct"] for s in all_samples]
    pooled_lam = max(6.0, 0.15 * len(all_samples))
    pooled_prior = (
        fit_payoff_ridge(pooled_z, pooled_y, pooled_lam)
        if len(all_samples) >= 12
        else {"bias": 0.6, "weights": [0.0] * NUM_META_FEATURES}
    )

    # Fast chronological global 3-fold prior cache when universe > 30 equities (scales 1,000+ stocks in seconds)
    use_fast_large_cv = len(symbols) > 30 and len(all_samples) >= 15
    global_fold_priors: List[Tuple[int, int, List[float], List[float], dict]] = []
    if use_fast_large_cv:
        ts_list = sorted(s["bar"]["timestamp"] for s in all_samples)
        t_min, t_max = ts_list[0], ts_list[-1]
        t_span = max(1, t_max - t_min)
        embargo_ms = int(embargo_gap * 86400000 * 1.45)
        for f in range(3):
            f_start = t_min + int((f / 3.0) * t_span)
            f_end = t_max if f == 2 else t_min + int(((f + 1) / 3.0) * t_span)
            f_train = [
                s for s in all_samples
                if s["bar"]["timestamp"] < f_start - embargo_ms or s["bar"]["timestamp"] > f_end + embargo_ms
            ]
            if len(f_train) >= 10:
                fm, fs = compute_feature_stats([s["rawFeatures"] for s in f_train])
                fp = fit_payoff_ridge(
                    [standardize_features(s["rawFeatures"], fm, fs) for s in f_train],
                    [s["realizedReturnPct"] for s in f_train],
                    max(6.0, 0.15 * len(f_train)),
                )
                global_fold_priors.append((f_start, f_end, fm, fs, fp))

    profiles: Dict[str, dict] = {}
    for sym in symbols:
        stock_samples = samples_by_sym[sym]
        st_idx, eff_end = meta_range_by_sym[sym]
        stock_n = len(stock_samples)

        avg_ann_vol = (
            sum(s["bar"]["ewmaVolAnn"] for s in stock_samples) / stock_n
            if stock_n > 0
            else (enriched_by_sym[sym][-1]["ewmaVolAnn"] if enriched_by_sym[sym] else 0.28)
        )
        beta_class = "High-Beta" if avg_ann_vol >= 0.36 else ("Low-Beta" if avg_ann_vol <= 0.23 else "Balanced")

        shrink_lam = round(max(4.0, 0.35 * stock_n, 25.0 / max(stock_n, 1)), 2)
        stock_z = [standardize_features(s["rawFeatures"], pooled_means, pooled_stds) for s in stock_samples]
        stock_y = [s["realizedReturnPct"] for s in stock_samples]
        stock_model = (
            fit_payoff_ridge(stock_z, stock_y, shrink_lam, pooled_prior)
            if len(all_samples) >= 12
            else {"bias": 0.6, "weights": [0.0] * NUM_META_FEATURES}
        )

        base_wins = sum(1 for s in stock_samples if s["labelWin"] == 1)
        baseline_hit = (base_wins / stock_n) * 100.0 if stock_n > 0 else 0.0

        oof_passed = 0
        oof_passed_wins = 0
        oof_ret_sum = 0.0
        oof_filtered = 0
        valid_folds = 0

        if use_fast_large_cv and stock_n >= 6 and global_fold_priors:
            embargo_ms = int(embargo_gap * 86400000 * 1.45)
            for f_start, f_end, fm, fs, fp in global_fold_priors:
                val_samps = [s for s in stock_samples if f_start <= s["bar"]["timestamp"] <= f_end]
                if len(val_samps) < 2:
                    continue
                valid_folds += 1
                f_stock_train = [
                    s for s in stock_samples
                    if s["bar"]["timestamp"] < f_start - embargo_ms or s["bar"]["timestamp"] > f_end + embargo_ms
                ]
                f_shrink = max(4.0, 0.35 * len(f_stock_train), 25.0 / max(len(f_stock_train), 1))
                f_stock = fit_payoff_ridge(
                    [standardize_features(s["rawFeatures"], fm, fs) for s in f_stock_train],
                    [s["realizedReturnPct"] for s in f_stock_train],
                    f_shrink,
                    fp,
                )
                for vs in val_samps:
                    er = predict_expected_return_pct(vs["bar"], f_stock["weights"], f_stock["bias"], fm, fs)
                    if er >= 0.0:
                        oof_passed += 1
                        oof_ret_sum += vs["realizedReturnPct"]
                        if vs["labelWin"] == 1:
                            oof_passed_wins += 1
                    else:
                        oof_filtered += 1
        else:
            num_folds = 3 if stock_n >= 12 else 2
            span = max(1, eff_end - st_idx)
            fold_len = span // num_folds
            if len(all_samples) >= 15 and stock_n >= 6 and fold_len > embargo_gap:
                embargo_ms = embargo_gap * 86400000 * 1.45
                for f in range(num_folds):
                    val_start = st_idx + f * fold_len
                    val_end = eff_end if f == num_folds - 1 else val_start + fold_len
                    val_samps = [s for s in stock_samples if val_start <= s["barIdx"] < val_end]
                    if len(val_samps) < 2:
                        continue
                    val_start_ts = val_samps[0]["bar"]["timestamp"]
                    val_end_ts = val_samps[-1]["bar"]["timestamp"]

                    fold_pooled_train = [
                        s for s in all_samples
                        if s["bar"]["timestamp"] < val_start_ts - embargo_ms
                        or s["bar"]["timestamp"] > val_end_ts + embargo_ms
                    ]
                    fold_stock_train = [
                        s for s in stock_samples
                        if s["barIdx"] < val_start - embargo_gap or s["barIdx"] >= val_end + embargo_gap
                    ]
                    if len(fold_pooled_train) < 10:
                        continue

                    valid_folds += 1
                    fm, fs = compute_feature_stats([s["rawFeatures"] for s in fold_pooled_train])
                    f_prior = fit_payoff_ridge(
                        [standardize_features(s["rawFeatures"], fm, fs) for s in fold_pooled_train],
                        [s["realizedReturnPct"] for s in fold_pooled_train],
                        max(6.0, 0.15 * len(fold_pooled_train)),
                    )
                    f_shrink = max(4.0, 0.35 * len(fold_stock_train), 25.0 / max(len(fold_stock_train), 1))
                    f_stock = fit_payoff_ridge(
                        [standardize_features(s["rawFeatures"], fm, fs) for s in fold_stock_train],
                        [s["realizedReturnPct"] for s in fold_stock_train],
                        f_shrink,
                        f_prior,
                    )
                    for vs in val_samps:
                        er = predict_expected_return_pct(vs["bar"], f_stock["weights"], f_stock["bias"], fm, fs)
                        if er >= 0.0:
                            oof_passed += 1
                            oof_ret_sum += vs["realizedReturnPct"]
                            if vs["labelWin"] == 1:
                                oof_passed_wins += 1
                        else:
                            oof_filtered += 1

        passed_samps = [
            s for s in stock_samples
            if predict_expected_return_pct(
                s["bar"], stock_model["weights"], stock_model["bias"], pooled_means, pooled_stds
            ) >= 0.0
        ]
        if not passed_samps:
            passed_samps = stock_samples

        if oof_passed >= 4:
            tb_hit_rate = (oof_passed_wins / oof_passed) * 100.0
            oos_exp_ret = oof_ret_sum / oof_passed
        elif passed_samps:
            tb_hit_rate = (sum(1 for x in passed_samps if x["labelWin"] == 1) / len(passed_samps)) * 100.0
            oos_exp_ret = sum(x["realizedReturnPct"] for x in passed_samps) / len(passed_samps)
        else:
            tb_hit_rate = 55.0
            oos_exp_ret = pooled_prior["bias"]

        min_spread = min((s["bar"]["spreadPct"] for s in passed_samps), default=0.0)
        min_drift_z = min((s["bar"]["driftZ"] for s in passed_samps), default=0.0)
        min_rsi = min((s["bar"]["rsi14"] for s in passed_samps), default=50.0)
        avg_daily_vol_pct = (
            (sum(x["bar"]["ewmaVolDaily"] for x in stock_samples) / stock_n) * 100.0
            if stock_n > 0
            else 1.5
        )

        b_stats = barrier_stats_by_sym[sym]
        active_sl = b_stats["lowerStopLossPct"] if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else p["fixedSlPct"]
        active_tp = (
            999.0
            if p["useTrailingStop"]
            else (b_stats["upperProfitTargetPct"] if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else FIXED_PROFIT_TARGET_PCT)
        )

        profiles[sym] = {
            "symbol": sym,
            "barrierStats": b_stats,
            "method1": {
                "spreadHurdlePct": 0.0,
                "kalmanDriftZMin": 0.0,
                "rsiFloor": 50.0,
                "stopLossPct": active_sl,
                "profitTargetPct": active_tp,
                "survivalFloorPct": round(p["survivalThreshold"] * 100.0),
            },
            "method2": {
                "spreadHurdlePct": round(max(0.0, min_spread), 2),
                "kalmanDriftZMin": round(max(0.0, min_drift_z), 2),
                "kalmanDriftMinPct": round(max(0.0, min_drift_z) * avg_daily_vol_pct, 3),
                "rsiFloor": round(max(50.0, min_rsi), 1),
                "trendProbFloor": 0.50,
                "expectedReturnFloorPct": 0.0,
                "stopLossPct": active_sl,
                "profitTargetPct": active_tp,
                "survivalFloorPct": round(p["survivalThreshold"] * 100.0),
                "trainingSampleCount": stock_n,
                "pooledSampleCount": len(all_samples),
                "shrinkageLambda": shrink_lam,
                "purgedFoldsCount": max(valid_folds, 1),
                "embargoGapBars": embargo_gap,
                "tripleBarrierHitRatePct": round(tb_hit_rate, 1),
                "baselineHitRatePct": round(baseline_hit, 1),
                "oosExpectedReturnPct": round(oos_exp_ret, 2),
                "whipsawsFiltered": oof_filtered if oof_passed >= 4 else (stock_n - len(passed_samps)),
                "betaClass": beta_class,
                "metaWeights": stock_model["weights"],
                "metaBias": stock_model["bias"],
                "featureMeans": pooled_means,
                "featureStds": pooled_stds,
            },
        }

    return profiles


# ==============================================================================
# PORTFOLIO SIMULATION (METHOD 1 OPTION S & METHOD 2 OPTION S+)
# ==============================================================================
def evaluate_entry(method_id: str, bar: dict, profile: dict, survival_enabled: bool, p: dict) -> dict:
    ok, gated = passes_primary_regime(bar, survival_enabled, p)
    if gated:
        return {"ok": False, "gated": True, "blocked": False, "expectedRetPct": 0.0, "betScale": 1.0}
    if not ok:
        return {"ok": False, "gated": False, "blocked": False, "expectedRetPct": 0.0, "betScale": 1.0}
    if method_id == "method1":
        return {"ok": True, "gated": False, "blocked": False, "expectedRetPct": 1.0, "betScale": 1.0}

    m2 = profile["method2"]
    exp_ret = (
        predict_expected_return_pct(
            bar, m2["metaWeights"], m2["metaBias"], m2["featureMeans"], m2["featureStds"]
        )
        if m2["pooledSampleCount"] >= 12
        else 0.6
    )
    if exp_ret < m2["expectedReturnFloorPct"]:
        return {"ok": False, "gated": False, "blocked": True, "expectedRetPct": exp_ret, "betScale": 0.0}

    bet_scale = clamp(0.85 + exp_ret * 0.25, 0.85, 1.65)
    return {"ok": True, "gated": False, "blocked": False, "expectedRetPct": exp_ret, "betScale": bet_scale}


def simulate_method_window(
    method_id: str,
    symbols: List[str],
    aligned_bars: Dict[str, List[Optional[dict]]],
    dates: List[str],
    starting_pool_capital: float,
    thresholds: Dict[str, dict],
    survival_enabled: bool,
    min_eligible_bars: int,
    redeploy_mode: str,
    exit_barrier_mode: str,
    strategy_profile: str = "DEFENSIVE",
    record_ledger: bool = False,
) -> dict:
    p = STRATEGY_PROFILES[strategy_profile]
    t_len = len(dates)
    n_sym = len(symbols)
    initial_per_stock = starting_pool_capital / max(n_sym, 1)
    daily_tbill = RISK_FREE_RATE_PCT / 100.0 / TRADING_DAYS_PER_YEAR

    free_cash = starting_pool_capital
    tbill_income = 0.0
    positions: Dict[str, Optional[dict]] = {s: None for s in symbols}
    exited_once: Dict[str, bool] = {s: False for s in symbols}
    cooldown_until: Dict[str, int] = {s: -1 for s in symbols}
    missing_streak: Dict[str, int] = {s: 0 for s in symbols}
    last_close: Dict[str, float] = {}
    has_vol_hist: Dict[str, bool] = {}
    stock_trades: Dict[str, dict] = {s: {"wins": 0, "losses": 0, "tp": 0, "sl": 0, "be": 0} for s in symbols}
    stock_gated: Dict[str, int] = {s: 0 for s in symbols}
    stock_blocked: Dict[str, int] = {s: 0 for s in symbols}
    stock_unit_eq: Dict[str, float] = {s: initial_per_stock for s in symbols}
    ledger_rows: List[dict] = []

    for sym in symbols:
        vbars = [b for b in aligned_bars[sym] if b is not None]
        last_close[sym] = vbars[0]["close"] if vbars else 100.0
        has_vol_hist[sym] = any(b["volume"] > 0 for b in vbars)

    entry_prices: List[float] = []
    entry_weights: List[float] = []
    bet_scales: List[float] = []
    holding_days: List[int] = []
    zero_share_starv = 0
    max_conc_pct = 0.0
    halted_liq = 0
    be_lock_exits = 0

    equity_curve: List[dict] = []
    peak_eq = starting_pool_capital
    max_dd = 0.0
    surv_gated_events = 0
    total_blocked = 0
    cash_pct_sum = 0.0
    breadth_sum = 0.0
    exp_cap_sum = 0.0
    max_topk_obs = min(25, max(5, round(0.05 * n_sym)))

    use_trail = p["useTrailingStop"]
    trail_mult = p["trailingAtrMult"]

    for d in range(t_len):
        if d > 0 and free_cash > 0:
            interest = free_cash * daily_tbill
            free_cash += interest
            tbill_income += interest

        eligible_today: Dict[str, bool] = {}
        elig_cnt = 0
        healthy_cnt = 0

        for sym in symbols:
            bar = aligned_bars[sym][d]
            if bar is None:
                missing_streak[sym] += 1
                eligible_today[sym] = False
                continue
            missing_streak[sym] = 0
            vol_ok = (not has_vol_hist[sym]) or (bar["volume"] > 0)
            hist_ok = (bar["index"] + 1) >= min_eligible_bars
            elig = vol_ok and hist_ok
            eligible_today[sym] = elig
            if elig:
                elig_cnt += 1
                surv_ok = (not survival_enabled) or (bar["survivalProb5"] >= p["survivalThreshold"])
                if bar["close"] > bar["ema50"] and surv_ok:
                    healthy_cnt += 1

        breadth_frac = healthy_cnt / elig_cnt if elig_cnt > 0 else 0.0
        exp_cap_frac = (
            0.0
            if breadth_frac < p["minBreadthDeployFrac"]
            else clamp(breadth_frac * p["breadthMultiplier"], 0.0, 1.0)
        )
        breadth_pct = breadth_frac * 100.0
        exp_cap_pct = exp_cap_frac * 100.0
        breadth_sum += breadth_pct
        exp_cap_sum += exp_cap_pct

        top_k = min(25, max(5, round(0.05 * max(elig_cnt, n_sym))))
        if top_k > max_topk_obs:
            max_topk_obs = top_k
        base_risk_cap = min(p["baseCapCeiling"], p["riskPerTradePct"] / abs(p["fixedSlPct"]))
        max_single_pct = min(
            p["maxSingleCapHard"],
            2.0 / max(top_k, 1),
            max(p["maxSingleCapFloor"], base_risk_cap * 1.65),
        )

        day_signal: Dict[str, str] = {}

        # STEP 1: Exits
        for sym in symbols:
            pos = positions[sym]
            if pos is None:
                continue
            bar = aligned_bars[sym][d]
            is_halted = (bar is not None and has_vol_hist[sym] and bar["volume"] <= 0) or (missing_streak[sym] >= 5)
            if is_halted:
                ep = bar["close"] if bar is not None else last_close[sym]
                tr = ((ep - pos["entryPrice"]) / pos["entryPrice"]) * 100.0
                if tr > 0:
                    stock_trades[sym]["wins"] += 1
                else:
                    stock_trades[sym]["losses"] += 1
                stock_unit_eq[sym] *= 1.0 + tr / 100.0
                free_cash += pos["shares"] * ep + pos["cashReserve"]
                holding_days.append(max(1, d - pos["entryDay"]))
                positions[sym] = None
                exited_once[sym] = True
                halted_liq += 1
                day_signal[sym] = "EXIT"
                if record_ledger:
                    ledger_rows.append(
                        {"profile": strategy_profile, "method": method_id, "date": dates[d], "symbol": sym,
                         "signal": "EXIT", "reason": "HALT_LIQUIDATE", "price": round(ep, 2),
                         "shares": pos["shares"], "tradeReturnPct": round(tr, 2)}
                    )
                continue

            if bar is None:
                continue
            last_close[sym] = bar["close"]

            if d > pos["entryDay"]:
                sp = thresholds[sym]
                sym_sl = sp["method1"]["stopLossPct"]
                sym_tp = sp["method1"]["profitTargetPct"]
                sym_be_trig = (
                    p["breakevenTriggerPct"]
                    if use_trail
                    else (sp["barrierStats"]["breakevenTriggerPct"] if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else BREAKEVEN_TRIGGER_PCT)
                )
                init_stop = pos["entryPrice"] * (1.0 + sym_sl / 100.0)
                stop_price = (
                    pos["trailingStopPrice"]
                    if use_trail
                    else (pos["entryPrice"] * (1.0 + p["breakevenLockPct"] / 100.0) if pos["breakevenActive"] else init_stop)
                )
                target_price = pos["entryPrice"] * (1.0 + sym_tp / 100.0 + 0.0001)

                exit_price: Optional[float] = None
                reason: Optional[str] = None

                if bar["low"] <= stop_price:
                    exit_price = min(bar["open"], stop_price)
                    if use_trail and pos["breakevenActive"]:
                        reason = "TRAILING_STOP_ATR"
                        stock_trades[sym]["tp"] += 1
                    elif pos["breakevenActive"]:
                        reason = "BREAKEVEN_LOCK"
                        stock_trades[sym]["be"] += 1
                        be_lock_exits += 1
                    else:
                        reason = "DYNAMIC_SL_1.6S" if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else "FIXED_SL_-5%"
                        stock_trades[sym]["sl"] += 1
                        cooldown_until[sym] = d + p["slCooldownBars"]
                elif (not use_trail) and bar["high"] >= target_price:
                    exit_price = max(bar["open"], target_price)
                    reason = "DYNAMIC_TP_1.6S" if exit_barrier_mode == "DYNAMIC_200D_SIGMA" else "FIXED_TP_+8%"
                    stock_trades[sym]["tp"] += 1
                elif survival_enabled and bar["survivalProb5"] < p["survivalThreshold"]:
                    exit_price = bar["close"]
                    reason = "SURVIVAL_GATE"
                    surv_gated_events += 1
                    stock_gated[sym] += 1

                if exit_price is not None and reason is not None:
                    tr = ((exit_price - pos["entryPrice"]) / pos["entryPrice"]) * 100.0
                    if tr > 0:
                        stock_trades[sym]["wins"] += 1
                    else:
                        stock_trades[sym]["losses"] += 1
                    stock_unit_eq[sym] *= 1.0 + tr / 100.0
                    free_cash += pos["shares"] * exit_price + pos["cashReserve"]
                    holding_days.append(max(1, d - pos["entryDay"]))
                    positions[sym] = None
                    exited_once[sym] = True
                    day_signal[sym] = "GATED_CASH" if reason == "SURVIVAL_GATE" else "EXIT"
                    if record_ledger:
                        ledger_rows.append(
                            {"profile": strategy_profile, "method": method_id, "date": dates[d], "symbol": sym,
                             "signal": day_signal[sym], "reason": reason, "price": round(exit_price, 2),
                             "shares": pos["shares"], "tradeReturnPct": round(tr, 2)}
                        )
                else:
                    if bar["high"] > pos["peakPrice"]:
                        pos["peakPrice"] = bar["high"]
                    if bar["high"] >= pos["entryPrice"] * (1.0 + sym_be_trig / 100.0):
                        pos["breakevenActive"] = True
                    if use_trail and pos["breakevenActive"]:
                        be_floor = pos["entryPrice"] * (1.0 + p["breakevenLockPct"] / 100.0)
                        chandelier = pos["peakPrice"] - trail_mult * bar["atr14"]
                        pos["trailingStopPrice"] = max(pos["trailingStopPrice"], be_floor, chandelier)

        # STEP 2: Entries
        qualifiers: List[dict] = []
        for sym in symbols:
            if positions[sym] is not None:
                continue
            if day_signal.get(sym) in ("EXIT", "GATED_CASH"):
                continue
            bar = aligned_bars[sym][d]
            if bar is None:
                continue
            last_close[sym] = bar["close"]
            if not eligible_today[sym]:
                continue
            if redeploy_mode == "SINGLE_SHOT" and exited_once[sym]:
                continue
            if d <= cooldown_until[sym]:
                continue

            chk = evaluate_entry(method_id, bar, thresholds[sym], survival_enabled, p)
            if chk["gated"]:
                surv_gated_events += 1
                stock_gated[sym] += 1
            elif chk["blocked"]:
                total_blocked += 1
                stock_blocked[sym] += 1
            elif chk["ok"]:
                sc = (
                    max(0.05, bar["driftZ"]) * (1.0 + max(0.0, chk["expectedRetPct"]) * 0.25)
                    if method_id == "method2"
                    else max(0.05, bar["driftZ"])
                )
                qualifiers.append(
                    {
                        "sym": sym,
                        "bar": bar,
                        "score": sc,
                        "betScale": chk["betScale"],
                        "expectedRetPct": chk["expectedRetPct"],
                    }
                )

        qualifiers.sort(key=lambda x: x["score"], reverse=True)
        open_cnt = sum(1 for s in symbols if positions[s] is not None)
        avail_slots = max(0, top_k - open_cnt)
        selected = qualifiers[:avail_slots]

        if selected and free_cash > 100.0 and exp_cap_frac > 0.0:
            invested_now = 0.0
            for sym in symbols:
                pos = positions[sym]
                if pos is not None:
                    b_now = aligned_bars[sym][d]
                    px = b_now["close"] if b_now is not None else last_close[sym]
                    invested_now += pos["shares"] * px + pos["cashReserve"]
            total_eq = free_cash + invested_now
            max_allowed = exp_cap_frac * total_eq
            headroom = max(0.0, max_allowed - invested_now)
            deployable = min(free_cash, headroom)

            inv_vol_sum = sum(max(q["score"], 0.05) / max(q["bar"]["ewmaVolAnn"], 0.15) for q in selected)
            for q in selected:
                norm_w = (max(q["score"], 0.05) / max(q["bar"]["ewmaVolAnn"], 0.15)) / max(inv_vol_sum, 1e-6)
                stock_cap = min(base_risk_cap * q["betScale"], max_single_pct) * total_eq
                target_alloc = min(deployable * norm_w * q["betScale"], stock_cap, free_cash)
                c_px = q["bar"]["close"]
                if target_alloc < 2.0 * c_px or free_cash < 2.0 * c_px:
                    continue
                shares = int(math.floor(target_alloc / c_px))
                if shares < 1:
                    zero_share_starv += 1
                    continue
                entry_cost = shares * c_px
                reserve = target_alloc - entry_cost
                free_cash -= target_alloc

                alloc_pct = (target_alloc / total_eq) * 100.0 if total_eq > 0 else 0.0
                if alloc_pct > max_conc_pct:
                    max_conc_pct = alloc_pct
                entry_prices.append(c_px)
                entry_weights.append(alloc_pct)
                bet_scales.append(q["betScale"])

                entry_sl = thresholds[q["sym"]]["method1"]["stopLossPct"]
                positions[q["sym"]] = {
                    "shares": shares,
                    "entryPrice": c_px,
                    "cashReserve": reserve,
                    "allocatedCapital": target_alloc,
                    "entryDay": d,
                    "breakevenActive": False,
                    "peakPrice": c_px,
                    "trailingStopPrice": c_px * (1.0 + entry_sl / 100.0),
                }
                if record_ledger:
                    ledger_rows.append(
                        {"profile": strategy_profile, "method": method_id, "date": dates[d], "symbol": q["sym"],
                         "signal": "ENTER", "reason": f"E[R]={q['expectedRetPct']:+.2f}%", "price": round(c_px, 2),
                         "shares": shares, "tradeReturnPct": ""}
                    )

        # STEP 3: Daily Mark-to-Market
        tot_inv = 0.0
        tot_res = 0.0
        for sym in symbols:
            pos = positions[sym]
            if pos is not None:
                b_now = aligned_bars[sym][d]
                px = b_now["close"] if b_now is not None else last_close[sym]
                tot_inv += pos["shares"] * px
                tot_res += pos["cashReserve"]

        tot_eq = free_cash + tot_inv + tot_res
        if tot_eq > peak_eq:
            peak_eq = tot_eq
        dd_pct = ((tot_eq - peak_eq) / peak_eq) * 100.0 if peak_eq > 0 else 0.0
        if dd_pct < max_dd:
            max_dd = dd_pct
        cash_pct = ((free_cash + tot_res) / tot_eq) * 100.0 if tot_eq > 0 else 100.0
        cash_pct_sum += cash_pct
        equity_curve.append(
            {"day": d + 1, "dateStr": dates[d], "equity": tot_eq, "drawdownPct": dd_pct, "cashPct": cash_pct}
        )

    for sym in symbols:
        pos = positions[sym]
        if pos is not None:
            holding_days.append(max(1, t_len - pos["entryDay"]))

    ending_cap = equity_curve[-1]["equity"] if equity_curve else starting_pool_capital
    net_ret_pct = ((ending_cap - starting_pool_capital) / starting_pool_capital) * 100.0

    daily_rets: List[float] = []
    for i in range(1, len(equity_curve)):
        prev_e = equity_curve[i - 1]["equity"]
        if prev_e > 0:
            daily_rets.append(((equity_curve[i]["equity"] - prev_e) / prev_e) * 100.0)
    mean_d = sum(daily_rets) / max(len(daily_rets), 1)
    var_d = sum((r - mean_d) ** 2 for r in daily_rets) / max(len(daily_rets), 1)
    ann_ret = (net_ret_pct / max(t_len, 1)) * TRADING_DAYS_PER_YEAR
    ann_vol = math.sqrt(var_d) * math.sqrt(TRADING_DAYS_PER_YEAR)
    sharpe = (ann_ret - RISK_FREE_RATE_PCT) / ann_vol if ann_vol > 0.05 else 0.0

    stock_summaries: Dict[str, dict] = {}
    tot_trades = 0
    tot_wins = 0
    tot_tp = 0
    tot_sl = 0

    for sym in symbols:
        tr_d = stock_trades[sym]
        open_pos = positions[sym]
        s_wins = tr_d["wins"]
        s_losses = tr_d["losses"]
        s_total = s_wins + s_losses
        unit_eq = stock_unit_eq[sym]
        if open_pos is not None:
            lb = aligned_bars[sym][t_len - 1]
            px = lb["close"] if lb is not None else last_close[sym]
            op_ret = ((px - open_pos["entryPrice"]) / open_pos["entryPrice"]) * 100.0
            s_total += 1
            if op_ret > 0:
                s_wins += 1
            else:
                s_losses += 1
            unit_eq *= 1.0 + op_ret / 100.0

        tot_trades += s_total
        tot_wins += s_wins
        tot_tp += tr_d["tp"]
        tot_sl += tr_d["sl"]

        stock_summaries[sym] = {
            "symbol": sym,
            "startingCapital": initial_per_stock,
            "endingCapital": unit_eq,
            "netReturnPct": ((unit_eq - initial_per_stock) / initial_per_stock) * 100.0,
            "pnlINR": unit_eq - initial_per_stock,
            "tradesCount": s_total,
            "winsCount": s_wins,
            "lossesCount": s_losses,
            "winRatePct": (s_wins / s_total) * 100.0 if s_total > 0 else 0.0,
            "targetHitCount": tr_d["tp"],
            "stopLossCount": tr_d["sl"],
            "breakevenCount": tr_d["be"],
            "survivalGatedDays": stock_gated[sym],
            "falseBreakoutsBlocked": stock_blocked[sym],
        }

    pw_corr = pearson_corr(entry_prices, entry_weights) if len(entry_prices) >= 5 else 0.0
    conc_cap_pct = (
        min(
            p["maxSingleCapHard"],
            2.0 / max(max_topk_obs, 1),
            max(p["maxSingleCapFloor"], (p["riskPerTradePct"] / abs(p["fixedSlPct"])) * 1.65),
        )
        * 100.0
    )
    avg_hold = sum(holding_days) / len(holding_days) if holding_days else 0.0
    avg_bet = sum(bet_scales) / len(bet_scales) if bet_scales else 1.0

    return {
        "methodId": method_id,
        "startingCapital": starting_pool_capital,
        "endingCapital": ending_cap,
        "netReturnPct": net_ret_pct,
        "annualizedReturnPct": ann_ret,
        "annualizedVolPct": ann_vol,
        "sharpeRatio": sharpe,
        "maxDrawdownPct": max_dd,
        "winRatePct": (tot_wins / tot_trades) * 100.0 if tot_trades > 0 else 0.0,
        "totalTrades": tot_trades,
        "winningTrades": tot_wins,
        "targetHits": tot_tp,
        "stopLossHits": tot_sl,
        "breakevenLockExits": be_lock_exits,
        "tbillIncomeINR": tbill_income,
        "avgBetScale": round(avg_bet, 2),
        "survivalGatedEvents": surv_gated_events,
        "falseBreakoutsBlocked": total_blocked,
        "avgCashPreservedPct": cash_pct_sum / t_len if t_len > 0 else 100.0,
        "invariants": {
            "priceWeightCorr": round(pw_corr, 3),
            "priceWeightPass": len(entry_prices) < 5 or abs(pw_corr) < 0.25,
            "zeroShareStarvationCount": zero_share_starv,
            "starvationPass": zero_share_starv == 0,
            "maxConcentrationPct": round(max_conc_pct, 1),
            "concentrationCapPct": round(conc_cap_pct, 1),
            "concentrationPass": max_conc_pct <= conc_cap_pct + 0.5,
            "avgHoldingDays": round(avg_hold, 1),
            "topKLimit": max_topk_obs,
            "avgBreadthPct": round(breadth_sum / t_len if t_len > 0 else 0.0, 1),
            "avgExposureCapPct": round(exp_cap_sum / t_len if t_len > 0 else 100.0, 1),
            "haltedLiquidations": halted_liq,
        },
        "equityCurve": equity_curve,
        "stockSummaries": stock_summaries,
        "ledger": ledger_rows,
    }


def simulate_buy_hold_window(
    symbols: List[str],
    aligned_bars: Dict[str, List[Optional[dict]]],
    dates: List[str],
    starting_pool_capital: float,
) -> dict:
    t_len = len(dates)
    n_sym = max(len(symbols), 1)
    alloc_per = starting_pool_capital / n_sym

    shares_per: Dict[str, int] = {}
    reserves: Dict[str, float] = {}
    last_px: Dict[str, float] = {}

    for sym in symbols:
        fb = next((b for b in aligned_bars[sym] if b is not None), None)
        p0 = fb["close"] if fb is not None else 100.0
        sh = int(math.floor(alloc_per / p0))
        shares_per[sym] = sh
        reserves[sym] = alloc_per - sh * p0
        last_px[sym] = p0

    eq_curve: List[dict] = []
    peak = starting_pool_capital
    max_dd = 0.0
    for d in range(t_len):
        eq = 0.0
        for sym in symbols:
            bar = aligned_bars[sym][d]
            if bar is not None:
                last_px[sym] = bar["close"]
            eq += shares_per[sym] * last_px[sym] + reserves[sym]
        if eq > peak:
            peak = eq
        dd = ((eq - peak) / peak) * 100.0 if peak > 0 else 0.0
        if dd < max_dd:
            max_dd = dd
        eq_curve.append({"day": d + 1, "dateStr": dates[d], "equity": eq})

    ending = eq_curve[-1]["equity"] if eq_curve else starting_pool_capital
    net_ret = ((ending - starting_pool_capital) / starting_pool_capital) * 100.0
    daily_rets = [
        ((eq_curve[i]["equity"] - eq_curve[i - 1]["equity"]) / eq_curve[i - 1]["equity"]) * 100.0
        for i in range(1, len(eq_curve))
        if eq_curve[i - 1]["equity"] > 0
    ]
    mean_d = sum(daily_rets) / max(len(daily_rets), 1)
    var_d = sum((r - mean_d) ** 2 for r in daily_rets) / max(len(daily_rets), 1)
    ann_ret = (net_ret / max(t_len, 1)) * TRADING_DAYS_PER_YEAR
    ann_vol = math.sqrt(var_d) * math.sqrt(TRADING_DAYS_PER_YEAR)
    sharpe = (ann_ret - RISK_FREE_RATE_PCT) / ann_vol if ann_vol > 0.05 else 0.0

    return {
        "startingCapital": starting_pool_capital,
        "endingCapital": ending,
        "netReturnPct": net_ret,
        "annualizedReturnPct": ann_ret,
        "annualizedVolPct": ann_vol,
        "sharpeRatio": sharpe,
        "maxDrawdownPct": max_dd,
        "equityCurve": eq_curve,
    }


def build_window_result(
    symbols: List[str],
    enriched_by_sym: Dict[str, List[dict]],
    bar_lookup_by_sym: Dict[str, Dict[int, dict]],
    win_ts: List[int],
    win_dates: List[str],
    starting_capital: float,
    survival_enabled: bool,
    min_eligible_bars: int,
    redeploy_mode: str,
    exit_barrier_mode: str,
    strategy_profile: str,
    record_ledger: bool = False,
) -> dict:
    win_start_ts = win_ts[0] if win_ts else 0
    thresholds = learn_universe_hierarchical_thresholds(
        symbols, enriched_by_sym, win_start_ts, survival_enabled, min_eligible_bars, exit_barrier_mode, strategy_profile
    )
    aligned = {
        sym: [bar_lookup_by_sym[sym].get(ts) for ts in win_ts]
        for sym in symbols
    }
    m1 = simulate_method_window(
        "method1", symbols, aligned, win_dates, starting_capital, thresholds,
        survival_enabled, min_eligible_bars, redeploy_mode, exit_barrier_mode, strategy_profile, record_ledger
    )
    m2 = simulate_method_window(
        "method2", symbols, aligned, win_dates, starting_capital, thresholds,
        survival_enabled, min_eligible_bars, redeploy_mode, exit_barrier_mode, strategy_profile, record_ledger
    )
    bh = simulate_buy_hold_window(symbols, aligned, win_dates, starting_capital)
    return {
        "startDate": win_dates[0] if win_dates else "",
        "endDate": win_dates[-1] if win_dates else "",
        "tradingDays": len(win_dates),
        "method1": m1,
        "method2": m2,
        "buyHold": bh,
        "thresholds": thresholds,
    }


# ==============================================================================
# AUTOMATED 6-GATE PRE-FLIGHT VALIDATOR & LIVE 2-YEAR SIDE-BY-SIDE COMPARISON
# ==============================================================================
def run_preflight_audit(
    active_win: dict,
    symbols: List[str],
    enriched_by_sym: Dict[str, List[dict]],
    bar_lookup_by_sym: Dict[str, Dict[int, dict]],
    all_ts: List[int],
    all_dates: List[str],
    starting_capital: float,
    survival_enabled: bool,
    min_eligible_bars: int,
    audit_window_days: int,
    redeploy_mode: str,
    exit_barrier_mode: str,
    strategy_profile: str,
) -> dict:
    p = STRATEGY_PROFILES[strategy_profile]
    total_dates = len(all_ts)
    cycle_days = min(audit_window_days, total_dates)
    max_cycles_target = 6 if len(symbols) > 25 else (10 if audit_window_days == 50 else (6 if audit_window_days == 125 else 4))
    avail_hist = max(0, total_dates - max(min_eligible_bars + 40, 120))
    cycles_to_run = max(1, min(max_cycles_target, avail_hist // max(cycle_days, 1)))

    wf_cycles: List[dict] = []
    m1_cum = 1.0
    m2_cum = 1.0
    bh_cum = 1.0
    m1_pos = m2_pos = bh_pos = 0
    m2_worst = float("inf")
    total_ml_blocked = 0

    for c in range(cycles_to_run, 0, -1):
        end_idx = total_dates - (c - 1) * cycle_days
        start_idx = max(0, end_idx - cycle_days)
        if end_idx - start_idx < min(15, cycle_days):
            continue
        res = (
            active_win
            if c == 1
            else build_window_result(
                symbols, enriched_by_sym, bar_lookup_by_sym,
                all_ts[start_idx:end_idx], all_dates[start_idx:end_idx],
                starting_capital, survival_enabled, min_eligible_bars,
                redeploy_mode, exit_barrier_mode, strategy_profile, False
            )
        )
        r1 = res["method1"]["netReturnPct"]
        r2 = res["method2"]["netReturnPct"]
        rbh = res["buyHold"]["netReturnPct"]
        m1_cum *= 1.0 + r1 / 100.0
        m2_cum *= 1.0 + r2 / 100.0
        bh_cum *= 1.0 + rbh / 100.0
        if r1 >= 0:
            m1_pos += 1
        if r2 >= 0:
            m2_pos += 1
        if rbh >= 0:
            bh_pos += 1
        if r2 < m2_worst:
            m2_worst = r2
        total_ml_blocked += res["method2"]["falseBreakoutsBlocked"]
        wf_cycles.append(
            {
                "profile": strategy_profile,
                "cycle": len(wf_cycles) + 1,
                "startDate": res["startDate"],
                "endDate": res["endDate"],
                "tradingDays": res["tradingDays"],
                "m1ReturnPct": round(r1, 2),
                "m2ReturnPct": round(r2, 2),
                "bhReturnPct": round(rbh, 2),
                "m2MaxDD": round(res["method2"]["maxDrawdownPct"], 2),
                "m2Blocked": res["method2"]["falseBreakoutsBlocked"],
            }
        )

    n_cyc = len(wf_cycles)
    m1_cum_pct = round((m1_cum - 1.0) * 100.0, 2)
    m2_cum_pct = round((m2_cum - 1.0) * 100.0, 2)
    bh_cum_pct = round((bh_cum - 1.0) * 100.0, 2)
    m2_worst_pct = round(m2_worst if math.isfinite(m2_worst) else active_win["method2"]["netReturnPct"], 2)

    alt_mode = "MULTI_TRADE" if redeploy_mode == "SINGLE_SHOT" else "SINGLE_SHOT"
    alt_win = build_window_result(
        symbols, enriched_by_sym, bar_lookup_by_sym,
        all_ts[-cycle_days:], all_dates[-cycle_days:],
        starting_capital, survival_enabled, min_eligible_bars,
        alt_mode, exit_barrier_mode, strategy_profile, False
    )
    ss_res = active_win["method2"] if redeploy_mode == "SINGLE_SHOT" else alt_win["method2"]
    mt_res = active_win["method2"] if redeploy_mode == "MULTI_TRADE" else alt_win["method2"]
    churn_drag = round(ss_res["netReturnPct"] - mt_res["netReturnPct"], 2)

    m1 = active_win["method1"]
    m2 = active_win["method2"]
    bh = active_win["buyHold"]
    gates: List[Tuple[str, str, str, str]] = []

    # Gate 1
    act_d = m2["netReturnPct"] - m1["netReturnPct"]
    wf_d = m2_cum_pct - m1_cum_pct
    if m2["totalTrades"] > 0 and m2["avgBetScale"] < 0.85:
        g1 = "FAIL"
    elif wf_d >= 0 and act_d >= -0.15:
        g1 = "PASS"
    elif wf_d >= -1.0 or act_d >= 0:
        g1 = "WARN"
    else:
        g1 = "FAIL"
    gates.append(("G1", "ML Value-Add & Bet-Sizing", g1, f"Active {fmt_pct(act_d)} | {n_cyc}c {fmt_pct(wf_d)} | AvgScale {m2['avgBetScale']:.2f}x"))

    # Gate 2
    pos_rate = (m2_pos / n_cyc) * 100.0 if n_cyc > 0 else 0.0
    if pos_rate >= 70.0 and m2_cum_pct > 0 and m2_worst_pct >= p["worstCyclePassFloorPct"]:
        g2 = "PASS"
    elif pos_rate >= 50.0 and m2_cum_pct > 0 and m2_worst_pct >= p["worstCyclePassFloorPct"] * 1.6:
        g2 = "WARN"
    else:
        g2 = "FAIL"
    gates.append(("G2", f"{n_cyc}-Cycle Walk-Forward OOS", g2, f"{m2_pos}/{n_cyc} pos ({pos_rate:.0f}%) | Cum {fmt_pct(m2_cum_pct)} | Worst {m2_worst_pct:.2f}%"))

    # Gate 3
    pooled_n = active_win["thresholds"][symbols[0]]["method2"]["pooledSampleCount"]
    avg_oos_hit = sum(active_win["thresholds"][s]["method2"]["tripleBarrierHitRatePct"] for s in symbols) / max(len(symbols), 1)
    avg_oos_exp = sum(active_win["thresholds"][s]["method2"]["oosExpectedReturnPct"] for s in symbols) / max(len(symbols), 1)
    low_n = sum(1 for s in symbols if active_win["thresholds"][s]["method2"]["trainingSampleCount"] < 8)
    if pooled_n < 20 or avg_oos_exp < 0:
        g3 = "FAIL"
    elif pooled_n < 40 or avg_oos_hit < 48 or low_n > math.ceil(len(symbols) / 2):
        g3 = "WARN"
    else:
        g3 = "PASS"
    gates.append(("G3", "ML Sample Power & Purged OOS", g3, f"N={pooled_n} trades | Hit {avg_oos_hit:.1f}% | OOS E[R] {fmt_pct(avg_oos_exp)}"))

    # Gate 4
    g4 = "WARN" if (redeploy_mode == "MULTI_TRADE" and churn_drag > 0.25) else "PASS"
    gates.append(("G4", "Redeployment Churn Guard", g4, f"1st-Exit-Lock {fmt_pct(ss_res['netReturnPct'])} vs Multi-Trade {fmt_pct(mt_res['netReturnPct'])}"))

    # Gate 5
    abs_dd = abs(m2["maxDrawdownPct"])
    inv = m2["invariants"]
    inv_ok = inv["priceWeightPass"] and inv["starvationPass"] and inv["concentrationPass"]
    if abs_dd > p["ddFailCapPct"] or not inv_ok:
        g5 = "FAIL"
    elif abs_dd > p["ddPassCapPct"] or not survival_enabled:
        g5 = "WARN"
    else:
        g5 = "PASS"
    gates.append(("G5", "Drawdown & Invariants", g5, f"MaxDD {m2['maxDrawdownPct']:.2f}% (vs B&H {bh['maxDrawdownPct']:.2f}%) | Conc {inv['maxConcentrationPct']:.1f}%/{inv['concentrationCapPct']:.1f}%"))

    # Gate 6
    tbill_hurdle = (RISK_FREE_RATE_PCT / TRADING_DAYS_PER_YEAR) * active_win["tradingDays"]
    if m2["netReturnPct"] < 0:
        g6 = "FAIL"
    elif m2["netReturnPct"] < tbill_hurdle:
        g6 = "WARN"
    else:
        g6 = "PASS"
    gates.append(("G6", f"Active {active_win['tradingDays']}d vs T-Bill", g6, f"Net {fmt_pct(m2['netReturnPct'])} (Hurdle +{tbill_hurdle:.2f}%) | Sharpe {m2['sharpeRatio']:.2f}"))

    pass_c = sum(1 for g in gates if g[2] == "PASS")
    warn_c = sum(1 for g in gates if g[2] == "WARN")
    fail_c = sum(1 for g in gates if g[2] == "FAIL")
    verdict = "GO" if (fail_c == 0 and warn_c <= 1) else ("CONDITIONAL" if fail_c == 0 else "NO_GO")

    return {
        "verdict": verdict,
        "passCount": pass_c,
        "warnCount": warn_c,
        "failCount": fail_c,
        "gates": gates,
        "walkForward": {
            "cycleDays": cycle_days,
            "cyclesEvaluated": n_cyc,
            "m1Pos": m1_pos,
            "m2Pos": m2_pos,
            "bhPos": bh_pos,
            "m1Cum": m1_cum_pct,
            "m2Cum": m2_cum_pct,
            "bhCum": bh_cum_pct,
            "m2Worst": m2_worst_pct,
            "totalMlBlocked": total_ml_blocked,
            "cycles": wf_cycles,
        },
    }


def compute_equity_curve_metrics(curve: List[float], starting_capital: float) -> dict:
    n = len(curve)
    if n == 0:
        return {"netReturnPct": 0.0, "cagrPct": 0.0, "sharpeRatio": 0.0, "maxDrawdownPct": 0.0}
    ending = curve[-1]
    net_ret = ((ending - starting_capital) / starting_capital) * 100.0
    years = max(n / TRADING_DAYS_PER_YEAR, 0.25)
    cagr = (max(ending / starting_capital, 0.01) ** (1.0 / years) - 1.0) * 100.0

    peak = starting_capital
    max_dd = 0.0
    daily_rets: List[float] = []
    for i, eq in enumerate(curve):
        if eq > peak:
            peak = eq
        dd = ((eq - peak) / peak) * 100.0 if peak > 0 else 0.0
        if dd < max_dd:
            max_dd = dd
        prev = starting_capital if i == 0 else curve[i - 1]
        if prev > 0:
            daily_rets.append((eq - prev) / prev)

    daily_rf = RISK_FREE_RATE_PCT / 100.0 / TRADING_DAYS_PER_YEAR
    excess = [r - daily_rf for r in daily_rets]
    mean_ex = sum(excess) / max(len(excess), 1)
    var_ex = sum((r - mean_ex) ** 2 for r in excess) / max(len(excess) - 1, 1)
    sd_ex = math.sqrt(max(var_ex, 0.0))
    sharpe = (mean_ex / sd_ex) * math.sqrt(TRADING_DAYS_PER_YEAR) if sd_ex > 1e-8 else 0.0

    return {
        "netReturnPct": round(net_ret, 2),
        "cagrPct": round(cagr, 2),
        "sharpeRatio": round(sharpe, 2),
        "maxDrawdownPct": round(max_dd, 2),
    }


def compute_two_year_profile_comparison(
    symbols: List[str],
    enriched_by_sym: Dict[str, List[dict]],
    bar_lookup_by_sym: Dict[str, Dict[int, dict]],
    all_ts: List[int],
    all_dates: List[str],
    starting_capital: float,
    survival_enabled: bool,
    min_eligible_bars: int,
    exit_barrier_mode: str,
) -> dict:
    total_dates = len(all_ts)
    avail = max(50, total_dates - max(min_eligible_bars + 40, 120))
    target_days = min(500, avail)
    cycle_days = 50
    num_cycles = max(1, target_days // cycle_days)
    actual_days = num_cycles * cycle_days

    two_yr_ts = all_ts[-actual_days:]
    two_yr_dates = all_dates[-actual_days:]

    # 1. DEFENSIVE: 10 chained 50d strictly OOS cycles
    def_eq = starting_capital
    def_m1_eq = starting_capital
    def_curve: List[float] = []
    def_m1_curve: List[float] = []
    def_cash_sum = 0.0
    def_trades = def_wins = def_pos = def_sl = def_blk = 0
    def_worst = float("inf")

    for c in range(num_cycles):
        seg_ts = two_yr_ts[c * cycle_days : (c + 1) * cycle_days]
        seg_dt = two_yr_dates[c * cycle_days : (c + 1) * cycle_days]
        res = build_window_result(
            symbols, enriched_by_sym, bar_lookup_by_sym, seg_ts, seg_dt,
            def_eq, survival_enabled, min_eligible_bars, "SINGLE_SHOT", exit_barrier_mode, "DEFENSIVE", False
        )
        m2 = res["method2"]
        m1 = res["method1"]
        m1_scale = def_m1_eq / max(m1["startingCapital"], 1.0)
        for i, pt in enumerate(m2["equityCurve"]):
            def_curve.append(pt["equity"])
            def_cash_sum += pt["cashPct"]
            m1_pt_eq = m1["equityCurve"][i]["equity"] if i < len(m1["equityCurve"]) else m1["startingCapital"]
            def_m1_curve.append(m1_pt_eq * m1_scale)
        def_eq = m2["endingCapital"]
        def_m1_eq = m1["endingCapital"] * m1_scale
        def_trades += m2["totalTrades"]
        def_wins += m2["winningTrades"]
        def_sl += m2["stopLossHits"]
        def_blk += m2["falseBreakoutsBlocked"]
        if m2["netReturnPct"] >= 0:
            def_pos += 1
        if m2["netReturnPct"] < def_worst:
            def_worst = m2["netReturnPct"]

    def_stats = compute_equity_curve_metrics(def_curve, starting_capital)
    def_m1_stats = compute_equity_curve_metrics(def_m1_curve, starting_capital)

    # 2. GROWTH: Continuous 500d OOS run (Multi-Trade, Chandelier 2.5×ATR Trailing Stop)
    growth_res = build_window_result(
        symbols, enriched_by_sym, bar_lookup_by_sym, two_yr_ts, two_yr_dates,
        starting_capital, survival_enabled, min_eligible_bars, "MULTI_TRADE", exit_barrier_mode, "GROWTH", False
    )
    gm2 = growth_res["method2"]
    gm1 = growth_res["method1"]
    g_curve = [pt["equity"] for pt in gm2["equityCurve"]]
    g_stats = compute_equity_curve_metrics(g_curve, starting_capital)

    g_pos = 0
    g_worst = float("inf")
    for c in range(num_cycles):
        s_eq = starting_capital if c == 0 else g_curve[c * cycle_days - 1]
        e_eq = g_curve[min((c + 1) * cycle_days - 1, len(g_curve) - 1)]
        c_ret = ((e_eq - s_eq) / s_eq) * 100.0 if s_eq > 0 else 0.0
        if c_ret >= 0:
            g_pos += 1
        if c_ret < g_worst:
            g_worst = c_ret

    # 3. BUY & HOLD
    bh_curve = [pt["equity"] for pt in growth_res["buyHold"]["equityCurve"]]
    bh_stats = compute_equity_curve_metrics(bh_curve, starting_capital)

    return {
        "startDate": two_yr_dates[0] if two_yr_dates else "",
        "endDate": two_yr_dates[-1] if two_yr_dates else "",
        "tradingDays": len(two_yr_dates),
        "startingCapital": starting_capital,
        "defensive": {
            "profile": "DEFENSIVE",
            "endingCapital": round(def_eq),
            **def_stats,
            "avgCashPct": round(def_cash_sum / max(len(def_curve), 1), 1),
            "totalTrades": def_trades,
            "winRatePct": round((def_wins / def_trades) * 100.0, 1) if def_trades > 0 else 0.0,
            "m1ReturnPct": def_m1_stats["netReturnPct"],
            "m1MaxDrawdownPct": def_m1_stats["maxDrawdownPct"],
            "positiveCycles": def_pos,
            "totalCycles": num_cycles,
            "worst50dPct": round(def_worst if math.isfinite(def_worst) else 0.0, 2),
            "trailingExits": 0,
            "slExits": def_sl,
            "mlBlocked": def_blk,
        },
        "growth": {
            "profile": "GROWTH",
            "endingCapital": round(gm2["endingCapital"]),
            **g_stats,
            "avgCashPct": round(gm2["avgCashPreservedPct"], 1),
            "totalTrades": gm2["totalTrades"],
            "winRatePct": round(gm2["winRatePct"], 1),
            "m1ReturnPct": round(gm1["netReturnPct"], 2),
            "m1MaxDrawdownPct": round(gm1["maxDrawdownPct"], 2),
            "positiveCycles": g_pos,
            "totalCycles": num_cycles,
            "worst50dPct": round(g_worst if math.isfinite(g_worst) else 0.0, 2),
            "trailingExits": gm2["targetHits"],
            "slExits": gm2["stopLossHits"],
            "mlBlocked": gm2["falseBreakoutsBlocked"],
        },
        "buyHold": {
            "endingCapital": round(growth_res["buyHold"]["endingCapital"]),
            **bh_stats,
        },
    }


# ==============================================================================
# ACTUAL VS. PREDICTED PRICE FORECAST (50-DAY & 125-DAY CYCLES)
# ==============================================================================
def build_price_predictions_for_cycle(
    symbols: List[str], enriched_by_sym: Dict[str, List[dict]], cycle_days: int
) -> Dict[str, dict]:
    out: Dict[str, dict] = {}
    for sym in symbols:
        bars = enriched_by_sym[sym]
        slice_len = min(cycle_days, len(bars))
        start_idx = max(0, len(bars) - slice_len)
        slc = bars[start_idx:]

        points: List[dict] = []
        abs_err_sum = sq_err_sum = ape_sum = sst = 0.0
        dir_correct_cnt = dir_total_cnt = inside_band_cnt = 0
        mean_actual = sum(b["close"] for b in slc) / max(len(slc), 1)

        for idx, b in enumerate(slc):
            prev_bar = bars[start_idx + idx - 1] if (start_idx + idx) > 0 else None
            actual = b["close"]
            pred = b["kalmanPredictedPrice"]
            band_half = 1.6 * b["kalmanPredStd"]
            band_upper = pred + band_half
            band_lower = max(0.0, pred - band_half)
            err_inr = actual - pred
            err_pct = (err_inr / actual) * 100.0 if actual > 0 else 0.0
            inside = band_lower <= actual <= band_upper

            dir_ok = True
            if prev_bar is not None:
                dir_total_cnt += 1
                act_m = actual - prev_bar["close"]
                pred_m = pred - prev_bar["close"]
                dir_ok = (act_m >= 0 and pred_m >= 0) or (act_m < 0 and pred_m < 0)
                if dir_ok:
                    dir_correct_cnt += 1

            abs_err_sum += abs(err_inr)
            sq_err_sum += err_inr * err_inr
            ape_sum += abs(err_pct)
            sst += (actual - mean_actual) ** 2
            if inside:
                inside_band_cnt += 1

            points.append(
                {
                    "symbol": sym,
                    "cycleDays": cycle_days,
                    "day": idx + 1,
                    "date": b["dateStr"],
                    "actualClose": round(actual, 2),
                    "predictedClose": round(pred, 2),
                    "kalmanFiltered": round(b["kalmanPrice"], 2),
                    "bandLower1_6Sigma": round(band_lower, 2),
                    "bandUpper1_6Sigma": round(band_upper, 2),
                    "errorINR": round(err_inr, 2),
                    "errorPct": round(err_pct, 2),
                    "directionCorrect": dir_ok,
                    "insideBand": inside,
                }
            )

        n = max(len(points), 1)
        last_bar = slc[-1] if slc else None
        last_actual = last_bar["close"] if last_bar else 0.0
        next_pred = (last_bar["kalmanPrice"] + last_bar["kalmanVelocity"]) if last_bar else 0.0
        next_drift = ((next_pred - last_actual) / last_actual) * 100.0 if last_actual > 0 else 0.0
        r_sq = (1.0 - sq_err_sum / sst) if sst > 1e-8 else 0.0

        out[sym] = {
            "symbol": sym,
            "cycleDays": cycle_days,
            "startDate": slc[0]["dateStr"] if slc else "",
            "endDate": last_bar["dateStr"] if last_bar else "",
            "tradingDays": len(points),
            "maeINR": round(abs_err_sum / n, 2),
            "rmseINR": round(math.sqrt(sq_err_sum / n), 2),
            "mapePct": round(ape_sum / n, 2),
            "rSquared": round(r_sq, 4),
            "directionalAccuracyPct": round((dir_correct_cnt / dir_total_cnt) * 100.0, 1) if dir_total_cnt > 0 else 0.0,
            "bandCoveragePct": round((inside_band_cnt / n) * 100.0, 1),
            "lastActualClose": round(last_actual, 2),
            "nextDayPredictedClose": round(next_pred, 2),
            "nextDayDriftPct": round(next_drift, 2),
            "points": points,
        }
    return out


# ==============================================================================
# CONSOLE REPORT & CSV EXPORT
# ==============================================================================
def export_csv(path: Path, rows: List[dict]) -> None:
    if not rows:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"  -> Saved {len(rows):,} rows to {path}")


def print_profile_section(profile_name: str, win: dict, preflight: dict, barrier_mode: str, max_rows: int = 25) -> None:
    m1, m2, bh = win["method1"], win["method2"], win["buyHold"]
    wf = preflight["walkForward"]
    p = STRATEGY_PROFILES[profile_name]
    sep = "=" * 102
    print(f"\n{sep}")
    print(f"PROFILE: {p['label'].upper()} | BARRIERS: {'200d ±' + str(p['slSigmaMultiplier']) + 'σ Dynamic' if barrier_mode == 'DYNAMIC_200D_SIGMA' else 'Fixed'}")
    print(sep)
    print(f"Pre-Flight Verdict : {preflight['verdict']} ({preflight['passCount']} PASS / {preflight['warnCount']} WARN / {preflight['failCount']} FAIL)")
    for gid, name, st, det in preflight["gates"]:
        print(f"  {gid} [{st:4s}] {name:28s} | {det}")

    print(f"\nActive {win['tradingDays']}-Day OOS Window ({win['startDate']} -> {win['endDate']}):")
    print(f"  {'Method':28s} | {'End Capital':>14s} | {'Net Ret':>8s} | {'Sharpe':>6s} | {'Max DD':>8s} | {'TP/SL/BE':>10s} | {'ML Blk':>6s}")
    print("  " + "-" * 94)
    print(f"  {'Option S (No ML Baseline)':28s} | {fmt_inr(m1['endingCapital']):>14s} | {fmt_pct(m1['netReturnPct']):>8s} | {m1['sharpeRatio']:6.2f} | {m1['maxDrawdownPct']:7.2f}% | {m1['targetHits']:2d}/{m1['stopLossHits']:2d}/{m1['breakevenLockExits']:2d}   | {0:6d}")
    print(f"  {'Option S+ (Hierarchical ML)':28s} | {fmt_inr(m2['endingCapital']):>14s} | {fmt_pct(m2['netReturnPct']):>8s} | {m2['sharpeRatio']:6.2f} | {m2['maxDrawdownPct']:7.2f}% | {m2['targetHits']:2d}/{m2['stopLossHits']:2d}/{m2['breakevenLockExits']:2d}   | {m2['falseBreakoutsBlocked']:6d}")
    print(f"  {'Buy & Hold (Equal-Weight)':28s} | {fmt_inr(bh['endingCapital']):>14s} | {fmt_pct(bh['netReturnPct']):>8s} | {bh['sharpeRatio']:6.2f} | {bh['maxDrawdownPct']:7.2f}% | {'N/A':>10s} | {'N/A':>6s}")

    print(f"\n{wf['cyclesEvaluated']}-Cycle Walk-Forward OOS ({wf['cycleDays']}d each): Option S+ {wf['m2Pos']}/{wf['cyclesEvaluated']} pos (Cum {fmt_pct(wf['m2Cum'])}, Worst {wf['m2Worst']:.2f}%) | Option S {fmt_pct(wf['m1Cum'])} | B&H {fmt_pct(wf['bhCum'])}")

    syms = sorted(win["thresholds"].keys())
    print(f"\nPer-Scrip 200d ±{p['slSigmaMultiplier']}σ Exit Bounds & Active OOS Breakdown (Showing {min(len(syms), max_rows)} of {len(syms)}):")
    tp_hdr = "Trail Stop" if p["useTrailingStop"] else "Upper TP"
    print(f"  {'Symbol':12s} | {'PosAvg±SD':>12s} | {'NegAvg±SD':>12s} | {'Lower SL':>9s} | {tp_hdr:>10s} | {'OOS E[R]':>8s} | {'M2 Ret':>8s}")
    print("  " + "-" * 86)
    for sym in syms[:max_rows]:
        th = win["thresholds"][sym]
        bs = th["barrierStats"]
        s2 = m2["stockSummaries"][sym]
        tp_txt = f"{p['trailingAtrMult']}xATR" if p["useTrailingStop"] else f"+{th['method2']['profitTargetPct']:.2f}%"
        pos_txt = f"+{bs['posAvgPct']:.2f}±{bs['posStdPct']:.2f}"
        neg_txt = f"{bs['negAvgPct']:.2f}±{bs['negStdPct']:.2f}"
        print(
            f"  {sym:12s} | {pos_txt:>12s} | {neg_txt:>12s} | {th['method2']['stopLossPct']:+8.2f}% | {tp_txt:>10s} | {fmt_pct(th['method2']['oosExpectedReturnPct']):>8s} | {fmt_pct(s2['netReturnPct']):>8s}"
        )


def print_two_year_comparison(comp: dict) -> None:
    d = comp["defensive"]
    g = comp["growth"]
    bh = comp["buyHold"]
    sep = "=" * 102
    print(f"\n{sep}")
    print(f"LIVE 2-YEAR ({comp['tradingDays']}d) STRICTLY OOS COMPARISON ({comp['startDate']} -> {comp['endDate']}) | Pool: {fmt_inr(comp['startingCapital'])}")
    print(sep)
    print(f"  {'Strategy Profile':30s} | {'End Capital':>14s} | {'2Y Return':>9s} | {'CAGR':>8s} | {'Sharpe':>6s} | {'Max DD':>8s} | {'50d Pos':>8s} | {'Avg Cash':>8s}")
    print("  " + "-" * 100)
    print(f"  {'Defensive Option S+ (10x50d)':30s} | {fmt_inr(d['endingCapital']):>14s} | {fmt_pct(d['netReturnPct']):>9s} | {fmt_pct(d['cagrPct']):>8s} | {d['sharpeRatio']:6.2f} | {d['maxDrawdownPct']:7.2f}% | {d['positiveCycles']:2d}/{d['totalCycles']:<2d}    | {d['avgCashPct']:6.1f}%")
    print(f"  {'Growth Option S+ (500d Trail)':30s} | {fmt_inr(g['endingCapital']):>14s} | {fmt_pct(g['netReturnPct']):>9s} | {fmt_pct(g['cagrPct']):>8s} | {g['sharpeRatio']:6.2f} | {g['maxDrawdownPct']:7.2f}% | {g['positiveCycles']:2d}/{g['totalCycles']:<2d}    | {g['avgCashPct']:6.1f}%")
    print(f"  {'Buy & Hold (Equal-Weight)':30s} | {fmt_inr(bh['endingCapital']):>14s} | {fmt_pct(bh['netReturnPct']):>9s} | {fmt_pct(bh['cagrPct']):>8s} | {bh['sharpeRatio']:6.2f} | {bh['maxDrawdownPct']:7.2f}% | {'N/A':>8s} | {'0.0%':>8s}")


def print_price_forecasts(pred50: Dict[str, dict], pred125: Dict[str, dict], max_rows: int = 25) -> None:
    sep = "=" * 102
    print(f"\n{sep}")
    print("ACTUAL VS. PREDICTED PRICE FORECAST (1-STEP-AHEAD CAUSAL KINEMATIC KALMAN — 50d & 125d CYCLES)")
    print(sep)
    syms = sorted(pred50.keys())
    for label, pmap in [("50-DAY CYCLE", pred50), ("125-DAY CYCLE", pred125)]:
        print(f"\n[{label}] (Showing {min(len(syms), max_rows)} of {len(syms)} Equities):")
        print(f"  {'Symbol':12s} | {'Last Actual':>11s} | {'T+1 Forecast':>12s} | {'Drift':>7s} | {'MAPE':>6s} | {'MAE':>8s} | {'R^2':>7s} | {'DirAcc':>7s} | {'±1.6σ Cov':>9s}")
        print("  " + "-" * 96)
        for sym in syms[:max_rows]:
            s = pmap[sym]
            print(
                f"  {sym:12s} | {s['lastActualClose']:11.2f} | {s['nextDayPredictedClose']:12.2f} | {fmt_pct(s['nextDayDriftPct']):>7s} | {s['mapePct']:5.2f}% | {s['maeINR']:8.2f} | {s['rSquared']:7.4f} | {s['directionalAccuracyPct']:6.1f}% | {s['bandCoveragePct']:8.1f}%"
            )


# ==============================================================================
# MAIN ENTRY POINT
# ==============================================================================
def main() -> None:
    ap = argparse.ArgumentParser(
        description="QuantSurvival Audit v3.0 — Defensive & Growth Option S+, 200d ±1.6σ Bounds, 2Y Backtest & 50d/125d Price Forecast"
    )
    ap.add_argument("--data-dir", help="Folder containing OHLCV CSV files (scans flat AND nested subfolders *.csv)")
    ap.add_argument("--data-file", nargs="+", help="One or more OHLCV CSV files")
    ap.add_argument("--profile", default="both", choices=["both", "defensive", "growth"], help="Strategy profile to run (default: both)")
    ap.add_argument("--barrier-mode", default="dynamic", choices=["dynamic", "fixed"], help="Exit barriers: dynamic (200d ±1.6σ/±1.8σ) or fixed (-5%/+8%) (default: dynamic)")
    ap.add_argument("--cycle-days", type=int, default=50, choices=[50, 125, 250], help="Active audit cycle length (default: 50)")
    ap.add_argument("--redeploy", default="auto", choices=["auto", "single-shot", "multi-trade"], help="Redeployment rule (default: auto -> single-shot for Defensive, multi-trade for Growth)")
    ap.add_argument("--capital-per-symbol", type=float, default=CAPITAL_PER_SYMBOL, help="Capital per equity in INR (default: 100000)")
    ap.add_argument("--total-capital", type=float, default=None, help="Optional fixed total portfolio capital in INR (overrides --capital-per-symbol)")
    ap.add_argument("--no-survival", action="store_true", help="Disable Actuarial Survival Gate S(5) >= 70%%")
    ap.add_argument("--skip-2yr", action="store_true", help="Skip 2-year 500d comparison for ultra-fast active-cycle-only runs")
    ap.add_argument("--export-dir", help="Directory to save full CSV outputs (2Y summary, per-stock bounds, walk-forward, 50d/125d forecasts)")
    ap.add_argument("--export-ledger", action="store_true", help="Also export trade ledger CSV inside --export-dir")
    args = ap.parse_args()

    t0 = time.time()
    csv_paths: List[Path] = []
    if args.data_dir:
        base_dir = Path(args.data_dir)
        if not base_dir.exists() or not base_dir.is_dir():
            print(f"Error: --data-dir '{args.data_dir}' does not exist or is not a folder.", file=sys.stderr)
            sys.exit(1)
        csv_paths.extend(sorted(p for p in base_dir.rglob("*.csv") if p.is_file()))
    if args.data_file:
        csv_paths.extend(Path(p) for p in args.data_file)
    if not csv_paths:
        default_p = Path(DEFAULT_CSV_FILE)
        if default_p.exists():
            csv_paths.append(default_p)
        else:
            print(
                f"Error: Pass --data-dir <folder_of_csvs> or --data-file <file.csv>. Default '{DEFAULT_CSV_FILE}' not found.",
                file=sys.stderr,
            )
            sys.exit(1)

    missing = [str(p) for p in csv_paths if not p.exists()]
    if missing:
        print(f"Error: File(s) not found: {', '.join(missing[:5])}", file=sys.stderr)
        sys.exit(1)

    print(f"Loading {len(csv_paths):,} CSV file(s)...")
    raw_by_sym = load_csv_files(csv_paths)
    symbols = sorted(raw_by_sym.keys())
    if not symbols:
        print("Error: Zero valid equities with >= 65 OHLCV rows found.", file=sys.stderr)
        sys.exit(1)

    print(f"Enriching {len(symbols):,} equities (Kinematic Kalman + EWMA Survival + Dual Momentum)...")
    enriched_by_sym: Dict[str, List[dict]] = {}
    bar_lookup_by_sym: Dict[str, Dict[int, dict]] = {}
    date_map: Dict[int, str] = {}
    for sym in symbols:
        enr = enrich_symbol_bars(raw_by_sym[sym])
        enriched_by_sym[sym] = enr
        bar_lookup_by_sym[sym] = {b["timestamp"]: b for b in enr}
        for b in enr:
            date_map[b["timestamp"]] = b["dateStr"]

    sorted_dates = sorted(date_map.items(), key=lambda kv: kv[0])
    all_ts = [kv[0] for kv in sorted_dates]
    all_dates = [kv[1] for kv in sorted_dates]

    starting_capital = args.total_capital if args.total_capital else (len(symbols) * args.capital_per_symbol)
    max_bars = max(len(enriched_by_sym[s]) for s in symbols)
    min_elig = 200 if max_bars >= 250 else min(20, int(max_bars * 0.2))
    eff_win_len = min(args.cycle_days, len(all_ts))
    w2_ts = all_ts[-eff_win_len:]
    w2_dates = all_dates[-eff_win_len:]

    survival_enabled = not args.no_survival
    exit_barrier_mode = "DYNAMIC_200D_SIGMA" if args.barrier_mode == "dynamic" else "FIXED_5_8"
    profiles_to_run = ["DEFENSIVE", "GROWTH"] if args.profile == "both" else [args.profile.upper()]

    print(
        f"Universe: {len(symbols):,} Equities | Date Range: {all_dates[0]} -> {all_dates[-1]} ({len(all_dates)} trading days) | Pool: {fmt_inr(starting_capital)}"
    )

    profile_results: Dict[str, Tuple[dict, dict]] = {}
    for prof in profiles_to_run:
        if args.redeploy == "auto":
            redeploy = "SINGLE_SHOT" if prof == "DEFENSIVE" else "MULTI_TRADE"
        else:
            redeploy = "SINGLE_SHOT" if args.redeploy == "single-shot" else "MULTI_TRADE"
        win = build_window_result(
            symbols, enriched_by_sym, bar_lookup_by_sym, w2_ts, w2_dates,
            starting_capital, survival_enabled, min_elig, redeploy, exit_barrier_mode, prof, args.export_ledger
        )
        preflight = run_preflight_audit(
            win, symbols, enriched_by_sym, bar_lookup_by_sym, all_ts, all_dates,
            starting_capital, survival_enabled, min_elig, args.cycle_days, redeploy, exit_barrier_mode, prof
        )
        profile_results[prof] = (win, preflight)
        print_profile_section(prof, win, preflight, exit_barrier_mode)

    two_yr = None
    if not args.skip_2yr:
        two_yr = compute_two_year_profile_comparison(
            symbols, enriched_by_sym, bar_lookup_by_sym, all_ts, all_dates,
            starting_capital, survival_enabled, min_elig, exit_barrier_mode
        )
        print_two_year_comparison(two_yr)

    pred50 = build_price_predictions_for_cycle(symbols, enriched_by_sym, 50)
    pred125 = build_price_predictions_for_cycle(symbols, enriched_by_sym, 125)
    print_price_forecasts(pred50, pred125)

    if args.export_dir:
        out_dir = Path(args.export_dir)
        print(f"\nExporting full CSV reports to: {out_dir.resolve()}")
        if two_yr:
            export_csv(
                out_dir / "summary_2yr_comparison.csv",
                [
                    {"strategy": "Defensive Option S+", "startDate": two_yr["startDate"], "endDate": two_yr["endDate"],
                     "tradingDays": two_yr["tradingDays"], "startingCapital": starting_capital,
                     "endingCapital": two_yr["defensive"]["endingCapital"], "netReturnPct": two_yr["defensive"]["netReturnPct"],
                     "cagrPct": two_yr["defensive"]["cagrPct"], "sharpeRatio": two_yr["defensive"]["sharpeRatio"],
                     "maxDrawdownPct": two_yr["defensive"]["maxDrawdownPct"],
                     "positive50dCycles": f"{two_yr['defensive']['positiveCycles']}/{two_yr['defensive']['totalCycles']}",
                     "avgCashPct": two_yr["defensive"]["avgCashPct"]},
                    {"strategy": "Growth Option S+", "startDate": two_yr["startDate"], "endDate": two_yr["endDate"],
                     "tradingDays": two_yr["tradingDays"], "startingCapital": starting_capital,
                     "endingCapital": two_yr["growth"]["endingCapital"], "netReturnPct": two_yr["growth"]["netReturnPct"],
                     "cagrPct": two_yr["growth"]["cagrPct"], "sharpeRatio": two_yr["growth"]["sharpeRatio"],
                     "maxDrawdownPct": two_yr["growth"]["maxDrawdownPct"],
                     "positive50dCycles": f"{two_yr['growth']['positiveCycles']}/{two_yr['growth']['totalCycles']}",
                     "avgCashPct": two_yr["growth"]["avgCashPct"]},
                    {"strategy": "Buy & Hold (Equal-Weight)", "startDate": two_yr["startDate"], "endDate": two_yr["endDate"],
                     "tradingDays": two_yr["tradingDays"], "startingCapital": starting_capital,
                     "endingCapital": two_yr["buyHold"]["endingCapital"], "netReturnPct": two_yr["buyHold"]["netReturnPct"],
                     "cagrPct": two_yr["buyHold"]["cagrPct"], "sharpeRatio": two_yr["buyHold"]["sharpeRatio"],
                     "maxDrawdownPct": two_yr["buyHold"]["maxDrawdownPct"],
                     "positive50dCycles": "N/A", "avgCashPct": 0.0},
                ],
            )

        wf_rows: List[dict] = []
        ledger_all: List[dict] = []
        for prof, (win, pf) in profile_results.items():
            wf_rows.extend(pf["walkForward"]["cycles"])
            stock_rows = []
            for sym in symbols:
                th = win["thresholds"][sym]
                bs = th["barrierStats"]
                s1 = win["method1"]["stockSummaries"][sym]
                s2 = win["method2"]["stockSummaries"][sym]
                stock_rows.append(
                    {
                        "symbol": sym,
                        "profile": prof,
                        "lookbackDays": bs["lookbackDays"],
                        "posCount": bs["posCount"],
                        "posAvgPct": bs["posAvgPct"],
                        "posStdPct": bs["posStdPct"],
                        "negCount": bs["negCount"],
                        "negAvgPct": bs["negAvgPct"],
                        "negStdPct": bs["negStdPct"],
                        "sigmaMult": bs["sigmaMultiplier"],
                        "lowerStopLossPct": th["method2"]["stopLossPct"],
                        "upperProfitTargetPct": "2.5xATR_TRAIL" if prof == "GROWTH" else th["method2"]["profitTargetPct"],
                        "trainTrades": th["method2"]["trainingSampleCount"],
                        "oosHitRatePct": th["method2"]["tripleBarrierHitRatePct"],
                        "oosExpectedReturnPct": th["method2"]["oosExpectedReturnPct"],
                        "m1ReturnPct": round(s1["netReturnPct"], 2),
                        "m2ReturnPct": round(s2["netReturnPct"], 2),
                        "m2PnlINR": round(s2["pnlINR"], 2),
                        "m2TP": s2["targetHitCount"],
                        "m2SL": s2["stopLossCount"],
                        "m2BE": s2["breakevenCount"],
                        "mlBlocked": s2["falseBreakoutsBlocked"],
                    }
                )
            export_csv(out_dir / f"per_stock_barriers_{prof.lower()}.csv", stock_rows)
            if args.export_ledger:
                ledger_all.extend(win["method1"]["ledger"])
                ledger_all.extend(win["method2"]["ledger"])

        export_csv(out_dir / "walk_forward_cycles.csv", wf_rows)
        if args.export_ledger and ledger_all:
            export_csv(out_dir / "trade_ledger_active.csv", ledger_all)

        forecast_summary_rows = []
        daily50_rows = []
        daily125_rows = []
        for sym in symbols:
            for cyc_map, daily_bucket in ((pred50, daily50_rows), (pred125, daily125_rows)):
                s = cyc_map[sym]
                forecast_summary_rows.append(
                    {
                        "symbol": sym,
                        "cycleDays": s["cycleDays"],
                        "startDate": s["startDate"],
                        "endDate": s["endDate"],
                        "tradingDays": s["tradingDays"],
                        "lastActualClose": s["lastActualClose"],
                        "nextDayPredictedClose": s["nextDayPredictedClose"],
                        "nextDayDriftPct": s["nextDayDriftPct"],
                        "maeINR": s["maeINR"],
                        "rmseINR": s["rmseINR"],
                        "mapePct": s["mapePct"],
                        "rSquared": s["rSquared"],
                        "directionalAccuracyPct": s["directionalAccuracyPct"],
                        "bandCoverage1_6SigmaPct": s["bandCoveragePct"],
                    }
                )
                daily_bucket.extend(s["points"])
        export_csv(out_dir / "price_forecast_summary.csv", forecast_summary_rows)
        export_csv(out_dir / "price_forecast_daily_50d.csv", daily50_rows)
        export_csv(out_dir / "price_forecast_daily_125d.csv", daily125_rows)

    print(f"\nCompleted in {time.time() - t0:.2f}s.")


if __name__ == "__main__":
    main()
