import React, { useMemo, useState } from 'react';
import { Shield, TrendingUp } from 'lucide-react';
import { formatINR, formatPct } from '../engine/csvParser';
import { ExitBarrierMode, StrategyProfile, TwoYearProfileComparison } from '../engine/types';

interface ProfileTwoYearComparisonPanelProps {
  comparison: TwoYearProfileComparison;
  activeProfile: StrategyProfile;
  exitBarrierMode: ExitBarrierMode;
  onSelectProfile: (profile: StrategyProfile) => void;
}

export const ProfileTwoYearComparisonPanel: React.FC<ProfileTwoYearComparisonPanelProps> = ({
  comparison,
  activeProfile,
  exitBarrierMode,
  onSelectProfile,
}) => {
  const [chartMode, setChartMode] = useState<'equity' | 'drawdown'>('equity');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { defensive: def, growth: gro, buyHold: bh, equitySeries, startingCapital } = comparison;

  const chartPoints = useMemo(() => {
    let defPeak = startingCapital;
    let groPeak = startingCapital;
    let bhPeak = startingCapital;
    return equitySeries.map((pt) => {
      if (pt.defensiveEquity > defPeak) defPeak = pt.defensiveEquity;
      if (pt.growthEquity > groPeak) groPeak = pt.growthEquity;
      if (pt.buyHoldEquity > bhPeak) bhPeak = pt.buyHoldEquity;
      return {
        day: pt.day,
        dateStr: pt.dateStr,
        defEq: pt.defensiveEquity,
        groEq: pt.growthEquity,
        bhEq: pt.buyHoldEquity,
        defDd: defPeak > 0 ? ((pt.defensiveEquity - defPeak) / defPeak) * 100 : 0,
        groDd: groPeak > 0 ? ((pt.growthEquity - groPeak) / groPeak) * 100 : 0,
        bhDd: bhPeak > 0 ? ((pt.buyHoldEquity - bhPeak) / bhPeak) * 100 : 0,
      };
    });
  }, [equitySeries, startingCapital]);

  const width = 920;
  const height = 240;
  const padLeft = 80;
  const padRight = 22;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minVal, maxVal, yTicks } = useMemo(() => {
    if (chartPoints.length === 0) {
      return { minVal: 0, maxVal: 100, yTicks: [0, 50, 100] };
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of chartPoints) {
      if (chartMode === 'equity') {
        lo = Math.min(lo, p.defEq, p.groEq, p.bhEq, startingCapital);
        hi = Math.max(hi, p.defEq, p.groEq, p.bhEq, startingCapital);
      } else {
        lo = Math.min(lo, p.defDd, p.groDd, p.bhDd, -2);
        hi = 0;
      }
    }
    if (chartMode === 'equity') {
      const span = Math.max(hi - lo, startingCapital * 0.04);
      const minV = lo - span * 0.08;
      const maxV = hi + span * 0.08;
      const step = (maxV - minV) / 4;
      return {
        minVal: minV,
        maxVal: maxV,
        yTicks: [minV, minV + step, minV + step * 2, minV + step * 3, maxV],
      };
    }
    const minV = Math.min(lo * 1.12, -2);
    const step = minV / 4;
    return {
      minVal: minV,
      maxVal: 0,
      yTicks: [minV, step * 3, step * 2, step, 0],
    };
  }, [chartPoints, chartMode, startingCapital]);

  const xPos = (i: number) =>
    chartPoints.length <= 1 ? padLeft : padLeft + (i / (chartPoints.length - 1)) * plotW;

  const yPos = (val: number) => {
    const span = Math.max(maxVal - minVal, 1e-6);
    return padTop + ((maxVal - val) / span) * plotH;
  };

  const makePath = (getter: (p: (typeof chartPoints)[number]) => number) =>
    chartPoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(getter(p)).toFixed(1)}`)
      .join(' ');

  const defPath = useMemo(
    () => makePath((p) => (chartMode === 'equity' ? p.defEq : p.defDd)),
    [chartPoints, chartMode, minVal, maxVal]
  );
  const groPath = useMemo(
    () => makePath((p) => (chartMode === 'equity' ? p.groEq : p.groDd)),
    [chartPoints, chartMode, minVal, maxVal]
  );
  const bhPath = useMemo(
    () => makePath((p) => (chartMode === 'equity' ? p.bhEq : p.bhDd)),
    [chartPoints, chartMode, minVal, maxVal]
  );

  const xTickIndices = useMemo(() => {
    if (chartPoints.length === 0) return [];
    const last = chartPoints.length - 1;
    const raw = [0, Math.round(last * 0.25), Math.round(last * 0.5), Math.round(last * 0.75), last];
    return Array.from(new Set(raw));
  }, [chartPoints.length]);

  const hovered = hoverIdx !== null ? chartPoints[hoverIdx] : null;
  const retJump = gro.netReturnPct - def.netReturnPct;
  const ddDelta = gro.maxDrawdownPct - def.maxDrawdownPct;
  const wealthJump = gro.endingCapital - def.endingCapital;

  return (
    <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
      {/* Header Row */}
      <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Live 2-Year Side-by-Side Backtest: Defensive vs. Growth
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5 font-mono tabular-nums">
            {comparison.startDate} → {comparison.endDate} ({comparison.tradingDays} Trading Days) · Pool{' '}
            {formatINR(startingCapital)} ·{' '}
            {exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? '200d Causal σ Stops' : 'Fixed Stops'} · Strictly Out-of-Sample
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black" role="group" aria-label="2-year chart view">
            <button
              type="button"
              onClick={() => setChartMode('equity')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                chartMode === 'equity'
                  ? 'bg-zinc-200 text-black font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              2-Yr Equity
            </button>
            <button
              type="button"
              onClick={() => setChartMode('drawdown')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                chartMode === 'drawdown'
                  ? 'bg-zinc-200 text-black font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              2-Yr Drawdown
            </button>
          </div>

          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black" role="group" aria-label="Active strategy profile">
            <button
              type="button"
              onClick={() => onSelectProfile('DEFENSIVE')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                activeProfile === 'DEFENSIVE'
                  ? 'bg-sky-500 text-black font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              Defensive
            </button>
            <button
              type="button"
              onClick={() => onSelectProfile('GROWTH')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                activeProfile === 'GROWTH'
                  ? 'bg-emerald-400 text-black font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Growth
            </button>
          </div>
        </div>
      </div>

      {/* Headline Return vs. Drawdown Jump Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-800 border-b border-zinc-800 bg-black/40 text-xs">
        <div className="px-5 py-3">
          <div className="text-zinc-400">Growth vs. Defensive Return Jump</div>
          <div className={`text-lg font-mono font-bold tabular-nums mt-0.5 ${retJump >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {formatPct(retJump)} ({wealthJump >= 0 ? '+' : ''}{formatINR(wealthJump)})
          </div>
          <div className="text-[11px] text-zinc-500 font-mono tabular-nums mt-0.5">
            {formatPct(def.netReturnPct)} → {formatPct(gro.netReturnPct)} over 2 yrs
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-zinc-400">Drawdown Cost (Trade-Off)</div>
          <div className="text-lg font-mono font-bold tabular-nums mt-0.5 text-amber-400">
            {def.maxDrawdownPct.toFixed(2)}% → {gro.maxDrawdownPct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-zinc-500 font-mono tabular-nums mt-0.5">
            {ddDelta.toFixed(2)}% deeper DD vs. B&amp;H {bh.maxDrawdownPct.toFixed(2)}%
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-zinc-400">Growth Alpha vs. Buy &amp; Hold</div>
          <div className="text-lg font-mono font-bold tabular-nums mt-0.5 text-emerald-400">
            {formatPct(gro.netReturnPct - bh.netReturnPct)}
          </div>
          <div className="text-[11px] text-zinc-500 font-mono tabular-nums mt-0.5">
            +{formatINR(gro.endingCapital - bh.endingCapital)} vs. B&amp;H ({formatPct(bh.netReturnPct)})
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-zinc-400">Capital Deployment (Active)</div>
          <div className="text-lg font-mono font-bold tabular-nums mt-0.5 text-sky-400">
            {(100 - def.avgCashPct).toFixed(1)}% → {(100 - gro.avgCashPct).toFixed(1)}%
          </div>
          <div className="text-[11px] text-zinc-500 font-mono tabular-nums mt-0.5">
            Avg Idle Cash: {def.avgCashPct.toFixed(1)}% vs. {gro.avgCashPct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Interactive 2-Year Equity / Drawdown Comparison Chart */}
      <div className="px-5 pt-4 pb-2 border-b border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-zinc-300 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-emerald-400 inline-block" />
              Growth S+ ({formatPct(gro.netReturnPct)} · DD {gro.maxDrawdownPct.toFixed(2)}%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-sky-400 inline-block" />
              Defensive S+ ({formatPct(def.netReturnPct)} · DD {def.maxDrawdownPct.toFixed(2)}%)
            </span>
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <span className="w-3 h-0.5 border-t border-dashed border-zinc-400 inline-block" />
              Buy &amp; Hold ({formatPct(bh.netReturnPct)} · DD {bh.maxDrawdownPct.toFixed(2)}%)
            </span>
          </div>

          {hovered && (
            <div className="text-[11px] font-mono tabular-nums text-zinc-300">
              {hovered.dateStr} · Growth{' '}
              <span className="text-emerald-400 font-semibold">
                {chartMode === 'equity' ? formatINR(hovered.groEq) : `${hovered.groDd.toFixed(2)}%`}
              </span>{' '}
              · Def{' '}
              <span className="text-sky-400 font-semibold">
                {chartMode === 'equity' ? formatINR(hovered.defEq) : `${hovered.defDd.toFixed(2)}%`}
              </span>{' '}
              · B&amp;H{' '}
              <span className="text-zinc-400">
                {chartMode === 'equity' ? formatINR(hovered.bhEq) : `${hovered.bhDd.toFixed(2)}%`}
              </span>
            </div>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-56 select-none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            if (chartPoints.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * width;
            const clamped = Math.max(0, Math.min(plotW, relX - padLeft));
            const idx = Math.round((clamped / Math.max(plotW, 1)) * (chartPoints.length - 1));
            setHoverIdx(idx);
          }}
        >
          {/* Horizontal grid + Y labels */}
          {yTicks.map((tick, idx) => {
            const y = yPos(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#27272A"
                  strokeWidth="1"
                  strokeDasharray={idx === 0 ? undefined : '2 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#A1A1AA"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {chartMode === 'equity' ? `₹${(tick / 100000).toFixed(2)}L` : `${tick.toFixed(1)}%`}
                </text>
              </g>
            );
          })}

          {/* Baseline reference */}
          {chartMode === 'equity' && (
            <line
              x1={padLeft}
              y1={yPos(startingCapital)}
              x2={width - padRight}
              y2={yPos(startingCapital)}
              stroke="#52525B"
              strokeWidth="1"
            />
          )}

          {/* Curves */}
          <path d={bhPath} fill="none" stroke="#71717A" strokeWidth="1.5" strokeDasharray="4 4" />
          <path d={defPath} fill="none" stroke="#38BDF8" strokeWidth="2" />
          <path d={groPath} fill="none" stroke="#34D399" strokeWidth="2.25" />

          {/* Hover vertical guide */}
          {hovered && hoverIdx !== null && (
            <g>
              <line
                x1={xPos(hoverIdx)}
                y1={padTop}
                x2={xPos(hoverIdx)}
                y2={height - padBottom}
                stroke="#52525B"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={xPos(hoverIdx)}
                cy={yPos(chartMode === 'equity' ? hovered.groEq : hovered.groDd)}
                r="3.5"
                fill="#34D399"
              />
              <circle
                cx={xPos(hoverIdx)}
                cy={yPos(chartMode === 'equity' ? hovered.defEq : hovered.defDd)}
                r="3.5"
                fill="#38BDF8"
              />
            </g>
          )}

          {/* X Axis Dates */}
          {xTickIndices.map((idx) => (
            <text
              key={idx}
              x={xPos(idx)}
              y={height - 10}
              textAnchor="middle"
              fill="#A1A1AA"
              fontSize="10"
              fontFamily="monospace"
            >
              {chartPoints[idx]?.dateStr}
            </text>
          ))}
        </svg>
      </div>

      {/* Exact Side-by-Side 2-Year Metric Comparison Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 bg-black text-zinc-400 font-medium">
              <th className="py-2.5 px-5">2-Year Metric ({comparison.tradingDays} Trading Days)</th>
              <th
                className={`py-2.5 px-4 text-right cursor-pointer transition-colors ${
                  activeProfile === 'DEFENSIVE' ? 'bg-sky-500/10 text-sky-300' : 'hover:text-zinc-200'
                }`}
                onClick={() => onSelectProfile('DEFENSIVE')}
              >
                Defensive (Option S+) {activeProfile === 'DEFENSIVE' ? '· Active' : ''}
              </th>
              <th
                className={`py-2.5 px-4 text-right cursor-pointer transition-colors ${
                  activeProfile === 'GROWTH' ? 'bg-emerald-500/10 text-emerald-300' : 'hover:text-zinc-200'
                }`}
                onClick={() => onSelectProfile('GROWTH')}
              >
                Growth (Option S+) {activeProfile === 'GROWTH' ? '· Active' : ''}
              </th>
              <th className="py-2.5 px-5 text-right">Buy &amp; Hold Benchmark</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
            <tr>
              <td className="py-2 px-5 font-sans text-zinc-300">Ending Portfolio Value (₹5L Start)</td>
              <td className={`py-2 px-4 text-right font-semibold text-white ${activeProfile === 'DEFENSIVE' ? 'bg-sky-500/5' : ''}`}>
                {formatINR(def.endingCapital)}
              </td>
              <td className={`py-2 px-4 text-right font-semibold text-emerald-400 ${activeProfile === 'GROWTH' ? 'bg-emerald-500/5' : ''}`}>
                {formatINR(gro.endingCapital)}
              </td>
              <td className="py-2 px-5 text-right text-zinc-400">{formatINR(bh.endingCapital)}</td>
            </tr>
            <tr>
              <td className="py-2 px-5 font-sans text-zinc-300">2-Year Net Return / Annualized CAGR</td>
              <td className={`py-2 px-4 text-right text-sky-400 font-semibold ${activeProfile === 'DEFENSIVE' ? 'bg-sky-500/5' : ''}`}>
                {formatPct(def.netReturnPct)} ({formatPct(def.cagrPct)} p.a.)
              </td>
              <td className={`py-2 px-4 text-right text-emerald-400 font-semibold ${activeProfile === 'GROWTH' ? 'bg-emerald-500/5' : ''}`}>
                {formatPct(gro.netReturnPct)} ({formatPct(gro.cagrPct)} p.a.)
              </td>
              <td className="py-2 px-5 text-right text-rose-400">
                {formatPct(bh.netReturnPct)} ({formatPct(bh.cagrPct)} p.a.)
              </td>
            </tr>
            <tr>
              <td className="py-2 px-5 font-sans text-zinc-300">Max Peak-to-Trough Drawdown</td>
              <td className={`py-2 px-4 text-right text-emerald-400 font-semibold ${activeProfile === 'DEFENSIVE' ? 'bg-sky-500/5' : ''}`}>
                {def.maxDrawdownPct.toFixed(2)}%
              </td>
              <td className={`py-2 px-4 text-right text-amber-400 font-semibold ${activeProfile === 'GROWTH' ? 'bg-emerald-500/5' : ''}`}>
                {gro.maxDrawdownPct.toFixed(2)}%
              </td>
              <td className="py-2 px-5 text-right text-rose-400">{bh.maxDrawdownPct.toFixed(2)}%</td>
            </tr>
            <tr>
              <td className="py-2 px-5 font-sans text-zinc-300">Sharpe Ratio (vs. 6.50% T-Bill Rf)</td>
              <td className={`py-2 px-4 text-right text-zinc-200 ${activeProfile === 'DEFENSIVE' ? 'bg-sky-500/5' : ''}`}>
                {def.sharpeRatio.toFixed(2)}
              </td>
              <td className={`py-2 px-4 text-right font-semibold ${gro.sharpeRatio >= 0 ? 'text-emerald-400' : 'text-zinc-200'} ${activeProfile === 'GROWTH' ? 'bg-emerald-500/5' : ''}`}>
                {gro.sharpeRatio >= 0 ? `+${gro.sharpeRatio.toFixed(2)}` : gro.sharpeRatio.toFixed(2)}
              </td>
              <td className="py-2 px-5 text-right text-zinc-400">{bh.sharpeRatio.toFixed(2)}</td>
            </tr>
            <tr>
              <td className="py-2 px-5 font-sans text-zinc-300">50-Day Cycles Positive / Worst 50d Cycle</td>
              <td className={`py-2 px-4 text-right text-zinc-200 ${activeProfile === 'DEFENSIVE' ? 'bg-sky-500/5' : ''}`}>
                {def.positiveCyclesCount}/{def.totalCyclesCount} ({formatPct(def.worst50dCyclePct)})
              </td>
              <td className={`py-2 px-4 text-right text-zinc-200 ${activeProfile === 'GROWTH' ? 'bg-emerald-500/5' : ''}`}>
                {gro.positiveCyclesCount}/{gro.totalCyclesCount} ({formatPct(gro.worst50dCyclePct)})
              </td>
              <td className="py-2 px-5 text-right text-zinc-500">—</td>
            </tr>
            <tr>
              <td className="py-2 px-5 font-sans text-zinc-300">Option S (No ML) 2-Yr Return / ML Value-Add</td>
              <td className={`py-2 px-4 text-right text-zinc-300 ${activeProfile === 'DEFENSIVE' ? 'bg-sky-500/5' : ''}`}>
                {formatPct(def.m1ReturnPct)} (ML {formatPct(def.netReturnPct - def.m1ReturnPct)})
              </td>
              <td className={`py-2 px-4 text-right text-zinc-300 ${activeProfile === 'GROWTH' ? 'bg-emerald-500/5' : ''}`}>
                {formatPct(gro.m1ReturnPct)} (ML {formatPct(gro.netReturnPct - gro.m1ReturnPct)})
              </td>
              <td className="py-2 px-5 text-right text-zinc-500">N/A</td>
            </tr>
            <tr>
              <td className="py-2 px-5 font-sans text-zinc-300">Exit Contract &amp; Sizing Rules</td>
              <td className={`py-2 px-4 text-right font-sans text-zinc-400 ${activeProfile === 'DEFENSIVE' ? 'bg-sky-500/5' : ''}`}>
                0.65% risk · Hard {exitBarrierMode === 'DYNAMIC_200D_SIGMA' ? '±1.6σ' : '-5/+8'} · 1st Lock
              </td>
              <td className={`py-2 px-4 text-right font-sans text-zinc-300 ${activeProfile === 'GROWTH' ? 'bg-emerald-500/5' : ''}`}>
                1.75% risk · &gt;EMA200 · 2.5×ATR Trail · Multi-Trade
              </td>
              <td className="py-2 px-5 text-right font-sans text-zinc-500">20% Equal Weight</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
};
