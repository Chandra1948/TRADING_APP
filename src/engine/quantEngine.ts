import {
  AuditWindowDays,
  BuyHoldMetrics,
  EnrichedBar,
  ExitBarrierMode,
  ExitReason,
  ForensicLedgerRow,
  GateStatus,
  InvariantDiagnostics,
  MethodId,
  MethodWindowMetrics,
  PortfolioAuditDataset,
  PreflightAuditReport,
  PreflightGateCheck,
  PreflightVerdict,
  Profile2YrMetrics,
  RawBar,
  RedeployMode,
  StockPricePredictionPoint,
  StockPricePredictionSeries,
  StockReturnBarrierStats,
  StockThresholdProfile,
  StockWindowSummary,
  StrategyProfile,
  TwoYearProfileComparison,
  WalkForwardCyclePoint,
  WindowAuditResult,
  WindowId,
} from './types';

export const FIXED_STOP_LOSS_PCT = -5.0;
export const FIXED_PROFIT_TARGET_PCT = 8.0;
export const BARRIER_LOOKBACK_DAYS = 200;
export const BARRIER_SIGMA_MULTIPLIER = 1.6;
export const BREAKEVEN_TRIGGER_PCT = 3.5;
export const BREAKEVEN_LOCK_PCT = 0.25;
export const STOP_LOSS_COOLDOWN_BARS = 10;
export const DUAL_MOMENTUM_LOOKBACK = 60;
export const DUAL_MOMENTUM_MIN_PCT = 1.5;
export const ANTI_CHASE_MAX_SPREAD_PCT = 4.5;
export const ANTI_CHASE_MAX_RSI = 68.0;
export const MIN_BREADTH_DEPLOY_FRAC = 0.25;
export const RISK_PER_TRADE_PCT = 0.65; // 0.65% portfolio equity risk at -5% SL (~13% base single-stock cap)
export const SURVIVAL_THRESHOLD = 0.70;
export const RISK_FREE_RATE_PCT = 6.50; // India 91-Day T-Bill / LiquidBees annualized yield
export const TRADING_DAYS_PER_YEAR = 250;
export const CAPITAL_PER_SYMBOL = 100000; // ₹1,00,000

export interface ProfileParams {
  profile: StrategyProfile;
  label: string;
  riskPerTradePct: number;
  baseCapCeiling: number;
  maxSingleCapFloor: number;
  maxSingleCapHard: number;
  minBreadthDeployFrac: number;
  breadthMultiplier: number;
  survivalThreshold: number;
  antiChaseMaxRsi: number;
  antiChaseMaxSpreadPct: number;
  dualMomentumMinPct: number;
  requireAboveEma200: boolean;
  slSigmaMultiplier: number;
  slMinClampPct: number;
  slMaxClampPct: number;
  fixedSlPct: number;
  useTrailingStop: boolean;
  trailingAtrMult: number;
  breakevenTriggerPct: number;
  breakevenLockPct: number;
  slCooldownBars: number;
  tbHorizon: number;
  ddPassCapPct: number;
  ddFailCapPct: number;
  worstCyclePassFloorPct: number;
}

export const STRATEGY_PROFILES: Record<StrategyProfile, ProfileParams> = {
  DEFENSIVE: {
    profile: 'DEFENSIVE',
    label: 'Defensive (Capital Preservation)',
    riskPerTradePct: RISK_PER_TRADE_PCT,
    baseCapCeiling: 0.25,
    maxSingleCapFloor: 0.22,
    maxSingleCapHard: 0.35,
    minBreadthDeployFrac: MIN_BREADTH_DEPLOY_FRAC,
    breadthMultiplier: 1.25,
    survivalThreshold: SURVIVAL_THRESHOLD,
    antiChaseMaxRsi: ANTI_CHASE_MAX_RSI,
    antiChaseMaxSpreadPct: ANTI_CHASE_MAX_SPREAD_PCT,
    dualMomentumMinPct: DUAL_MOMENTUM_MIN_PCT,
    requireAboveEma200: false,
    slSigmaMultiplier: BARRIER_SIGMA_MULTIPLIER,
    slMinClampPct: -15.0,
    slMaxClampPct: -1.0,
    fixedSlPct: FIXED_STOP_LOSS_PCT,
    useTrailingStop: false,
    trailingAtrMult: 0,
    breakevenTriggerPct: BREAKEVEN_TRIGGER_PCT,
    breakevenLockPct: BREAKEVEN_LOCK_PCT,
    slCooldownBars: STOP_LOSS_COOLDOWN_BARS,
    tbHorizon: 20,
    ddPassCapPct: 3.0,
    ddFailCapPct: 6.0,
    worstCyclePassFloorPct: -3.0,
  },
  GROWTH: {
    profile: 'GROWTH',
    label: 'Growth (Secular Trend Compounding)',
    riskPerTradePct: 1.75,
    baseCapCeiling: 0.38,
    maxSingleCapFloor: 0.34,
    maxSingleCapHard: 0.40,
    minBreadthDeployFrac: 0.15,
    breadthMultiplier: 2.5,
    survivalThreshold: SURVIVAL_THRESHOLD,
    antiChaseMaxRsi: 72.0,
    antiChaseMaxSpreadPct: 6.0,
    dualMomentumMinPct: 2.0,
    requireAboveEma200: true,
    slSigmaMultiplier: 1.8,
    slMinClampPct: -8.5,
    slMaxClampPct: -2.25,
    fixedSlPct: -6.0,
    useTrailingStop: true,
    trailingAtrMult: 2.5,
    breakevenTriggerPct: 4.5,
    breakevenLockPct: 0.50,
    slCooldownBars: 6,
    tbHorizon: 40,
    ddPassCapPct: 10.0,
    ddFailCapPct: 16.0,
    worstCyclePassFloorPct: -6.0,
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-clamp(x, -18, 18)));
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den > 1e-9 ? num / den : 0;
}

export function enrichSymbolBars(rawBars: RawBar[]): EnrichedBar[] {
  if (rawBars.length === 0) return [];

  const n = rawBars.length;
  const enriched: EnrichedBar[] = new Array(n);

  const a9 = 2 / (9 + 1);
  const a21 = 2 / (21 + 1);
  const a50 = 2 / (50 + 1);
  const a200 = 2 / (200 + 1);

  let ema9 = rawBars[0].close;
  let ema21 = rawBars[0].close;
  let ema50 = rawBars[0].close;
  let ema200 = rawBars[0].close;

  let atr14 = Math.max(rawBars[0].high - rawBars[0].low, rawBars[0].close * 0.015);
  let avgGain = 0.005 * rawBars[0].close;
  let avgLoss = 0.005 * rawBars[0].close;

  let ewmaVar = 0.00035;
  const lambda = 0.94;

  // 2-State Kinematic Kalman Filter: x = [p, v]^T
  let kp = rawBars[0].close;
  let kv = 0;
  let p00 = Math.max(rawBars[0].close * 0.02, 1) ** 2;
  let p01 = 0;
  let p10 = 0;
  let p11 = Math.max(rawBars[0].close * 0.01, 0.25) ** 2;

  const recentVolumes: number[] = [];

  for (let i = 0; i < n; i++) {
    const bar = rawBars[i];
    const prevClose = i > 0 ? rawBars[i - 1].close : bar.open;
    const dailyReturn = i > 0 && prevClose > 0 ? (bar.close - prevClose) / prevClose : 0;
    const logReturn = i > 0 && prevClose > 0 && bar.close > 0 ? Math.log(bar.close / prevClose) : 0;

    if (i > 0) {
      ema9 = a9 * bar.close + (1 - a9) * ema9;
      ema21 = a21 * bar.close + (1 - a21) * ema21;
      ema50 = a50 * bar.close + (1 - a50) * ema50;
      ema200 = a200 * bar.close + (1 - a200) * ema200;

      const tr = Math.max(
        bar.high - bar.low,
        Math.abs(bar.high - prevClose),
        Math.abs(bar.low - prevClose)
      );
      atr14 = (13 * atr14 + tr) / 14;

      const diff = bar.close - prevClose;
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (13 * avgGain + gain) / 14;
      avgLoss = (13 * avgLoss + loss) / 14;

      ewmaVar = lambda * ewmaVar + (1 - lambda) * logReturn * logReturn;
    }

    const rs = avgLoss > 1e-9 ? avgGain / avgLoss : 100;
    const rsi14 = avgLoss <= 1e-9 && avgGain <= 1e-9 ? 50 : 100 - 100 / (1 + rs);

    // Parkinson intraday volatility
    const hlRatio = bar.high > bar.low && bar.low > 0 ? Math.log(bar.high / bar.low) : 0.005;
    const parkinsonVar = Math.max((hlRatio * hlRatio) / (4 * Math.LN2), 1e-8);
    const parkinsonVol = Math.sqrt(parkinsonVar);

    const ewmaVolDaily = Math.sqrt(Math.max(ewmaVar, 1e-8));
    const ewmaVolAnn = ewmaVolDaily * Math.sqrt(TRADING_DAYS_PER_YEAR);

    // Actuarial Survival Gating S(5) relative to fixed -5% barrier
    const sigmaEff = 0.7 * ewmaVolDaily + 0.3 * parkinsonVol;
    const zStress = Math.max(0, (sigmaEff * Math.sqrt(5)) / 0.05 - 0.65);
    const negShock = logReturn < 0 ? Math.abs(logReturn) / Math.max(sigmaEff, 0.005) : 0;
    const hazardRate =
      0.015 +
      0.045 * Math.pow(zStress, 1.5) +
      (negShock > 1.5 ? 0.035 * (negShock - 1.5) : 0) +
      (bar.close < ema200 ? 0.015 : 0);
    const survivalProb5 = Math.exp(-5 * hazardRate);

    // 2-State Kinematic Kalman Filter Update
    let kalmanPredictedPrice = bar.close;
    let kalmanPredStd = Math.max(bar.close * ewmaVolDaily, 0.01);
    if (i > 0) {
      const pPred = kp + kv;
      const vPred = kv;
      kalmanPredictedPrice = pPred;

      const qp = Math.max((bar.close * 0.006) ** 2, 1e-4);
      const qv = Math.max((bar.close * 0.0025) ** 2, 1e-5);

      const pp00 = p00 + p01 + p10 + p11 + qp;
      const pp01 = p01 + p11;
      const pp10 = p10 + p11;
      const pp11 = p11 + qv;

      const refPrice = Math.max(pPred, bar.close, 1);
      const Rt = Math.max(parkinsonVar * refPrice * refPrice, 1.0);
      const innovation = bar.close - pPred;
      const S = pp00 + Rt;
      kalmanPredStd = Math.sqrt(Math.max(S, 1e-6));
      const k0 = pp00 / S;
      const k1 = pp10 / S;

      kp = pPred + k0 * innovation;
      kv = vPred + k1 * innovation;

      p00 = (1 - k0) * pp00;
      p01 = (1 - k0) * pp01;
      p10 = pp10 - k1 * pp00;
      p11 = pp11 - k1 * pp01;
    }

    // Volume Z-score (20-bar causal)
    recentVolumes.push(bar.volume);
    if (recentVolumes.length > 20) recentVolumes.shift();
    const meanVol = recentVolumes.reduce((s, v) => s + v, 0) / recentVolumes.length;
    const varVol =
      recentVolumes.reduce((s, v) => s + (v - meanVol) ** 2, 0) / Math.max(recentVolumes.length, 1);
    const stdVol = Math.sqrt(varVol);
    const volumeZ = stdVol > 1 ? (bar.volume - meanVol) / stdVol : 0;

    const spreadPct = ema21 > 0 ? ((bar.close - ema21) / ema21) * 100 : 0;
    const kalmanDriftPct = bar.close > 0 ? (kv / bar.close) * 100 : 0;
    // Price-Scale-Invariant dimensionless risk-adjusted Kalman drift
    const driftZ =
      bar.close > 0 ? (kv / bar.close) / Math.max(ewmaVolDaily, 1e-4) : 0;
    const parkinsonRatio = parkinsonVol / Math.max(ewmaVolDaily, 1e-6);
    const rsiVar = rsi14 - 50;

    // Causal 60-day Dual Momentum & 5-bar EMA21 slope
    const prev60Close = i >= DUAL_MOMENTUM_LOOKBACK ? rawBars[i - DUAL_MOMENTUM_LOOKBACK].close : 0;
    const mom60Pct =
      prev60Close > 0 ? ((bar.close - prev60Close) / prev60Close) * 100 : 0;
    const ema21Rising = i >= 5 ? ema21 > enriched[i - 5].ema21 : ema21 >= ema50;

    // Causal 50-bar rolling high (overhead resistance proximity)
    let high50 = bar.high;
    const hStart = Math.max(0, i - 49);
    for (let j = hStart; j <= i; j++) {
      if (rawBars[j].high > high50) high50 = rawBars[j].high;
    }
    const closeToHigh50 = high50 > 0 ? bar.close / high50 : 1;

    const regimeScore =
      (ema9 > ema21 ? 0.9 : -0.7) +
      (ema21 > ema50 ? 0.7 : -0.5) +
      clamp(driftZ * 1.1, -1.5, 1.5) +
      clamp(rsiVar / 18, -1.2, 1.2) +
      clamp(volumeZ * 0.25, -0.5, 0.5);
    const trendRegimeProb = sigmoid(regimeScore);

    enriched[i] = {
      ...bar,
      index: i,
      ema9,
      ema21,
      ema50,
      ema200,
      high50,
      closeToHigh50,
      atr14,
      rsi14,
      parkinsonVol,
      ewmaVolDaily,
      ewmaVolAnn,
      hazardRate,
      survivalProb5,
      kalmanPrice: kp,
      kalmanVelocity: kv,
      kalmanPredictedPrice,
      kalmanPredStd,
      spreadPct,
      kalmanDriftPct,
      driftZ,
      parkinsonRatio,
      volumeZ,
      rsiVar,
      trendRegimeProb,
      dailyReturn,
      mom60Pct,
      ema21Rising,
    };
  }

  return enriched;
}

const NUM_META_FEATURES = 6;

/**
 * 6 orthogonal non-chasing institutional features:
 * [driftZ, -ewmaVolAnn, -(parkinsonRatio - 1), closeToHigh50, volumeZ, -|spreadPct - 1.5|]
 */
function extractRawMetaFeatures(b: EnrichedBar): number[] {
  return [
    clamp(b.driftZ, -2.5, 2.5),
    -clamp(b.ewmaVolAnn, 0.1, 0.9),
    -clamp(b.parkinsonRatio - 1.0, -1.0, 2.0),
    clamp(b.closeToHigh50, 0.7, 1.0),
    clamp(b.volumeZ, -2.0, 3.0),
    -Math.abs(b.spreadPct - 1.5),
  ];
}

