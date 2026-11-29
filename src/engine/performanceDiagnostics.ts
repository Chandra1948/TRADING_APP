import { formatPct } from './csvParser';
import { FIXED_PROFIT_TARGET_PCT, FIXED_STOP_LOSS_PCT } from './quantEngine';
import {
  MethodWindowMetrics,
  PortfolioAuditDataset,
  StockWindowSummary,
  WindowAuditResult,
  WindowId,
} from './types';

export type PerformanceStatus =
  | 'EXCEEDED_PROFIT_GOAL'
  | 'OUTPERFORMED_BH'
  | 'BELOW_BUY_HOLD'
  | 'NEGATIVE_RETURN';

export interface MethodAttributionReport {
  methodId: 'method1' | 'method2';
  methodName: string;
  status: PerformanceStatus;
  statusLabel: string;
  netReturnPct: number;
  buyHoldReturnPct: number;
  vsBuyHoldPct: number;
  exceededUpperGoal: boolean;
  summaryLine: string;
  reasons: string[];
  profitGoalReason: string | null;
}

export interface EquityAttributionRow {
  symbol: string;
  buyHoldReturnPct: number;
  m1ReturnPct: number;
  m2ReturnPct: number;
  m1TpHits: number;
  m1SlHits: number;
  m2TpHits: number;
  m2SlHits: number;
  m2Blocked: number;
  m2GatedDays: number;
  status: PerformanceStatus;
  statusLabel: string;
  explanation: string;
}

export interface WindowAttributionAnalysis {
  windowId: WindowId;
  windowTitle: string;
  dateRange: string;
  method1: MethodAttributionReport;
  method2: MethodAttributionReport;
  equities: EquityAttributionRow[];
  exceededGoalEquities: EquityAttributionRow[];
  underperformingEquities: EquityAttributionRow[];
}

function computeStockBuyHoldReturnPct(summary: StockWindowSummary): number {
  const ledger = summary.ledger;
  if (!ledger || ledger.length < 2) return 0;
  const firstClose = ledger[0].close;
  const lastClose = ledger[ledger.length - 1].close;
  if (firstClose <= 0) return 0;
  return ((lastClose - firstClose) / firstClose) * 100;
}

function classifyStatus(
  netReturnPct: number,
  buyHoldReturnPct: number
): { status: PerformanceStatus; label: string } {
  if (netReturnPct > FIXED_PROFIT_TARGET_PCT) {
    return { status: 'EXCEEDED_PROFIT_GOAL', label: 'Exceeded +8% Profit Goal' };
  }
  if (netReturnPct < 0) {
    return { status: 'NEGATIVE_RETURN', label: 'Negative Return' };
  }
  if (netReturnPct < buyHoldReturnPct) {
    return { status: 'BELOW_BUY_HOLD', label: 'Lower Than Buy & Hold' };
  }
  return { status: 'OUTPERFORMED_BH', label: 'Outperformed Buy & Hold' };
}

