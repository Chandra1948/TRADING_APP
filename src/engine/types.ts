export type MethodId = 'method1' | 'method2';

export type WindowId = 'window0' | 'window1' | 'window2' | 'compounded';

export type AuditWindowDays = 50 | 125 | 250;

export type RedeployMode = 'SINGLE_SHOT' | 'MULTI_TRADE';

export type StrategyProfile = 'DEFENSIVE' | 'GROWTH';

export type ExitBarrierMode = 'DYNAMIC_200D_SIGMA' | 'FIXED_5_8';

export interface StockReturnBarrierStats {
  lookbackDays: number;
  posCount: number;
  posAvgPct: number;
  posStdPct: number;
  negCount: number;
  negAvgPct: number;
  negStdPct: number;
  sigmaMultiplier: number;
  upperProfitTargetPct: number;
  lowerStopLossPct: number;
  breakevenTriggerPct: number;
}

export interface RawBar {
  symbol: string;
  dateStr: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface EnrichedBar extends RawBar {
  index: number;
  ema9: number;
  ema21: number;
  ema50: number;
  ema200: number;
  high50: number;
  closeToHigh50: number;
  atr14: number;
  rsi14: number;
  parkinsonVol: number;
  ewmaVolDaily: number;
  ewmaVolAnn: number;
  hazardRate: number;
  survivalProb5: number;
  kalmanPrice: number;
  kalmanVelocity: number;
  kalmanPredictedPrice: number;
  kalmanPredStd: number;
  spreadPct: number;
  kalmanDriftPct: number;
  driftZ: number;
  parkinsonRatio: number;
  volumeZ: number;
  rsiVar: number;
  trendRegimeProb: number;
  dailyReturn: number;
  mom60Pct: number;
  ema21Rising: boolean;
}

export interface StockThresholdProfile {
  symbol: string;
  barrierStats: StockReturnBarrierStats;
  method1: {
    spreadHurdlePct: number;
    kalmanDriftZMin: number;
    rsiFloor: number;
    stopLossPct: number;
    profitTargetPct: number;
    survivalFloorPct: number;
  };
  method2: {
    spreadHurdlePct: number;
    kalmanDriftZMin: number;
    kalmanDriftMinPct: number;
    rsiFloor: number;
    trendProbFloor: number;
    expectedReturnFloorPct: number;
    stopLossPct: number;
    profitTargetPct: number;
    survivalFloorPct: number;
    trainingSampleCount: number;
    pooledSampleCount: number;
    shrinkageLambda: number;
    purgedFoldsCount: number;
    embargoGapBars: number;
    tripleBarrierHitRatePct: number;
    baselineHitRatePct: number;
    oosExpectedReturnPct: number;
    whipsawsFiltered: number;
    betaClass: 'Low-Beta' | 'Balanced' | 'High-Beta';
    metaWeights: number[];
    metaBias: number;
    featureMeans: number[];
    featureStds: number[];
  };
}

export type ExitReason =
  | 'FIXED_SL_-5%'
  | 'FIXED_TP_+8%'
  | 'DYNAMIC_SL_1.6S'
  | 'DYNAMIC_TP_1.6S'
  | 'TRAILING_STOP_ATR'
  | 'BREAKEVEN_LOCK'
  | 'SURVIVAL_GATE'
  | 'HALT_LIQUIDATE'
  | 'WINDOW_END'
  | 'HOLDING'
  | 'CASH';

export interface ForensicLedgerRow {
  day: number;
  dateStr: string;
  symbol: string;
  open: number;
  high: number;
  low: number;
  close: number;
  startingCapital: number;
  cashReserve: number;
  shares: number;
  kalmanVelocity: number;
  kalmanDriftPct: number;
  driftZ: number;
  spreadPct: number;
  rsi14: number;
  ewmaVolAnnPct: number;
  survivalProb5Pct: number;
  breadthPct: number;
  exposureCapPct: number;
  signal: 'ENTER' | 'HOLD' | 'EXIT' | 'GATED_CASH' | 'BLOCKED_ML' | 'INELIGIBLE' | 'FLAT';
  actionNote: string;
  exitReason: ExitReason;
  endingCapital: number;
  dayReturnPct: number;
  tradeReturnPct: number | null;
}

export interface StockWindowSummary {
  symbol: string;
  startingCapital: number;
  endingCapital: number;
  netReturnPct: number;
  tradesCount: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number;
  targetHitCount: number;
  stopLossCount: number;
  survivalGatedDays: number;
  falseBreakoutsBlocked: number;
  ledger: ForensicLedgerRow[];
}

export interface InvariantDiagnostics {
  priceWeightCorr: number;
  priceWeightPass: boolean;
  zeroShareStarvationCount: number;
  starvationPass: boolean;
  maxConcentrationPct: number;
  concentrationCapPct: number;
  concentrationPass: boolean;
  avgHoldingDays: number;
  topKLimit: number;
  avgBreadthPct: number;
  avgExposureCapPct: number;
  haltedLiquidations: number;
}

export interface MethodWindowMetrics {
  methodId: MethodId;
  label: string;
  startingCapital: number;
  endingCapital: number;
  netReturnPct: number;
  annualizedReturnPct: number;
  annualizedVolPct: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  winRatePct: number;
  totalTrades: number;
  winningTrades: number;
  targetHits8Pct: number;
  stopLossHits5Pct: number;
  breakevenLockExits: number;
  tbillIncomeINR: number;
  avgBetScale: number;
  survivalGatedEvents: number;
  falseBreakoutsBlocked: number;
  avgCashPreservedPct: number;
  invariants: InvariantDiagnostics;
  equityCurve: {
    day: number;
    dateStr: string;
    equity: number;
    drawdownPct: number;
    cashPct: number;
    breadthPct: number;
    exposureCapPct: number;
  }[];
  stockSummaries: Record<string, StockWindowSummary>;
}

export interface BuyHoldMetrics {
  startingCapital: number;
  endingCapital: number;
  netReturnPct: number;
  annualizedReturnPct: number;
  annualizedVolPct: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  equityCurve: { day: number; dateStr: string; equity: number }[];
}

export interface WindowAuditResult {
  id: WindowId;
  title: string;
  subtitle: string;
  startDate: string;
  endDate: string;
  tradingDays: number;
  method1: MethodWindowMetrics;
  method2: MethodWindowMetrics;
  buyHold: BuyHoldMetrics;
  thresholds: Record<string, StockThresholdProfile>;
}

export type PreflightVerdict = 'GO' | 'CONDITIONAL' | 'NO_GO';
export type GateStatus = 'PASS' | 'WARN' | 'FAIL';

export interface PreflightGateCheck {
  id: string;
  name: string;
  status: GateStatus;
  metricValue: string;
  thresholdRule: string;
  finding: string;
  recommendation: string;
  quickAction?: 'SWITCH_SINGLE_SHOT' | 'ENABLE_SURVIVAL';
}

export interface WalkForwardCyclePoint {
  cycleIndex: number;
  startDate: string;
  endDate: string;
  tradingDays: number;
  m1ReturnPct: number;
  m2ReturnPct: number;
  bhReturnPct: number;
  m2Blocked: number;
  m2BeatsOrMatchesM1: boolean;
}

export interface PreflightAuditReport {
  verdict: PreflightVerdict;
  verdictTitle: string;
  verdictSummary: string;
  passCount: number;
  warnCount: number;
  failCount: number;
  recommendedModel: 'Option S+ Hierarchical ML' | 'Option S Baseline (Fallback)' | 'Hold / Re-evaluate Universe';
  gates: PreflightGateCheck[];
  walkForward: {
    cycleDays: number;
    cyclesEvaluated: number;
    m1PositiveCycles: number;
    m2PositiveCycles: number;
    bhPositiveCycles: number;
    m1CumulativePct: number;
    m2CumulativePct: number;
    bhCumulativePct: number;
    m2WorstCyclePct: number;
    m1WorstCyclePct: number;
    m2BeatOrMatchCount: number;
    totalMlBlocked: number;
    cycles: WalkForwardCyclePoint[];
  };
  churnComparison: {
    singleShotM2Pct: number;
    multiTradeM2Pct: number;
    singleShotSharpe: number;
    multiTradeSharpe: number;
    churnDragPct: number;
  };
}

export interface Profile2YrMetrics {
  profile: StrategyProfile;
  label: string;
  startingCapital: number;
  endingCapital: number;
  netReturnPct: number;
  cagrPct: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  avgCashPct: number;
  totalTrades: number;
  winRatePct: number;
  m1ReturnPct: number;
  m1MaxDrawdownPct: number;
  positiveCyclesCount: number;
  totalCyclesCount: number;
  worst50dCyclePct: number;
  trailingExitsCount: number;
  stopLossExitsCount: number;
  mlBlockedCount: number;
}

export interface TwoYearProfileComparison {
  startDate: string;
  endDate: string;
  tradingDays: number;
  startingCapital: number;
  defensive: Profile2YrMetrics;
  growth: Profile2YrMetrics;
  buyHold: {
    endingCapital: number;
    netReturnPct: number;
    cagrPct: number;
    sharpeRatio: number;
    maxDrawdownPct: number;
  };
  equitySeries: {
    day: number;
    dateStr: string;
    defensiveEquity: number;
    growthEquity: number;
    buyHoldEquity: number;
  }[];
}

export interface StockPricePredictionPoint {
  day: number;
  dateStr: string;
  actualClose: number;
  predictedClose: number;
  kalmanFiltered: number;
  bandUpper: number;
  bandLower: number;
  errorINR: number;
  errorPct: number;
  directionCorrect: boolean;
  insideBand: boolean;
}

export interface StockPricePredictionSeries {
  symbol: string;
  cycleDays: 50 | 125;
  startDate: string;
  endDate: string;
  tradingDays: number;
  maeINR: number;
  rmseINR: number;
  mapePct: number;
  rSquared: number;
  directionalAccuracyPct: number;
  bandCoveragePct: number;
  lastActualClose: number;
  nextDayPredictedClose: number;
  nextDayDriftPct: number;
  points: StockPricePredictionPoint[];
}

export interface PortfolioAuditDataset {
  fileNames: string[];
  symbols: string[];
  symbolCount: number;
  initialCapitalPool: number;
  capitalPerSymbol: number;
  survivalGatingEnabled: boolean;
  auditWindowDays: AuditWindowDays;
  redeployMode: RedeployMode;
  exitBarrierMode: ExitBarrierMode;
  strategyProfile: StrategyProfile;
  tbillSweepRatePct: number;
  totalBarsPerSymbol: Record<string, number>;
  dateRange: { start: string; end: string };
  windows: Record<WindowId, WindowAuditResult>;
  availableWindowIds: WindowId[];
  thresholds: Record<string, StockThresholdProfile>;
  preflight: PreflightAuditReport;
  twoYearComparison: TwoYearProfileComparison;
  pricePredictions: {
    cycle50: Record<string, StockPricePredictionSeries>;
    cycle125: Record<string, StockPricePredictionSeries>;
  };
}