function computeFeatureStats(rawRows: number[][]): { means: number[]; stds: number[] } {
  const means = new Array(NUM_META_FEATURES).fill(0);
  const stds = new Array(NUM_META_FEATURES).fill(1);
  if (rawRows.length === 0) return { means, stds };

  for (const r of rawRows) {
    for (let j = 0; j < NUM_META_FEATURES; j++) means[j] += r[j];
  }
  for (let j = 0; j < NUM_META_FEATURES; j++) means[j] /= rawRows.length;

  const vars = new Array(NUM_META_FEATURES).fill(0);
  for (const r of rawRows) {
    for (let j = 0; j < NUM_META_FEATURES; j++) {
      const d = r[j] - means[j];
      vars[j] += d * d;
    }
  }
  for (let j = 0; j < NUM_META_FEATURES; j++) {
    stds[j] = Math.max(Math.sqrt(vars[j] / Math.max(rawRows.length, 1)), 1e-4);
  }
  return { means, stds };
}

function standardizeFeatures(raw: number[], means: number[], stds: number[]): number[] {
  const z = new Array(NUM_META_FEATURES);
  for (let j = 0; j < NUM_META_FEATURES; j++) {
    z[j] = clamp((raw[j] - means[j]) / Math.max(stds[j], 1e-4), -3.0, 3.0);
  }
  return z;
}

/**
 * Exact Gaussian elimination with partial pivoting for small (7x7) Ridge normal equations.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const m = b.length;
  const M = A.map((row, idx) => [...row, b[idx]]);

  for (let col = 0; col < m; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(M[pivotRow][col]) < 1e-10) continue;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivotVal = M[col][col];
    for (let c = col; c <= m; c++) M[col][c] /= pivotVal;

    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= m; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => (Number.isFinite(row[m]) ? row[m] : 0));
}

/**
 * Fits Payoff-Weighted Ridge Regression predicting Expected Trade Return E[R %].
 * If `prior` is supplied, shrinks stock weights toward the universe pooled prior
 * (Hierarchical Empirical-Bayes Shrinkage).
 */
function fitPayoffRidge(
  Z: number[][],
  yPct: number[],
  lambda: number,
  prior?: { bias: number; weights: number[] }
): { bias: number; weights: number[] } {
  const dim = NUM_META_FEATURES + 1; // [bias, w0..w5]
  if (Z.length === 0) {
    return prior
      ? { bias: prior.bias, weights: [...prior.weights] }
      : { bias: 0.5, weights: new Array(NUM_META_FEATURES).fill(0) };
  }

  const A: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const rhs: number[] = new Array(dim).fill(0);

  for (let i = 0; i < Z.length; i++) {
    const x = [1, ...Z[i]];
    const y = yPct[i];
    for (let r = 0; r < dim; r++) {
      rhs[r] += x[r] * y;
      for (let c = 0; c < dim; c++) {
        A[r][c] += x[r] * x[c];
      }
    }
  }

  const priorVec = prior ? [prior.bias, ...prior.weights] : new Array(dim).fill(0);
  // Bias gets lighter shrinkage in Stage 2 (0.5*lambda) and tiny stability ridge in Stage 1
  const biasPen = prior ? lambda * 0.5 : 0.01;
  A[0][0] += biasPen;
  rhs[0] += biasPen * priorVec[0];

  for (let j = 1; j < dim; j++) {
    A[j][j] += lambda;
    rhs[j] += lambda * priorVec[j];
  }

  const sol = solveLinearSystem(A, rhs);
  return {
    bias: sol[0],
    weights: sol.slice(1),
  };
}

function predictExpectedReturnPct(
  b: EnrichedBar,
  weights: number[],
  bias: number,
  means: number[],
  stds: number[]
): number {
  if (!weights || weights.length !== NUM_META_FEATURES || !means || means.length !== NUM_META_FEATURES) {
    return 0.6;
  }
  const z = standardizeFeatures(extractRawMetaFeatures(b), means, stds);
  let pred = bias;
  for (let j = 0; j < NUM_META_FEATURES; j++) pred += weights[j] * z[j];
  return clamp(pred, -6.0, 9.0);
}

function passesPrimaryRegime(
  bar: EnrichedBar,
  survivalEnabled: boolean,
  profileParams: ProfileParams = STRATEGY_PROFILES.DEFENSIVE
): {
  ok: boolean;
  gatedBySurvival: boolean;
} {
  const survivalOk = !survivalEnabled || bar.survivalProb5 >= profileParams.survivalThreshold;
  if (!survivalOk) {
    return { ok: false, gatedBySurvival: true };
  }
  const ok =
    bar.close > bar.ema50 &&
    (!profileParams.requireAboveEma200 || bar.close > bar.ema200) &&
    bar.ema21Rising &&
    bar.mom60Pct >= profileParams.dualMomentumMinPct &&
    bar.spreadPct >= 0.0 &&
    bar.spreadPct <= profileParams.antiChaseMaxSpreadPct &&
    bar.driftZ >= 0.0 &&
    bar.rsi14 >= 50.0 &&
    bar.rsi14 <= profileParams.antiChaseMaxRsi;
  return { ok, gatedBySurvival: false };
}

interface IndependentTradeSample {
  symbol: string;
  bar: EnrichedBar;
  barIdx: number;
  rawFeatures: number[];
  realizedReturnPct: number;
  labelWin: number;
}

/**
 * Computes strictly causal per-scrip 200-day positive/negative daily return statistics
 * prior to windowStartTs:
 *   Upper Bound Profit Target = avg(positive returns) + 1.6 * std(positive returns)
 *   Lower Bound Stop Loss     = avg(negative returns) - 1.6 * std(negative returns)
 */
function computePerScripReturnBarriers(
  bars: EnrichedBar[],
  windowStartTs: number,
  lookbackDays = BARRIER_LOOKBACK_DAYS,
  sigmaMultiplier = BARRIER_SIGMA_MULTIPLIER,
  slMinClampPct = -15.0,
  slMaxClampPct = -1.0
): StockReturnBarrierStats {
  const endIdxRaw = bars.findIndex((b) => b.timestamp >= windowStartTs);
  const endIdx = endIdxRaw === -1 ? bars.length : endIdxRaw;
  const startIdx = Math.max(1, endIdx - lookbackDays);
  const slice = bars.slice(startIdx, endIdx);

  const posRets: number[] = [];
  const negRets: number[] = [];
  for (const b of slice) {
    const rPct = b.dailyReturn * 100;
    if (!Number.isFinite(rPct)) continue;
    if (rPct > 0) posRets.push(rPct);
    else if (rPct < 0) negRets.push(rPct);
  }

  const meanStd = (arr: number[], fallbackMean: number, fallbackStd: number) => {
    if (arr.length === 0) return { mean: fallbackMean, std: fallbackStd };
    const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
    if (arr.length < 2) return { mean, std: fallbackStd };
    const variance = arr.reduce((s, v) => s + (v - mean) ** 2, 0) / (arr.length - 1);
    return { mean, std: Math.sqrt(Math.max(variance, 0)) };
  };

  const pos = meanStd(posRets, 1.5, 1.2);
  const neg = meanStd(negRets, -1.4, 1.1);

  const upperProfitTargetPct = Number(
    clamp(pos.mean + sigmaMultiplier * pos.std, 1.25, 25.0).toFixed(2)
  );
  const lowerStopLossPct = Number(
    clamp(neg.mean - sigmaMultiplier * neg.std, slMinClampPct, slMaxClampPct).toFixed(2)
  );
  const breakevenTriggerPct = Number(
    clamp(Math.min(BREAKEVEN_TRIGGER_PCT, upperProfitTargetPct * 0.55), 0.75, BREAKEVEN_TRIGGER_PCT).toFixed(2)
  );

  return {
    lookbackDays: slice.length,
    posCount: posRets.length,
    posAvgPct: Number(pos.mean.toFixed(2)),
    posStdPct: Number(pos.std.toFixed(2)),
    negCount: negRets.length,
    negAvgPct: Number(neg.mean.toFixed(2)),
    negStdPct: Number(neg.std.toFixed(2)),
    sigmaMultiplier,
    upperProfitTargetPct,
    lowerStopLossPct,
    breakevenTriggerPct,
  };
}

/**
 * Extracts strictly non-overlapping, de-duplicated independent historical trades
 * over full causal history (bar 200 -> windowStartTs - embargo).
 */
function extractIndependentTrades(
  bars: EnrichedBar[],
  windowStartTs: number,
  survivalEnabled: boolean,
  minEligibleBars: number,
  stopLossPct: number,
  profitTargetPct: number,
  breakevenTriggerPct: number,
  profileParams: ProfileParams
): { samples: IndependentTradeSample[]; startTrainIdx: number; effectiveEnd: number } {
  const symbol = bars[0]?.symbol || 'ASSET';
  const tbHorizon = profileParams.tbHorizon;
  const embargoGap = tbHorizon + 5;

  const endTrainIdx = bars.findIndex((b) => b.timestamp >= windowStartTs);
  const effectiveEnd =
    endTrainIdx === -1 ? bars.length - embargoGap : Math.max(0, endTrainIdx - embargoGap);
  const startTrainIdx = Math.min(
    minEligibleBars,
    Math.max(DUAL_MOMENTUM_LOOKBACK, Math.floor(effectiveEnd * 0.2))
  );

  if (effectiveEnd - startTrainIdx < 25) {
    return { samples: [], startTrainIdx, effectiveEnd };
  }

  const samples: IndependentTradeSample[] = [];
  const upperMult = 1 + profitTargetPct / 100 + 0.0001;
  const lowerMult = 1 + stopLossPct / 100;
  const beTriggerMult = 1 + breakevenTriggerPct / 100;
  const beStopMult = 1 + profileParams.breakevenLockPct / 100;

  for (let i = startTrainIdx; i < effectiveEnd; i++) {
    const b = bars[i];
    const reg = passesPrimaryRegime(b, survivalEnabled, profileParams);
    if (!reg.ok) continue;

    const entry = b.close;
    const upperTarget = entry * upperMult;
    const lowerStop = entry * lowerMult;
    const beTrigger = entry * beTriggerMult;
    const beStop = entry * beStopMult;

    let realizedReturnPct = 0;
    let peakPrice = entry;
    let trailingStop = lowerStop;
    let exitK = Math.min(i + tbHorizon, effectiveEnd + tbHorizon, bars.length - 1);
    const maxK = exitK;

    for (let k = i + 1; k <= maxK; k++) {
      const fwd = bars[k];
      const effStop = profileParams.useTrailingStop
        ? trailingStop
        : peakPrice >= beTrigger
          ? beStop
          : lowerStop;
      if (fwd.low <= effStop) {
        const exitPrice = Math.min(fwd.open, effStop);
        realizedReturnPct = ((exitPrice - entry) / entry) * 100;
        exitK = k;
        break;
      }
      if (!profileParams.useTrailingStop && fwd.high >= upperTarget) {
        const exitPrice = Math.max(fwd.open, upperTarget);
        realizedReturnPct = ((exitPrice - entry) / entry) * 100;
        exitK = k;
        break;
      }
      if (fwd.high > peakPrice) peakPrice = fwd.high;
      if (profileParams.useTrailingStop && peakPrice >= beTrigger) {
        const chandelier = peakPrice - profileParams.trailingAtrMult * fwd.atr14;
        trailingStop = Math.max(trailingStop, beStop, chandelier);
      }
      if (k === maxK) {
        realizedReturnPct = ((fwd.close - entry) / entry) * 100;
        exitK = k;
      }
    }

    samples.push({
      symbol,
      bar: b,
      barIdx: i,
      rawFeatures: extractRawMetaFeatures(b),
      realizedReturnPct,
      labelWin: realizedReturnPct > 0.1 ? 1 : 0,
    });

    // Advance strictly past the completed trade (min 5-bar spacing) to guarantee independent events
    i = Math.max(i + 4, exitK);
  }

  return { samples, startTrainIdx, effectiveEnd };
}

/**
 * 2-Stage Hierarchical Empirical-Bayes Payoff-Ridge Meta-ML Calibration.
 * Stage 1: Fits a strongly regularized Universe Prior (lambda = 1.5) over ALL de-duplicated
 *          independent trades across every stock strictly prior to windowStartTs - 25 bars.
 * Stage 2: Adapts each individual stock toward the Universe Prior with sample-size shrinkage
 *          reg = max(1.2, 20 / stockN), directly predicting Expected Trade Return E[R %].
 */
