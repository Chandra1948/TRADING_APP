import { RawBar } from './types';

export type V4VariantKey = 'CORE_MOMENTUM' | 'REGIME_MOMENTUM' | 'DEFENSIVE_LOWVOL';
export type V4WindowKey = 'full' | 'twoYear' | 'active50d';

export interface V4Config {
  costBps: number;
  rebalanceDays: number;
  topK: number;
  holdRank: number;
  minPrice: number;
  minTurnoverCr: number;
  capitalPerSymbol: number;
}

export const DEFAULT_V4_CONFIG: V4Config = {
  costBps: 40,
  rebalanceDays: 21,
  topK: 20,
  holdRank: 50,
  minPrice: 20,
  minTurnoverCr: 2.0,
  capitalPerSymbol: 100_000,
};

export interface V4HygieneEntry {
  symbol: string;
  action: 'DROPPED_SHORT' | 'TRIMMED_PRE_JUMP' | 'QUARANTINED';
  date: string;
  detail: string;
}

export interface V4TradeRow {
  variant: V4VariantKey;
  symbol: string;
  entryDate: string;
  exitDate: string;
  holdDays: number;
  entryPx: number;
  exitPx: number;
  shares: number;
  grossRetPct: number;
  netRetPct: number;
  pnlNetINR: number;
  exitReason: string;
}

export interface V4EquityPoint {
  date: string;
  equity: number;
  cashPct: number;
  holdings: number;
}

export interface V4WindowStats {
  startDate: string;
  endDate: string;
  days: number;
  years: number;
  startEquity: number;
  endEquity: number;
  totalReturnPct: number;
  cagrPct: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  maxDDPct: number;
  avgCashPct: number;
  tradesCount: number;
  tradesPerYear: number;
  winRatePct: number;
  avgWinPct: number;
  avgLossPct: number;
  profitFactor: number;
  avgHoldDays: number;
  pos50d: string;
}

export interface V4VariantSummaryRow {
  variant: V4VariantKey | 'BUY_HOLD';
  label: string;
  shortLabel: string;
  grossCagrPct: number;
  netCagrPct: number;
  grossTotalRetPct: number;
  netTotalRetPct: number;
  costDragCagrPct: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  maxDDPct: number;
  tradesCount: number;
  tradesPerYear: number;
  winRatePct: number;
  avgWinPct: number;
  avgLossPct: number;
  profitFactor: number;
  avgHoldDays: number;
  avgCashPct: number;
  pos50d: string;
  endEquityINR: number;
  startEquityINR: number;
}

export interface V4YearlyRow {
  year: string;
  v1Ret: number | null;
  v1DD: number | null;
  v2Ret: number | null;
  v2DD: number | null;
  v3Ret: number | null;
  v3DD: number | null;
  bhRet: number | null;
  bhDD: number | null;
}

export interface V4ScorecardCheck {
  label: string;
  detail: string;
  passed: boolean;
}

export interface V4ScorecardResult {
  variant: V4VariantKey;
  label: string;
  verdict: 'COMMERCIAL GO' | 'PROMISING — TUNE' | 'NO-GO';
  passCount: number;
  checks: V4ScorecardCheck[];
}

export interface V4AuditReport {
  config: V4Config;
  effectiveTopK: number;
  effectiveHoldRank: number;
  symbolCount: number;
  symbols: string[];
  startingCapital: number;
  hygieneLog: V4HygieneEntry[];
  windows: Record<
    V4WindowKey,
    {
      title: string;
      startDate: string;
      endDate: string;
      days: number;
      years: number;
      rows: V4VariantSummaryRow[];
      equitySeries: {
        date: string;
        v1: number;
        v2: number;
        v3: number;
        bh: number;
        v2CashPct: number;
        b200Pct: number;
      }[];
      scorecards: V4ScorecardResult[];
    }
  >;
  yearlyBreakdown: V4YearlyRow[];
  trades: V4TradeRow[];
}

interface FeatureBar {
  symbol: string;
  date: string;
  ts: number;
  idx: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema21: number;
  ema50: number;
  ema200: number;
  atr20: number;
  vol63: number;
  vol126: number;
  downVol126: number;
  ret5d: number;
  ret3mSkip: number;
  ret6mSkip: number;
  ret12mSkip: number;
  smoothness: number;
  distHigh252: number;
  medTurnover: number;
  momScore: number;
  lowVolScore: number;
}

interface RegimeDay {
  elig: number;
  b200: number;
  b50: number;
  idxVal: number;
  idxDma100: number;
  idxBull: boolean;
}

interface VariantSpec {
  label: string;
  shortLabel: string;
  scoreKey: 'momScore' | 'lowVolScore';
  useRegimeShield: boolean;
  catastropheStopPct: number;
  useTrailStop: boolean;
  trailArmPct: number;
  trailAtrMult: number;
  minDistHigh252: number;
  maxVol126: number;
  maxRet5d: number;
  requireEma50Gt200: boolean;
  exitBelowEma200: boolean;
  breadthFull: number;
  breadthFloor: number;
}

const RISK_FREE_RATE_PCT = 6.5;
const FD_HURDLE_PCT = 7.0;
const TRADING_DAYS_PER_YEAR = 250;
const WARMUP_BARS = 260;

