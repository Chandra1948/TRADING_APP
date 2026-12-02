import React, { useMemo, useState } from 'react';
import { Check, Download, Search, X } from 'lucide-react';
import { formatINR } from '../engine/csvParser';
import {
  V4AuditReport,
  V4Config,
  V4VariantKey,
  V4WindowKey,
} from '../engine/v4RedesignEngine';

interface V4RedesignTabProps {
  report: V4AuditReport;
  config: V4Config;
  onChangeConfig: (next: V4Config) => void;
  datasetLabel: string;
}

const fmtSignedPct = (v: number, digits = 2): string =>
  `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;

export const V4RedesignTab: React.FC<V4RedesignTabProps> = ({
  report,
  config,
  onChangeConfig,
  datasetLabel,
}) => {
  const [activeWindow, setActiveWindow] = useState<V4WindowKey>('full');
  const [ledgerVariant, setLedgerVariant] = useState<V4VariantKey | 'ALL'>('REGIME_MOMENTUM');
  const [symbolQuery, setSymbolQuery] = useState<string>('');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [visibleSeries, setVisibleSeries] = useState({
    v1: true,
    v2: true,
    v3: true,
    bh: true,
  });

  const win = report.windows[activeWindow];

  // Downsample equity curve gracefully for SVG responsiveness while preserving endpoints
  const chartPoints = useMemo(() => {
    const src = win.equitySeries;
    if (src.length <= 260) return src;
    const step = (src.length - 1) / 240;
    const sampled = [];
    for (let i = 0; i < 240; i++) {
      sampled.push(src[Math.round(i * step)]);
    }
    sampled.push(src[src.length - 1]);
    return sampled;
  }, [win.equitySeries]);

  const filteredTrades = useMemo(() => {
    const q = symbolQuery.trim().toUpperCase();
    return report.trades.filter((t) => {
      if (t.exitDate < win.startDate || t.exitDate > win.endDate) return false;
      if (ledgerVariant !== 'ALL' && t.variant !== ledgerVariant) return false;
      if (q && !t.symbol.toUpperCase().includes(q)) return false;
      return true;
    });
  }, [report.trades, win.startDate, win.endDate, ledgerVariant, symbolQuery]);

  const handleExportSummaryCsv = () => {
    const headers = [
      'Window',
      'Strategy',
      'StartDate',
      'EndDate',
      'GrossCAGR%',
      'NetCAGR%',
      'CostDrag%',
      'Sharpe',
      'Sortino',
      'Calmar',
      'MaxDD%',
      'TradesPerYr',
      'WinRate%',
      'ProfitFactor',
      'AvgCash%',
      'EndEquityINR',
    ];
    const lines = [headers.join(',')];
    for (const wKey of ['full', 'twoYear', 'active50d'] as V4WindowKey[]) {
      const w = report.windows[wKey];
      for (const r of w.rows) {
        lines.push(
          [
            `"${w.title}"`,
            `"${r.label}"`,
            w.startDate,
            w.endDate,
            r.grossCagrPct.toFixed(2),
            r.netCagrPct.toFixed(2),
            (-r.costDragCagrPct).toFixed(2),
            r.sharpe.toFixed(2),
            r.sortino.toFixed(2),
            r.calmar.toFixed(2),
            r.maxDDPct.toFixed(2),
            r.tradesPerYear.toFixed(1),
            r.winRatePct.toFixed(1),
            r.profitFactor.toFixed(2),
            r.avgCashPct.toFixed(1),
            r.endEquityINR,
          ].join(',')
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quantsurvival_v4_summary_${report.symbolCount}stocks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // SVG Chart Geometry
  const svgW = 1040;
  const svgH = 300;
  const padL = 74;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const { minVal, maxVal } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const pt of chartPoints) {
      if (visibleSeries.v1) {
        if (pt.v1 < lo) lo = pt.v1;
        if (pt.v1 > hi) hi = pt.v1;
      }
      if (visibleSeries.v2) {
        if (pt.v2 < lo) lo = pt.v2;
        if (pt.v2 > hi) hi = pt.v2;
      }
      if (visibleSeries.v3) {
        if (pt.v3 < lo) lo = pt.v3;
        if (pt.v3 > hi) hi = pt.v3;
      }
      if (visibleSeries.bh) {
        if (pt.bh < lo) lo = pt.bh;
        if (pt.bh > hi) hi = pt.bh;
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = report.startingCapital * 0.9;
      hi = report.startingCapital * 1.1;
    }
    const span = Math.max(hi - lo, report.startingCapital * 0.05);
    return { minVal: lo - span * 0.08, maxVal: hi + span * 0.08 };
  }, [chartPoints, visibleSeries, report.startingCapital]);

  const toX = (idx: number) =>
    padL + (chartPoints.length <= 1 ? 0 : (idx / (chartPoints.length - 1)) * plotW);
  const toY = (val: number) =>
    padT + plotH - ((val - minVal) / Math.max(maxVal - minVal, 1)) * plotH;

  const makePath = (getter: (pt: (typeof chartPoints)[number]) => number) =>
    chartPoints
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(getter(pt)).toFixed(1)}`)
      .join(' ');

  const yTicks = useMemo(() => {
    const count = 4;
    const arr: number[] = [];
    for (let i = 0; i <= count; i++) {
      arr.push(minVal + ((maxVal - minVal) * i) / count);
    }
    return arr;
  }, [minVal, maxVal]);

  const activePoint =
    hoverIndex !== null && chartPoints[hoverIndex]
      ? chartPoints[hoverIndex]
      : chartPoints[chartPoints.length - 1];

  const v2Row = win.rows.find((r) => r.variant === 'REGIME_MOMENTUM');
  const bhRow = win.rows.find((r) => r.variant === 'BUY_HOLD');

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-white tracking-tight">
              QuantSurvival v4.0 Redesign — Cross-Sectional Momentum &amp; Regime Shield
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400 mt-1 font-mono tabular-nums">
              <span>{datasetLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{report.symbolCount} clean equities</span>
              <span aria-hidden="true">·</span>
              <span>Pool {formatINR(report.startingCapital)}</span>
              <span aria-hidden="true">·</span>
              <span>
                Top-{report.effectiveTopK} (Hold Buffer Top-{report.effectiveHoldRank})
              </span>
              <span aria-hidden="true">·</span>
              <span>Strict T+1 Open Execution</span>
              <span aria-hidden="true">·</span>
              <span>6.50% T-Bill Sweep</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportSummaryCsv}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-zinc-200 bg-black border border-zinc-800 rounded-md hover:bg-zinc-900 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Summary CSV
            </button>
            <a
              href="/quant_momentum_v4_redesign.py"
              download="quant_momentum_v4_redesign.py"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-emerald-400 rounded-md hover:bg-emerald-300 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download v4.0 (.py)
            </a>
          </div>
        </div>

        {/* Interactive Parameter Strip */}
        <div className="mt-4 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
          {/* Evaluation Window Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-zinc-400">Window:</span>
            <div className="inline-flex items-center p-0.5 bg-black border border-zinc-800 rounded-md">
              {(
                [
                  { id: 'full', label: 'Full Multi-Year' },
                  { id: 'twoYear', label: 'Last 2 Years (500d)' },
                  { id: 'active50d', label: 'Active 50d' },
                ] as { id: V4WindowKey; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveWindow(item.id);
                    setHoverIndex(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    activeWindow === item.id
                      ? 'bg-sky-500 text-black font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Cost & Cadence Controls */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Round-Trip Cost:</span>
              <div className="inline-flex items-center p-0.5 bg-black border border-zinc-800 rounded-md">
                {[0, 25, 40, 60].map((bps) => (
                  <button
                    key={bps}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, costBps: bps })}
                    className={`px-2 py-1 text-xs font-mono tabular-nums rounded whitespace-nowrap shrink-0 transition-colors ${
                      config.costBps === bps
                        ? 'bg-zinc-200 text-black font-semibold'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {bps} bps
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Rebalance:</span>
              <div className="inline-flex items-center p-0.5 bg-black border border-zinc-800 rounded-md">
                {[
                  { days: 10, label: '10d Bi-Wk' },
                  { days: 21, label: '21d Monthly' },
                ].map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, rebalanceDays: opt.days })}
                    className={`px-2 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                      config.rebalanceDays === opt.days
                        ? 'bg-zinc-200 text-black font-semibold'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Strategy Headline Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {win.rows.map((row) => {
          const isFeatured = row.variant === 'REGIME_MOMENTUM';
          const isBenchmark = row.variant === 'BUY_HOLD';
          const cagrColor =
            row.netCagrPct >= 12
              ? 'text-emerald-400'
              : row.netCagrPct >= 0
                ? 'text-sky-400'
                : 'text-rose-400';

          return (
            <div
              key={row.variant}
              className={`bg-[#0A0D14] rounded-lg p-4 border ${
                isFeatured ? 'border-emerald-500/50' : 'border-zinc-800'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-semibold text-zinc-100 truncate">{row.shortLabel}</h2>
                <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                  {isFeatured ? 'Recommended' : isBenchmark ? 'Benchmark' : row.variant === 'CORE_MOMENTUM' ? 'Full Invest' : 'Low-Vol'}
                </span>
              </div>

              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <div>
                  <div className={`text-2xl font-mono font-semibold tabular-nums ${cagrColor}`}>
                    {fmtSignedPct(row.netCagrPct)}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5 font-mono tabular-nums">
                    Net CAGR · Gross {fmtSignedPct(row.grossCagrPct)}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xs text-zinc-200">{formatINR(row.endEquityINR)}</div>
                  <div className="text-[11px] text-zinc-500">
                    Tot {fmtSignedPct(row.netTotalRetPct, 1)}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 pt-3 border-t border-zinc-800/80 grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-[10px] text-zinc-500">Sharpe</div>
                  <div className={row.sharpe >= 1 ? 'text-emerald-400 font-semibold' : 'text-zinc-200'}>
                    {row.sharpe.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Max DD</div>
                  <div className="text-rose-400">{row.maxDDPct.toFixed(1)}%</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">
                    {isBenchmark ? 'Cash' : 'PF / Trd'}
                  </div>
                  <div className="text-zinc-200">
                    {isBenchmark
                      ? '0.0%'
                      : `${row.profitFactor.toFixed(2)} · ${Math.round(row.tradesPerYear)}/y`}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Equity Curve Panel */}
      <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Rebased Net Equity Curve — {win.title}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 font-mono tabular-nums">
              {win.startDate} → {win.endDate} ({win.days} trading days · {win.years} yrs) · Net of{' '}
              {config.costBps} bps RT costs · Hover to inspect daily portfolio value &amp; breadth
            </p>
          </div>

          {/* Series Toggles */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                { key: 'v2', label: 'V2 Regime', color: '#34D399' },
                { key: 'v1', label: 'V1 Core', color: '#38BDF8' },
                { key: 'v3', label: 'V3 Defensive', color: '#FBBF24' },
                { key: 'bh', label: 'Buy & Hold', color: '#A1A1AA' },
              ] as const
            ).map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() =>
                  setVisibleSeries((prev) => ({ ...prev, [s.key]: !prev[s.key] }))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs whitespace-nowrap shrink-0 transition-colors ${
                  visibleSeries[s.key]
                    ? 'bg-black border-zinc-700 text-zinc-100'
                    : 'bg-black/40 border-zinc-800/70 text-zinc-500 line-through'
                }`}
              >
                <span
                  className="inline-block w-2.5 h-0.5 rounded-sm"
                  style={{ backgroundColor: s.color }}
                />
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Readout Strip */}
        {activePoint && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 py-2.5 text-xs font-mono tabular-nums text-zinc-300">
            <span className="text-zinc-400">{activePoint.date}</span>
            <span className="text-emerald-400">V2: {formatINR(activePoint.v2)}</span>
            <span className="text-sky-400">V1: {formatINR(activePoint.v1)}</span>
            <span className="text-amber-400">V3: {formatINR(activePoint.v3)}</span>
            <span className="text-zinc-400">B&amp;H: {formatINR(activePoint.bh)}</span>
            <span className="text-zinc-500">
              V2 Cash: {activePoint.v2CashPct.toFixed(1)}% · Breadth(&gt;EMA200):{' '}
              {activePoint.b200Pct.toFixed(0)}%
            </span>
          </div>
        )}

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full min-w-[640px] h-auto select-none"
            onMouseLeave={() => setHoverIndex(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const xRel = ((e.clientX - rect.left) / rect.width) * svgW;
              const frac = clampNum((xRel - padL) / plotW, 0, 1);
              setHoverIndex(Math.round(frac * (chartPoints.length - 1)));
            }}
          >
            {/* Horizontal gridlines */}
            {yTicks.map((val, idx) => {
              const y = toY(val);
              return (
                <g key={idx}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke="#27272A"
                    strokeWidth={1}
                    strokeDasharray="2,4"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="#71717A"
                    fontSize={10.5}
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {formatINR(val)}
                  </text>
                </g>
              );
            })}

            {/* Starting Capital Baseline */}
            <line
              x1={padL}
              x2={svgW - padR}
              y1={toY(report.startingCapital)}
              y2={toY(report.startingCapital)}
              stroke="#3F3F46"
              strokeWidth={1}
            />

            {/* Equity Curves */}
            {visibleSeries.bh && (
              <path
                d={makePath((p) => p.bh)}
                fill="none"
                stroke="#A1A1AA"
                strokeWidth={1.6}
                strokeDasharray="4,3"
              />
            )}
            {visibleSeries.v3 && (
              <path d={makePath((p) => p.v3)} fill="none" stroke="#FBBF24" strokeWidth={1.8} />
            )}
            {visibleSeries.v1 && (
              <path d={makePath((p) => p.v1)} fill="none" stroke="#38BDF8" strokeWidth={1.9} />
            )}
            {visibleSeries.v2 && (
              <path d={makePath((p) => p.v2)} fill="none" stroke="#34D399" strokeWidth={2.4} />
            )}

            {/* Hover Crosshair */}
            {hoverIndex !== null && chartPoints[hoverIndex] && (
              <g>
                <line
                  x1={toX(hoverIndex)}
                  x2={toX(hoverIndex)}
                  y1={padT}
                  y2={svgH - padB}
                  stroke="#52525B"
                  strokeWidth={1}
                />
                {visibleSeries.v2 && (
                  <circle
                    cx={toX(hoverIndex)}
                    cy={toY(chartPoints[hoverIndex].v2)}
                    r={4}
                    fill="#34D399"
                    stroke="#0A0D14"
                    strokeWidth={1.5}
                  />
                )}
                {visibleSeries.v1 && (
                  <circle
                    cx={toX(hoverIndex)}
                    cy={toY(chartPoints[hoverIndex].v1)}
                    r={3.5}
                    fill="#38BDF8"
                    stroke="#0A0D14"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            )}

            {/* X-axis dates */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
              const i = Math.round(frac * (chartPoints.length - 1));
              const pt = chartPoints[i];
              if (!pt) return null;
              return (
                <text
                  key={idx}
                  x={toX(i)}
                  y={svgH - 10}
                  textAnchor={idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle'}
                  fill="#71717A"
                  fontSize={10.5}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {pt.date}
                </text>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Complete Performance Comparison Table */}
      <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Strategy Comparison — {win.title} (Gross vs. Net of {config.costBps} bps RT Costs)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {v2Row && bhRow
                ? `V2 Regime Momentum net delta vs. Buy & Hold: ${fmtSignedPct(v2Row.netCagrPct - bhRow.netCagrPct)}/yr CAGR · Max DD ${v2Row.maxDDPct.toFixed(1)}% vs. ${bhRow.maxDDPct.toFixed(1)}%`
                : 'Side-by-side net attribution'}
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-500 tabular-nums">
            {win.startDate} → {win.endDate}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-black/60 text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-2.5 px-4 text-left font-medium">Strategy</th>
                <th className="py-2.5 px-3 text-right font-medium">Gross CAGR</th>
                <th className="py-2.5 px-3 text-right font-medium">Net CAGR</th>
                <th className="py-2.5 px-3 text-right font-medium">Cost Drag</th>
                <th className="py-2.5 px-3 text-right font-medium">Sharpe</th>
                <th className="py-2.5 px-3 text-right font-medium">Sortino</th>
                <th className="py-2.5 px-3 text-right font-medium">Max DD</th>
                <th className="py-2.5 px-3 text-right font-medium">Calmar</th>
                <th className="py-2.5 px-3 text-right font-medium">Trd/Yr</th>
                <th className="py-2.5 px-3 text-right font-medium">Win %</th>
                <th className="py-2.5 px-3 text-right font-medium">PF</th>
                <th className="py-2.5 px-3 text-right font-medium">Avg Hold</th>
                <th className="py-2.5 px-4 text-right font-medium">Avg Cash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
              {win.rows.map((r) => {
                const isBench = r.variant === 'BUY_HOLD';
                return (
                  <tr key={r.variant} className="hover:bg-zinc-900/50 transition-colors">
                    <td className="py-2.5 px-4 font-sans font-medium text-zinc-100 whitespace-nowrap">
                      {r.label}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-300">
                      {fmtSignedPct(r.grossCagrPct)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        r.netCagrPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fmtSignedPct(r.netCagrPct)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-400">
                      {r.costDragCagrPct > 0 ? `-${r.costDragCagrPct.toFixed(2)}%` : '0.00%'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-200">{r.sharpe.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right text-zinc-300">{r.sortino.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right text-rose-400">
                      {r.maxDDPct.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-200">{r.calmar.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right text-zinc-300">
                      {isBench ? '0' : Math.round(r.tradesPerYear)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-300">
                      {isBench ? '—' : `${r.winRatePct.toFixed(1)}%`}
                    </td>
                    <td className="py-2.5 px-3 text-right text-sky-400">
                      {isBench ? '—' : r.profitFactor.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-400">
                      {isBench ? '—' : `${r.avgHoldDays.toFixed(0)}d`}
                    </td>
                    <td className="py-2.5 px-4 text-right text-zinc-300">
                      {r.avgCashPct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Calendar Year-by-Year + Commercial Go/No-Go Scorecard */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Year-by-Year Table */}
        <div className="xl:col-span-7 bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800">
            <h2 className="text-sm font-semibold text-white">
              Calendar Year-by-Year Net Return &amp; Max Drawdown
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Full out-of-sample attribution across bull, sideways, and correction regimes
            </p>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs">
              <thead className="bg-black/60 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2.5 px-4 text-left font-medium">Year</th>
                  <th className="py-2.5 px-3 text-right font-medium">V1 Core (Ret / DD)</th>
                  <th className="py-2.5 px-3 text-right font-medium">V2 Regime (Ret / DD)</th>
                  <th className="py-2.5 px-3 text-right font-medium">V3 Def (Ret / DD)</th>
                  <th className="py-2.5 px-4 text-right font-medium">Buy &amp; Hold (Ret / DD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
                {report.yearlyBreakdown.map((yr) => {
                  const renderCell = (ret: number | null, dd: number | null, bold = false) => {
                    if (ret === null || dd === null) return <span className="text-zinc-600">—</span>;
                    return (
                      <span>
                        <span
                          className={`${ret >= 0 ? 'text-emerald-400' : 'text-rose-400'} ${
                            bold ? 'font-semibold' : ''
                          }`}
                        >
                          {fmtSignedPct(ret, 1)}
                        </span>
                        <span className="text-zinc-500"> / {dd.toFixed(1)}%</span>
                      </span>
                    );
                  };
                  return (
                    <tr key={yr.year} className="hover:bg-zinc-900/50 transition-colors">
                      <td className="py-2.5 px-4 font-semibold text-zinc-100">{yr.year}</td>
                      <td className="py-2.5 px-3 text-right">{renderCell(yr.v1Ret, yr.v1DD)}</td>
                      <td className="py-2.5 px-3 text-right">
                        {renderCell(yr.v2Ret, yr.v2DD, true)}
                      </td>
                      <td className="py-2.5 px-3 text-right">{renderCell(yr.v3Ret, yr.v3DD)}</td>
                      <td className="py-2.5 px-4 text-right">{renderCell(yr.bhRet, yr.bhDD)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Commercial Go / No-Go Scorecard */}
        <div className="xl:col-span-5 bg-[#0A0D14] border border-zinc-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Commercial Go / No-Go Scorecard ({win.title})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Strict 5-gate institutional hurdle evaluated net of {config.costBps} bps costs
            </p>

            <div className="mt-4 divide-y divide-zinc-800/80">
              {win.scorecards.map((sc) => {
                const verdictColor =
                  sc.verdict === 'COMMERCIAL GO'
                    ? 'text-emerald-400'
                    : sc.verdict === 'PROMISING — TUNE'
                      ? 'text-amber-400'
                      : 'text-rose-400';

                return (
                  <div key={sc.variant} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100">{sc.label}</span>
                      <span className={`text-xs font-mono font-semibold tabular-nums ${verdictColor}`}>
                        {sc.verdict} ({sc.passCount}/5)
                      </span>
                    </div>
                    <div className="mt-2 space-y-1">
                      {sc.checks.map((ch) => (
                        <div
                          key={ch.label}
                          className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
                        >
                          <span className="text-zinc-400 font-sans inline-flex items-center gap-1.5">
                            {ch.passed ? (
                              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : (
                              <X className="w-3 h-3 text-rose-400 shrink-0" />
                            )}
                            {ch.label}
                          </span>
                          <span className={ch.passed ? 'text-emerald-400' : 'text-zinc-500'}>
                            {ch.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {report.symbolCount < 25 && (
            <div className="mt-4 pt-3 border-t border-zinc-800/80 text-[11px] text-zinc-400 leading-relaxed">
              Note: Cross-sectional momentum is designed for broad universes (200–1,000+ NSE stocks).
              On {report.symbolCount} stocks, Top-{report.effectiveTopK} holds{' '}
              {Math.round((report.effectiveTopK / report.symbolCount) * 100)}% of the basket; run{' '}
              <span className="font-mono text-zinc-200">quant_momentum_v4_redesign.py</span> on your
              662-stock folder for the decisive commercial verdict.
            </div>
          )}
        </div>
      </section>

      {/* Data Hygiene Log (only rendered if corporate-action / unit jumps were detected) */}
      {report.hygieneLog.length > 0 && (
        <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-white">
            Automated Data Hygiene &amp; Jump Quarantine Log ({report.hygieneLog.length})
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Symbols with unadjusted split/unit jumps (&gt;= 2.5× single-day discontinuity) or short history
          </p>
          <div className="mt-3 divide-y divide-zinc-800/70 text-xs font-mono tabular-nums">
            {report.hygieneLog.slice(0, 12).map((h, i) => (
              <div key={`${h.symbol}-${i}`} className="py-2 flex flex-wrap justify-between gap-2">
                <span className="text-amber-400 font-semibold">
                  {h.symbol} · {h.action}
                </span>
                <span className="text-zinc-400">{h.detail}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filterable Net Trade Ledger */}
      <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Closed Trade Ledger — Net of {config.costBps} bps RT Costs ({filteredTrades.length})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Strict Next-Day Open (T+1) executions inside {win.title} ({win.startDate} → {win.endDate})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 bg-black border border-zinc-800 rounded-md">
              {(
                [
                  { id: 'REGIME_MOMENTUM', label: 'V2 Regime' },
                  { id: 'CORE_MOMENTUM', label: 'V1 Core' },
                  { id: 'DEFENSIVE_LOWVOL', label: 'V3 Def' },
                  { id: 'ALL', label: 'All' },
                ] as { id: V4VariantKey | 'ALL'; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLedgerVariant(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    ledgerVariant === tab.id
                      ? 'bg-sky-500 text-black font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={symbolQuery}
                onChange={(e) => setSymbolQuery(e.target.value)}
                placeholder="Filter symbol..."
                className="h-8 pl-8 pr-3 w-36 text-xs bg-black border border-zinc-800 rounded-md text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          {filteredTrades.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No closed trades match the selected strategy and filter inside this window.
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-black/80 text-zinc-400 border-b border-zinc-800 sticky top-0">
                <tr>
                  <th className="py-2.5 px-4 text-left font-medium">Strategy</th>
                  <th className="py-2.5 px-3 text-left font-medium">Symbol</th>
                  <th className="py-2.5 px-3 text-left font-medium">Entry → Exit</th>
                  <th className="py-2.5 px-3 text-right font-medium">Hold</th>
                  <th className="py-2.5 px-3 text-right font-medium">Entry ₹</th>
                  <th className="py-2.5 px-3 text-right font-medium">Exit ₹</th>
                  <th className="py-2.5 px-3 text-right font-medium">Shares</th>
                  <th className="py-2.5 px-3 text-right font-medium">Gross %</th>
                  <th className="py-2.5 px-3 text-right font-medium">Net %</th>
                  <th className="py-2.5 px-3 text-right font-medium">Net P&amp;L</th>
                  <th className="py-2.5 px-4 text-left font-medium">Exit Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
                {filteredTrades.slice(0, 200).map((t, idx) => (
                  <tr key={`${t.variant}-${t.symbol}-${t.exitDate}-${idx}`} className="hover:bg-zinc-900/50">
                    <td className="py-2 px-4 text-zinc-400">
                      {t.variant === 'REGIME_MOMENTUM'
                        ? 'V2'
                        : t.variant === 'CORE_MOMENTUM'
                          ? 'V1'
                          : 'V3'}
                    </td>
                    <td className="py-2 px-3 font-semibold text-zinc-100">{t.symbol}</td>
                    <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">
                      {t.entryDate} → {t.exitDate}
                    </td>
                    <td className="py-2 px-3 text-right text-zinc-300">{t.holdDays}d</td>
                    <td className="py-2 px-3 text-right text-zinc-300">{t.entryPx.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-zinc-300">{t.exitPx.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-zinc-400">{t.shares}</td>
                    <td className="py-2 px-3 text-right text-zinc-400">
                      {fmtSignedPct(t.grossRetPct)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-semibold ${
                        t.netRetPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {fmtSignedPct(t.netRetPct)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right ${
                        t.pnlNetINR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.pnlNetINR >= 0 ? '+' : ''}
                      {formatINR(t.pnlNetINR)}
                    </td>
                    <td className="py-2 px-4 text-zinc-400 whitespace-nowrap">{t.exitReason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