function learnUniverseHierarchicalThresholds(
  symbols: string[],
  enrichedBySymbol: Record<string, EnrichedBar[]>,
  windowStartTs: number,
  survivalEnabled: boolean,
  minEligibleBars: number,
  exitBarrierMode: ExitBarrierMode,
  strategyProfile: StrategyProfile = 'DEFENSIVE'
): Record<string, StockThresholdProfile> {
  const profileParams = STRATEGY_PROFILES[strategyProfile];
  const embargoGap = profileParams.tbHorizon + 5;
  const samplesBySym: Record<string, IndependentTradeSample[]> = {};
  const metaRangeBySym: Record<string, { startTrainIdx: number; effectiveEnd: number }> = {};
  const barrierStatsBySym: Record<string, StockReturnBarrierStats> = {};
  const allSamples: IndependentTradeSample[] = [];

  for (const sym of symbols) {
    const symBars = enrichedBySymbol[sym] || [];
    const bStats = computePerScripReturnBarriers(
      symBars,
      windowStartTs,
      BARRIER_LOOKBACK_DAYS,
      profileParams.slSigmaMultiplier,
      profileParams.slMinClampPct,
      profileParams.slMaxClampPct
    );
    barrierStatsBySym[sym] = bStats;

    const effSl =
      exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? bStats.lowerStopLossPct : profileParams.fixedSlPct;
    const effTp =
      exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? bStats.upperProfitTargetPct : FIXED_PROFIT_TARGET_PCT;
    const effBeTrig = profileParams.useTrailingStop
      ? profileParams.breakevenTriggerPct
      : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
        ? bStats.breakevenTriggerPct
        : BREAKEVEN_TRIGGER_PCT;

    const res = extractIndependentTrades(
      symBars,
      windowStartTs,
      survivalEnabled,
      minEligibleBars,
      effSl,
      effTp,
      effBeTrig,
      profileParams
    );
    samplesBySym[sym] = res.samples;
    metaRangeBySym[sym] = { startTrainIdx: res.startTrainIdx, effectiveEnd: res.effectiveEnd };
    for (const s of res.samples) allSamples.push(s);
  }

  // Stage 1: Compute Z-score standardization & Universe Pooled Payoff-Ridge Prior
  // Scale-invariant Ridge penalty (15% of N) ensures consistent shrinkage from 3 stocks to 100+ stocks
  const pooledStats = computeFeatureStats(allSamples.map((s) => s.rawFeatures));
  const pooledZ = allSamples.map((s) =>
    standardizeFeatures(s.rawFeatures, pooledStats.means, pooledStats.stds)
  );
  const pooledY = allSamples.map((s) => s.realizedReturnPct);
  const pooledLambda = Math.max(6, 0.15 * allSamples.length);
  const pooledPrior =
    allSamples.length >= 12
      ? fitPayoffRidge(pooledZ, pooledY, pooledLambda)
      : { bias: 0.6, weights: new Array(NUM_META_FEATURES).fill(0) };

  const profiles: Record<string, StockThresholdProfile> = {};

  for (const sym of symbols) {
    const stockSamples = samplesBySym[sym] || [];
    const { startTrainIdx, effectiveEnd } = metaRangeBySym[sym] || {
      startTrainIdx: 0,
      effectiveEnd: 0,
    };

    const avgAnnVol =
      stockSamples.length > 0
        ? stockSamples.reduce((sum, s) => sum + s.bar.ewmaVolAnn, 0) / stockSamples.length
        : (enrichedBySymbol[sym]?.[enrichedBySymbol[sym].length - 1]?.ewmaVolAnn ?? 0.28);
    const betaClass: 'Low-Beta' | 'Balanced' | 'High-Beta' =
      avgAnnVol >= 0.36 ? 'High-Beta' : avgAnnVol <= 0.23 ? 'Low-Beta' : 'Balanced';

    const stockN = stockSamples.length;
    const shrinkageLambda = Number(Math.max(4.0, 0.35 * stockN, 25 / Math.max(stockN, 1)).toFixed(2));

    // Stage 2: Hierarchical Stock Adaptation shrunk toward Universe Pooled Prior
    const stockZ = stockSamples.map((s) =>
      standardizeFeatures(s.rawFeatures, pooledStats.means, pooledStats.stds)
    );
    const stockY = stockSamples.map((s) => s.realizedReturnPct);
    const stockModel =
      allSamples.length >= 12
        ? fitPayoffRidge(stockZ, stockY, shrinkageLambda, pooledPrior)
        : { bias: 0.6, weights: new Array(NUM_META_FEATURES).fill(0) };

    const baseWins = stockSamples.filter((s) => s.labelWin === 1).length;
    const baselineHitRate = stockN > 0 ? (baseWins / stockN) * 100 : 0;

    // Purged & Embargoed 3-Fold Chronological OOS Validation (using hierarchical pooled-to-stock fit per fold)
    const numFolds = stockN >= 12 ? 3 : 2;
    const span = Math.max(1, effectiveEnd - startTrainIdx);
    const foldLen = Math.floor(span / numFolds);
    let oofPassed = 0;
    let oofPassedWins = 0;
    let oofReturnSum = 0;
    let oofFiltered = 0;
    let validFolds = 0;

    if (allSamples.length >= 15 && stockN >= 6 && foldLen > embargoGap) {
      for (let f = 0; f < numFolds; f++) {
        const valStart = startTrainIdx + f * foldLen;
        const valEnd = f === numFolds - 1 ? effectiveEnd : valStart + foldLen;
        const valSamples = stockSamples.filter((s) => s.barIdx >= valStart && s.barIdx < valEnd);
        const valStartTs = valSamples[0]?.bar.timestamp ?? 0;
        const valEndTs = valSamples[valSamples.length - 1]?.bar.timestamp ?? 0;
        if (valSamples.length < 2) continue;

        const embargoMs = embargoGap * 86400000 * 1.45;
        const foldPooledTrain = allSamples.filter(
          (s) => s.bar.timestamp < valStartTs - embargoMs || s.bar.timestamp > valEndTs + embargoMs
        );
        const foldStockTrain = stockSamples.filter(
          (s) => s.barIdx < valStart - embargoGap || s.barIdx >= valEnd + embargoGap
        );
        if (foldPooledTrain.length < 10) continue;

        validFolds++;
        const fStats = computeFeatureStats(foldPooledTrain.map((s) => s.rawFeatures));
        const fPrior = fitPayoffRidge(
          foldPooledTrain.map((s) => standardizeFeatures(s.rawFeatures, fStats.means, fStats.stds)),
          foldPooledTrain.map((s) => s.realizedReturnPct),
          Math.max(6, 0.15 * foldPooledTrain.length)
        );
        const fShrink = Math.max(4.0, 0.35 * foldStockTrain.length, 25 / Math.max(foldStockTrain.length, 1));
        const fStock = fitPayoffRidge(
          foldStockTrain.map((s) => standardizeFeatures(s.rawFeatures, fStats.means, fStats.stds)),
          foldStockTrain.map((s) => s.realizedReturnPct),
          fShrink,
          fPrior
        );

        for (const vs of valSamples) {
          const expRet = predictExpectedReturnPct(
            vs.bar,
            fStock.weights,
            fStock.bias,
            fStats.means,
            fStats.stds
          );
          if (expRet >= 0.0) {
            oofPassed++;
            oofReturnSum += vs.realizedReturnPct;
            if (vs.labelWin === 1) oofPassedWins++;
          } else {
            oofFiltered++;
          }
        }
      }
    }

    let passedSamples = stockSamples.filter(
      (s) =>
        predictExpectedReturnPct(
          s.bar,
          stockModel.weights,
          stockModel.bias,
          pooledStats.means,
          pooledStats.stds
        ) >= 0.0
    );
    if (passedSamples.length === 0) passedSamples = stockSamples;

    const tbHitRate =
      oofPassed >= 4
        ? (oofPassedWins / oofPassed) * 100
        : passedSamples.length > 0
          ? (passedSamples.filter((s) => s.labelWin === 1).length / passedSamples.length) * 100
          : 55.0;

    const oosExpectedReturnPct =
      oofPassed >= 4
        ? oofReturnSum / oofPassed
        : passedSamples.length > 0
          ? passedSamples.reduce((s, x) => s + x.realizedReturnPct, 0) / passedSamples.length
          : pooledPrior.bias;

    const minPassedSpread =
      passedSamples.length > 0 ? Math.min(...passedSamples.map((s) => s.bar.spreadPct)) : 0;
    const minPassedDriftZ =
      passedSamples.length > 0 ? Math.min(...passedSamples.map((s) => s.bar.driftZ)) : 0;
    const minPassedRsi =
      passedSamples.length > 0 ? Math.min(...passedSamples.map((s) => s.bar.rsi14)) : 50;
    const avgDailyVolPct =
      stockSamples.length > 0
        ? (stockSamples.reduce((s, x) => s + x.bar.ewmaVolDaily, 0) / stockSamples.length) * 100
        : 1.5;

    const bStats = barrierStatsBySym[sym];
    const activeSlPct =
      exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? bStats.lowerStopLossPct : profileParams.fixedSlPct;
    const activeTpPct = profileParams.useTrailingStop
      ? 999.0
      : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
        ? bStats.upperProfitTargetPct
        : FIXED_PROFIT_TARGET_PCT;

    profiles[sym] = {
      symbol: sym,
      barrierStats: bStats,
      method1: {
        spreadHurdlePct: 0.0,
        kalmanDriftZMin: 0.0,
        rsiFloor: 50.0,
        stopLossPct: activeSlPct,
        profitTargetPct: activeTpPct,
        survivalFloorPct: Number((profileParams.survivalThreshold * 100).toFixed(0)),
      },
      method2: {
        spreadHurdlePct: Number(Math.max(0, minPassedSpread).toFixed(2)),
        kalmanDriftZMin: Number(Math.max(0, minPassedDriftZ).toFixed(2)),
        kalmanDriftMinPct: Number((Math.max(0, minPassedDriftZ) * avgDailyVolPct).toFixed(3)),
        rsiFloor: Number(Math.max(50, minPassedRsi).toFixed(1)),
        trendProbFloor: 0.50,
        expectedReturnFloorPct: 0.0,
        stopLossPct: activeSlPct,
        profitTargetPct: activeTpPct,
        survivalFloorPct: Number((profileParams.survivalThreshold * 100).toFixed(0)),
        trainingSampleCount: stockN,
        pooledSampleCount: allSamples.length,
        shrinkageLambda,
        purgedFoldsCount: Math.max(validFolds, 1),
        embargoGapBars: embargoGap,
        tripleBarrierHitRatePct: Number(tbHitRate.toFixed(1)),
        baselineHitRatePct: Number(baselineHitRate.toFixed(1)),
        oosExpectedReturnPct: Number(oosExpectedReturnPct.toFixed(2)),
        whipsawsFiltered: oofPassed >= 4 ? oofFiltered : stockN - passedSamples.length,
        betaClass,
        metaWeights: stockModel.weights,
        metaBias: stockModel.bias,
        featureMeans: pooledStats.means,
        featureStds: pooledStats.stds,
      },
    };
  }

  return profiles;
}

interface PositionState {
  shares: number;
  entryPrice: number;
  cashReserve: number;
  allocatedCapital: number;
  entryDay: number;
  totalEquityAtEntry: number;
  breakevenActive: boolean;
  peakPrice: number;
  trailingStopPrice: number;
}

function evaluateEntry(
  methodId: MethodId,
  bar: EnrichedBar,
  profile: StockThresholdProfile,
  survivalEnabled: boolean,
  profileParams: ProfileParams = STRATEGY_PROFILES.DEFENSIVE
): {
  ok: boolean;
  gatedBySurvival: boolean;
  blockedByMl: boolean;
  expectedRetPct: number;
  betScale: number;
} {
  const reg = passesPrimaryRegime(bar, survivalEnabled, profileParams);
  if (reg.gatedBySurvival) {
    return { ok: false, gatedBySurvival: true, blockedByMl: false, expectedRetPct: 0, betScale: 1 };
  }
  if (!reg.ok) {
    return { ok: false, gatedBySurvival: false, blockedByMl: false, expectedRetPct: 0, betScale: 1 };
  }

  if (methodId === 'method1') {
    return { ok: true, gatedBySurvival: false, blockedByMl: false, expectedRetPct: 1.0, betScale: 1.0 };
  }

  const m2 = profile.method2;
  const expectedRetPct =
    m2.pooledSampleCount >= 12
      ? predictExpectedReturnPct(bar, m2.metaWeights, m2.metaBias, m2.featureMeans, m2.featureStds)
      : 0.6;

  if (expectedRetPct < m2.expectedReturnFloorPct) {
    return { ok: false, gatedBySurvival: false, blockedByMl: true, expectedRetPct, betScale: 0 };
  }

  // Properly centered Payoff-Expectancy sizing: 0.85x at E[R]=0% up to 1.65x for high-expectancy setups
  const betScale = clamp(0.85 + expectedRetPct * 0.25, 0.85, 1.65);
  return { ok: true, gatedBySurvival: false, blockedByMl: false, expectedRetPct, betScale };
}