const VARIANT_SPECS: Record<V4VariantKey, VariantSpec> = {
  CORE_MOMENTUM: {
    label: 'V1: Institutional Momentum (Full Invest)',
    shortLabel: 'V1 Core Momentum',
    scoreKey: 'momScore',
    useRegimeShield: false,
    catastropheStopPct: -22.0,
    useTrailStop: false,
    trailArmPct: 999.0,
    trailAtrMult: 4.0,
    minDistHigh252: 0.75,
    maxVol126: 0.85,
    maxRet5d: 0.18,
    requireEma50Gt200: false,
    exitBelowEma200: true,
    breadthFull: 0.0,
    breadthFloor: 0.0,
  },
  REGIME_MOMENTUM: {
    label: 'V2: Regime-Shielded Momentum (Growth)',
    shortLabel: 'V2 Regime Momentum',
    scoreKey: 'momScore',
    useRegimeShield: true,
    catastropheStopPct: -20.0,
    useTrailStop: false,
    trailArmPct: 999.0,
    trailAtrMult: 3.5,
    minDistHigh252: 0.78,
    maxVol126: 0.75,
    maxRet5d: 0.16,
    requireEma50Gt200: false,
    exitBelowEma200: true,
    breadthFull: 0.55,
    breadthFloor: 0.30,
  },
  DEFENSIVE_LOWVOL: {
    label: 'V3: Low-Vol Quality Momentum (Defensive)',
    shortLabel: 'V3 Defensive Low-Vol',
    scoreKey: 'lowVolScore',
    useRegimeShield: true,
    catastropheStopPct: -14.0,
    useTrailStop: true,
    trailArmPct: 18.0,
    trailAtrMult: 3.5,
    minDistHigh252: 0.82,
    maxVol126: 0.48,
    maxRet5d: 0.12,
    requireEma50Gt200: true,
    exitBelowEma200: true,
    breadthFull: 0.60,
    breadthFloor: 0.35,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function cleanAndQuarantine(
  barsBySymbol: Record<string, RawBar[]>,
  minRows = 265,
  jumpRatioLimit = 2.5
): { clean: Record<string, RawBar[]>; hygieneLog: V4HygieneEntry[] } {
  const clean: Record<string, RawBar[]> = {};
  const hygieneLog: V4HygieneEntry[] = [];

  for (const sym of Object.keys(barsBySymbol).sort()) {
    const sorted = [...barsBySymbol[sym]].sort((a, b) => a.timestamp - b.timestamp);
    if (sorted.length < minRows) {
      hygieneLog.push({
        symbol: sym,
        action: 'DROPPED_SHORT',
        date: '',
        detail: `Only ${sorted.length} bars (< ${minRows})`,
      });
      continue;
    }

    let lastBadIdx = -1;
    let badDetail = '';
    for (let i = 1; i < sorted.length; i++) {
      const prevC = sorted[i - 1].close;
      const currC = sorted[i].close;
      const ratio = prevC > 0 ? currC / prevC : 1.0;
      if (ratio >= jumpRatioLimit || ratio <= 1.0 / jumpRatioLimit) {
        lastBadIdx = i;
        badDetail = `${sorted[i].dateStr}: ₹${prevC.toFixed(2)} -> ₹${currC.toFixed(2)} (${ratio.toFixed(2)}x)`;
      }
    }

    if (lastBadIdx !== -1) {
      const trimmed = sorted.slice(lastBadIdx);
      if (trimmed.length >= minRows) {
        hygieneLog.push({
          symbol: sym,
          action: 'TRIMMED_PRE_JUMP',
          date: sorted[lastBadIdx].dateStr,
          detail: `Removed ${lastBadIdx} pre-jump bars (${badDetail}); kept ${trimmed.length} clean bars`,
        });
        clean[sym] = trimmed;
      } else {
        hygieneLog.push({
          symbol: sym,
          action: 'QUARANTINED',
          date: sorted[lastBadIdx].dateStr,
          detail: `Unadjusted jump (${badDetail}); insufficient post-jump history`,
        });
      }
      continue;
    }

    clean[sym] = sorted;
  }

  return { clean, hygieneLog };
}

function computeSymbolFeatures(bars: RawBar[]): FeatureBar[] {
  const n = bars.length;
  const out: FeatureBar[] = new Array(n);

  const a21 = 2.0 / 22.0;
  const a50 = 2.0 / 51.0;
  const a200 = 2.0 / 201.0;

  let ema21 = bars[0].close;
  let ema50 = bars[0].close;
  let ema200 = bars[0].close;
  let atr20 = Math.max(bars[0].high - bars[0].low, bars[0].close * 0.02);

  const closes = new Float64Array(n);
  const highs = new Float64Array(n);
  const turnovers = new Float64Array(n);
  const dailyRets = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    closes[i] = bars[i].close;
    highs[i] = bars[i].high;
    turnovers[i] = bars[i].close * bars[i].volume;
    if (i > 0 && closes[i - 1] > 0) {
      dailyRets[i] = (closes[i] - closes[i - 1]) / closes[i - 1];
    }
  }

  const retPs = new Float64Array(n + 1);
  const ret2Ps = new Float64Array(n + 1);
  const neg2Ps = new Float64Array(n + 1);
  const pos20Ps = new Int32Array(n + 1);

  for (let i = 0; i < n; i++) {
    const r = dailyRets[i];
    retPs[i + 1] = retPs[i] + r;
    ret2Ps[i + 1] = ret2Ps[i] + r * r;
    neg2Ps[i + 1] = neg2Ps[i] + (r < 0 ? r * r : 0);
    pos20Ps[i + 1] = pos20Ps[i] + (i >= 20 && closes[i] > closes[i - 20] ? 1 : 0);
  }

  const sqrt250 = Math.sqrt(TRADING_DAYS_PER_YEAR);

  const rollVol = (i: number, win: number): number => {
    if (i < win) return 0.30;
    const s1 = retPs[i + 1] - retPs[i + 1 - win];
    const s2 = ret2Ps[i + 1] - ret2Ps[i + 1 - win];
    const mean = s1 / win;
    const variance = Math.max(s2 / win - mean * mean, 1e-8);
    return Math.max(Math.sqrt(variance) * sqrt250, 0.14);
  };

  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const c = b.close;
    const h = b.high;
    const lo = b.low;

    if (i > 0) {
      const prevC = closes[i - 1];
      ema21 = a21 * c + (1.0 - a21) * ema21;
      ema50 = a50 * c + (1.0 - a50) * ema50;
      ema200 = a200 * c + (1.0 - a200) * ema200;
      const tr = Math.max(h - lo, Math.abs(h - prevC), Math.abs(lo - prevC));
      atr20 = (19.0 * atr20 + tr) / 20.0;
    }

    const vol63 = rollVol(i, 63);
    const vol126 = rollVol(i, 126);

    let downVol126 = 0.25;
    if (i >= 126) {
      const dVar = Math.max((neg2Ps[i + 1] - neg2Ps[i + 1 - 126]) / 126.0, 1e-8);
      downVol126 = Math.max(Math.sqrt(dVar) * sqrt250, 0.12);
    }

    const cSkip = i >= 5 ? closes[i - 5] : c;
    const ret5d = i >= 5 && closes[i - 5] > 0 ? c / closes[i - 5] - 1.0 : 0.0;
    const ret3mSkip = i >= 63 && closes[i - 63] > 0 ? cSkip / closes[i - 63] - 1.0 : 0.0;
    const ret6mSkip = i >= 126 && closes[i - 126] > 0 ? cSkip / closes[i - 126] - 1.0 : 0.0;
    const ret12mSkip = i >= 252 && closes[i - 252] > 0 ? cSkip / closes[i - 252] - 1.0 : 0.0;

    const smoothness = i >= 146 ? (pos20Ps[i + 1] - pos20Ps[i + 1 - 126]) / 126.0 : 0.5;

    let high252 = highs[i];
    const hStart = Math.max(0, i - 251);
    for (let k = hStart; k <= i; k++) {
      if (highs[k] > high252) high252 = highs[k];
    }
    const distHigh252 = high252 > 0 ? c / high252 : 1.0;

    let medTurnover = turnovers[i];
    if (i >= 19) {
      const slice: number[] = [];
      for (let k = i - 19; k <= i; k++) slice.push(turnovers[k]);
      slice.sort((a, b2) => a - b2);
      medTurnover = 0.5 * (slice[9] + slice[10]);
    }

    const momScore =
      (0.45 * (ret12mSkip / vol126) + 0.35 * (ret6mSkip / vol126) + 0.20 * (ret3mSkip / vol63)) *
      (0.50 + 0.50 * smoothness);

    const lowVolScore =
      (0.50 * (ret12mSkip / Math.pow(downVol126, 1.35)) +
        0.50 * (ret6mSkip / Math.pow(vol126, 1.35))) *
      (0.40 + 0.60 * smoothness);

    out[i] = {
      symbol: b.symbol,
      date: b.dateStr,
      ts: b.timestamp,
      idx: i,
      open: b.open,
      high: h,
      low: lo,
      close: c,
      volume: b.volume,
      ema21,
      ema50,
      ema200,
      atr20,
      vol63,
      vol126,
      downVol126,
      ret5d,
      ret3mSkip,
      ret6mSkip,
      ret12mSkip,
      smoothness,
      distHigh252,
      medTurnover,
      momScore,
      lowVolScore,
    };
  }

  return out;
}