function buildMethodAttribution(
  method: MethodWindowMetrics,
  window: WindowAuditResult,
  symbols: string[],
  survivalEnabled: boolean
): MethodAttributionReport {
  const bhRet = window.buyHold.netReturnPct;
  const netRet = method.netReturnPct;
  const vsBh = netRet - bhRet;
  const { status, label } = classifyStatus(netRet, bhRet);
  const exceededUpperGoal = netRet > FIXED_PROFIT_TARGET_PCT;

  const stockList = symbols.map((s) => method.stockSummaries[s]).filter(Boolean);
  const tpContributors = stockList
    .filter((s) => s.targetHitCount > 0)
    .sort((a, b) => b.netReturnPct - a.netReturnPct);
  const slDraggers = stockList
    .filter((s) => s.stopLossCount > 0 || s.netReturnPct < 0)
    .sort((a, b) => a.netReturnPct - b.netReturnPct);

  const reasons: string[] = [];
  let profitGoalReason: string | null = null;
  let summaryLine = '';

  // 1. Exceeded Upper Profit Goal (> +8.0%)
  if (exceededUpperGoal) {
    summaryLine = `${method.label} exceeded the +${FIXED_PROFIT_TARGET_PCT.toFixed(1)}% upper profit goal at ${formatPct(netRet)} (${formatPct(vsBh)} vs. Buy & Hold ${formatPct(bhRet)}).`;
    const leaderText =
      tpContributors.length > 0
        ? tpContributors
            .slice(0, 3)
            .map((s) => `${s.symbol} (${s.targetHitCount}× TP, ${formatPct(s.netReturnPct)})`)
            .join(', ')
        : 'active trend leaders';
    profitGoalReason = `Portfolio surpassed the +8.0% upper profit goal because strong cross-sectional breadth (${method.invariants.avgBreadthPct.toFixed(1)}% avg, allowing ${method.invariants.avgExposureCapPct.toFixed(1)}% exposure) combined with Top-${method.invariants.topKLimit} drift_z concentration captured ${method.targetHits8Pct} fixed >+8.0% profit target exits across ${leaderText}, while holding winners an average of ${method.invariants.avgHoldingDays.toFixed(1)} days.`;
    reasons.push(profitGoalReason);
    reasons.push(
      `Payoff asymmetry remained favorable: ${method.targetHits8Pct} hits at >+8.0% outweighed ${method.stopLossHits5Pct} fixed -5.0% stop losses (${method.winRatePct.toFixed(1)}% win rate), keeping Max Drawdown contained at ${method.maxDrawdownPct.toFixed(2)}% vs. Buy & Hold ${window.buyHold.maxDrawdownPct.toFixed(2)}%.`
    );
  }

  // 2. Negative Return Explanation
  if (netRet < 0) {
    summaryLine = `${method.label} posted a negative return of ${formatPct(netRet)} (${formatPct(vsBh)} vs. Buy & Hold ${formatPct(bhRet)}).`;

    if (method.stopLossHits5Pct > 0) {
      const topDrags = slDraggers
        .slice(0, 3)
        .map((s) => `${s.symbol} (${s.stopLossCount}× SL, ${formatPct(s.netReturnPct)})`)
        .join(', ');
      reasons.push(
        `Fixed -5.0% Stop-Loss Drag: ${method.stopLossHits5Pct} hard -5.0% stop losses were triggered vs. ${method.targetHits8Pct} fixed >+8.0% profit targets (${method.winRatePct.toFixed(1)}% win rate). Largest detractors: ${topDrags || 'broad pullbacks'}.`
      );
    } else {
      reasons.push(
        `Mark-to-Market Pullback: Open positions declined into window close (${method.winRatePct.toFixed(1)}% win rate across ${method.totalTrades} trades) without reaching the fixed +8.0% profit exit.`
      );
    }

    if (method.invariants.avgBreadthPct < 50) {
      reasons.push(
        `Weak Market Breadth Regime: Average breadth dropped to ${method.invariants.avgBreadthPct.toFixed(1)}% (capping portfolio exposure at ${method.invariants.avgExposureCapPct.toFixed(1)}% and keeping ${method.avgCashPreservedPct.toFixed(1)}% average cash). Broad universe weakness (Buy & Hold ${formatPct(bhRet)}) limited trend follow-through.`
      );
    }

    if (survivalEnabled && method.survivalGatedEvents > 0) {
      const ddSaved = Math.abs(window.buyHold.maxDrawdownPct) - Math.abs(method.maxDrawdownPct);
      reasons.push(
        `Actuarial Survival Protection: ${method.survivalGatedEvents} S(5) < 70% survival gate events liquidated stressed holdings into cash${ddSaved > 0.25 ? `, reducing Max Drawdown by ${ddSaved.toFixed(2)}% relative to Buy & Hold (${method.maxDrawdownPct.toFixed(2)}% vs. ${window.buyHold.maxDrawdownPct.toFixed(2)}%)` : ''}.`
      );
    }
  }

  // 3. Lower Than Buy & Hold Explanation (even if return is positive OR negative)
  if (netRet < bhRet) {
    if (!summaryLine) {
      summaryLine = `${method.label} returned ${formatPct(netRet)}, trailing passive Buy & Hold (${formatPct(bhRet)}) by ${formatPct(vsBh)}.`;
    }

    if (method.avgCashPreservedPct >= 25) {
      reasons.push(
        `Defensive Cash Drag vs. Buy & Hold: Average cash preserved was ${method.avgCashPreservedPct.toFixed(1)}% under the Market Breadth Cap (${method.invariants.avgExposureCapPct.toFixed(1)}%) and Survival Gate (${method.survivalGatedEvents} events), whereas Buy & Hold remained 100% invested.`
      );
    }

    if (method.targetHits8Pct > 0 && bhRet > 0) {
      reasons.push(
        `Capped Upside at Fixed +8.0% Exit: Locking profits at the fixed >+8.0% target (${method.targetHits8Pct} hits) exited strong rallies early while passive Buy & Hold rode uncapped extensions.`
      );
    }

    if (method.stopLossHits5Pct > 0) {
      reasons.push(
        `Intraday Stop-Out Whipsaws: ${method.stopLossHits5Pct} positions were stopped out at the fixed -5.0% threshold during intraday dips before subsequent rebounds benefited passive Buy & Hold.`
      );
    }

    if (method.methodId === 'method2' && method.falseBreakoutsBlocked > 0) {
      reasons.push(
        `Selective ML Entry Filtering: Purged walk-forward thresholds blocked ${method.falseBreakoutsBlocked} early breakout signals, delaying participation compared to unfiltered Buy & Hold.`
      );
    }
  }

  // 4. Positive Return Beating Buy & Hold (0% to +8.0%)
  if (!exceededUpperGoal && netRet >= 0 && netRet >= bhRet) {
    summaryLine = `${method.label} delivered ${formatPct(netRet)}, outperforming Buy & Hold (${formatPct(bhRet)}) by ${formatPct(vsBh)} with lower drawdown (${method.maxDrawdownPct.toFixed(2)}% vs. ${window.buyHold.maxDrawdownPct.toFixed(2)}%).`;

    if (method.targetHits8Pct > 0) {
      const topTp = tpContributors
        .slice(0, 3)
        .map((s) => `${s.symbol} (${s.targetHitCount}× TP)`)
        .join(', ');
      profitGoalReason = `Captured ${method.targetHits8Pct} individual equity exits exceeding the +8.0% upper profit target (${topTp}); portfolio-level net return settled at ${formatPct(netRet)} due to ${method.stopLossHits5Pct} fixed -5.0% stops and ${method.avgCashPreservedPct.toFixed(1)}% average cash preservation.`;
      reasons.push(profitGoalReason);
    }

    if (method.methodId === 'method2' && method.falseBreakoutsBlocked > 0) {
      reasons.push(
        `ML False-Breakout Filtering: Blocked ${method.falseBreakoutsBlocked} low-probability entries, lifting win rate to ${method.winRatePct.toFixed(1)}% across ${method.totalTrades} trades.`
      );
    }

    reasons.push(
      `Risk-Adjusted Capital Efficiency: Breadth Governor (${method.invariants.avgExposureCapPct.toFixed(1)}% avg exposure cap) and Top-${method.invariants.topKLimit} drift_z ranking achieved Sharpe ${method.sharpeRatio.toFixed(2)} vs. Buy & Hold ${window.buyHold.sharpeRatio.toFixed(2)}.`
    );
  }

  // Guarantee non-empty explanation for any edge case
  if (reasons.length === 0) {
    reasons.push(
      `Executed ${method.totalTrades} trades (${method.winRatePct.toFixed(1)}% win rate, ${method.targetHits8Pct} +8% TP / ${method.stopLossHits5Pct} -5% SL) under ${method.invariants.avgBreadthPct.toFixed(1)}% average market breadth.`
    );
  }

  return {
    methodId: method.methodId,
    methodName: method.methodId === 'method1' ? 'Option S Baseline (Without ML)' : 'Option S+ Adaptive ML (With ML)',
    status,
    statusLabel: label,
    netReturnPct: netRet,
    buyHoldReturnPct: bhRet,
    vsBuyHoldPct: vsBh,
    exceededUpperGoal,
    summaryLine,
    reasons,
    profitGoalReason,
  };
}