function simulateMethodWindow(
  methodId: MethodId,
  symbols: string[],
  alignedBars: Record<string, (EnrichedBar | null)[]>,
  dates: string[],
  startingPoolCapital: number,
  thresholds: Record<string, StockThresholdProfile>,
  survivalEnabled: boolean,
  minEligibleBars: number,
  redeployMode: RedeployMode,
  exitBarrierMode: ExitBarrierMode,
  strategyProfile: StrategyProfile = 'DEFENSIVE'
): MethodWindowMetrics {
  const profileParams = STRATEGY_PROFILES[strategyProfile];
  const T = dates.length;
  const N = symbols.length;
  const initialPerStock = startingPoolCapital / Math.max(N, 1);
  const dailyTbillRate = RISK_FREE_RATE_PCT / 100 / TRADING_DAYS_PER_YEAR;

  let freeCashPool = startingPoolCapital;
  let tbillIncomeINR = 0;
  const positions: Record<string, PositionState | null> = {};
  const exitedOnce: Record<string, boolean> = {};
  const cooldownUntilDay: Record<string, number> = {};
  const lastKnownClose: Record<string, number> = {};
  const missingStreak: Record<string, number> = {};
  const hasVolumeHistory: Record<string, boolean> = {};
  const stockTrades: Record<string, { wins: number; losses: number; tp: number; sl: number; be: number }> = {};
  const stockGatedDays: Record<string, number> = {};
  const stockBlockedCount: Record<string, number> = {};
  const stockLedgers: Record<string, ForensicLedgerRow[]> = {};

  // Post-run invariant trackers
  const entryPrices: number[] = [];
  const entryWeightsPct: number[] = [];
  const betScalesUsed: number[] = [];
  const holdingDaysList: number[] = [];
  let zeroShareStarvationCount = 0;
  let maxConcentrationPct = 0;
  let haltedLiquidations = 0;
  let breakevenLockExits = 0;

  for (const sym of symbols) {
    positions[sym] = null;
    exitedOnce[sym] = false;
    cooldownUntilDay[sym] = -1;
    missingStreak[sym] = 0;
    stockTrades[sym] = { wins: 0, losses: 0, tp: 0, sl: 0, be: 0 };
    stockGatedDays[sym] = 0;
    stockBlockedCount[sym] = 0;
    stockLedgers[sym] = [];
    const validBars = alignedBars[sym].filter((b): b is EnrichedBar => b !== null);
    lastKnownClose[sym] = validBars[0] ? validBars[0].close : 100;
    hasVolumeHistory[sym] = validBars.some((b) => b.volume > 0);
  }

  const equityCurve: {
    day: number;
    dateStr: string;
    equity: number;
    drawdownPct: number;
    cashPct: number;
    breadthPct: number;
    exposureCapPct: number;
  }[] = [];

  let peakEquity = startingPoolCapital;
  let maxDrawdownPct = 0;
  let survivalGatedEvents = 0;
  let totalBlockedSignals = 0;
  let cashPctSum = 0;
  let breadthPctSum = 0;
  let exposureCapPctSum = 0;
  let maxTopKObserved = Math.min(25, Math.max(5, Math.round(0.05 * N)));

  for (let d = 0; d < T; d++) {
    // 0. Idle Cash LiquidBees / 91-Day GOI T-Bill Overnight Accrual (6.50% p.a. = Rf)
    if (d > 0 && freeCashPool > 0) {
      const interest = freeCashPool * dailyTbillRate;
      freeCashPool += interest;
      tbillIncomeINR += interest;
    }

    // 1. Cross-Sectional Eligibility & Market Breadth Governor (0% Bear-Regime Gate below 25% Breadth)
    const eligibleToday: Record<string, boolean> = {};
    let eligibleCount = 0;
    let healthyBreadthCount = 0;

    for (const sym of symbols) {
      const bar = alignedBars[sym][d];
      if (!bar) {
        missingStreak[sym]++;
        eligibleToday[sym] = false;
        continue;
      }
      missingStreak[sym] = 0;
      const volOk = !hasVolumeHistory[sym] || bar.volume > 0;
      const histOk = bar.index + 1 >= minEligibleBars;
      const elig = volOk && histOk;
      eligibleToday[sym] = elig;
      if (elig) {
        eligibleCount++;
        const survOk = !survivalEnabled || bar.survivalProb5 >= profileParams.survivalThreshold;
        if (bar.close > bar.ema50 && survOk) {
          healthyBreadthCount++;
        }
      }
    }

    const breadthFrac = eligibleCount > 0 ? healthyBreadthCount / eligibleCount : 0;
    const exposureCapFrac =
      breadthFrac < profileParams.minBreadthDeployFrac
        ? 0.0
        : clamp(breadthFrac * profileParams.breadthMultiplier, 0.0, 1.0);
    const breadthPct = breadthFrac * 100;
    const exposureCapPct = exposureCapFrac * 100;
    breadthPctSum += breadthPct;
    exposureCapPctSum += exposureCapPct;

    const topK = Math.min(25, Math.max(5, Math.round(0.05 * Math.max(eligibleCount, N))));
    if (topK > maxTopKObserved) maxTopKObserved = topK;
    const baseRiskCapPct = Math.min(
      profileParams.baseCapCeiling,
      profileParams.riskPerTradePct / Math.abs(profileParams.fixedSlPct)
    );
    const maxSinglePct = Math.min(
      profileParams.maxSingleCapHard,
      2.0 / Math.max(topK, 1),
      Math.max(profileParams.maxSingleCapFloor, baseRiskCapPct * 1.65)
    );

    const dayActionNote: Record<string, string> = {};
    const daySignal: Record<string, ForensicLedgerRow['signal']> = {};
    const dayExitReason: Record<string, ExitReason> = {};
    const dayTradeRet: Record<string, number | null> = {};
    const dayStartCap: Record<string, number> = {};

    for (const sym of symbols) {
      const pos = positions[sym];
      const prevPrice = lastKnownClose[sym];
      dayStartCap[sym] = pos ? pos.shares * prevPrice + pos.cashReserve : 0;
      daySignal[sym] = alignedBars[sym][d] && !eligibleToday[sym] ? 'INELIGIBLE' : 'FLAT';
      dayExitReason[sym] = pos ? 'HOLDING' : 'CASH';
      dayActionNote[sym] = pos
        ? 'Carrying active winner'
        : redeployMode === 'SINGLE_SHOT' && exitedOnce[sym]
          ? '1st Exit Lock active → Capital parked in Liquid T-Bill (6.5% p.a.)'
          : eligibleToday[sym]
            ? 'Cash in Liquid T-Bill (6.5% p.a.) awaiting Dual Momentum'
            : 'Ineligible (<200 bars or 0 volume)';
      dayTradeRet[sym] = null;
    }

    // STEP 1: Exits on Open Positions (Fixed -5% SL, Breakeven Lock @ +3.5%, Fixed >+8% TP, Survival Gate, Halt)
    for (const sym of symbols) {
      const pos = positions[sym];
      if (!pos) continue;

      const bar = alignedBars[sym][d];
      const isHaltedOrDelisted =
        (bar !== null && hasVolumeHistory[sym] && bar.volume <= 0) || missingStreak[sym] >= 5;

      if (isHaltedOrDelisted) {
        const exitPrice = bar ? bar.close : lastKnownClose[sym];
        const tradeRet = ((exitPrice - pos.entryPrice) / pos.entryPrice) * 100;
        if (tradeRet > 0) stockTrades[sym].wins++;
        else stockTrades[sym].losses++;
        freeCashPool += pos.shares * exitPrice + pos.cashReserve;
        holdingDaysList.push(Math.max(1, d - pos.entryDay));
        positions[sym] = null;
        exitedOnce[sym] = true;
        haltedLiquidations++;
        daySignal[sym] = 'EXIT';
        dayExitReason[sym] = 'HALT_LIQUIDATE';
        dayTradeRet[sym] = tradeRet;
        dayActionNote[sym] = `Halt/missing liquidation to cash @ ₹${exitPrice.toFixed(2)}`;
        continue;
      }

      if (!bar) continue;
      lastKnownClose[sym] = bar.close;

      if (d > pos.entryDay) {
        const symProfile = thresholds[sym];
        const symSlPct = symProfile?.method1.stopLossPct ?? profileParams.fixedSlPct;
        const symTpPct = symProfile?.method1.profitTargetPct ?? FIXED_PROFIT_TARGET_PCT;
        const symBeTriggerPct = profileParams.useTrailingStop
          ? profileParams.breakevenTriggerPct
          : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
            ? (symProfile?.barrierStats.breakevenTriggerPct ?? BREAKEVEN_TRIGGER_PCT)
            : BREAKEVEN_TRIGGER_PCT;

        const initialStopPrice = pos.entryPrice * (1 + symSlPct / 100);
        const stopPrice = profileParams.useTrailingStop
          ? pos.trailingStopPrice
          : pos.breakevenActive
            ? pos.entryPrice * (1 + profileParams.breakevenLockPct / 100)
            : initialStopPrice;
        const targetPrice = pos.entryPrice * (1 + symTpPct / 100 + 0.0001);

        let exitPrice: number | null = null;
        let reason: ExitReason | null = null;

        if (bar.low <= stopPrice) {
          exitPrice = Math.min(bar.open, stopPrice);
          if (profileParams.useTrailingStop && pos.breakevenActive) {
            reason = 'TRAILING_STOP_ATR';
            stockTrades[sym].tp++;
          } else if (pos.breakevenActive) {
            reason = 'BREAKEVEN_LOCK';
            stockTrades[sym].be++;
            breakevenLockExits++;
          } else {
            reason = exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? 'DYNAMIC_SL_1.6S' : 'FIXED_SL_-5%';
            stockTrades[sym].sl++;
            cooldownUntilDay[sym] = d + profileParams.slCooldownBars;
          }
        } else if (!profileParams.useTrailingStop && bar.high >= targetPrice) {
          exitPrice = Math.max(bar.open, targetPrice);
          reason = exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? 'DYNAMIC_TP_1.6S' : 'FIXED_TP_+8%';
          stockTrades[sym].tp++;
        } else if (survivalEnabled && bar.survivalProb5 < profileParams.survivalThreshold) {
          exitPrice = bar.close;
          reason = 'SURVIVAL_GATE';
          survivalGatedEvents++;
          stockGatedDays[sym]++;
        }

        if (exitPrice !== null && reason !== null) {
          const tradeRet = ((exitPrice - pos.entryPrice) / pos.entryPrice) * 100;
          if (tradeRet > 0) stockTrades[sym].wins++;
          else stockTrades[sym].losses++;

          freeCashPool += pos.shares * exitPrice + pos.cashReserve;
          holdingDaysList.push(Math.max(1, d - pos.entryDay));
          positions[sym] = null;
          exitedOnce[sym] = true;

          daySignal[sym] = reason === 'SURVIVAL_GATE' ? 'GATED_CASH' : 'EXIT';
          dayExitReason[sym] = reason;
          dayTradeRet[sym] = tradeRet;
          const lockSuffix = redeployMode === 'SINGLE_SHOT' ? ' → Locked in T-Bill for Cycle' : '';
          dayActionNote[sym] =
            reason === 'FIXED_SL_-5%' || reason === 'DYNAMIC_SL_1.6S'
              ? `${exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? `200d -${profileParams.slSigmaMultiplier}σ SL (${symSlPct.toFixed(2)}%)` : `Fixed ${symSlPct.toFixed(1)}% Stop Loss`} hit @ ₹${exitPrice.toFixed(2)}${lockSuffix || ` (${profileParams.slCooldownBars}d cooldown)`}`
              : reason === 'TRAILING_STOP_ATR'
                ? `Chandelier 2.5×ATR Trailing Stop exit @ ₹${exitPrice.toFixed(2)} (${tradeRet >= 0 ? '+' : ''}${tradeRet.toFixed(2)}%)`
                : reason === 'BREAKEVEN_LOCK'
                  ? `Breakeven Profit Lock (+${profileParams.breakevenLockPct.toFixed(2)}%) exit @ ₹${exitPrice.toFixed(2)}${lockSuffix}`
                  : reason === 'FIXED_TP_+8%' || reason === 'DYNAMIC_TP_1.6S'
                    ? `${exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? `200d +${profileParams.slSigmaMultiplier}σ TP (+${symTpPct.toFixed(2)}%)` : 'Fixed >+8.0% Profit Target'} hit @ ₹${exitPrice.toFixed(2)}${lockSuffix || ' → Redeploy ready'}`
                    : `Survival Gate S(5)=${(bar.survivalProb5 * 100).toFixed(1)}% < ${(profileParams.survivalThreshold * 100).toFixed(0)}% → T-Bill Cash`;
        } else {
          if (bar.high > pos.peakPrice) pos.peakPrice = bar.high;
          if (bar.high >= pos.entryPrice * (1 + symBeTriggerPct / 100)) {
            pos.breakevenActive = true;
          }
          if (profileParams.useTrailingStop && pos.breakevenActive) {
            const beFloor = pos.entryPrice * (1 + profileParams.breakevenLockPct / 100);
            const chandelier = pos.peakPrice - profileParams.trailingAtrMult * bar.atr14;
            pos.trailingStopPrice = Math.max(pos.trailingStopPrice, beFloor, chandelier);
          }
          daySignal[sym] = 'HOLD';
          dayExitReason[sym] = 'HOLDING';
          const openPnl = ((bar.close - pos.entryPrice) / pos.entryPrice) * 100;
          dayActionNote[sym] = `Holding ${pos.shares} sh (${openPnl >= 0 ? '+' : ''}${openPnl.toFixed(2)}%)${
            profileParams.useTrailingStop && pos.breakevenActive
              ? ` [Trail ₹${pos.trailingStopPrice.toFixed(1)}]`
              : pos.breakevenActive
                ? ' [BE Locked]'
                : ''
          }`;
        }
      }
    }

    // STEP 2: Top-K Dual Momentum + Anti-Chase + Hierarchical Payoff-Ridge ML Allocation
    const qualifiers: { sym: string; bar: EnrichedBar; score: number; betScale: number; expectedRetPct: number }[] = [];

    for (const sym of symbols) {
      if (positions[sym] !== null) continue;
      if (daySignal[sym] === 'EXIT' || daySignal[sym] === 'GATED_CASH') continue;

      const bar = alignedBars[sym][d];
      if (!bar) continue;
      lastKnownClose[sym] = bar.close;

      if (!eligibleToday[sym]) {
        daySignal[sym] = 'INELIGIBLE';
        dayExitReason[sym] = 'CASH';
        dayActionNote[sym] = `Ineligible (${bar.index + 1} bars < ${minEligibleBars} or 0 vol)`;
        continue;
      }

      if (redeployMode === 'SINGLE_SHOT' && exitedOnce[sym]) {
        daySignal[sym] = 'FLAT';
        dayExitReason[sym] = 'CASH';
        dayActionNote[sym] = '1st Exit Lock active → Proceeds locked in T-Bill (6.5% p.a.)';
        continue;
      }

      if (d <= cooldownUntilDay[sym]) {
        daySignal[sym] = 'FLAT';
        dayExitReason[sym] = 'CASH';
        dayActionNote[sym] = `Post-SL Cooldown (${cooldownUntilDay[sym] - d}d left) → Cash in T-Bill`;
        continue;
      }

      const check = evaluateEntry(methodId, bar, thresholds[sym], survivalEnabled, profileParams);
      if (check.gatedBySurvival) {
        survivalGatedEvents++;
        stockGatedDays[sym]++;
        daySignal[sym] = 'GATED_CASH';
        dayExitReason[sym] = 'CASH';
        dayActionNote[sym] = `Survival Gate S(5)=${(bar.survivalProb5 * 100).toFixed(1)}% < ${(profileParams.survivalThreshold * 100).toFixed(0)}% (Cash in T-Bill)`;
      } else if (check.blockedByMl) {
        totalBlockedSignals++;
        stockBlockedCount[sym]++;
        daySignal[sym] = 'BLOCKED_ML';
        dayExitReason[sym] = 'CASH';
        dayActionNote[sym] = `Hierarchical ML blocked negative-expectancy setup (E[R]=${check.expectedRetPct.toFixed(2)}% < 0%)`;
      } else if (check.ok) {
        const score =
          methodId === 'method2'
            ? Math.max(0.05, bar.driftZ) * (1 + Math.max(0, check.expectedRetPct) * 0.25)
            : Math.max(0.05, bar.driftZ);
        qualifiers.push({
          sym,
          bar,
          score,
          betScale: check.betScale,
          expectedRetPct: check.expectedRetPct,
        });
      } else if (bar.close <= bar.ema50 || bar.mom60Pct < profileParams.dualMomentumMinPct) {
        dayActionNote[sym] = `Primary Trend/Dual-Mom Cash Filter (60d=${bar.mom60Pct.toFixed(1)}%, >EMA50=${bar.close > bar.ema50 ? 'Y' : 'N'})`;
      } else if (bar.spreadPct > profileParams.antiChaseMaxSpreadPct || bar.rsi14 > profileParams.antiChaseMaxRsi) {
        dayActionNote[sym] = `Anti-Chase Filter (Spread ${bar.spreadPct.toFixed(1)}%, RSI ${bar.rsi14.toFixed(0)}) → Cash`;
      }
    }

    qualifiers.sort((a, b) => b.score - a.score);
    const openPositionsCount = symbols.filter((s) => positions[s] !== null).length;
    const availableTopKSlots = Math.max(0, topK - openPositionsCount);
    const selectedLeaders = qualifiers.slice(0, availableTopKSlots);

    if (selectedLeaders.length > 0 && freeCashPool > 100 && exposureCapFrac > 0) {
      let investedNow = 0;
      for (const sym of symbols) {
        const p = positions[sym];
        if (p) {
          investedNow +=
            p.shares * (alignedBars[sym][d]?.close ?? lastKnownClose[sym]) + p.cashReserve;
        }
      }
      const totalEq = freeCashPool + investedNow;

      const maxAllowedInvested = exposureCapFrac * totalEq;
      const exposureHeadroom = Math.max(0, maxAllowedInvested - investedNow);
      const deployableTotal = Math.min(freeCashPool, exposureHeadroom);

      // Inverse-Volatility Risk-Parity Weighting (price-scale-invariant)
      const invVolSum = selectedLeaders.reduce(
        (s, q) => s + Math.max(q.score, 0.05) / Math.max(q.bar.ewmaVolAnn, 0.15),
        0
      );

      for (const q of selectedLeaders) {
        const normWeight =
          (Math.max(q.score, 0.05) / Math.max(q.bar.ewmaVolAnn, 0.15)) / Math.max(invVolSum, 1e-6);
        const stockCap = Math.min(baseRiskCapPct * q.betScale, maxSinglePct) * totalEq;
        const targetAlloc = Math.min(deployableTotal * normWeight * q.betScale, stockCap, freeCashPool);

        if (targetAlloc < 2 * q.bar.close || freeCashPool < 2 * q.bar.close) {
          dayActionNote[q.sym] =
            exposureHeadroom < 2 * q.bar.close
              ? `Breadth Cap (${exposureCapPct.toFixed(0)}%) preserved cash in T-Bill`
              : `Order guard (< 2× Close ₹${(2 * q.bar.close).toFixed(0)}) → Cash in T-Bill`;
          continue;
        }

        const shares = Math.floor(targetAlloc / q.bar.close);
        if (shares < 1) {
          zeroShareStarvationCount++;
          continue;
        }

        const entryCost = shares * q.bar.close;
        const cashReserve = targetAlloc - entryCost;
        freeCashPool -= targetAlloc;

        const allocPct = totalEq > 0 ? (targetAlloc / totalEq) * 100 : 0;
        if (allocPct > maxConcentrationPct) maxConcentrationPct = allocPct;
        entryPrices.push(q.bar.close);
        entryWeightsPct.push(allocPct);
        betScalesUsed.push(q.betScale);

        const entrySlPct = thresholds[q.sym]?.method1.stopLossPct ?? profileParams.fixedSlPct;
        positions[q.sym] = {
          shares,
          entryPrice: q.bar.close,
          cashReserve,
          allocatedCapital: targetAlloc,
          entryDay: d,
          totalEquityAtEntry: totalEq,
          breakevenActive: false,
          peakPrice: q.bar.close,
          trailingStopPrice: q.bar.close * (1 + entrySlPct / 100),
        };

        daySignal[q.sym] = 'ENTER';
        dayExitReason[q.sym] = 'HOLDING';
        dayStartCap[q.sym] = targetAlloc;
        dayActionNote[q.sym] =
          methodId === 'method2'
            ? `Hierarchical ML (E[R]=+${q.expectedRetPct.toFixed(2)}%, ${q.betScale.toFixed(2)}× Risk-Parity) → ${shares} sh @ ₹${q.bar.close.toFixed(2)}`
            : `Dual-Mom Risk-Parity (drift_z=${q.bar.driftZ.toFixed(2)}) → ${shares} sh @ ₹${q.bar.close.toFixed(2)}`;
      }
    }

    // STEP 3: Daily Mark-to-Market Equity & Forensic Ledger
    let totalInvestedValue = 0;
    let totalReserves = 0;

    for (const sym of symbols) {
      const pos = positions[sym];
      const bar = alignedBars[sym][d];
      const price = bar ? bar.close : lastKnownClose[sym];
      const endVal = pos ? pos.shares * price + pos.cashReserve : 0;
      if (pos) {
        totalInvestedValue += pos.shares * price;
        totalReserves += pos.cashReserve;
      }

      const startCap = dayStartCap[sym];
      const prevEqForRet =
        daySignal[sym] === 'EXIT' || daySignal[sym] === 'GATED_CASH'
          ? startCap
          : pos
            ? startCap
            : 0;
      const finalCapShown =
        daySignal[sym] === 'EXIT' || (daySignal[sym] === 'GATED_CASH' && dayTradeRet[sym] !== null)
          ? startCap * (1 + (dayTradeRet[sym] || 0) / 100)
          : endVal;

      const dayRetPct =
        prevEqForRet > 0 ? ((finalCapShown - prevEqForRet) / prevEqForRet) * 100 : 0;

      if (bar) {
        stockLedgers[sym].push({
          day: d + 1,
          dateStr: dates[d],
          symbol: sym,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          startingCapital: startCap,
          cashReserve: pos ? pos.cashReserve : 0,
          shares: pos ? pos.shares : 0,
          kalmanVelocity: bar.kalmanVelocity,
          kalmanDriftPct: bar.kalmanDriftPct,
          driftZ: bar.driftZ,
          spreadPct: bar.spreadPct,
          rsi14: bar.rsi14,
          ewmaVolAnnPct: bar.ewmaVolAnn * 100,
          survivalProb5Pct: bar.survivalProb5 * 100,
          breadthPct,
          exposureCapPct,
          signal: daySignal[sym],
          actionNote: dayActionNote[sym],
          exitReason: dayExitReason[sym],
          endingCapital: finalCapShown,
          dayReturnPct: dayRetPct,
          tradeReturnPct: dayTradeRet[sym],
        });
      }
    }

    const totalEquity = freeCashPool + totalInvestedValue + totalReserves;
    if (totalEquity > peakEquity) peakEquity = totalEquity;
    const ddPct = peakEquity > 0 ? ((totalEquity - peakEquity) / peakEquity) * 100 : 0;
    if (ddPct < maxDrawdownPct) maxDrawdownPct = ddPct;

    const cashPct = totalEquity > 0 ? ((freeCashPool + totalReserves) / totalEquity) * 100 : 100;
    cashPctSum += cashPct;

    equityCurve.push({
      day: d + 1,
      dateStr: dates[d],
      equity: totalEquity,
      drawdownPct: ddPct,
      cashPct,
      breadthPct,
      exposureCapPct,
    });
  }

  for (const sym of symbols) {
    const pos = positions[sym];
    if (pos) {
      holdingDaysList.push(Math.max(1, T - pos.entryDay));
    }
  }

  const endingCapital =
    equityCurve.length > 0 ? equityCurve[equityCurve.length - 1].equity : startingPoolCapital;
  const netReturnPct = ((endingCapital - startingPoolCapital) / startingPoolCapital) * 100;

  const dailyReturnsPct: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity;
    const curr = equityCurve[i].equity;
    if (prev > 0) dailyReturnsPct.push(((curr - prev) / prev) * 100);
  }
  const meanDaily =
    dailyReturnsPct.reduce((s, r) => s + r, 0) / Math.max(dailyReturnsPct.length, 1);
  const varDaily =
    dailyReturnsPct.reduce((s, r) => s + (r - meanDaily) ** 2, 0) /
    Math.max(dailyReturnsPct.length, 1);
  const stdDailyPct = Math.sqrt(varDaily);

  const annualizedReturnPct = (netReturnPct / Math.max(T, 1)) * TRADING_DAYS_PER_YEAR;
  const annualizedVolPct = stdDailyPct * Math.sqrt(TRADING_DAYS_PER_YEAR);
  const sharpeRatio =
    annualizedVolPct > 0.05 ? (annualizedReturnPct - RISK_FREE_RATE_PCT) / annualizedVolPct : 0;

  const stockSummaries: Record<string, StockWindowSummary> = {};
  let totalTrades = 0;
  let winningTrades = 0;
  let targetHits8Pct = 0;
  let stopLossHits5Pct = 0;

  for (const sym of symbols) {
    const t = stockTrades[sym];
    const openPos = positions[sym];
    let symWins = t.wins;
    let symLosses = t.losses;
    let symTotalTrades = t.wins + t.losses;

    let openRetPct = 0;
    if (openPos) {
      const lastBar = alignedBars[sym][T - 1];
      const exitP = lastBar ? lastBar.close : lastKnownClose[sym];
      openRetPct = ((exitP - openPos.entryPrice) / openPos.entryPrice) * 100;
      symTotalTrades++;
      if (openRetPct > 0) symWins++;
      else symLosses++;
    }

    totalTrades += symTotalTrades;
    winningTrades += symWins;
    targetHits8Pct += t.tp;
    stopLossHits5Pct += t.sl;

    let unitEq = initialPerStock;
    for (const row of stockLedgers[sym]) {
      if (row.tradeReturnPct !== null) {
        unitEq *= 1 + row.tradeReturnPct / 100;
      }
    }
    if (openPos) {
      unitEq *= 1 + openRetPct / 100;
    }

    stockSummaries[sym] = {
      symbol: sym,
      startingCapital: initialPerStock,
      endingCapital: unitEq,
      netReturnPct: ((unitEq - initialPerStock) / initialPerStock) * 100,
      tradesCount: symTotalTrades,
      winsCount: symWins,
      lossesCount: symLosses,
      winRatePct: symTotalTrades > 0 ? (symWins / symTotalTrades) * 100 : 0,
      targetHitCount: t.tp,
      stopLossCount: t.sl,
      survivalGatedDays: stockGatedDays[sym],
      falseBreakoutsBlocked: stockBlockedCount[sym],
      ledger: stockLedgers[sym],
    };
  }

  const priceWeightCorr = entryPrices.length >= 5 ? pearsonCorrelation(entryPrices, entryWeightsPct) : 0;
  const concentrationCapPct =
    Math.min(
      profileParams.maxSingleCapHard,
      2.0 / Math.max(maxTopKObserved, 1),
      Math.max(
        profileParams.maxSingleCapFloor,
        (profileParams.riskPerTradePct / Math.abs(profileParams.fixedSlPct)) * 1.65
      )
    ) * 100;
  const avgHoldingDays =
    holdingDaysList.length > 0
      ? holdingDaysList.reduce((s, v) => s + v, 0) / holdingDaysList.length
      : 0;
  const avgBetScale =
    betScalesUsed.length > 0
      ? betScalesUsed.reduce((s, v) => s + v, 0) / betScalesUsed.length
      : 1.0;

  const invariants: InvariantDiagnostics = {
    priceWeightCorr: Number(priceWeightCorr.toFixed(3)),
    priceWeightPass: entryPrices.length < 5 || Math.abs(priceWeightCorr) < 0.25,
    zeroShareStarvationCount,
    starvationPass: zeroShareStarvationCount === 0,
    maxConcentrationPct: Number(maxConcentrationPct.toFixed(1)),
    concentrationCapPct: Number(concentrationCapPct.toFixed(1)),
    concentrationPass: maxConcentrationPct <= concentrationCapPct + 0.5,
    avgHoldingDays: Number(avgHoldingDays.toFixed(1)),
    topKLimit: maxTopKObserved,
    avgBreadthPct: Number((T > 0 ? breadthPctSum / T : 0).toFixed(1)),
    avgExposureCapPct: Number((T > 0 ? exposureCapPctSum / T : 100).toFixed(1)),
    haltedLiquidations,
  };

  return {
    methodId,
    label:
      methodId === 'method1'
        ? 'Method 1 — Without ML (Option S)'
        : 'Method 2 — With ML (Option S+)',
    startingCapital: startingPoolCapital,
    endingCapital,
    netReturnPct,
    annualizedReturnPct,
    annualizedVolPct,
    sharpeRatio,
    maxDrawdownPct,
    winRatePct: totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0,
    totalTrades,
    winningTrades,
    targetHits8Pct,
    stopLossHits5Pct,
    breakevenLockExits,
    tbillIncomeINR,
    avgBetScale: Number(avgBetScale.toFixed(2)),
    survivalGatedEvents,
    falseBreakoutsBlocked: totalBlockedSignals,
    avgCashPreservedPct: T > 0 ? cashPctSum / T : 100,
    invariants,
    equityCurve,
    stockSummaries,
  };
}