function computeUniverseRegimeSeries(
  symbols: string[],
  aligned: Record<string, (FeatureBar | null)[]>,
  tLen: number,
  minPrice: number,
  minTurnoverInr: number,
  hasVolume: boolean
): RegimeDay[] {
  const regime: RegimeDay[] = new Array(tLen);
  let idxVal = 100.0;
  const idxHist: number[] = [];
  const prevCloses: Record<string, number> = {};

  for (let d = 0; d < tLen; d++) {
    let elig = 0;
    let above200 = 0;
    let above50 = 0;
    let retSum = 0.0;
    let retCnt = 0;

    for (const sym of symbols) {
      const b = aligned[sym][d];
      if (!b) continue;
      const pc = prevCloses[sym];
      if (pc !== undefined && pc > 0) {
        const r = (b.close - pc) / pc;
        if (r >= -0.35 && r <= 0.35) {
          retSum += r;
          retCnt++;
        }
      }
      prevCloses[sym] = b.close;

      if (b.idx < WARMUP_BARS) continue;
      if (b.close < minPrice) continue;
      if (hasVolume && b.medTurnover < minTurnoverInr) continue;
      elig++;
      if (b.close > b.ema200) above200++;
      if (b.close > b.ema50) above50++;
    }

    if (retCnt > 0) idxVal *= 1.0 + retSum / retCnt;
    idxHist.push(idxVal);
    const start100 = Math.max(0, d - 99);
    let sum100 = 0;
    for (let k = start100; k <= d; k++) sum100 += idxHist[k];
    const dma100 = sum100 / Math.min(d + 1, 100);

    regime[d] = {
      elig,
      b200: elig > 0 ? above200 / elig : 0.0,
      b50: elig > 0 ? above50 / elig : 0.0,
      idxVal,
      idxDma100: dma100,
      idxBull: idxVal >= dma100,
    };
  }

  return regime;
}

interface ActivePosition {
  shares: number;
  entryPx: number;
  entryNetCost: number;
  entryDay: number;
  entryDate: string;
  peakHigh: number;
  stopPrice: number;
  trailArmed: boolean;
}