function buildEquityAttribution(
  symbol: string,
  s1: StockWindowSummary,
  s2: StockWindowSummary,
  survivalEnabled: boolean
): EquityAttributionRow {
  const bhRet = computeStockBuyHoldReturnPct(s1);
  // Classify primarily against Option S+ (Method 2), noting Option S (Method 1) if it exceeded +8% too
  const bestReturn = Math.max(s1.netReturnPct, s2.netReturnPct);
  let status: PerformanceStatus;
  let statusLabel: string;

  if (s2.netReturnPct > FIXED_PROFIT_TARGET_PCT || s1.netReturnPct > FIXED_PROFIT_TARGET_PCT) {
    status = 'EXCEEDED_PROFIT_GOAL';
    statusLabel = 'Exceeded +8% Goal';
  } else if (s2.netReturnPct < 0) {
    status = 'NEGATIVE_RETURN';
    statusLabel = 'Negative Return';
  } else if (s2.netReturnPct < bhRet) {
    status = 'BELOW_BUY_HOLD';
    statusLabel = 'Lower Than Buy & Hold';
  } else {
    status = 'OUTPERFORMED_BH';
    statusLabel = 'Beat Buy & Hold';
  }

  const parts: string[] = [];

  if (bestReturn > FIXED_PROFIT_TARGET_PCT) {
    const which =
      s2.netReturnPct > FIXED_PROFIT_TARGET_PCT && s1.netReturnPct > FIXED_PROFIT_TARGET_PCT
        ? `Both S (${formatPct(s1.netReturnPct)}) and S+ (${formatPct(s2.netReturnPct)}) exceeded +8.0%`
        : s2.netReturnPct > FIXED_PROFIT_TARGET_PCT
          ? `Option S+ (${formatPct(s2.netReturnPct)}) exceeded +8.0%`
          : `Option S (${formatPct(s1.netReturnPct)}) exceeded +8.0%`;
    parts.push(
      `${which} via sustained positive Kalman drift_z (${s1.targetHitCount} TP in S, ${s2.targetHitCount} TP in S+).`
    );
  }

  if (s2.netReturnPct >= 0 && s2.netReturnPct >= bhRet && bhRet < 0) {
    const advantage = s2.netReturnPct - bhRet;
    if (s2.netReturnPct > 0.01) {
      parts.push(
        `Option S+ delivered ${formatPct(s2.netReturnPct)} (${formatPct(advantage)} ahead of Buy & Hold ${formatPct(bhRet)}) via active rotation (${s2.targetHitCount} +8% TP / ${s2.stopLossCount} -5% SL).`
      );
    } else {
      const cashDrivers: string[] = [];
      if (s2.falseBreakoutsBlocked > 0) cashDrivers.push(`${s2.falseBreakoutsBlocked} ML blocks`);
      if (s2.survivalGatedDays > 0) cashDrivers.push(`${s2.survivalGatedDays} survival-gated cash days`);
      if (cashDrivers.length === 0) cashDrivers.push('Primary Trend / Dual Momentum cash filtering');
      parts.push(
        `Option S+ preserved 100% capital at ${formatPct(s2.netReturnPct)} (${formatPct(advantage)} ahead of Buy & Hold ${formatPct(bhRet)}) via ${cashDrivers.join(' and ')}.`
      );
    }
    if (s1.netReturnPct < 0) {
      parts.push(
        `By contrast, Option S posted ${formatPct(s1.netReturnPct)} due to ${s1.stopLossCount} fixed ${FIXED_STOP_LOSS_PCT.toFixed(1)}% stop-loss hit(s).`
      );
    }
  } else if (s2.netReturnPct < 0 || s1.netReturnPct < 0) {
    const slCount = Math.max(s1.stopLossCount, s2.stopLossCount);
    if (slCount > 0) {
      parts.push(
        `Negative return driven by fixed ${FIXED_STOP_LOSS_PCT.toFixed(1)}% stop-loss hits (${s1.stopLossCount} SL in S, ${s2.stopLossCount} SL in S+) during choppy pullbacks.`
      );
    } else {
      parts.push(
        `Closed negative on mark-to-market pullback without reaching the +8.0% profit target.`
      );
    }
  }

  if (s2.netReturnPct < bhRet) {
    const lag = s2.netReturnPct - bhRet;
    const drivers: string[] = [];
    if (s2.targetHitCount > 0 && bhRet > FIXED_PROFIT_TARGET_PCT) {
      drivers.push('fixed +8% profit-cap exit during extended rally');
    }
    if (s2.falseBreakoutsBlocked > 0) {
      drivers.push(`${s2.falseBreakoutsBlocked} ML-blocked entry signals`);
    }
    if (survivalEnabled && s2.survivalGatedDays > 0) {
      drivers.push(`${s2.survivalGatedDays} survival-gated cash days`);
    }
    if (s2.stopLossCount > 0) {
      drivers.push(`${s2.stopLossCount} fixed -5% stop-outs before rebound`);
    }
    if (s2.tradesCount === 0) {
      drivers.push('remained in cash awaiting confirmation/Top-K slot');
    }
    parts.push(
      `Option S+ lagged Buy & Hold (${formatPct(bhRet)}) by ${formatPct(lag)} due to ${drivers.length > 0 ? drivers.join(', ') : 'defensive cash preservation'}.`
    );
  } else if (parts.length === 0) {
    const advantage = s2.netReturnPct - bhRet;
    parts.push(
      `Outperformed Buy & Hold (${formatPct(bhRet)}) by ${formatPct(advantage)} with ${s2.targetHitCount} +8% TP hit(s) and ${s2.stopLossCount} -5% SL hit(s).`
    );
  }

  return {
    symbol,
    buyHoldReturnPct: bhRet,
    m1ReturnPct: s1.netReturnPct,
    m2ReturnPct: s2.netReturnPct,
    m1TpHits: s1.targetHitCount,
    m1SlHits: s1.stopLossCount,
    m2TpHits: s2.targetHitCount,
    m2SlHits: s2.stopLossCount,
    m2Blocked: s2.falseBreakoutsBlocked,
    m2GatedDays: s2.survivalGatedDays,
    status,
    statusLabel,
    explanation: parts.join(' '),
  };
}

export function computeWindowAttribution(
  dataset: PortfolioAuditDataset,
  windowId: WindowId
): WindowAttributionAnalysis {
  const w = dataset.windows[windowId] || dataset.windows.window2;
  const method1 = buildMethodAttribution(
    w.method1,
    w,
    dataset.symbols,
    dataset.survivalGatingEnabled
  );
  const method2 = buildMethodAttribution(
    w.method2,
    w,
    dataset.symbols,
    dataset.survivalGatingEnabled
  );

  const equities = dataset.symbols.map((sym) =>
    buildEquityAttribution(
      sym,
      w.method1.stockSummaries[sym],
      w.method2.stockSummaries[sym],
      dataset.survivalGatingEnabled
    )
  );

  const exceededGoalEquities = equities.filter((e) => e.status === 'EXCEEDED_PROFIT_GOAL');
  const underperformingEquities = equities.filter(
    (e) => e.status === 'NEGATIVE_RETURN' || e.status === 'BELOW_BUY_HOLD'
  );

  return {
    windowId: w.id,
    windowTitle: w.title,
    dateRange: `${w.startDate} to ${w.endDate}`,
    method1,
    method2,
    equities,
    exceededGoalEquities,
    underperformingEquities,
  };
}
