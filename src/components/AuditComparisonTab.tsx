import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Database,
  FileText,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatINR, formatPct } from '../engine/csvParser';
import {
  AuditWindowDays,
  ExitBarrierMode,
  PortfolioAuditDataset,
  RedeployMode,
  StrategyProfile,
  WindowId,
} from '../engine/types';
import { downloadAuditWordReport } from '../engine/wordReportGenerator';
import { EquityCurveChart } from './EquityCurveChart';
import { PreflightGatePanel } from './PreflightGatePanel';
import { ProfileTwoYearComparisonPanel } from './ProfileTwoYearComparisonPanel';

export interface RetainedDatasetSummary {
  id: string;
  label: string;
  subtitle: string;
  dataset: PortfolioAuditDataset;
}

interface AuditComparisonTabProps {
  dataset: PortfolioAuditDataset;
  activeDatasetId: string;
  retainedDatasets: RetainedDatasetSummary[];
  onSelectDataset: (id: string) => void;
  activeWindowId: WindowId;
  onSelectWindow: (id: WindowId) => void;
  auditWindowDays: AuditWindowDays;
  onChangeWindowDays: (days: AuditWindowDays) => void;
  redeployMode: RedeployMode;
  onChangeRedeployMode: (mode: RedeployMode) => void;
  exitBarrierMode: ExitBarrierMode;
  onChangeExitBarrierMode: (mode: ExitBarrierMode) => void;
  strategyProfile: StrategyProfile;
  onChangeStrategyProfile: (profile: StrategyProfile) => void;
  onEnableSurvival: () => void;
  onInspectStock: (symbol: string) => void;
}

const CYCLE_OPTIONS: { days: AuditWindowDays; label: string }[] = [
  { days: 50, label: '50d Cycle' },
  { days: 125, label: '125d (6 Mo)' },
  { days: 250, label: '250d (1 Yr)' },
];

const REDEPLOY_OPTIONS: { mode: RedeployMode; label: string }[] = [
  { mode: 'SINGLE_SHOT', label: '1st Exit Lock' },
  { mode: 'MULTI_TRADE', label: 'Multi-Trade' },
];

const BARRIER_OPTIONS: { mode: ExitBarrierMode; label: string }[] = [
  { mode: 'DYNAMIC_200D_SIGMA', label: '200d ±σ Per-Scrip' },
  { mode: 'FIXED_5_8', label: 'Fixed SL/TP' },
];

const PROFILE_OPTIONS: { profile: StrategyProfile; label: string }[] = [
  { profile: 'DEFENSIVE', label: 'Defensive' },
  { profile: 'GROWTH', label: 'Growth' },
];