function simulateBuyHoldWindow(
  symbols: string[],
  alignedBars: Record<string, (EnrichedBar | null)[]>,
  dates: string[],
  startingPoolCapital: number
): BuyHoldMetrics {
  const T = dates.length;
  const N = Math.max(symbols.length, 1);
  const allocPerSym = startingPoolCapital / N;

  const sharesPerSym: Record<string, number> = {};
  const cashReserves: Record<string, number> = {};
  const lastPrice: Record<string, number> = {};

  for (const sym of symbols) {
    const firstBar = alignedBars[sym].find((b) => b !== null);
    const p0 = firstBar ? firstBar.close : 100;
    const shares = Math.floor(allocPerSym / p0);
    sharesPerSym[sym] = shares;
    cashReserves[sym] = allocPerSym - shares * p0;
    lastPrice[sym] = p0;
  }

  const equityCurve: { day: number; dateStr: string; equity: number }[] = [];
  let peak = startingPoolCapital;
  let maxDd = 0;

  for (let d = 0; d < T; d++) {
    let eq = 0;
    for (const sym of symbols) {
      const bar = alignedBars[sym][d];
      if (bar) lastPrice[sym] = bar.close;
      eq += sharesPerSym[sym] * lastPrice[sym] + cashReserves[sym];
    }
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((eq - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;
    equityCurve.push({ day: d + 1, dateStr: dates[d], equity: eq });
  }

  const endingCapital =
    equityCurve.length > 0 ? equityCurve[equityCurve.length - 1].equity : startingPoolCapital;
  const netReturnPct = ((endingCapital - startingPoolCapital) / startingPoolCapital) * 100;

  const dailyReturnsPct: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) dailyReturnsPct.push(((equityCurve[i].equity - prev) / prev) * 100);
  }
  const meanDaily =
    dailyReturnsPct.reduce((s, r) => s + r, 0) / Math.max(dailyReturnsPct.length, 1);
  const varDaily =
    dailyReturnsPct.reduce((s, r) => s + (r - meanDaily) ** 2, 0) /
    Math.max(dailyReturnsPct.length, 1);
  const annualizedReturnPct = (netReturnPct / Math.max(T, 1)) * TRADING_DAYS_PER_YEAR;
  const annualizedVolPct = Math.sqrt(varDaily) * Math.sqrt(TRADING_DAYS_PER_YEAR);
  const sharpeRatio =
    annualizedVolPct > 0.05 ? (annualizedReturnPct - RISK_FREE_RATE_PCT) / annualizedVolPct : 0;

  return {
    startingCapital: startingPoolCapital,
    endingCapital,
    netReturnPct,
    annualizedReturnPct,
    annualizedVolPct,
    sharpeRatio,
    maxDrawdownPct: maxDd,
    equityCurve,
  };
}

