import React, { useMemo, useState } from 'react';
import { formatINR, formatPct } from '../engine/csvParser';
import { BuyHoldMetrics, MethodWindowMetrics } from '../engine/types';

interface EquityCurveChartProps {
  method1: MethodWindowMetrics;
  method2: MethodWindowMetrics;
  buyHold: BuyHoldMetrics;
  startingCapital: number;
}

export const EquityCurveChart: React.FC<EquityCurveChartProps> = ({
  method1,
  method2,
  buyHold,
  startingCapital,
}) => {
  const [chartMode, setChartMode] = useState<'equity' | 'drawdown'>('equity');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const length = Math.min(
    method1.equityCurve.length,
    method2.equityCurve.length,
    buyHold.equityCurve.length
  );

  const chartData = useMemo(() => {
    const pts = [];
    let bhPeak = startingCapital;
    for (let i = 0; i < length; i++) {
      const m1 = method1.equityCurve[i];
      const m2 = method2.equityCurve[i];
      const bh = buyHold.equityCurve[i];
      if (bh.equity > bhPeak) bhPeak = bh.equity;
      const bhDd = bhPeak > 0 ? ((bh.equity - bhPeak) / bhPeak) * 100 : 0;
      pts.push({
        day: m2.day,
        dateStr: m2.dateStr,
        m1Eq: m1.equity,
        m2Eq: m2.equity,
        bhEq: bh.equity,
        m1Dd: m1.drawdownPct,
        m2Dd: m2.drawdownPct,
        bhDd,
        m1Cash: m1.cashPct,
        m2Cash: m2.cashPct,
      });
    }
    return pts;
  }, [method1.equityCurve, method2.equityCurve, buyHold.equityCurve, length, startingCapital]);

  const width = 920;
  const height = 310;
  const padLeft = 82;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minVal, maxVal, yTicks } = useMemo(() => {
    if (chartData.length === 0) {
      return { minVal: 0, maxVal: 100, yTicks: [0, 50, 100] };
    }
    let min = Infinity;
    let max = -Infinity;
    for (const d of chartData) {
      if (chartMode === 'equity') {
        min = Math.min(min, d.m1Eq, d.m2Eq, d.bhEq, startingCapital);
        max = Math.max(max, d.m1Eq, d.m2Eq, d.bhEq, startingCapital);
      } else {
        min = Math.min(min, d.m1Dd, d.m2Dd, d.bhDd, -1);
        max = 0;
      }
    }
    if (chartMode === 'equity') {
      const span = Math.max(max - min, startingCapital * 0.02);
      const lo = min - span * 0.1;
      const hi = max + span * 0.1;
      const step = (hi - lo) / 4;
      return {
        minVal: lo,
        maxVal: hi,
        yTicks: [lo, lo + step, lo + step * 2, lo + step * 3, hi],
      };
    }
    const lo = Math.min(min * 1.15, -2);
    const step = lo / 4;
    return {
      minVal: lo,
      maxVal: 0,
      yTicks: [lo, step * 3, step * 2, step, 0],
    };
  }, [chartData, chartMode, startingCapital]);

  const xPos = (idx: number) =>
    chartData.length <= 1
      ? padLeft
      : padLeft + (idx / (chartData.length - 1)) * plotW;

  const yPos = (val: number) => {
    const range = Math.max(maxVal - minVal, 1e-6);
    return padTop + ((maxVal - val) / range) * plotH;
  };

  const buildPath = (getter: (d: (typeof chartData)[number]) => number) =>
    chartData
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(2)} ${yPos(getter(d)).toFixed(2)}`)
      .join(' ');

  const m1Path = useMemo(
    () => buildPath((d) => (chartMode === 'equity' ? d.m1Eq : d.m1Dd)),
    [chartData, chartMode, minVal, maxVal]
  );
  const m2Path = useMemo(
    () => buildPath((d) => (chartMode === 'equity' ? d.m2Eq : d.m2Dd)),
    [chartData, chartMode, minVal, maxVal]
  );
  const bhPath = useMemo(
    () => buildPath((d) => (chartMode === 'equity' ? d.bhEq : d.bhDd)),
    [chartData, chartMode, minVal, maxVal]
  );

  const activeIdx = hoverIdx !== null ? hoverIdx : chartData.length - 1;
  const activePoint = chartData[activeIdx];

  const xLabelIndices = useMemo(() => {
    if (chartData.length <= 1) return [0];
    const count = Math.min(5, chartData.length);
    const idxs: number[] = [];
    for (let i = 0; i < count; i++) {
      idxs.push(Math.round((i / (count - 1)) * (chartData.length - 1)));
    }
    return Array.from(new Set(idxs));
  }, [chartData.length]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (chartData.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const norm = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
    const idx = Math.round(norm * (chartData.length - 1));
    setHoverIdx(idx);
  };

  return (
    <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
        <div>
          <h3 className="text-sm font-semibold text-zinc-100">
            {chartMode === 'equity'
              ? 'Portfolio Equity Curve — Method 1 vs. Method 2'
              : 'Drawdown Profile (%) — Method 1 vs. Method 2'}
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Fixed -5.0% Stop Loss &amp; &gt; +8.0% Profit Target across {length} trading days
          </p>
        </div>

        <div className="flex items-center gap-5">
          <div className="hidden sm:flex items-center gap-4 text-xs text-zinc-300">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#38BDF8] inline-block" />
              Method 2 (With ML)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[#CBD5E1] inline-block" />
              Method 1 (Without ML)
            </span>
            <span className="flex items-center gap-1.5 text-zinc-400">
              <span className="w-3 h-0 border-t border-dashed border-zinc-500 inline-block" />
              Buy &amp; Hold Ref
            </span>
          </div>

          <div className="inline-flex border border-zinc-800 rounded-md p-0.5 bg-black">
            <button
              type="button"
              onClick={() => setChartMode('equity')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                chartMode === 'equity'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Equity (₹)
            </button>
            <button
              type="button"
              onClick={() => setChartMode('drawdown')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                chartMode === 'drawdown'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Drawdown (%)
            </button>
          </div>
        </div>
      </div>

      {activePoint && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 text-xs border-b border-zinc-800/80">
          <div>
            <span className="text-zinc-500">Day {activePoint.day} · </span>
            <span className="font-mono font-medium text-zinc-100 tabular-nums">
              {activePoint.dateStr}
            </span>
          </div>
          <div className="font-mono tabular-nums">
            <span className="text-zinc-500">Method 2 (ML): </span>
            <span className="font-semibold text-sky-400">
              {chartMode === 'equity'
                ? `${formatINR(activePoint.m2Eq)} (${formatPct(((activePoint.m2Eq - startingCapital) / startingCapital) * 100)})`
                : `${activePoint.m2Dd.toFixed(2)}%`}
            </span>
          </div>
          <div className="font-mono tabular-nums">
            <span className="text-zinc-500">Method 1 (Base): </span>
            <span className="font-semibold text-zinc-200">
              {chartMode === 'equity'
                ? `${formatINR(activePoint.m1Eq)} (${formatPct(((activePoint.m1Eq - startingCapital) / startingCapital) * 100)})`
                : `${activePoint.m1Dd.toFixed(2)}%`}
            </span>
          </div>
          <div className="font-mono tabular-nums">
            <span className="text-zinc-500">Buy &amp; Hold: </span>
            <span className="font-medium text-zinc-400">
              {chartMode === 'equity'
                ? `${formatINR(activePoint.bhEq)} (${formatPct(((activePoint.bhEq - startingCapital) / startingCapital) * 100)})`
                : `${activePoint.bhDd.toFixed(2)}%`}
            </span>
          </div>
        </div>
      )}

      <div className="pt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[600px] h-auto select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal Grid & Y Axis Labels */}
          {yTicks.map((tick, idx) => {
            const y = yPos(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#18181B"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-zinc-500 text-[11px] font-mono tabular-nums"
                >
                  {chartMode === 'equity' ? formatINR(tick) : `${tick.toFixed(1)}%`}
                </text>
              </g>
            );
          })}

          {/* Baseline reference at starting capital in equity mode */}
          {chartMode === 'equity' && (
            <line
              x1={padLeft}
              y1={yPos(startingCapital)}
              x2={width - padRight}
              y2={yPos(startingCapital)}
              stroke="#27272A"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {/* Passive Buy & Hold Line */}
          <path
            d={bhPath}
            fill="none"
            stroke="#71717A"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />

          {/* Method 1 Without ML Line */}
          <path
            d={m1Path}
            fill="none"
            stroke="#CBD5E1"
            strokeWidth="2"
          />

          {/* Method 2 With ML Line */}
          <path
            d={m2Path}
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2.5"
          />

          {/* Crosshair & Active Markers */}
          {activePoint && (
            <g>
              <line
                x1={xPos(activeIdx)}
                y1={padTop}
                x2={xPos(activeIdx)}
                y2={padTop + plotH}
                stroke="#3F3F46"
                strokeWidth="1"
              />
              <circle
                cx={xPos(activeIdx)}
                cy={yPos(chartMode === 'equity' ? activePoint.bhEq : activePoint.bhDd)}
                r="3.5"
                fill="#71717A"
              />
              <circle
                cx={xPos(activeIdx)}
                cy={yPos(chartMode === 'equity' ? activePoint.m1Eq : activePoint.m1Dd)}
                r="4"
                fill="#CBD5E1"
                stroke="#0A0D14"
                strokeWidth="1.5"
              />
              <circle
                cx={xPos(activeIdx)}
                cy={yPos(chartMode === 'equity' ? activePoint.m2Eq : activePoint.m2Dd)}
                r="4.5"
                fill="#38BDF8"
                stroke="#0A0D14"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* X Axis Date Labels */}
          {xLabelIndices.map((idx) => (
            <text
              key={idx}
              x={xPos(idx)}
              y={height - 10}
              textAnchor={idx === 0 ? 'start' : idx === chartData.length - 1 ? 'end' : 'middle'}
              className="fill-zinc-500 text-[11px] font-mono tabular-nums"
            >
              {chartData[idx]?.dateStr}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
};