export const AuditComparisonTab: React.FC<AuditComparisonTabProps> = ({
  dataset,
  activeDatasetId,
  retainedDatasets,
  onSelectDataset,
  activeWindowId,
  auditWindowDays,
  onChangeWindowDays,
  redeployMode,
  onChangeRedeployMode,
  exitBarrierMode,
  onChangeExitBarrierMode,
  strategyProfile,
  onChangeStrategyProfile,
  onEnableSurvival,
  onInspectStock,
}) => {
  const [exportingDocx, setExportingDocx] = useState(false);

  const w = dataset.windows[activeWindowId] || dataset.windows.window2;
  const m1 = w.method1;
  const m2 = w.method2;
  const bh = w.buyHold;

  const returnDelta = m2.netReturnPct - m1.netReturnPct;
  const sharpeDelta = m2.sharpeRatio - m1.sharpeRatio;

  const handleDownloadWord = async () => {
    setExportingDocx(true);
    try {
      await downloadAuditWordReport(dataset);
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Window Switcher & Audit Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0A0D14] border border-zinc-800 rounded-lg px-4 py-3">
        <div>
          <div className="text-xs font-medium text-zinc-400">
            Union Calendar Window · {w.startDate} to {w.endDate} ({w.tradingDays} Trading Days)
          </div>
          <div className="text-sm font-semibold text-zinc-100 mt-0.5">
            {w.title} — Pool {formatINR(m1.startingCapital)} ({dataset.symbolCount} Equities × ₹1,00,000) · Avg Breadth {m2.invariants.avgBreadthPct.toFixed(1)}% (Exposure Cap {m2.invariants.avgExposureCapPct.toFixed(1)}%)
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black" role="group" aria-label="Strategy profile">
            {PROFILE_OPTIONS.map((opt) => {
              const active = strategyProfile === opt.profile;
              return (
                <button
                  key={opt.profile}
                  type="button"
                  onClick={() => onChangeStrategyProfile(opt.profile)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? opt.profile === 'GROWTH'
                        ? 'bg-emerald-400 text-black font-semibold'
                        : 'bg-sky-500 text-black font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black" role="group" aria-label="Cycle horizon">
            {CYCLE_OPTIONS.map((opt) => {
              const active = auditWindowDays === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => onChangeWindowDays(opt.days)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-sky-500 text-black font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black" role="group" aria-label="Redeployment mode">
            {REDEPLOY_OPTIONS.map((opt) => {
              const active = redeployMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => onChangeRedeployMode(opt.mode)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-zinc-200 text-black font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black" role="group" aria-label="Exit barrier mode">
            {BARRIER_OPTIONS.map((opt) => {
              const active = exitBarrierMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => onChangeExitBarrierMode(opt.mode)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-zinc-200 text-black font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={exportingDocx}
            onClick={() => void handleDownloadWord()}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-sky-400 rounded-md hover:bg-sky-300 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            {exportingDocx ? 'Generating .docx...' : 'Download Word (.docx)'}
          </button>
        </div>
      </div>

      {/* Live 2-Year Defensive vs Growth Side-by-Side Comparison */}
      <ProfileTwoYearComparisonPanel
        comparison={dataset.twoYearComparison}
        activeProfile={strategyProfile}
        exitBarrierMode={exitBarrierMode}
        onSelectProfile={onChangeStrategyProfile}
      />

      {/* Retained Multi-Dataset Audit Comparison (Side-by-Side + 1-Click Switcher) */}
      {retainedDatasets.length > 1 && (
        <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-sky-400 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Retained Audit Datasets — Side-by-Side Comparison
                </h3>
                <p className="text-xs text-zinc-400">
                  Both new and previously uploaded datasets are retained under identical {auditWindowDays}d /{' '}
                  {redeployMode === 'SINGLE_SHOT' ? '1st Exit Lock' : 'Multi-Trade'} rules. Click any row to inspect its full 5-tab audit and export its Word report.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              {retainedDatasets.length} Datasets Retained
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-black text-zinc-400 font-medium">
                  <th className="py-2.5 px-4">Dataset &amp; Pool</th>
                  <th className="py-2.5 px-3">Pre-Flight Gate</th>
                  <th className="py-2.5 px-3 text-right">Option S (No ML)</th>
                  <th className="py-2.5 px-3 text-right">Option S+ (ML)</th>
                  <th className="py-2.5 px-3 text-right">Buy &amp; Hold</th>
                  <th className="py-2.5 px-3 text-right">Max DD (S / S+)</th>
                  <th className="py-2.5 px-4 text-right">10-Cycle OOS (S+ vs S)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {retainedDatasets.map((entry) => {
                  const isActive = entry.id === activeDatasetId;
                  const entryWin = entry.dataset.windows[activeWindowId] || entry.dataset.windows.window2;
                  const em1 = entryWin.method1;
                  const em2 = entryWin.method2;
                  const ebh = entryWin.buyHold;
                  const pf = entry.dataset.preflight;
                  const wf = pf.walkForward;

                  const verdictColor =
                    pf.verdict === 'GO'
                      ? 'text-emerald-400'
                      : pf.verdict === 'CONDITIONAL'
                        ? 'text-amber-400'
                        : 'text-rose-400';

                  const VerdictIcon =
                    pf.verdict === 'GO'
                      ? CheckCircle2
                      : pf.verdict === 'CONDITIONAL'
                        ? AlertTriangle
                        : ShieldAlert;

                  return (
                    <tr
                      key={entry.id}
                      onClick={() => onSelectDataset(entry.id)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-sky-500/10' : 'hover:bg-zinc-900/70'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className={`font-semibold ${isActive ? 'text-sky-400' : 'text-white'}`}>
                            {entry.label}
                          </span>
                          {isActive && (
                            <span className="text-[10px] font-mono uppercase tracking-wider text-sky-400">
                              [ACTIVE]
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400 tabular-nums mt-0.5">
                          {entry.dataset.symbolCount} Equities · {formatINR(entry.dataset.initialCapitalPool)} · {entry.subtitle}
                        </div>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className={`inline-flex items-center gap-1.5 font-mono font-semibold ${verdictColor}`}>
                          <VerdictIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{pf.verdict === 'NO_GO' ? 'NO-GO' : pf.verdict}</span>
                          <span className="text-[11px] text-zinc-500 font-normal">
                            ({pf.passCount}/6)
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 truncate max-w-[200px]">
                          {pf.recommendedModel}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className={`font-semibold ${em1.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {formatPct(em1.netReturnPct)}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Sh {em1.sharpeRatio.toFixed(2)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className={`font-semibold ${em2.netReturnPct >= 0 ? 'text-sky-400' : 'text-rose-400'}`}>
                          {formatPct(em2.netReturnPct)}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Sh {em2.sharpeRatio.toFixed(2)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className={ebh.netReturnPct >= 0 ? 'text-zinc-200' : 'text-rose-400'}>
                          {formatPct(ebh.netReturnPct)}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          DD {ebh.maxDrawdownPct.toFixed(2)}%
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-300">
                        <div>
                          {em1.maxDrawdownPct.toFixed(2)}% /{' '}
                          <span className="text-rose-400">{em2.maxDrawdownPct.toFixed(2)}%</span>
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {em2.falseBreakoutsBlocked} ML Blk
                        </div>
                      </td>

                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        <div className="text-sky-400 font-semibold">
                          {wf.m2PositiveCycles}/{wf.cyclesEvaluated} pos ({formatPct(wf.m2CumulativePct)})
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          M1: {wf.m1PositiveCycles}/{wf.cyclesEvaluated} ({formatPct(wf.m1CumulativePct)})
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Automated 6-Gate Pre-Flight Go/No-Go Audit & Multi-Cycle OOS Proof */}
      <PreflightGatePanel
        preflight={dataset.preflight}
        onQuickAction={(action) => {
          if (action === 'SWITCH_SINGLE_SHOT') onChangeRedeployMode('SINGLE_SHOT');
          if (action === 'ENABLE_SURVIVAL') onEnableSurvival();
        }}
      />

      {/* Primary KPI Comparison Grid: Method 1 vs Method 2 (+ Buy & Hold Baseline) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Method 1 Card */}
        <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
            <div>
              <div className="text-xs font-medium text-zinc-400">Method 1 — Without ML Threshold</div>
              <h2 className="text-base font-semibold text-zinc-100 mt-0.5">Option S Baseline</h2>
            </div>
            <span className="text-xs font-mono text-zinc-400">Static Rules</span>
          </div>

          <div className="grid grid-cols-2 gap-y-4 gap-x-4 pt-4">
            <div>
              <div className="text-xs text-zinc-400">Ending Capital</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
                {formatINR(m1.endingCapital)}
              </div>
              <div
                className={`text-xs font-mono tabular-nums mt-0.5 ${
                  m1.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatPct(m1.netReturnPct)} Net Return
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Annualized Sharpe</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
                {m1.sharpeRatio.toFixed(2)}
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-400 mt-0.5">
                Ann Vol {m1.annualizedVolPct.toFixed(1)}%
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Max Drawdown</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-rose-400 mt-0.5">
                {m1.maxDrawdownPct.toFixed(2)}%
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Win Rate</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-100 mt-0.5">
                {m1.winRatePct.toFixed(1)}% ({m1.winningTrades}/{m1.totalTrades})
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">
                {strategyProfile === 'GROWTH'
                  ? 'Trail / SL Exits'
                  : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                    ? '±1.6σ TP / SL Hits'
                    : '+8% TP / -5% SL Hits'}
              </div>
              <div className="text-sm font-mono tabular-nums text-zinc-200 mt-0.5">
                <span className="text-emerald-400 font-semibold">{m1.targetHits8Pct}</span>
                {' / '}
                <span className="text-rose-400 font-semibold">{m1.stopLossHits5Pct}</span>
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">False Breakouts Blocked</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-500 mt-0.5">
                0 (No ML Filter)
              </div>
            </div>
          </div>
        </div>

        {/* Method 2 Card */}
        <div className="bg-[#0A0D14] border border-sky-500/40 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
            <div>
              <div className="text-xs font-medium text-sky-400">Method 2 — Hierarchical Payoff-Ridge ML</div>
              <h2 className="text-base font-semibold text-white mt-0.5">Option S+ Hierarchical ML</h2>
            </div>
            <span
              className={`inline-flex items-center gap-1 text-xs font-mono font-semibold tabular-nums ${
                returnDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {returnDelta >= 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              {formatPct(returnDelta)} vs M1
            </span>
          </div>

          <div className="grid grid-cols-2 gap-y-4 gap-x-4 pt-4">
            <div>
              <div className="text-xs text-zinc-400">Ending Capital</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-sky-400 mt-0.5">
                {formatINR(m2.endingCapital)}
              </div>
              <div
                className={`text-xs font-mono tabular-nums mt-0.5 ${
                  m2.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatPct(m2.netReturnPct)} Net Return
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Annualized Sharpe</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-sky-400 mt-0.5">
                {m2.sharpeRatio.toFixed(2)}
              </div>
              <div className="text-xs font-mono tabular-nums text-zinc-400 mt-0.5">
                {sharpeDelta >= 0 ? '+' : ''}
                {sharpeDelta.toFixed(2)} vs M1
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Max Drawdown</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-rose-400 mt-0.5">
                {m2.maxDrawdownPct.toFixed(2)}%
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">Win Rate</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-100 mt-0.5">
                {m2.winRatePct.toFixed(1)}% ({m2.winningTrades}/{m2.totalTrades})
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">
                {strategyProfile === 'GROWTH'
                  ? 'Trail / SL Exits'
                  : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                    ? '±1.6σ TP / SL Hits'
                    : '+8% TP / -5% SL Hits'}
              </div>
              <div className="text-sm font-mono tabular-nums text-zinc-200 mt-0.5">
                <span className="text-emerald-400 font-semibold">{m2.targetHits8Pct}</span>
                {' / '}
                <span className="text-rose-400 font-semibold">{m2.stopLossHits5Pct}</span>
              </div>
            </div>

            <div>
              <div className="text-xs text-zinc-400">ML Blocked / Avg Bet Scale</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-sky-400 mt-0.5">
                {m2.falseBreakoutsBlocked} Blk · {m2.avgBetScale.toFixed(2)}× Size
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Buy & Hold Reference + Actuarial Survival & Breadth Governor */}
        <div className="bg-[#07090E] border border-zinc-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
              <div>
                <div className="text-xs font-medium text-zinc-400">Passive Benchmark Reference</div>
                <h2 className="text-base font-semibold text-zinc-200 mt-0.5">Equal-Weight Buy &amp; Hold</h2>
              </div>
              <span className="text-xs font-mono text-zinc-500">Unfiltered</span>
            </div>

            <div className="grid grid-cols-2 gap-y-4 gap-x-4 pt-4">
              <div>
                <div className="text-xs text-zinc-400">Ending Capital</div>
                <div className="text-xl font-semibold font-mono tabular-nums text-zinc-200 mt-0.5">
                  {formatINR(bh.endingCapital)}
                </div>
                <div
                  className={`text-xs font-mono tabular-nums mt-0.5 ${
                    bh.netReturnPct >= 0 ? 'text-zinc-300' : 'text-rose-400'
                  }`}
                >
                  {formatPct(bh.netReturnPct)} Net Return
                </div>
              </div>

              <div>
                <div className="text-xs text-zinc-400">Annualized Sharpe</div>
                <div className="text-xl font-semibold font-mono tabular-nums text-zinc-200 mt-0.5">
                  {bh.sharpeRatio.toFixed(2)}
                </div>
                <div className="text-xs font-mono tabular-nums text-zinc-400 mt-0.5">
                  Max DD {bh.maxDrawdownPct.toFixed(2)}%
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-zinc-800/80 flex items-start gap-2.5 text-xs text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium text-zinc-200">
                Survival ({dataset.survivalGatingEnabled ? 'S(5) >= 70%' : 'OFF'}) · T-Bill Sweep ({dataset.tbillSweepRatePct.toFixed(1)}% p.a.)
              </div>
              <div className="mt-0.5 font-mono tabular-nums text-zinc-400">
                M1 T-Bill {formatINR(m1.tbillIncomeINR)} ({m1.breakevenLockExits} BE) · M2 T-Bill{' '}
                {formatINR(m2.tbillIncomeINR)} ({m2.breakevenLockExits} BE)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Automated Post-Run Quantitative Invariant Checks */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Automated Post-Run Quantitative Invariant Diagnostics
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Verifying price-scale invariance (drift_z), order-fill guard (2× Close), Top-{m2.invariants.topKLimit} concentration cap, and trend holding persistence
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-mono ${
              m2.invariants.priceWeightPass &&
              m2.invariants.starvationPass &&
              m2.invariants.concentrationPass
                ? 'text-emerald-400'
                : 'text-amber-400'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {m2.invariants.priceWeightPass &&
            m2.invariants.starvationPass &&
            m2.invariants.concentrationPass
              ? 'Method 2 Guardrails: PASS'
              : 'Review Invariant Warning'}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 text-xs">
          <div>
            <div className="text-zinc-400">Price-Weight Correlation (|r| &lt; 0.25)</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-white">
              M1: {m1.invariants.priceWeightCorr >= 0 ? '+' : ''}
              {m1.invariants.priceWeightCorr.toFixed(3)} ·{' '}
              <span className={m2.invariants.priceWeightPass ? 'text-emerald-400' : 'text-amber-400'}>
                M2: {m2.invariants.priceWeightCorr >= 0 ? '+' : ''}
                {m2.invariants.priceWeightCorr.toFixed(3)}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">Dimensionless drift_z weighting</div>
          </div>

          <div>
            <div className="text-zinc-400">Zero-Share Starvation Count</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-emerald-400">
              M1: {m1.invariants.zeroShareStarvationCount} · M2: {m2.invariants.zeroShareStarvationCount} missed
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">Enforces allocated &gt;= 2× Close</div>
          </div>

          <div>
            <div className="text-zinc-400">Max Single-Stock Concentration</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-white">
              M1: {m1.invariants.maxConcentrationPct.toFixed(1)}% ·{' '}
              <span className={m2.invariants.concentrationPass ? 'text-sky-400' : 'text-amber-400'}>
                M2: {m2.invariants.maxConcentrationPct.toFixed(1)}%
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              Ceiling: {m2.invariants.concentrationCapPct.toFixed(1)}% (Top-{m2.invariants.topKLimit})
            </div>
          </div>

          <div>
            <div className="text-zinc-400">Avg Holding Days / Breadth Cap</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-white">
              M1: {m1.invariants.avgHoldingDays.toFixed(1)}d · M2: {m2.invariants.avgHoldingDays.toFixed(1)}d
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              Avg Exposure Cap: {m2.invariants.avgExposureCapPct.toFixed(1)}% · Halts: {m2.invariants.haltedLiquidations}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Equity Curve */}
      <EquityCurveChart
        method1={m1}
        method2={m2}
        buyHold={bh}
        startingCapital={m1.startingCapital}
      />

      {/* Per-Symbol 200-Day Return Calibration & Window Audit Breakdown Table */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Per-Equity 200-Day Causal Exit Bounds &amp; Audit Breakdown ({w.title})
            </h3>
            <p className="text-xs text-zinc-400">
              Causal 200-day positive/negative return averages &amp; σ prior to window start. Click any symbol to inspect ML weights.
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-400">
            {strategyProfile === 'GROWTH'
              ? `Growth Mode: Uncapped 2.5×ATR Trail (+4.5% arm) · Lower SL = ${exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? 'Neg Avg - 1.8σ' : '-6.0% Fixed'}`
              : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                ? 'Defensive Exits: Upper TP = Pos Avg + 1.6σ · Lower SL = Neg Avg - 1.6σ'
                : 'Defensive Exits: Fixed -5.0% SL / > +8.0% TP'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-black text-zinc-400 font-medium">
                <th className="py-2.5 px-4">Symbol</th>
                <th className="py-2.5 px-3 text-right">200d Pos Avg / σ</th>
                <th className="py-2.5 px-3 text-right">
                  {strategyProfile === 'GROWTH' ? 'Profit Exit' : 'Upper TP (+1.6σ)'}
                </th>
                <th className="py-2.5 px-3 text-right">200d Neg Avg / σ</th>
                <th className="py-2.5 px-3 text-right">
                  {strategyProfile === 'GROWTH' ? 'Lower SL (-1.8σ)' : 'Lower SL (-1.6σ)'}
                </th>
                <th className="py-2.5 px-3 text-right">M1 Ret %</th>
                <th className="py-2.5 px-3 text-right">{strategyProfile === 'GROWTH' ? 'M1 Tr/SL' : 'M1 TP/SL'}</th>
                <th className="py-2.5 px-3 text-right">M2 Ret %</th>
                <th className="py-2.5 px-3 text-right">{strategyProfile === 'GROWTH' ? 'M2 Tr/SL' : 'M2 TP/SL'}</th>
                <th className="py-2.5 px-4 text-right">ML Blk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {dataset.symbols.map((sym) => {
                const s1 = m1.stockSummaries[sym];
                const s2 = m2.stockSummaries[sym];
                const th = w.thresholds[sym];
                const bs = th.barrierStats;
                return (
                  <tr
                    key={sym}
                    onClick={() => onInspectStock(sym)}
                    className="hover:bg-zinc-900/70 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono font-semibold text-white">{sym}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-300">
                      +{bs.posAvgPct.toFixed(2)}% <span className="text-zinc-500">/ {bs.posStdPct.toFixed(2)}%</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-400">
                      {strategyProfile === 'GROWTH' ? '2.5×ATR Trail' : `+${th.method1.profitTargetPct.toFixed(2)}%`}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-300">
                      {bs.negAvgPct.toFixed(2)}% <span className="text-zinc-500">/ {bs.negStdPct.toFixed(2)}%</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-400">
                      {th.method1.stopLossPct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                        s1.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPct(s1.netReturnPct)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-400">
                      {s1.targetHitCount}/{s1.stopLossCount}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        s2.netReturnPct >= 0 ? 'text-sky-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPct(s2.netReturnPct)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-400">
                      {s2.targetHitCount}/{s2.stopLossCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sky-400 font-medium">
                      {s2.falseBreakoutsBlocked}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