function simulateVariant(
  variantKey: V4VariantKey,
  symbols: string[],
  aligned: Record<string, (FeatureBar | null)[]>,
  dates: string[],
  regimeSeries: RegimeDay[],
  startDayIdx: number,
  startingCapital: number,
  topK: number,
  holdRank: number,
  rebalanceDays: number,
  costBpsRoundtrip: number,
  minPrice: number,
  minTurnoverInr: number,
  hasVolume: boolean
): { equityCurve: V4EquityPoint[]; trades: V4TradeRow[] } {
  const cfg = VARIANT_SPECS[variantKey];
  const tLen = dates.length;
  const dailyTbill = RISK_FREE_RATE_PCT / 100.0 / TRADING_DAYS_PER_YEAR;
  const oneWayCost = costBpsRoundtrip / 2.0 / 10_000.0;

  let freeCash = startingCapital;
  const positions: Record<string, ActivePosition> = {};
  const lastClose: Record<string, number> = {};
  const missingStreak: Record<string, number> = {};
  for (const s of symbols) missingStreak[s] = 0;

  let pendingSells: [string, string][] = [];
  let pendingBuys: [string, number][] = [];

  const eqCurve: V4EquityPoint[] = [];
  const trades: V4TradeRow[] = [];
  let rebalanceCounter = 0;

  for (let d = startDayIdx; d < tLen; d++) {
    if (d > startDayIdx && freeCash > 0) {
      freeCash += freeCash * dailyTbill;
    }

    for (const sym of symbols) {
      const b = aligned[sym][d];
      if (!b) {
        missingStreak[sym]++;
      } else {
        missingStreak[sym] = 0;
        lastClose[sym] = b.close;
      }
    }

    // 1. Queued sells execute at today's OPEN (T+1 Open)
    if (pendingSells.length > 0) {
      for (const [sym, reason] of pendingSells) {
        const pos = positions[sym];
        if (!pos) continue;
        const b = aligned[sym][d];
        const execPx = b ? b.open : lastClose[sym] ?? pos.entryPx;
        const grossVal = pos.shares * execPx;
        const costInr = grossVal * oneWayCost;
        const netProceeds = grossVal - costInr;
        freeCash += netProceeds;

        trades.push({
          variant: variantKey,
          symbol: sym,
          entryDate: pos.entryDate,
          exitDate: dates[d],
          holdDays: d - pos.entryDay,
          entryPx: round2(pos.entryPx),
          exitPx: round2(execPx),
          shares: pos.shares,
          grossRetPct: round2(((execPx - pos.entryPx) / pos.entryPx) * 100.0),
          netRetPct: round2(((netProceeds - pos.entryNetCost) / pos.entryNetCost) * 100.0),
          pnlNetINR: round2(netProceeds - pos.entryNetCost),
          exitReason: reason,
        });
        delete positions[sym];
      }
      pendingSells = [];
    }

    // 2. Queued buys execute at today's OPEN (T+1 Open)
    if (pendingBuys.length > 0 && freeCash > 1000.0) {
      let openInv = 0.0;
      for (const [sym, pos] of Object.entries(positions)) {
        const b = aligned[sym][d];
        const px = b ? b.open : lastClose[sym] ?? pos.entryPx;
        openInv += pos.shares * px;
      }
      const totalOpenEq = freeCash + openInv;

      for (const [sym, targetW] of pendingBuys) {
        if (positions[sym]) continue;
        const b = aligned[sym][d];
        if (!b || b.open <= 0) continue;
        const execPx = b.open;
        const prevB = d > 0 ? aligned[sym][d - 1] : null;
        if (prevB && prevB.close > 0 && execPx / prevB.close - 1.0 > 0.08) continue;

        const alloc = Math.min(totalOpenEq * targetW, freeCash);
        if (alloc < Math.max(2.0 * execPx, 1000.0)) continue;
        const unitCostPx = execPx * (1.0 + oneWayCost);
        const shares = Math.floor(alloc / unitCostPx);
        if (shares < 1) continue;
        const grossCost = shares * execPx;
        const costInr = grossCost * oneWayCost;
        const netCost = grossCost + costInr;
        if (netCost > freeCash) continue;
        freeCash -= netCost;

        positions[sym] = {
          shares,
          entryPx: execPx,
          entryNetCost: netCost,
          entryDay: d,
          entryDate: dates[d],
          peakHigh: Math.max(execPx, b.high),
          stopPrice: execPx * (1.0 + cfg.catastropheStopPct / 100.0),
          trailArmed: false,
        };
      }
      pendingBuys = [];
    }

    // 3. Intraday Catastrophe Stop & Optional Trailing Stop
    const regToday = regimeSeries[d];
    for (const sym of Object.keys(positions)) {
      const pos = positions[sym];
      const b = aligned[sym][d];
      if (missingStreak[sym] >= 5) {
        const execPx = lastClose[sym] ?? pos.entryPx;
        const grossVal = pos.shares * execPx;
        const netProceeds = grossVal * (1.0 - oneWayCost);
        freeCash += netProceeds;
        trades.push({
          variant: variantKey,
          symbol: sym,
          entryDate: pos.entryDate,
          exitDate: dates[d],
          holdDays: Math.max(1, d - pos.entryDay),
          entryPx: round2(pos.entryPx),
          exitPx: round2(execPx),
          shares: pos.shares,
          grossRetPct: round2(((execPx - pos.entryPx) / pos.entryPx) * 100.0),
          netRetPct: round2(((netProceeds - pos.entryNetCost) / pos.entryNetCost) * 100.0),
          pnlNetINR: round2(netProceeds - pos.entryNetCost),
          exitReason: 'HALT_MISSING',
        });
        delete positions[sym];
        continue;
      }
      if (!b) continue;

      if (d > pos.entryDay) {
        if (b.low <= pos.stopPrice) {
          const execPx = Math.min(b.open, pos.stopPrice);
          const grossVal = pos.shares * execPx;
          const netProceeds = grossVal * (1.0 - oneWayCost);
          freeCash += netProceeds;
          trades.push({
            variant: variantKey,
            symbol: sym,
            entryDate: pos.entryDate,
            exitDate: dates[d],
            holdDays: d - pos.entryDay,
            entryPx: round2(pos.entryPx),
            exitPx: round2(execPx),
            shares: pos.shares,
            grossRetPct: round2(((execPx - pos.entryPx) / pos.entryPx) * 100.0),
            netRetPct: round2(((netProceeds - pos.entryNetCost) / pos.entryNetCost) * 100.0),
            pnlNetINR: round2(netProceeds - pos.entryNetCost),
            exitReason: pos.trailArmed ? 'CHANDELIER_TRAIL' : 'CATASTROPHE_STOP',
          });
          delete positions[sym];
          continue;
        }

        if (b.high > pos.peakHigh) pos.peakHigh = b.high;
        if (cfg.useTrailStop) {
          if (pos.peakHigh >= pos.entryPx * (1.0 + cfg.trailArmPct / 100.0)) {
            pos.trailArmed = true;
          }
          if (pos.trailArmed) {
            const beFloor = pos.entryPx * 1.02;
            const chandelier = pos.peakHigh - cfg.trailAtrMult * b.atr20;
            pos.stopPrice = Math.max(pos.stopPrice, beFloor, chandelier);
          }
        }
      }
    }

    // 4. Periodic Rebalance Decision at Close -> Queued for T+1 Open
    const isRebalDay = rebalanceCounter % rebalanceDays === 0 && d < tLen - 1;
    rebalanceCounter++;

    if (isRebalDay) {
      let targetExposureCap = 1.0;
      if (cfg.useRegimeShield) {
        const b200 = regToday.b200;
        if (b200 < cfg.breadthFloor) {
          targetExposureCap = 0.0;
        } else if (b200 >= cfg.breadthFull && regToday.idxBull) {
          targetExposureCap = 1.0;
        } else {
          const span = Math.max(cfg.breadthFull - cfg.breadthFloor, 0.05);
          const rawFrac = clamp((b200 - cfg.breadthFloor) / span, 0.0, 1.0);
          targetExposureCap = 0.25 + 0.75 * rawFrac;
          if (!regToday.idxBull) targetExposureCap = Math.min(targetExposureCap, 0.55);
        }
      }

      const allRanked: { score: number; sym: string; b: FeatureBar }[] = [];
      for (const sym of symbols) {
        const b = aligned[sym][d];
        if (!b || b.idx < WARMUP_BARS) continue;
        if (b.close < minPrice) continue;
        if (hasVolume && b.medTurnover < minTurnoverInr) continue;
        allRanked.push({ score: b[cfg.scoreKey], sym, b });
      }
      allRanked.sort((a, b2) => b2.score - a.score || a.sym.localeCompare(b2.sym));

      const fullRankMap: Record<string, number> = {};
      allRanked.forEach((item, idx) => {
        fullRankMap[item.sym] = idx + 1;
      });

      const heldAfterSells = new Set(Object.keys(positions));
      for (const sym of Object.keys(positions)) {
        const b = aligned[sym][d];
        if (!b) continue;
        const r = fullRankMap[sym] ?? 999999;
        if (cfg.exitBelowEma200 && b.close < b.ema200) {
          pendingSells.push([sym, 'EMA200_BREAK']);
          heldAfterSells.delete(sym);
        } else if (r > holdRank) {
          pendingSells.push([sym, 'RANK_ROTATION']);
          heldAfterSells.delete(sym);
        }
      }

      if (cfg.useRegimeShield && targetExposureCap < 0.05 && heldAfterSells.size > 0) {
        const sortedHeld = Array.from(heldAfterSells).sort(
          (a, b2) => (fullRankMap[b2] ?? 999999) - (fullRankMap[a] ?? 999999)
        );
        for (const sym of sortedHeld) {
          if ((fullRankMap[sym] ?? 999999) > Math.max(3, Math.floor(topK / 3))) {
            pendingSells.push([sym, 'REGIME_BEAR_EXIT']);
            heldAfterSells.delete(sym);
          }
        }
      }

      const maxSlots = Math.max(0, Math.round(topK * targetExposureCap));
      const openSlots = Math.max(0, maxSlots - heldAfterSells.size);

      if (openSlots > 0 && targetExposureCap > 0.0) {
        const candidates: { sym: string; b: FeatureBar }[] = [];
        for (const item of allRanked) {
          if (heldAfterSells.has(item.sym) || positions[item.sym]) continue;
          const b = item.b;
          if (b.close <= b.ema200) continue;
          if (cfg.requireEma50Gt200 && b.ema50 <= b.ema200) continue;
          if (b.ret6mSkip <= 0.0 && b.ret12mSkip <= 0.0) continue;
          if (b.distHigh252 < cfg.minDistHigh252) continue;
          if (b.vol126 > cfg.maxVol126) continue;
          if (b.ret5d > cfg.maxRet5d) continue;
          candidates.push({ sym: item.sym, b });
          if (candidates.length >= openSlots) break;
        }

        if (candidates.length > 0) {
          let keptInv = 0;
          for (const s of heldAfterSells) {
            const sb = aligned[s][d];
            keptInv += positions[s].shares * (sb ? sb.close : lastClose[s] ?? positions[s].entryPx);
          }
          let curInv = 0;
          for (const [s, pos] of Object.entries(positions)) {
            const sb = aligned[s][d];
            curInv += pos.shares * (sb ? sb.close : lastClose[s] ?? pos.entryPx);
          }
          const totEqEst = freeCash + curInv;
          const remCapFrac = Math.max(0.0, targetExposureCap - keptInv / Math.max(totEqEst, 1.0));
          if (remCapFrac > 0.02) {
            const invVols = candidates.map((c) => 1.0 / Math.max(c.b.vol63, 0.16));
            const ivSum = invVols.reduce((acc, v) => acc + v, 0);
            const perSlotCap = Math.min(0.25, Math.max(0.08, 1.5 / Math.max(topK, 1)));
            candidates.forEach((c, idx) => {
              const w = Math.min(perSlotCap, remCapFrac * (invVols[idx] / Math.max(ivSum, 1e-9)));
              if (w >= 0.015) pendingBuys.push([c.sym, w]);
            });
          }
        }
      }
    }

    // 5. Daily Mark-to-Market
    let invVal = 0;
    for (const [sym, pos] of Object.entries(positions)) {
      const b = aligned[sym][d];
      invVal += pos.shares * (b ? b.close : lastClose[sym] ?? pos.entryPx);
    }
    const totEq = freeCash + invVal;
    const cashPct = totEq > 0 ? (freeCash / totEq) * 100.0 : 100.0;
    eqCurve.push({
      date: dates[d],
      equity: totEq,
      cashPct,
      holdings: Object.keys(positions).length,
    });
  }

  return { equityCurve: eqCurve, trades };
}