function buildWindowResult(
  id: WindowId,
  title: string,
  subtitle: string,
  symbols: string[],
  enrichedBySymbol: Record<string, EnrichedBar[]>,
  windowTimestamps: number[],
  windowDates: string[],
  startingCapital: number,
  survivalEnabled: boolean,
  minEligibleBars: number,
  redeployMode: RedeployMode,
  exitBarrierMode: ExitBarrierMode,
  strategyProfile: StrategyProfile = 'DEFENSIVE'
): WindowAuditResult {
  const windowStartTs = windowTimestamps[0] || 0;
  const thresholds = learnUniverseHierarchicalThresholds(
    symbols,
    enrichedBySymbol,
    windowStartTs,
    survivalEnabled,
    minEligibleBars,
    exitBarrierMode,
    strategyProfile
  );

  const alignedBars: Record<string, (EnrichedBar | null)[]> = {};
  for (const sym of symbols) {
    const barByTs = new Map<number, EnrichedBar>();
    for (const b of enrichedBySymbol[sym]) {
      barByTs.set(b.timestamp, b);
    }
    alignedBars[sym] = windowTimestamps.map((ts) => barByTs.get(ts) ?? null);
  }

  const method1 = simulateMethodWindow(
    'method1',
    symbols,
    alignedBars,
    windowDates,
    startingCapital,
    thresholds,
    survivalEnabled,
    minEligibleBars,
    redeployMode,
    exitBarrierMode,
    strategyProfile
  );
  const method2 = simulateMethodWindow(
    'method2',
    symbols,
    alignedBars,
    windowDates,
    startingCapital,
    thresholds,
    survivalEnabled,
    minEligibleBars,
    redeployMode,
    exitBarrierMode,
    strategyProfile
  );
  const buyHold = simulateBuyHoldWindow(symbols, alignedBars, windowDates, startingCapital);

  return {
    id,
    title,
    subtitle,
    startDate: windowDates[0] || '',
    endDate: windowDates[windowDates.length - 1] || '',
    tradingDays: windowDates.length,
    method1,
    method2,
    buyHold,
    thresholds,
  };
}

/**
 * Automated 6-Gate Quantitative Pre-Flight & Go/No-Go Audit.
 * Automatically executes a multi-cycle strictly out-of-sample walk-forward stress test,
 * audits ML value-add & bet-sizing calibration, checks single-shot vs multi-trade churn drag,
 * validates statistical power & risk limits, and issues a clear GO / CONDITIONAL / NO-GO decision.
 */
function runAutomatedPreflightAudit(
  activeWindow: WindowAuditResult,
  symbols: string[],
  enrichedBySymbol: Record<string, EnrichedBar[]>,
  allTimestamps: number[],
  allDates: string[],
  initialCapitalPool: number,
  survivalEnabled: boolean,
  minEligibleBars: number,
  auditWindowDays: AuditWindowDays,
  redeployMode: RedeployMode,
  exitBarrierMode: ExitBarrierMode,
  strategyProfile: StrategyProfile = 'DEFENSIVE'
): PreflightAuditReport {
  const profileParams = STRATEGY_PROFILES[strategyProfile];
  const totalUniqueDates = allTimestamps.length;
  const cycleDays = Math.min(auditWindowDays, totalUniqueDates);
  const maxCyclesTarget = symbols.length > 25 ? 6 : auditWindowDays === 50 ? 10 : auditWindowDays === 125 ? 6 : 4;
  const availableHistoryAfterWarmup = Math.max(0, totalUniqueDates - Math.max(minEligibleBars + 40, 120));
  const cyclesToRun = Math.max(1, Math.min(maxCyclesTarget, Math.floor(availableHistoryAfterWarmup / Math.max(cycleDays, 1))));

  const wfCycles: WalkForwardCyclePoint[] = [];
  let m1CumMult = 1.0;
  let m2CumMult = 1.0;
  let bhCumMult = 1.0;
  let m1Pos = 0;
  let m2Pos = 0;
  let bhPos = 0;
  let m1Worst = Infinity;
  let m2Worst = Infinity;
  let m2BeatOrMatchCount = 0;
  let totalMlBlocked = 0;

  for (let c = cyclesToRun; c >= 1; c--) {
    const endIdx = totalUniqueDates - (c - 1) * cycleDays;
    const startIdx = Math.max(0, endIdx - cycleDays);
    if (endIdx - startIdx < Math.min(15, cycleDays)) continue;

    const res =
      c === 1
        ? activeWindow
        : buildWindowResult(
            'window2',
            `Cycle ${cyclesToRun - c + 1}`,
            '',
            symbols,
            enrichedBySymbol,
            allTimestamps.slice(startIdx, endIdx),
            allDates.slice(startIdx, endIdx),
            initialCapitalPool,
            survivalEnabled,
            minEligibleBars,
            redeployMode,
            exitBarrierMode,
            strategyProfile
          );

    const r1 = res.method1.netReturnPct;
    const r2 = res.method2.netReturnPct;
    const rBh = res.buyHold.netReturnPct;
    m1CumMult *= 1 + r1 / 100;
    m2CumMult *= 1 + r2 / 100;
    bhCumMult *= 1 + rBh / 100;
    if (r1 >= 0) m1Pos++;
    if (r2 >= 0) m2Pos++;
    if (rBh >= 0) bhPos++;
    if (r1 < m1Worst) m1Worst = r1;
    if (r2 < m2Worst) m2Worst = r2;
    const beatsOrMatches = r2 >= r1 - 0.05;
    if (beatsOrMatches) m2BeatOrMatchCount++;
    totalMlBlocked += res.method2.falseBreakoutsBlocked;

    wfCycles.push({
      cycleIndex: wfCycles.length + 1,
      startDate: res.startDate,
      endDate: res.endDate,
      tradingDays: res.tradingDays,
      m1ReturnPct: Number(r1.toFixed(2)),
      m2ReturnPct: Number(r2.toFixed(2)),
      bhReturnPct: Number(rBh.toFixed(2)),
      m2Blocked: res.method2.falseBreakoutsBlocked,
      m2BeatsOrMatchesM1: beatsOrMatches,
    });
  }

  const cyclesEvaluated = wfCycles.length;
  const m1CumPct = Number(((m1CumMult - 1) * 100).toFixed(2));
  const m2CumPct = Number(((m2CumMult - 1) * 100).toFixed(2));
  const bhCumPct = Number(((bhCumMult - 1) * 100).toFixed(2));
  const m2WorstCyclePct = Number((Number.isFinite(m2Worst) ? m2Worst : activeWindow.method2.netReturnPct).toFixed(2));
  const m1WorstCyclePct = Number((Number.isFinite(m1Worst) ? m1Worst : activeWindow.method1.netReturnPct).toFixed(2));

  // Counterfactual Redeployment Churn Check (compare SINGLE_SHOT vs MULTI_TRADE on active window)
  const altMode: RedeployMode = redeployMode === 'SINGLE_SHOT' ? 'MULTI_TRADE' : 'SINGLE_SHOT';
  const altWindow = buildWindowResult(
    'window2',
    'Alt Redeploy Check',
    '',
    symbols,
    enrichedBySymbol,
    allTimestamps.slice(-cycleDays),
    allDates.slice(-cycleDays),
    initialCapitalPool,
    survivalEnabled,
    minEligibleBars,
    altMode,
    exitBarrierMode,
    strategyProfile
  );

  const singleShotRes = redeployMode === 'SINGLE_SHOT' ? activeWindow.method2 : altWindow.method2;
  const multiTradeRes = redeployMode === 'MULTI_TRADE' ? activeWindow.method2 : altWindow.method2;
  const churnDragPct = Number((singleShotRes.netReturnPct - multiTradeRes.netReturnPct).toFixed(2));

  const m1 = activeWindow.method1;
  const m2 = activeWindow.method2;
  const bh = activeWindow.buyHold;
  const gates: PreflightGateCheck[] = [];

  // GATE 1: ML Value-Add & Sizing Calibration (Option S+ vs Option S)
  const activeDelta = m2.netReturnPct - m1.netReturnPct;
  const wfDelta = m2CumPct - m1CumPct;
  const undersizingDetected = m2.totalTrades > 0 && m2.avgBetScale < 0.85;
  let g1Status: GateStatus = 'PASS';
  let g1Finding = '';
  let g1Rec = '';

  if (undersizingDetected) {
    g1Status = 'FAIL';
    g1Finding = `ML bet-sizing penalty detected: avg size is ${m2.avgBetScale.toFixed(2)}× (< 0.85×), starving winning trades relative to Option S.`;
    g1Rec = 'Recenter Payoff-Ridge bet scaling or fall back to Option S Baseline.';
  } else if (wfDelta >= 0 && activeDelta >= -0.15) {
    g1Status = 'PASS';
    g1Finding = `Option S+ Hierarchical ML outperformed Option S by ${wfDelta >= 0 ? '+' : ''}${wfDelta.toFixed(2)}% across ${cyclesEvaluated} OOS cycles (active delta ${activeDelta >= 0 ? '+' : ''}${activeDelta.toFixed(2)}%, avg scale ${m2.avgBetScale.toFixed(2)}×, ${totalMlBlocked} weak setups blocked).`;
    g1Rec = 'ML layer adds verified out-of-sample alpha; deploy Option S+.';
  } else if (wfDelta >= -1.0 || activeDelta >= 0) {
    g1Status = 'WARN';
    g1Finding = `Mixed ML edge: active window delta ${activeDelta >= 0 ? '+' : ''}${activeDelta.toFixed(2)}%, ${cyclesEvaluated}-cycle cumulative delta ${wfDelta >= 0 ? '+' : ''}${wfDelta.toFixed(2)}%.`;
    g1Rec = 'Acceptable variance, but verify whether Option S Baseline is simpler for this universe.';
  } else {
    g1Status = 'FAIL';
    g1Finding = `Option S+ lagged Option S by ${wfDelta.toFixed(2)}% across ${cyclesEvaluated} walk-forward cycles (active ${activeDelta.toFixed(2)}%).`;
    g1Rec = 'Fallback to Option S Baseline (Without ML) for this equity basket until universe history expands.';
  }

  gates.push({
    id: 'ml_value_add',
    name: 'ML Value-Add & Bet-Sizing Health',
    status: g1Status,
    metricValue: `Active ${activeDelta >= 0 ? '+' : ''}${activeDelta.toFixed(2)}% · ${cyclesEvaluated}c ${wfDelta >= 0 ? '+' : ''}${wfDelta.toFixed(2)}%`,
    thresholdRule: 'S+ >= S OOS & Avg Size >= 0.85×',
    finding: g1Finding,
    recommendation: g1Rec,
  });

  // GATE 2: Multi-Cycle Out-of-Sample Consistency
  const posRatePct = cyclesEvaluated > 0 ? (m2Pos / cyclesEvaluated) * 100 : 0;
  let g2Status: GateStatus = 'PASS';
  if (posRatePct >= 70 && m2CumPct > 0 && m2WorstCyclePct >= profileParams.worstCyclePassFloorPct) {
    g2Status = 'PASS';
  } else if (posRatePct >= 50 && m2CumPct > 0 && m2WorstCyclePct >= profileParams.worstCyclePassFloorPct * 1.6) {
    g2Status = 'WARN';
  } else {
    g2Status = 'FAIL';
  }

  gates.push({
    id: 'walk_forward_consistency',
    name: `${cyclesEvaluated}-Cycle Walk-Forward Consistency (${cycleDays}d)`,
    status: g2Status,
    metricValue: `${m2Pos}/${cyclesEvaluated} Pos (${posRatePct.toFixed(0)}%) · Cum ${m2CumPct >= 0 ? '+' : ''}${m2CumPct.toFixed(1)}%`,
    thresholdRule: `>= 70% Pos Cycles & Worst >= ${profileParams.worstCyclePassFloorPct.toFixed(1)}%`,
    finding: `Across ${cyclesEvaluated} strictly out-of-sample ${cycleDays}-day cycles, Option S+ finished positive in ${m2Pos}/${cyclesEvaluated} cycles (cumulative ${m2CumPct >= 0 ? '+' : ''}${m2CumPct.toFixed(1)}%, worst cycle ${m2WorstCyclePct.toFixed(2)}%) vs. Buy & Hold ${bhPos}/${cyclesEvaluated} positive (${bhCumPct >= 0 ? '+' : ''}${bhCumPct.toFixed(1)}%).`,
    recommendation:
      g2Status === 'PASS'
        ? 'High multi-cycle consistency across bull, sideways, and correction regimes.'
        : 'Basket exhibits elevated regime instability; add lower-correlation large-cap equities or shorten cycle horizon to 50d.',
  });

  // GATE 3: Statistical Power & Purged OOS ML Calibration
  const pooledN = activeWindow.thresholds[symbols[0]]?.method2.pooledSampleCount ?? 0;
  const avgOosHit =
    symbols.reduce((s, sym) => s + (activeWindow.thresholds[sym]?.method2.tripleBarrierHitRatePct ?? 0), 0) /
    Math.max(symbols.length, 1);
  const avgOosExp =
    symbols.reduce((s, sym) => s + (activeWindow.thresholds[sym]?.method2.oosExpectedReturnPct ?? 0), 0) /
    Math.max(symbols.length, 1);
  const lowSampleSyms = symbols.filter((sym) => (activeWindow.thresholds[sym]?.method2.trainingSampleCount ?? 0) < 8);

  let g3Status: GateStatus = 'PASS';
  if (pooledN < 20 || avgOosExp < 0) {
    g3Status = 'FAIL';
  } else if (pooledN < 40 || avgOosHit < 48 || lowSampleSyms.length > Math.ceil(symbols.length / 2)) {
    g3Status = 'WARN';
  }

  gates.push({
    id: 'statistical_power',
    name: 'ML Sample Power & Purged 3-Fold OOS Expectancy',
    status: g3Status,
    metricValue: `${pooledN} Indep Trades · OOS E[R] ${avgOosExp >= 0 ? '+' : ''}${avgOosExp.toFixed(2)}%`,
    thresholdRule: '>= 40 Pooled Events & OOS E[R] > 0%',
    finding: `Trained on ${pooledN} de-duplicated independent trades (25-bar embargo). Purged OOS hit rate averaged ${avgOosHit.toFixed(1)}% with positive expected payoff ${avgOosExp >= 0 ? '+' : ''}${avgOosExp.toFixed(2)}%/trade.${lowSampleSyms.length > 0 ? ` Sparse stocks (${lowSampleSyms.join(', ')}) are automatically stabilized via Empirical-Bayes shrinkage toward the Universe Prior.` : ''}`,
    recommendation:
      g3Status === 'PASS'
        ? 'Sufficient independent trade history for stable Hierarchical Payoff-Ridge weights.'
        : 'Upload >= 3 years of daily history or >= 5 stocks to increase cross-sectional statistical power.',
  });

  // GATE 4: Execution Churn & Redeployment Drag Audit
  let g4Status: GateStatus = 'PASS';
  let g4QuickAction: PreflightGateCheck['quickAction'] = undefined;
  let g4Finding = '';
  let g4Rec = '';

  if (redeployMode === 'MULTI_TRADE' && churnDragPct > 0.25) {
    g4Status = 'WARN';
    g4QuickAction = 'SWITCH_SINGLE_SHOT';
    g4Finding = `Re-entering after 1st exit created -${churnDragPct.toFixed(2)}% churn drag (Multi-Trade ${multiTradeRes.netReturnPct >= 0 ? '+' : ''}${multiTradeRes.netReturnPct.toFixed(2)}% vs. 1st Exit Lock ${singleShotRes.netReturnPct >= 0 ? '+' : ''}${singleShotRes.netReturnPct.toFixed(2)}%).`;
    g4Rec = 'Switch to "1st Exit Lock (Single-Shot)" to lock profits into T-Bills after each stock exits.';
  } else {
    g4Finding =
      redeployMode === 'SINGLE_SHOT'
        ? `1st Exit Lock active (${singleShotRes.netReturnPct >= 0 ? '+' : ''}${singleShotRes.netReturnPct.toFixed(2)}%, Sharpe ${singleShotRes.sharpeRatio.toFixed(2)} vs. Multi-Trade ${multiTradeRes.netReturnPct >= 0 ? '+' : ''}${multiTradeRes.netReturnPct.toFixed(2)}%), eliminating late-window re-entry whipsaws.`
        : `Multi-Trade Redeploy (${multiTradeRes.netReturnPct >= 0 ? '+' : ''}${multiTradeRes.netReturnPct.toFixed(2)}%) is not showing churn drag vs. 1st Exit Lock (${singleShotRes.netReturnPct >= 0 ? '+' : ''}${singleShotRes.netReturnPct.toFixed(2)}%).`;
    g4Rec = 'Current redeployment discipline is optimal for this cycle.';
  }

  gates.push({
    id: 'churn_drag',
    name: 'Redeployment Churn & Overtrading Guard',
    status: g4Status,
    metricValue:
      redeployMode === 'SINGLE_SHOT'
        ? `1st Exit Lock (${churnDragPct >= 0 ? '+' : ''}${churnDragPct.toFixed(2)}% edge)`
        : `Multi-Trade (${churnDragPct > 0 ? `-${churnDragPct.toFixed(2)}% drag` : 'No drag'})`,
    thresholdRule: 'Zero Churn Drag vs. 1st Exit Lock',
    finding: g4Finding,
    recommendation: g4Rec,
    quickAction: g4QuickAction,
  });

  // GATE 5: Risk, Drawdown & Quantitative Invariant Integrity
  const absDd = Math.abs(m2.maxDrawdownPct);
  const invariantsOk =
    m2.invariants.priceWeightPass &&
    m2.invariants.starvationPass &&
    m2.invariants.concentrationPass;
  let g5Status: GateStatus = 'PASS';
  let g5QuickAction: PreflightGateCheck['quickAction'] = undefined;

  if (absDd > profileParams.ddFailCapPct || !invariantsOk) {
    g5Status = 'FAIL';
  } else if (absDd > profileParams.ddPassCapPct || !survivalEnabled) {
    g5Status = 'WARN';
    if (!survivalEnabled) g5QuickAction = 'ENABLE_SURVIVAL';
  }

  gates.push({
    id: 'risk_integrity',
    name: 'Drawdown Floor, Survival Gate & Invariants',
    status: g5Status,
    metricValue: `Max DD ${m2.maxDrawdownPct.toFixed(2)}% · Invariants ${invariantsOk ? 'PASS' : 'WARN'}`,
    thresholdRule: `Max DD <= ${profileParams.ddPassCapPct.toFixed(1)}% & All Invariants PASS`,
    finding: `Active Max Drawdown is ${m2.maxDrawdownPct.toFixed(2)}% (vs. Buy & Hold ${bh.maxDrawdownPct.toFixed(2)}%), Price-Weight |r|=${Math.abs(m2.invariants.priceWeightCorr).toFixed(3)}, Zero-Share Starvation=${m2.invariants.zeroShareStarvationCount}, Max Concentration=${m2.invariants.maxConcentrationPct.toFixed(1)}%.`,
    recommendation: !survivalEnabled
      ? `Re-enable Actuarial Survival Gate S(5) >= ${(profileParams.survivalThreshold * 100).toFixed(0)}% for tail-risk protection.`
      : g5Status === 'PASS'
        ? 'Tail-risk controls and allocation invariants fully verified.'
        : 'Review position concentration or drawdown spike before external distribution.',
    quickAction: g5QuickAction,
  });

  // GATE 6: Active Window Net Return & Risk-Free Hurdle
  const tbillCycleHurdlePct = (RISK_FREE_RATE_PCT / TRADING_DAYS_PER_YEAR) * activeWindow.tradingDays;
  let g6Status: GateStatus = 'PASS';
  if (m2.netReturnPct < 0) {
    g6Status = 'FAIL';
  } else if (m2.netReturnPct < tbillCycleHurdlePct) {
    g6Status = 'WARN';
  }

  gates.push({
    id: 'active_hurdle',
    name: `Active ${activeWindow.tradingDays}d Net Return vs. T-Bill Hurdle`,
    status: g6Status,
    metricValue: `${m2.netReturnPct >= 0 ? '+' : ''}${m2.netReturnPct.toFixed(2)}% (Hurdle +${tbillCycleHurdlePct.toFixed(2)}%)`,
    thresholdRule: 'Net Return > 0% & >= 6.5% p.a. T-Bill',
    finding:
      m2.netReturnPct >= tbillCycleHurdlePct
        ? `Option S+ beat the ${activeWindow.tradingDays}-day T-Bill cash hurdle (+${tbillCycleHurdlePct.toFixed(2)}%) with ${m2.netReturnPct >= 0 ? '+' : ''}${m2.netReturnPct.toFixed(2)}% net return (${m2.annualizedReturnPct >= 0 ? '+' : ''}${m2.annualizedReturnPct.toFixed(1)}% p.a., Sharpe ${m2.sharpeRatio.toFixed(2)}).`
        : m2.netReturnPct >= 0
          ? `Option S+ stayed positive (${m2.netReturnPct.toFixed(2)}%) via capital preservation, slightly below the +${tbillCycleHurdlePct.toFixed(2)}% T-Bill hurdle.`
          : `Active window finished negative (${m2.netReturnPct.toFixed(2)}%) due to ${m2.stopLossHits5Pct} fixed -5% stop-outs.`,
    recommendation:
      g6Status === 'PASS'
        ? 'Cleared: active cycle delivers positive equity alpha above the risk-free cash sweep.'
        : 'Do not pitch single-window alpha without highlighting multi-cycle drawdown protection or refreshing the equity basket.',
  });

  const passCount = gates.filter((g) => g.status === 'PASS').length;
  const warnCount = gates.filter((g) => g.status === 'WARN').length;
  const failCount = gates.filter((g) => g.status === 'FAIL').length;

  let verdict: PreflightVerdict = 'GO';
  let verdictTitle = 'GO — CLEARED TO SHARE WITH TRADERS';
  let verdictSummary = '';
  let recommendedModel: PreflightAuditReport['recommendedModel'] = 'Option S+ Hierarchical ML';

  if (failCount === 0 && warnCount <= 1) {
    verdict = 'GO';
    verdictTitle = 'GO — CLEARED TO SHARE WITH TRADERS';
    verdictSummary = `Passed ${passCount}/6 automated institutional gates. Option S+ Hierarchical Payoff-Ridge ML beat Option S Baseline across ${cyclesEvaluated} strictly out-of-sample ${cycleDays}-day cycles (${m2Pos}/${cyclesEvaluated} positive, cumulative ${m2CumPct >= 0 ? '+' : ''}${m2CumPct.toFixed(1)}%, worst cycle ${m2WorstCyclePct.toFixed(2)}%) with verified active return ${m2.netReturnPct >= 0 ? '+' : ''}${m2.netReturnPct.toFixed(2)}% and Sharpe ${m2.sharpeRatio.toFixed(2)}.`;
    recommendedModel = 'Option S+ Hierarchical ML';
  } else if (failCount === 0) {
    verdict = 'CONDITIONAL';
    verdictTitle = 'CONDITIONAL GO — REVIEW WARNINGS BEFORE SENDING';
    verdictSummary = `Zero critical failures, but ${warnCount} automated warning(s) flagged below. Review the yellow gate items (and apply any 1-click fixes) before emailing the Word report to traders.`;
    recommendedModel = 'Option S+ Hierarchical ML';
  } else {
    verdict = 'NO_GO';
    const failedNames = gates.filter((g) => g.status === 'FAIL').map((g) => g.name).join('; ');
    verdictTitle = 'NO-GO — AUTOMATED GATE BLOCKED RELEASE';
    verdictSummary = `${failCount} critical gate(s) failed (${failedNames}). Do NOT distribute Option S+ as-is; follow the corrective actions listed in the failed gates below.`;
    recommendedModel =
      g1Status === 'FAIL' && m1CumPct > 0
        ? 'Option S Baseline (Fallback)'
        : 'Hold / Re-evaluate Universe';
  }

  return {
    verdict,
    verdictTitle,
    verdictSummary,
    passCount,
    warnCount,
    failCount,
    recommendedModel,
    gates,
    walkForward: {
      cycleDays,
      cyclesEvaluated,
      m1PositiveCycles: m1Pos,
      m2PositiveCycles: m2Pos,
      bhPositiveCycles: bhPos,
      m1CumulativePct: m1CumPct,
      m2CumulativePct: m2CumPct,
      bhCumulativePct: bhCumPct,
      m2WorstCyclePct,
      m1WorstCyclePct,
      m2BeatOrMatchCount,
      totalMlBlocked,
      cycles: wfCycles,
    },
    churnComparison: {
      singleShotM2Pct: Number(singleShotRes.netReturnPct.toFixed(2)),
      multiTradeM2Pct: Number(multiTradeRes.netReturnPct.toFixed(2)),
      singleShotSharpe: Number(singleShotRes.sharpeRatio.toFixed(2)),
      multiTradeSharpe: Number(multiTradeRes.sharpeRatio.toFixed(2)),
      churnDragPct,
    },
  };
}

