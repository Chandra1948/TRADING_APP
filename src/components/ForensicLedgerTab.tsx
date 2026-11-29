import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { formatINR, formatPct } from '../engine/csvParser';
import { MethodId, PortfolioAuditDataset, WindowId } from '../engine/types';

interface ForensicLedgerTabProps {
  dataset: PortfolioAuditDataset;
  activeWindowId: WindowId;
  selectedSymbol: string;
  onSelectSymbol: (sym: string) => void;
}

export const ForensicLedgerTab: React.FC<ForensicLedgerTabProps> = ({
  dataset,
  activeWindowId,
  selectedSymbol,
  onSelectSymbol,
}) => {
  const [methodId, setMethodId] = useState<MethodId>('method2');
  const [signalFilter, setSignalFilter] = useState<'ALL' | 'TRADES' | 'GATED' | 'BLOCKED'>('ALL');

  const w = dataset.windows[activeWindowId] || dataset.windows.window2;
  const sym = dataset.symbols.includes(selectedSymbol) ? selectedSymbol : dataset.symbols[0];
  const methodMetrics = methodId === 'method1' ? w.method1 : w.method2;
  const stockSummary = methodMetrics.stockSummaries[sym];
  const ledger = stockSummary?.ledger || [];

  const filteredRows = useMemo(() => {
    if (signalFilter === 'ALL') return ledger;
    if (signalFilter === 'TRADES') {
      return ledger.filter((r) => r.signal === 'ENTER' || r.signal === 'EXIT');
    }
    if (signalFilter === 'GATED') {
      return ledger.filter((r) => r.signal === 'GATED_CASH');
    }
    return ledger.filter((r) => r.signal === 'BLOCKED_ML');
  }, [ledger, signalFilter]);

  const handleDownloadCsv = () => {
    const header = [
      'Day',
      'Date',
      'Symbol',
      'Method',
      'Open',
      'High',
      'Low',
      'Close',
      'StartingCapital',
      'Shares',
      'CashReserve',
      'KalmanVelocity_INR_Day',
      'Drift_Z',
      'Spread_Pct',
      'RSI14',
      'EWMA_Vol_Ann_Pct',
      'Survival_S5_Pct',
      'Breadth_Pct',
      'ExposureCap_Pct',
      'Signal',
      'ExitReason',
      'ActionNote',
      'EndingCapital',
      'DayReturn_Pct',
      'TradeReturn_Pct',
    ].join(',');

    const lines = ledger.map((r) =>
      [
        r.day,
        r.dateStr,
        r.symbol,
        methodId === 'method1' ? 'Method1_Without_ML' : 'Method2_With_ML',
        r.open.toFixed(2),
        r.high.toFixed(2),
        r.low.toFixed(2),
        r.close.toFixed(2),
        r.startingCapital.toFixed(2),
        r.shares,
        r.cashReserve.toFixed(2),
        r.kalmanVelocity.toFixed(4),
        r.driftZ.toFixed(3),
        r.spreadPct.toFixed(2),
        r.rsi14.toFixed(2),
        r.ewmaVolAnnPct.toFixed(2),
        r.survivalProb5Pct.toFixed(2),
        r.breadthPct.toFixed(1),
        r.exposureCapPct.toFixed(1),
        r.signal,
        r.exitReason,
        `"${r.actionNote.replace(/"/g, '""')}"`,
        r.endingCapital.toFixed(2),
        r.dayReturnPct.toFixed(2),
        r.tradeReturnPct !== null ? r.tradeReturnPct.toFixed(2) : '',
      ].join(',')
    );

    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sym}_${methodId}_${activeWindowId}_forensic_ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const signalColor = (sig: string) => {
    switch (sig) {
      case 'ENTER':
        return 'text-sky-400 font-semibold';
      case 'EXIT':
        return 'text-emerald-400 font-semibold';
      case 'GATED_CASH':
        return 'text-amber-400 font-semibold';
      case 'BLOCKED_ML':
        return 'text-zinc-300 font-medium';
      case 'HOLD':
        return 'text-zinc-200';
      default:
        return 'text-zinc-500';
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls Strip */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Method Toggle */}
          <div className="inline-flex border border-zinc-800 rounded-md p-0.5 bg-black">
            <button
              type="button"
              onClick={() => setMethodId('method1')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                methodId === 'method1'
                  ? 'bg-zinc-200 text-black font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Method 1 (Without ML)
            </button>
            <button
              type="button"
              onClick={() => setMethodId('method2')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                methodId === 'method2'
                  ? 'bg-sky-500 text-black font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Method 2 (With ML)
            </button>
          </div>

          {/* Symbol Dropdown */}
          <select
            value={sym}
            onChange={(e) => onSelectSymbol(e.target.value)}
            aria-label="Select Equity Symbol"
            className="h-8 px-2.5 text-xs font-mono font-semibold text-white bg-black border border-zinc-800 rounded-md focus:outline-none focus:border-sky-500"
          >
            {dataset.symbols.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {/* Filter Buttons */}
          <div className="inline-flex border border-zinc-800 rounded-md p-0.5 bg-black">
            {(
              [
                ['ALL', 'All Days'],
                ['TRADES', 'Entries & Exits'],
                ['GATED', 'Survival Gated'],
                ['BLOCKED', 'ML Blocked'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSignalFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  signalFilter === key
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-zinc-200 bg-black border border-zinc-800 rounded-md hover:bg-zinc-900 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Download Forensic CSV
        </button>
      </div>

      {/* Summary Bar for Selected Stock & Method */}
      {stockSummary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-[#0A0D14] border border-zinc-800 rounded-lg px-4 py-3 text-xs">
          <div>
            <span className="text-zinc-400">Window</span>
            <div className="font-semibold text-zinc-100 mt-0.5">{w.title}</div>
          </div>
          <div>
            <span className="text-zinc-400">Trades / Win Rate</span>
            <div className="font-mono font-semibold tabular-nums text-zinc-100 mt-0.5">
              {stockSummary.tradesCount} trades ({stockSummary.winRatePct.toFixed(1)}%)
            </div>
          </div>
          <div>
            <span className="text-zinc-400">Fixed Exits (+8% / -5%)</span>
            <div className="font-mono font-semibold tabular-nums text-zinc-100 mt-0.5">
              <span className="text-emerald-400">{stockSummary.targetHitCount} TP</span>
              {' / '}
              <span className="text-rose-400">{stockSummary.stopLossCount} SL</span>
            </div>
          </div>
          <div>
            <span className="text-zinc-400">Survival Gates / ML Blocks</span>
            <div className="font-mono font-semibold tabular-nums text-zinc-100 mt-0.5">
              {stockSummary.survivalGatedDays} gated / {stockSummary.falseBreakoutsBlocked} blocked
            </div>
          </div>
          <div>
            <span className="text-zinc-400">Unit Return (₹1L)</span>
            <div
              className={`font-mono font-semibold tabular-nums mt-0.5 ${
                stockSummary.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatPct(stockSummary.netReturnPct)}
            </div>
          </div>
        </div>
      )}

      {/* High-Density Forensic Table */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[580px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-black border-b border-zinc-800 text-zinc-400 font-medium">
              <tr>
                <th className="py-2.5 px-3">Day</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3 text-right">Open / Close</th>
                <th className="py-2.5 px-3 text-right">High / Low</th>
                <th className="py-2.5 px-3 text-right">Start Cap</th>
                <th className="py-2.5 px-3 text-right">Shares (Res)</th>
                <th className="py-2.5 px-3 text-right">Kalman v</th>
                <th className="py-2.5 px-3 text-right">S(5) Surv</th>
                <th className="py-2.5 px-3">Signal &amp; Gate</th>
                <th className="py-2.5 px-3 text-right">End Cap</th>
                <th className="py-2.5 px-3 text-right">Day / Trade %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-zinc-500">
                    No trading days match the selected filter ({signalFilter}) for {sym} in this window.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => (
                  <tr key={`${r.day}-${r.dateStr}`} className="hover:bg-zinc-900/70 transition-colors">
                    <td className="py-2 px-3 font-mono tabular-nums text-zinc-500">{r.day}</td>
                    <td className="py-2 px-3 font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                      {r.dateStr}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                      {r.open.toFixed(1)} / <span className="font-semibold text-white">{r.close.toFixed(1)}</span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                      {r.high.toFixed(1)} / {r.low.toFixed(1)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                      {r.startingCapital > 0 ? formatINR(r.startingCapital) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                      {r.shares > 0 ? `${r.shares} (₹${Math.round(r.cashReserve)})` : '—'}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        r.kalmanVelocity >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {r.kalmanVelocity >= 0 ? '+' : ''}
                      {r.kalmanVelocity.toFixed(2)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        r.survivalProb5Pct < 70 ? 'text-amber-400 font-semibold' : 'text-zinc-300'
                      }`}
                    >
                      {r.survivalProb5Pct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 max-w-[280px]">
                      <div className={signalColor(r.signal)}>{r.signal}</div>
                      <div className="text-[11px] text-zinc-400 truncate" title={r.actionNote}>
                        {r.actionNote}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-white whitespace-nowrap">
                      {r.endingCapital > 0 ? formatINR(r.endingCapital) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {r.tradeReturnPct !== null ? (
                        <span
                          className={`font-semibold ${
                            r.tradeReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatPct(r.tradeReturnPct)}
                        </span>
                      ) : r.startingCapital > 0 ? (
                        <span
                          className={
                            r.dayReturnPct >= 0 ? 'text-zinc-200' : 'text-rose-400'
                          }
                        >
                          {formatPct(r.dayReturnPct)}
                        </span>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