function simulateBuyHold(
  symbols: string[],
  aligned: Record<string, (FeatureBar | null)[]>,
  dates: string[],
  startDayIdx: number,
  startingCapital: number
): V4EquityPoint[] {
  let activeSyms = symbols.filter((s) => aligned[s][startDayIdx] !== null);
  if (activeSyms.length === 0) activeSyms = symbols;
  const alloc = startingCapital / Math.max(activeSyms.length, 1);

  const shares: Record<string, number> = {};
  const reserves: Record<string, number> = {};
  const lastPx: Record<string, number> = {};

  for (const sym of activeSyms) {
    let p0 = 100.0;
    for (let k = startDayIdx; k < dates.length; k++) {
      const b = aligned[sym][k];
      if (b) {
        p0 = b.close;
        break;
      }
    }
    const sh = Math.floor(alloc / p0);
    shares[sym] = sh;
    reserves[sym] = alloc - sh * p0;
    lastPx[sym] = p0;
  }

  const curve: V4EquityPoint[] = [];
  for (let d = startDayIdx; d < dates.length; d++) {
    let eq = 0;
    for (const sym of activeSyms) {
      const b = aligned[sym][d];
      if (b) lastPx[sym] = b.close;
      eq += shares[sym] * lastPx[sym] + reserves[sym];
    }
    curve.push({ date: dates[d], equity: eq, cashPct: 0, holdings: activeSyms.length });
  }
  return curve;
}

