import React from 'react';
import { formatINR, formatPct } from '../engine/csvParser';
import { PortfolioAuditDataset, WindowId } from '../engine/types';

interface PerStockThresholdsTabProps {
  dataset: PortfolioAuditDataset;
  activeWindowId: WindowId;
  selectedSymbol: string;
  onSelectSymbol: (sym: string) => void;
  onOpenLedger: (sym: string) => void;
}

export const PerStockThresholdsTab: React.FC<PerStockThresholdsTabProps> = ({
  dataset,
  activeWindowId,
  selectedSymbol,
  onSelectSymbol,
  onOpenLedger,
}) => {
  const w = dataset.windows[activeWindowId] || dataset.windows.window2;
  const sym = dataset.symbols.includes(selectedSymbol) ? selectedSymbol : dataset.symbols[0];
  const profile = w.thresholds[sym];
  const s1 = w.method1.stockSummaries[sym];
  const s2 = w.method2.stockSummaries[sym];

  return (
    <div className="space-y-6">
      {/* Symbol Selector Bar */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-zinc-400">
            Active Evaluation Window: {w.title} ({w.startDate} to {w.endDate})
          </div>
          <div className="text-sm font-semibold text-zinc-100 mt-0.5">
            Select Equity to Compare Fixed Universal Rules vs. Purged Walk-Forward ML Entry Thresholds
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {dataset.symbols.map((ticker) => {
            const active = ticker === sym;
            return (
              <button
                key={ticker}
                type="button"
                onClick={() => onSelectSymbol(ticker)}
                className={`px-3 py-1.5 text-xs font-mono font-semibold rounded border whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-sky-500 text-black border-sky-500'
                    : 'bg-black text-zinc-300 border-zinc-800 hover:bg-zinc-900 hover:text-white'
                }`}
              >
                {ticker}
              </button>
            );
          })}
        </div>
      </div>

      {/* Side-by-Side Rule Comparison Cards */}
      {profile && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Fixed Baseline Rules */}
          <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
              <div>
                <div className="text-xs font-medium text-zinc-400">Method 1 — Without ML Threshold</div>
                <h3 className="text-base font-semibold text-white mt-0.5">
                  {sym} · Static Universal Rules (Option S)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onOpenLedger(sym)}
                className="text-xs font-medium text-sky-400 hover:text-sky-300 underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                Open Forensic Ledger
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 pt-4 text-xs">
              <div>
                <dt className="text-zinc-400">EMA21 Spread Hurdle</dt>
                <dd className="font-mono font-semibold text-zinc-100 tabular-nums mt-0.5">
                  &gt;= {profile.method1.spreadHurdlePct.toFixed(2)}%
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Dimensionless Drift_Z Floor</dt>
                <dd className="font-mono font-semibold text-zinc-100 tabular-nums mt-0.5">
                  &gt;= {profile.method1.kalmanDriftZMin.toFixed(2)} σ
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">RSI(14) Entry Floor</dt>
                <dd className="font-mono font-semibold text-zinc-100 tabular-nums mt-0.5">
                  &gt;= {profile.method1.rsiFloor.toFixed(1)}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Trend Regime Conditioning</dt>
                <dd className="font-mono font-medium text-zinc-400 mt-0.5">None (Static)</dd>
              </div>
              <div>
                <dt className="text-zinc-400">
                  {dataset.exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                    ? `Stop Loss (Neg Avg ${profile.barrierStats.negAvgPct.toFixed(2)}% - ${profile.barrierStats.sigmaMultiplier}×${profile.barrierStats.negStdPct.toFixed(2)}%)`
                    : 'Fixed Stop Loss'}
                </dt>
                <dd className="font-mono font-semibold text-rose-400 tabular-nums mt-0.5">
                  {profile.method1.stopLossPct.toFixed(2)}% Stop
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">
                  {dataset.strategyProfile === 'GROWTH'
                    ? 'Profit Exit (Growth Trailing Stop)'
                    : dataset.exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                      ? `Profit Target (Pos Avg +${profile.barrierStats.posAvgPct.toFixed(2)}% + ${profile.barrierStats.sigmaMultiplier}×${profile.barrierStats.posStdPct.toFixed(2)}%)`
                      : 'Fixed Profit Target'}
                </dt>
                <dd className="font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
                  {dataset.strategyProfile === 'GROWTH'
                    ? '2.5×ATR Trail (Uncapped)'
                    : `> +${profile.method1.profitTargetPct.toFixed(2)}% Exit`}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Actuarial Survival Gate</dt>
                <dd className="font-mono font-medium text-zinc-200 tabular-nums mt-0.5">
                  {dataset.survivalGatingEnabled
                    ? `S(5) >= ${profile.method1.survivalFloorPct.toFixed(0)}%`
                    : 'Disabled'}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Window Outcome (₹1L Unit)</dt>
                <dd
                  className={`font-mono font-semibold tabular-nums mt-0.5 ${
                    s1.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatINR(s1.endingCapital)} ({formatPct(s1.netReturnPct)})
                </dd>
              </div>
            </dl>
          </div>

          {/* Adaptive ML Rules */}
          <div className="bg-[#0A0D14] border border-sky-500/40 rounded-lg p-5">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
              <div>
                <div className="text-xs font-medium text-sky-400">
                  Method 2 — Hierarchical Payoff-Ridge ML ({profile.method2.betaClass})
                </div>
                <h3 className="text-base font-semibold text-white mt-0.5">
                  {sym} · Empirical-Bayes Shrinkage (Option S+)
                </h3>
              </div>
              <span className="text-xs font-mono text-zinc-400 tabular-nums">
                {profile.method2.trainingSampleCount}/{profile.method2.pooledSampleCount} Trades · λ={profile.method2.shrinkageLambda.toFixed(1)}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 pt-4 text-xs">
              <div>
                <dt className="text-zinc-400">Learned Spread Hurdle</dt>
                <dd className="font-mono font-semibold text-sky-400 tabular-nums mt-0.5">
                  &gt;= +{profile.method2.spreadHurdlePct.toFixed(2)}%
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Learned Drift_Z Floor</dt>
                <dd className="font-mono font-semibold text-sky-400 tabular-nums mt-0.5">
                  &gt;= {profile.method2.kalmanDriftZMin.toFixed(2)} σ (~{profile.method2.kalmanDriftMinPct.toFixed(2)}%/d)
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Learned RSI(14) Floor</dt>
                <dd className="font-mono font-semibold text-sky-400 tabular-nums mt-0.5">
                  &gt;= {profile.method2.rsiFloor.toFixed(1)}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Expected Payoff Cutoff</dt>
                <dd className="font-mono font-semibold text-sky-400 tabular-nums mt-0.5">
                  E[R] &gt;= +{profile.method2.expectedReturnFloorPct.toFixed(2)}% (0.85×–1.65×)
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">
                  {dataset.exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                    ? `200d -${profile.barrierStats.sigmaMultiplier}σ Stop Loss`
                    : 'Fixed Stop Loss'}
                </dt>
                <dd className="font-mono font-semibold text-rose-400 tabular-nums mt-0.5">
                  {profile.method2.stopLossPct.toFixed(2)}% Stop
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">
                  {dataset.strategyProfile === 'GROWTH'
                    ? 'Growth Profit Exit'
                    : dataset.exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                      ? `200d +${profile.barrierStats.sigmaMultiplier}σ Profit Target`
                      : 'Fixed Profit Target'}
                </dt>
                <dd className="font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
                  {dataset.strategyProfile === 'GROWTH'
                    ? '2.5×ATR Trail (Uncapped)'
                    : `> +${profile.method2.profitTargetPct.toFixed(2)}% Exit`}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Purged OOS Hit Rate / E[R]</dt>
                <dd className="font-mono font-semibold text-zinc-100 tabular-nums mt-0.5">
                  {profile.method2.tripleBarrierHitRatePct.toFixed(1)}% ·{' '}
                  <span className={profile.method2.oosExpectedReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {profile.method2.oosExpectedReturnPct >= 0 ? '+' : ''}
                    {profile.method2.oosExpectedReturnPct.toFixed(2)}%/tr
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-zinc-400">Whipsaws Filtered / Window Return</dt>
                <dd className="font-mono font-semibold tabular-nums mt-0.5 text-zinc-100">
                  {s2.falseBreakoutsBlocked} blocked ·{' '}
                  <span className={s2.netReturnPct >= 0 ? 'text-sky-400' : 'text-rose-400'}>
                    {formatPct(s2.netReturnPct)}
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Universe Threshold Matrix */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800">
          <h3 className="text-sm font-semibold text-zinc-100">
            Full Universe Threshold &amp; Purged Walk-Forward Matrix
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            {dataset.exitBarrierMode === 'DYNAMIC_200D_SIGMA'
              ? 'Entry boundaries learned via Purged 3-Fold Payoff-Ridge ML; exit bounds calibrated per scrip from trailing 200-day positive/negative returns (Avg ± 1.6σ)'
              : 'Entry boundaries learned across purged & embargoed folds strictly prior to window start; exit rules fixed at -5.0% SL and > +8.0% TP'}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-black text-zinc-400 font-medium">
                <th className="py-2.5 px-4">Symbol</th>
                <th className="py-2.5 px-3">Vol Class</th>
                <th className="py-2.5 px-3 text-right">Indep Trades</th>
                <th className="py-2.5 px-3 text-right">Shrink λ</th>
                <th className="py-2.5 px-3 text-right">OOS E[R]</th>
                <th className="py-2.5 px-3 text-right">TB Hit Rate</th>
                <th className="py-2.5 px-3 text-right">M1 Ret %</th>
                <th className="py-2.5 px-3 text-right">M2 Ret %</th>
                <th className="py-2.5 px-4 text-right">ML Blocked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {dataset.symbols.map((ticker) => {
                const p = w.thresholds[ticker];
                const m1s = w.method1.stockSummaries[ticker];
                const m2s = w.method2.stockSummaries[ticker];
                const isSelected = ticker === sym;
                return (
                  <tr
                    key={ticker}
                    onClick={() => onSelectSymbol(ticker)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-500/10' : 'hover:bg-zinc-900/70'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono font-semibold text-white">{ticker}</td>
                    <td className="py-2.5 px-3 text-zinc-400">{p.method2.betaClass}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-200">
                      {p.method2.trainingSampleCount} / {p.method2.pooledSampleCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-400">
                      {p.method2.shrinkageLambda.toFixed(1)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                        p.method2.oosExpectedReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {p.method2.oosExpectedReturnPct >= 0 ? '+' : ''}
                      {p.method2.oosExpectedReturnPct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-200">
                      {p.method2.tripleBarrierHitRatePct.toFixed(1)}%
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                        m1s.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPct(m1s.netReturnPct)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        m2s.netReturnPct >= 0 ? 'text-sky-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPct(m2s.netReturnPct)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sky-400">
                      {m2s.falseBreakoutsBlocked}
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