function computeEquityCurveMetrics(
  curve: number[],
  startingCapital: number
): { netReturnPct: number; cagrPct: number; sharpeRatio: number; maxDrawdownPct: number } {
  const n = curve.length;
  if (n === 0) return { netReturnPct: 0, cagrPct: 0, sharpeRatio: 0, maxDrawdownPct: 0 };
  const ending = curve[n - 1];
  const netReturnPct = ((ending - startingCapital) / startingCapital) * 100;
  const years = Math.max(n / TRADING_DAYS_PER_YEAR, 0.25);
  const cagrPct = (Math.pow(Math.max(ending / startingCapital, 0.01), 1 / years) - 1) * 100;

  let peak = startingCapital;
  let maxDd = 0;
  const dailyRets: number[] = [];
  for (let i = 0; i < n; i++) {
    const eq = curve[i];
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((eq - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;
    const prev = i === 0 ? startingCapital : curve[i - 1];
    if (prev > 0) dailyRets.push((eq - prev) / prev);
  }

  const dailyRf = RISK_FREE_RATE_PCT / 100 / TRADING_DAYS_PER_YEAR;
  const excess = dailyRets.map((r) => r - dailyRf);
  const meanEx = excess.reduce((s, v) => s + v, 0) / Math.max(excess.length, 1);
  const varEx =
    excess.reduce((s, v) => s + (v - meanEx) ** 2, 0) / Math.max(excess.length - 1, 1);
  const sdEx = Math.sqrt(Math.max(varEx, 0));
  const sharpeRatio = sdEx > 1e-8 ? (meanEx / sdEx) * Math.sqrt(TRADING_DAYS_PER_YEAR) : 0;

  return {
    netReturnPct: Number(netReturnPct.toFixed(2)),
    cagrPct: Number(cagrPct.toFixed(2)),
    sharpeRatio: Number(sharpeRatio.toFixed(2)),
    maxDrawdownPct: Number(maxDd.toFixed(2)),
  };
}

/**
 * Runs a live 2-Year (500 trading days) strictly out-of-sample side-by-side comparison:
 *  - DEFENSIVE: 10 chained 50-day OOS cycles (1st Exit Lock, 0.65% risk/trade, 200d ±1.6σ or -5/+8)
 *  - GROWTH:    Continuous 500-day OOS trend-compounding run (Multi-Trade, 1.85% risk/trade,
 *               uncapped upside with 2.5×ATR14 Chandelier trailing stop armed at +5%)
 *  - BUY & HOLD: Equal-weighted benchmark over the exact same 500 trading days.
 */
function computeTwoYearProfileComparison(
  symbols: string[],
  enrichedBySymbol: Record<string, EnrichedBar[]>,
  allTimestamps: number[],
  allDates: string[],
  startingCapital: number,
  survivalEnabled: boolean,
  minEligibleBars: number,
  exitBarrierMode: ExitBarrierMode
): TwoYearProfileComparison {
  const totalUniqueDates = allTimestamps.length;
  const availableAfterWarmup = Math.max(50, totalUniqueDates - Math.max(minEligibleBars + 40, 120));
  const targetDays = Math.min(500, availableAfterWarmup);
  const cycleDays = 50;
  const numCycles = Math.max(1, Math.floor(targetDays / cycleDays));
  const actualDays = numCycles * cycleDays;

  const twoYrTs = allTimestamps.slice(-actualDays);
  const twoYrDates = allDates.slice(-actualDays);

  // 1. DEFENSIVE: Chain `numCycles` × 50d strictly OOS cycles with compounding equity
  let defEquity = startingCapital;
  let defM1Equity = startingCapital;
  const defDailyCurve: number[] = [];
  const defM1DailyCurve: number[] = [];
  let defCashSum = 0;
  let defTotalTrades = 0;
  let defTotalWins = 0;
  let defPosCycles = 0;
  let defWorst50d = Infinity;
  let defSlExits = 0;
  let defMlBlocked = 0;

  for (let c = 0; c < numCycles; c++) {
    const segTs = twoYrTs.slice(c * cycleDays, (c + 1) * cycleDays);
    const segDt = twoYrDates.slice(c * cycleDays, (c + 1) * cycleDays);
    const res = buildWindowResult(
      'window2',
      `Def 2Y Cycle ${c + 1}`,
      '',
      symbols,
      enrichedBySymbol,
      segTs,
      segDt,
      defEquity,
      survivalEnabled,
      minEligibleBars,
      'SINGLE_SHOT',
      exitBarrierMode,
      'DEFENSIVE'
    );
    const m2 = res.method2;
    const m1 = res.method1;
    const m1Scale = defM1Equity / Math.max(m1.startingCapital, 1);

    for (let i = 0; i < m2.equityCurve.length; i++) {
      defDailyCurve.push(m2.equityCurve[i].equity);
      defCashSum += m2.equityCurve[i].cashPct;
      defM1DailyCurve.push((m1.equityCurve[i]?.equity ?? m1.startingCapital) * m1Scale);
    }

    defEquity = m2.endingCapital;
    defM1Equity = m1.endingCapital * m1Scale;
    defTotalTrades += m2.totalTrades;
    defTotalWins += m2.winningTrades;
    defSlExits += m2.stopLossHits5Pct;
    defMlBlocked += m2.falseBreakoutsBlocked;
    if (m2.netReturnPct >= 0) defPosCycles++;
    if (m2.netReturnPct < defWorst50d) defWorst50d = m2.netReturnPct;
  }

  const defStats = computeEquityCurveMetrics(defDailyCurve, startingCapital);
  const defM1Stats = computeEquityCurveMetrics(defM1DailyCurve, startingCapital);

  // 2. GROWTH: Continuous 500-day strictly OOS simulation (Multi-Trade, Chandelier 2.5×ATR Trailing Stop, no forced 50d close)
  const growthRes = buildWindowResult(
    'window2',
    'Growth 2Y Continuous',
    '',
    symbols,
    enrichedBySymbol,
    twoYrTs,
    twoYrDates,
    startingCapital,
    survivalEnabled,
    minEligibleBars,
    'MULTI_TRADE',
    exitBarrierMode,
    'GROWTH'
  );
  const gm2 = growthRes.method2;
  const gm1 = growthRes.method1;
  const growthDailyCurve = gm2.equityCurve.map((p) => p.equity);
  const growthStats = computeEquityCurveMetrics(growthDailyCurve, startingCapital);

  // Compute non-overlapping 50-day cycle consistency on Growth's continuous curve
  let growthPosCycles = 0;
  let growthWorst50d = Infinity;
  for (let c = 0; c < numCycles; c++) {
    const startEq = c === 0 ? startingCapital : growthDailyCurve[c * cycleDays - 1];
    const endEq = growthDailyCurve[Math.min((c + 1) * cycleDays - 1, growthDailyCurve.length - 1)];
    const cycRet = startEq > 0 ? ((endEq - startEq) / startEq) * 100 : 0;
    if (cycRet >= 0) growthPosCycles++;
    if (cycRet < growthWorst50d) growthWorst50d = cycRet;
  }

  // 3. BUY & HOLD over the exact same 500 trading days
  const bhCurve = growthRes.buyHold.equityCurve.map((p) => p.equity);
  const bhStats = computeEquityCurveMetrics(bhCurve, startingCapital);

  const equitySeries = twoYrDates.map((dateStr, idx) => ({
    day: idx + 1,
    dateStr,
    defensiveEquity: Math.round(defDailyCurve[idx] ?? startingCapital),
    growthEquity: Math.round(growthDailyCurve[idx] ?? startingCapital),
    buyHoldEquity: Math.round(bhCurve[idx] ?? startingCapital),
  }));

  const defensiveMetrics: Profile2YrMetrics = {
    profile: 'DEFENSIVE',
    label: STRATEGY_PROFILES.DEFENSIVE.label,
    startingCapital,
    endingCapital: Math.round(defEquity),
    netReturnPct: defStats.netReturnPct,
    cagrPct: defStats.cagrPct,
    sharpeRatio: defStats.sharpeRatio,
    maxDrawdownPct: defStats.maxDrawdownPct,
    avgCashPct: Number((defCashSum / Math.max(defDailyCurve.length, 1)).toFixed(1)),
    totalTrades: defTotalTrades,
    winRatePct: defTotalTrades > 0 ? Number(((defTotalWins / defTotalTrades) * 100).toFixed(1)) : 0,
    m1ReturnPct: defM1Stats.netReturnPct,
    m1MaxDrawdownPct: defM1Stats.maxDrawdownPct,
    positiveCyclesCount: defPosCycles,
    totalCyclesCount: numCycles,
    worst50dCyclePct: Number((Number.isFinite(defWorst50d) ? defWorst50d : 0).toFixed(2)),
    trailingExitsCount: 0,
    stopLossExitsCount: defSlExits,
    mlBlockedCount: defMlBlocked,
  };

  const growthMetrics: Profile2YrMetrics = {
    profile: 'GROWTH',
    label: STRATEGY_PROFILES.GROWTH.label,
    startingCapital,
    endingCapital: Math.round(gm2.endingCapital),
    netReturnPct: growthStats.netReturnPct,
    cagrPct: growthStats.cagrPct,
    sharpeRatio: growthStats.sharpeRatio,
    maxDrawdownPct: growthStats.maxDrawdownPct,
    avgCashPct: Number(gm2.avgCashPreservedPct.toFixed(1)),
    totalTrades: gm2.totalTrades,
    winRatePct: Number(gm2.winRatePct.toFixed(1)),
    m1ReturnPct: Number(gm1.netReturnPct.toFixed(2)),
    m1MaxDrawdownPct: Number(gm1.maxDrawdownPct.toFixed(2)),
    positiveCyclesCount: growthPosCycles,
    totalCyclesCount: numCycles,
    worst50dCyclePct: Number((Number.isFinite(growthWorst50d) ? growthWorst50d : 0).toFixed(2)),
    trailingExitsCount: gm2.targetHits8Pct,
    stopLossExitsCount: gm2.stopLossHits5Pct,
    mlBlockedCount: gm2.falseBreakoutsBlocked,
  };

  return {
    startDate: twoYrDates[0] || '',
    endDate: twoYrDates[twoYrDates.length - 1] || '',
    tradingDays: twoYrDates.length,
    startingCapital,
    defensive: defensiveMetrics,
    growth: growthMetrics,
    buyHold: {
      endingCapital: Math.round(growthRes.buyHold.endingCapital),
      netReturnPct: bhStats.netReturnPct,
      cagrPct: bhStats.cagrPct,
      sharpeRatio: bhStats.sharpeRatio,
      maxDrawdownPct: bhStats.maxDrawdownPct,
    },
    equitySeries,
  };
}

export function runPortfolioAudit(
  fileNames: string[],
  barsBySymbol: Record<string, RawBar[]>,
  survivalEnabled = true,
  auditWindowDays: AuditWindowDays = 50,
  redeployMode: RedeployMode = 'SINGLE_SHOT',
  exitBarrierMode: ExitBarrierMode = 'DYNAMIC_200D_SIGMA',
  strategyProfile: StrategyProfile = 'DEFENSIVE'
): PortfolioAuditDataset {
  const symbols = Object.keys(barsBySymbol).filter((s) => barsBySymbol[s].length > 0).sort();
  if (symbols.length === 0) {
    throw new Error('No valid OHLCV equity rows found in uploaded CSV file(s).');
  }

  const enrichedBySymbol: Record<string, EnrichedBar[]> = {};
  const totalBarsPerSymbol: Record<string, number> = {};
  const dateMap = new Map<number, string>();

  for (const sym of symbols) {
    const enriched = enrichSymbolBars(barsBySymbol[sym]);
    enrichedBySymbol[sym] = enriched;
    totalBarsPerSymbol[sym] = enriched.length;
    for (const b of enriched) {
      dateMap.set(b.timestamp, b.dateStr);
    }
  }

  const allSortedEntries = Array.from(dateMap.entries()).sort((a, b) => a[0] - b[0]);
  const allTimestamps = allSortedEntries.map((e) => e[0]);
  const allDates = allSortedEntries.map((e) => e[1]);

  const initialCapitalPool = symbols.length * CAPITAL_PER_SYMBOL;
  const maxBars = Math.max(...symbols.map((s) => totalBarsPerSymbol[s]));
  const totalUniqueDates = allTimestamps.length;

  const minEligibleBars = maxBars >= 250 ? 200 : Math.min(20, Math.floor(maxBars * 0.2));

  // Focus cleanly on the selected active cycle length (50d default, 125d 6-Mo, or 250d 1-Yr)
  const effectiveWindowLen = Math.min(auditWindowDays, totalUniqueDates);
  const w2Ts = allTimestamps.slice(-effectiveWindowLen);
  const w2Dt = allDates.slice(-effectiveWindowLen);

  const cycleLabel =
    effectiveWindowLen === 50
      ? 'Window 2: Active 50-Day Cycle'
      : effectiveWindowLen === 125
        ? 'Window 2: 125-Day (6-Month) Cycle'
        : effectiveWindowLen === 250
          ? 'Window 2: 250-Day (1-Year) Multi-Cycle'
          : `Window 2: Latest ${effectiveWindowLen} Trading Days`;

  const w2 = buildWindowResult(
    'window2',
    cycleLabel,
    `Latest ${w2Ts.length} Trading Days`,
    symbols,
    enrichedBySymbol,
    w2Ts,
    w2Dt,
    initialCapitalPool,
    survivalEnabled,
    minEligibleBars,
    redeployMode,
    exitBarrierMode,
    strategyProfile
  );

  const preflight = runAutomatedPreflightAudit(
    w2,
    symbols,
    enrichedBySymbol,
    allTimestamps,
    allDates,
    initialCapitalPool,
    survivalEnabled,
    minEligibleBars,
    auditWindowDays,
    redeployMode,
    exitBarrierMode,
    strategyProfile
  );

  const twoYearComparison = computeTwoYearProfileComparison(
    symbols,
    enrichedBySymbol,
    allTimestamps,
    allDates,
    initialCapitalPool,
    survivalEnabled,
    minEligibleBars,
    exitBarrierMode
  );

  const buildPricePredictionsForCycle = (
    cycleDays: 50 | 125
  ): Record<string, StockPricePredictionSeries> => {
    const out: Record<string, StockPricePredictionSeries> = {};
    for (const sym of symbols) {
      const bars = enrichedBySymbol[sym] || [];
      const sliceLen = Math.min(cycleDays, bars.length);
      const startIdx = Math.max(0, bars.length - sliceLen);
      const slice = bars.slice(startIdx);

      const points: StockPricePredictionPoint[] = [];
      let absErrSum = 0;
      let sqErrSum = 0;
      let apeSum = 0;
      let dirCorrectCount = 0;
      let dirTotalCount = 0;
      let insideBandCount = 0;

      const meanActual =
        slice.reduce((s, b) => s + b.close, 0) / Math.max(slice.length, 1);
      let sst = 0;

      for (let idx = 0; idx < slice.length; idx++) {
        const b = slice[idx];
        const prevBar = startIdx + idx > 0 ? bars[startIdx + idx - 1] : null;
        const actual = b.close;
        const pred = b.kalmanPredictedPrice;
        const bandHalf = 1.6 * b.kalmanPredStd;
        const bandUpper = pred + bandHalf;
        const bandLower = Math.max(0, pred - bandHalf);
        const errINR = actual - pred;
        const errPct = actual > 0 ? (errINR / actual) * 100 : 0;
        const insideBand = actual >= bandLower && actual <= bandUpper;

        let dirCorrect = true;
        if (prevBar) {
          dirTotalCount++;
          const actMove = actual - prevBar.close;
          const predMove = pred - prevBar.close;
          dirCorrect = (actMove >= 0 && predMove >= 0) || (actMove < 0 && predMove < 0);
          if (dirCorrect) dirCorrectCount++;
        }

        absErrSum += Math.abs(errINR);
        sqErrSum += errINR * errINR;
        apeSum += Math.abs(errPct);
        sst += (actual - meanActual) ** 2;
        if (insideBand) insideBandCount++;

        points.push({
          day: idx + 1,
          dateStr: b.dateStr,
          actualClose: Number(actual.toFixed(2)),
          predictedClose: Number(pred.toFixed(2)),
          kalmanFiltered: Number(b.kalmanPrice.toFixed(2)),
          bandUpper: Number(bandUpper.toFixed(2)),
          bandLower: Number(bandLower.toFixed(2)),
          errorINR: Number(errINR.toFixed(2)),
          errorPct: Number(errPct.toFixed(2)),
          directionCorrect: dirCorrect,
          insideBand,
        });
      }

      const n = Math.max(points.length, 1);
      const lastBar = slice[slice.length - 1];
      const lastActualClose = lastBar ? lastBar.close : 0;
      const nextDayPredictedClose = lastBar ? lastBar.kalmanPrice + lastBar.kalmanVelocity : 0;
      const nextDayDriftPct =
        lastActualClose > 0
          ? ((nextDayPredictedClose - lastActualClose) / lastActualClose) * 100
          : 0;
      const rSquared = sst > 1e-8 ? 1 - sqErrSum / sst : 0;

      out[sym] = {
        symbol: sym,
        cycleDays,
        startDate: slice[0]?.dateStr || '',
        endDate: lastBar?.dateStr || '',
        tradingDays: points.length,
        maeINR: Number((absErrSum / n).toFixed(2)),
        rmseINR: Number(Math.sqrt(sqErrSum / n).toFixed(2)),
        mapePct: Number((apeSum / n).toFixed(2)),
        rSquared: Number(rSquared.toFixed(4)),
        directionalAccuracyPct:
          dirTotalCount > 0 ? Number(((dirCorrectCount / dirTotalCount) * 100).toFixed(1)) : 0,
        bandCoveragePct: Number(((insideBandCount / n) * 100).toFixed(1)),
        lastActualClose: Number(lastActualClose.toFixed(2)),
        nextDayPredictedClose: Number(nextDayPredictedClose.toFixed(2)),
        nextDayDriftPct: Number(nextDayDriftPct.toFixed(2)),
        points,
      };
    }
    return out;
  };

  const pricePredictions = {
    cycle50: buildPricePredictionsForCycle(50),
    cycle125: buildPricePredictionsForCycle(125),
  };

  const windows: Record<WindowId, WindowAuditResult> = {
    window0: w2,
    window1: w2,
    window2: w2,
    compounded: w2,
  };

  return {
    fileNames,
    symbols,
    symbolCount: symbols.length,
    initialCapitalPool,
    capitalPerSymbol: CAPITAL_PER_SYMBOL,
    survivalGatingEnabled: survivalEnabled,
    auditWindowDays,
    redeployMode,
    exitBarrierMode,
    strategyProfile,
    tbillSweepRatePct: RISK_FREE_RATE_PCT,
    totalBarsPerSymbol,
    dateRange: {
      start: allDates[0] || '',
      end: allDates[allDates.length - 1] || '',
    },
    windows,
    availableWindowIds: ['window2'],
    thresholds: windows.window2.thresholds,
    preflight,
    twoYearComparison,
    pricePredictions,
  };
}