function computeCurveStats(
  curve: V4EquityPoint[],
  trades: V4TradeRow[] = [],
  startDate?: string
): V4WindowStats {
  const slc = startDate ? curve.filter((pt) => pt.date >= startDate) : curve;
  if (slc.length < 2) {
    return {
      startDate: slc[0]?.date || '',
      endDate: slc[slc.length - 1]?.date || '',
      days: slc.length,
      years: 0.1,
      startEquity: slc[0]?.equity || 1,
      endEquity: slc[0]?.equity || 1,
      totalReturnPct: 0,
      cagrPct: 0,
      sharpe: 0,
      sortino: 0,
      calmar: 0,
      maxDDPct: 0,
      avgCashPct: 0,
      tradesCount: 0,
      tradesPerYear: 0,
      winRatePct: 0,
      avgWinPct: 0,
      avgLossPct: 0,
      profitFactor: 0,
      avgHoldDays: 0,
      pos50d: '0/0',
    };
  }

  const sEq = slc[0].equity;
  const eEq = slc[slc.length - 1].equity;
  const n = slc.length;
  const years = Math.max((n - 1) / TRADING_DAYS_PER_YEAR, 0.1);
  const totRet = ((eEq - sEq) / sEq) * 100.0;
  const cagr = (Math.pow(Math.max(eEq / sEq, 0.001), 1.0 / years) - 1.0) * 100.0;

  let peak = sEq;
  let maxDD = 0.0;
  const dailyRets: number[] = [];
  let cashSum = slc[0].cashPct;

  for (let i = 1; i < n; i++) {
    const eq = slc[i].equity;
    const prev = slc[i - 1].equity;
    cashSum += slc[i].cashPct;
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((eq - peak) / peak) * 100.0 : 0.0;
    if (dd < maxDD) maxDD = dd;
    if (prev > 0) dailyRets.push((eq - prev) / prev);
  }

  const dailyRf = RISK_FREE_RATE_PCT / 100.0 / TRADING_DAYS_PER_YEAR;
  const ex = dailyRets.map((r) => r - dailyRf);
  const mEx = ex.reduce((a, b) => a + b, 0) / Math.max(ex.length, 1);
  const vEx = ex.reduce((a, b) => a + (b - mEx) * (b - mEx), 0) / Math.max(ex.length - 1, 1);
  const sdEx = Math.sqrt(Math.max(vEx, 0));
  const sharpe = sdEx > 1e-8 ? (mEx / sdEx) * Math.sqrt(TRADING_DAYS_PER_YEAR) : 0;

  const downVar = ex.reduce((a, r) => a + Math.min(0, r) * Math.min(0, r), 0) / Math.max(ex.length, 1);
  const downSd = Math.sqrt(downVar);
  const sortino = downSd > 1e-8 ? (mEx / downSd) * Math.sqrt(TRADING_DAYS_PER_YEAR) : 0;
  const calmar = Math.abs(maxDD) > 0.1 ? cagr / Math.abs(maxDD) : 0;

  const trList = trades.filter((t) => t.exitDate >= slc[0].date && t.exitDate <= slc[n - 1].date);
  const wins = trList.filter((t) => t.netRetPct > 0);
  const losses = trList.filter((t) => t.netRetPct <= 0);
  const grossWin = wins.reduce((a, t) => a + t.pnlNetINR, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.pnlNetINR, 0));
  const pf = grossLoss > 1.0 ? grossWin / grossLoss : grossWin > 0 ? 9.99 : 0.0;

  let pos50 = 0;
  let tot50 = 0;
  for (let k = 0; k <= n - 50; k += 50) {
    tot50++;
    if (slc[k + 49].equity / slc[k].equity - 1.0 >= 0) pos50++;
  }

  return {
    startDate: slc[0].date,
    endDate: slc[n - 1].date,
    days: n,
    years: round2(years),
    startEquity: sEq,
    endEquity: eEq,
    totalReturnPct: round2(totRet),
    cagrPct: round2(cagr),
    sharpe: round2(sharpe),
    sortino: round2(sortino),
    calmar: round2(calmar),
    maxDDPct: round2(maxDD),
    avgCashPct: round1(cashSum / n),
    tradesCount: trList.length,
    tradesPerYear: round1(trList.length / years),
    winRatePct: trList.length > 0 ? round1((wins.length / trList.length) * 100.0) : 0,
    avgWinPct: wins.length > 0 ? round2(wins.reduce((a, t) => a + t.netRetPct, 0) / wins.length) : 0,
    avgLossPct: losses.length > 0 ? round2(losses.reduce((a, t) => a + t.netRetPct, 0) / losses.length) : 0,
    profitFactor: round2(pf),
    avgHoldDays: trList.length > 0 ? round1(trList.reduce((a, t) => a + t.holdDays, 0) / trList.length) : 0,
    pos50d: `${pos50}/${tot50}`,
  };
}

function evaluateScorecard(
  variant: V4VariantKey,
  ns: V4WindowStats,
  bh: V4WindowStats
): V4ScorecardResult {
  const c1 = ns.cagrPct >= 16.0;
  const c2 = ns.cagrPct > Math.max(FD_HURDLE_PCT + 5.0, bh.cagrPct);
  const c3 = ns.sharpe >= 1.0;
  const c4 = Math.abs(ns.maxDDPct) <= Math.max(15.0, Math.abs(bh.maxDDPct) * 0.6);
  const c5 = ns.tradesPerYear <= 250.0;

  const checks: V4ScorecardCheck[] = [
    { label: 'Net CAGR >= 16.0%', detail: `${ns.cagrPct >= 0 ? '+' : ''}${ns.cagrPct.toFixed(2)}%`, passed: c1 },
    {
      label: 'Beats FD+5% & Buy & Hold',
      detail: `vs B&H ${bh.cagrPct >= 0 ? '+' : ''}${bh.cagrPct.toFixed(2)}%`,
      passed: c2,
    },
    { label: 'Sharpe >= 1.00', detail: ns.sharpe.toFixed(2), passed: c3 },
    {
      label: 'Drawdown Controlled',
      detail: `${ns.maxDDPct.toFixed(2)}% vs B&H ${bh.maxDDPct.toFixed(2)}%`,
      passed: c4,
    },
    {
      label: 'Turnover <= 250/yr',
      detail: `${Math.round(ns.tradesPerYear)} trades/yr`,
      passed: c5,
    },
  ];

  const passCount = checks.filter((c) => c.passed).length;
  const verdict =
    passCount === 5 ? 'COMMERCIAL GO' : passCount >= 3 ? 'PROMISING — TUNE' : 'NO-GO';

  return {
    variant,
    label: VARIANT_SPECS[variant].shortLabel,
    verdict,
    passCount,
    checks,
  };
}

export function runV4RedesignAudit(
  barsBySymbol: Record<string, RawBar[]>,
  config: V4Config = DEFAULT_V4_CONFIG
): V4AuditReport {
  const { clean, hygieneLog } = cleanAndQuarantine(barsBySymbol);
  const symbols = Object.keys(clean).sort();
  if (symbols.length === 0) {
    throw new Error('Zero equities with >= 265 clean bars available for v4.0 Momentum evaluation.');
  }

  const lookupBySym: Record<string, Map<number, FeatureBar>> = {};
  const dateMap = new Map<number, string>();
  let hasVolume = false;

  for (const sym of symbols) {
    const feats = computeSymbolFeatures(clean[sym]);
    const m = new Map<number, FeatureBar>();
    for (const f of feats) {
      m.set(f.ts, f);
      dateMap.set(f.ts, f.date);
      if (f.volume > 0) hasVolume = true;
    }
    lookupBySym[sym] = m;
  }

  const sortedDates = Array.from(dateMap.entries()).sort((a, b) => a[0] - b[0]);
  const allTs = sortedDates.map(([ts]) => ts);
  const allDates = sortedDates.map(([, d]) => d);
  const tLen = allTs.length;

  const aligned: Record<string, (FeatureBar | null)[]> = {};
  for (const sym of symbols) {
    const m = lookupBySym[sym];
    aligned[sym] = allTs.map((ts) => m.get(ts) ?? null);
  }

  const minTurnoverInr = config.minTurnoverCr * 1e7;
  const regimeSeries = computeUniverseRegimeSeries(
    symbols,
    aligned,
    tLen,
    config.minPrice,
    minTurnoverInr,
    hasVolume
  );

  const effTopK =
    symbols.length < 25 ? Math.min(config.topK, Math.max(3, Math.floor(symbols.length / 2))) : config.topK;
  const effHoldRank =
    symbols.length < 60
      ? Math.max(effTopK + 2, Math.min(config.holdRank, symbols.length))
      : config.holdRank;

  const startingCapital = symbols.length * config.capitalPerSymbol;
  const startIdx = Math.min(WARMUP_BARS, Math.max(0, tLen - 60));
  const twoYrStartDate = allDates[Math.max(startIdx, tLen - 500)];
  const active50dStartDate = allDates[Math.max(startIdx, tLen - 50)];

  const bhCurve = simulateBuyHold(symbols, aligned, allDates, startIdx, startingCapital);

  const variants: V4VariantKey[] = ['CORE_MOMENTUM', 'REGIME_MOMENTUM', 'DEFENSIVE_LOWVOL'];
  const netRuns = {} as Record<V4VariantKey, { equityCurve: V4EquityPoint[]; trades: V4TradeRow[] }>;
  const grossRuns = {} as Record<V4VariantKey, { equityCurve: V4EquityPoint[]; trades: V4TradeRow[] }>;

  for (const vkey of variants) {
    netRuns[vkey] = simulateVariant(
      vkey,
      symbols,
      aligned,
      allDates,
      regimeSeries,
      startIdx,
      startingCapital,
      effTopK,
      effHoldRank,
      config.rebalanceDays,
      config.costBps,
      config.minPrice,
      minTurnoverInr,
      hasVolume
    );
    grossRuns[vkey] = simulateVariant(
      vkey,
      symbols,
      aligned,
      allDates,
      regimeSeries,
      startIdx,
      startingCapital,
      effTopK,
      effHoldRank,
      config.rebalanceDays,
      0.0,
      config.minPrice,
      minTurnoverInr,
      hasVolume
    );
  }

  const buildWindow = (title: string, startD?: string) => {
    const bhS = computeCurveStats(bhCurve, [], startD);
    const rows: V4VariantSummaryRow[] = [];
    const scorecards: V4ScorecardResult[] = [];

    for (const vkey of variants) {
      const ns = computeCurveStats(netRuns[vkey].equityCurve, netRuns[vkey].trades, startD);
      const gs = computeCurveStats(grossRuns[vkey].equityCurve, grossRuns[vkey].trades, startD);
      const drag = round2(gs.cagrPct - ns.cagrPct);
      rows.push({
        variant: vkey,
        label: VARIANT_SPECS[vkey].label,
        shortLabel: VARIANT_SPECS[vkey].shortLabel,
        grossCagrPct: gs.cagrPct,
        netCagrPct: ns.cagrPct,
        grossTotalRetPct: gs.totalReturnPct,
        netTotalRetPct: ns.totalReturnPct,
        costDragCagrPct: drag,
        sharpe: ns.sharpe,
        sortino: ns.sortino,
        calmar: ns.calmar,
        maxDDPct: ns.maxDDPct,
        tradesCount: ns.tradesCount,
        tradesPerYear: ns.tradesPerYear,
        winRatePct: ns.winRatePct,
        avgWinPct: ns.avgWinPct,
        avgLossPct: ns.avgLossPct,
        profitFactor: ns.profitFactor,
        avgHoldDays: ns.avgHoldDays,
        avgCashPct: ns.avgCashPct,
        pos50d: ns.pos50d,
        endEquityINR: Math.round(ns.endEquity),
        startEquityINR: Math.round(ns.startEquity),
      });
      scorecards.push(evaluateScorecard(vkey, ns, bhS));
    }

    rows.push({
      variant: 'BUY_HOLD',
      label: 'Benchmark: Buy & Hold (Equal-Weight)',
      shortLabel: 'Buy & Hold',
      grossCagrPct: bhS.cagrPct,
      netCagrPct: bhS.cagrPct,
      grossTotalRetPct: bhS.totalReturnPct,
      netTotalRetPct: bhS.totalReturnPct,
      costDragCagrPct: 0,
      sharpe: bhS.sharpe,
      sortino: bhS.sortino,
      calmar: bhS.calmar,
      maxDDPct: bhS.maxDDPct,
      tradesCount: 0,
      tradesPerYear: 0,
      winRatePct: 0,
      avgWinPct: 0,
      avgLossPct: 0,
      profitFactor: 0,
      avgHoldDays: 0,
      avgCashPct: 0,
      pos50d: bhS.pos50d,
      endEquityINR: Math.round(bhS.endEquity),
      startEquityINR: Math.round(bhS.startEquity),
    });

    // Normalized equity series (rebased to startingCapital at start of slice for crisp apples-to-apples comparison)
    const sliceIndices: number[] = [];
    for (let i = 0; i < bhCurve.length; i++) {
      if (!startD || bhCurve[i].date >= startD) sliceIndices.push(i);
    }
    const i0 = sliceIndices[0] ?? 0;
    const baseV1 = netRuns.CORE_MOMENTUM.equityCurve[i0]?.equity || startingCapital;
    const baseV2 = netRuns.REGIME_MOMENTUM.equityCurve[i0]?.equity || startingCapital;
    const baseV3 = netRuns.DEFENSIVE_LOWVOL.equityCurve[i0]?.equity || startingCapital;
    const baseBH = bhCurve[i0]?.equity || startingCapital;

    const equitySeries = sliceIndices.map((idx) => {
      const regIdx = startIdx + idx;
      return {
        date: bhCurve[idx].date,
        v1: (netRuns.CORE_MOMENTUM.equityCurve[idx].equity / baseV1) * startingCapital,
        v2: (netRuns.REGIME_MOMENTUM.equityCurve[idx].equity / baseV2) * startingCapital,
        v3: (netRuns.DEFENSIVE_LOWVOL.equityCurve[idx].equity / baseV3) * startingCapital,
        bh: (bhCurve[idx].equity / baseBH) * startingCapital,
        v2CashPct: round1(netRuns.REGIME_MOMENTUM.equityCurve[idx].cashPct),
        b200Pct: round1((regimeSeries[regIdx]?.b200 ?? 0) * 100.0),
      };
    });

    return {
      title,
      startDate: bhS.startDate,
      endDate: bhS.endDate,
      days: bhS.days,
      years: bhS.years,
      rows,
      equitySeries,
      scorecards,
    };
  };

  // Calendar Year-by-Year Breakdown
  const yearSet = new Set<string>();
  for (const pt of bhCurve) yearSet.add(pt.date.slice(0, 4));
  const calcYr = (curve: V4EquityPoint[], yr: string): [number | null, number | null] => {
    const pts = curve.filter((p) => p.date.startsWith(yr));
    if (pts.length < 2) return [null, null];
    const ret = ((pts[pts.length - 1].equity - pts[0].equity) / pts[0].equity) * 100.0;
    let pk = pts[0].equity;
    let mdd = 0;
    for (const p of pts) {
      if (p.equity > pk) pk = p.equity;
      const dd = pk > 0 ? ((p.equity - pk) / pk) * 100.0 : 0;
      if (dd < mdd) mdd = dd;
    }
    return [round1(ret), round1(mdd)];
  };

  const yearlyBreakdown: V4YearlyRow[] = Array.from(yearSet)
    .sort()
    .map((yr) => {
      const [v1Ret, v1DD] = calcYr(netRuns.CORE_MOMENTUM.equityCurve, yr);
      const [v2Ret, v2DD] = calcYr(netRuns.REGIME_MOMENTUM.equityCurve, yr);
      const [v3Ret, v3DD] = calcYr(netRuns.DEFENSIVE_LOWVOL.equityCurve, yr);
      const [bhRet, bhDD] = calcYr(bhCurve, yr);
      return { year: yr, v1Ret, v1DD, v2Ret, v2DD, v3Ret, v3DD, bhRet, bhDD };
    });

  const allTrades: V4TradeRow[] = [
    ...netRuns.CORE_MOMENTUM.trades,
    ...netRuns.REGIME_MOMENTUM.trades,
    ...netRuns.DEFENSIVE_LOWVOL.trades,
  ].sort((a, b) => b.exitDate.localeCompare(a.exitDate));

  return {
    config,
    effectiveTopK: effTopK,
    effectiveHoldRank: effHoldRank,
    symbolCount: symbols.length,
    symbols,
    startingCapital,
    hygieneLog,
    windows: {
      full: buildWindow('Full Multi-Year Cycle', undefined),
      twoYear: buildWindow('Last 2 Years (500d)', twoYrStartDate),
      active50d: buildWindow('Active Last 50 Days', active50dStartDate),
    },
    yearlyBreakdown,
    trades: allTrades,
  };
}
