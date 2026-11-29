import React, { useMemo, useState } from 'react';
import { Download, LineChart } from 'lucide-react';
import { PortfolioAuditDataset, StockPricePredictionSeries } from '../engine/types';

interface PricePredictionTabProps {
  dataset: PortfolioAuditDataset;
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
}

export const PricePredictionTab: React.FC<PricePredictionTabProps> = ({
  dataset,
  selectedSymbol,
  onSelectSymbol,
}) => {
  const [cycleDays, setCycleDays] = useState<50 | 125>(50);
  const [showBand, setShowBand] = useState<boolean>(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sym = dataset.symbols.includes(selectedSymbol) ? selectedSymbol : dataset.symbols[0] || '';
  const cycleMap = cycleDays === 50 ? dataset.pricePredictions.cycle50 : dataset.pricePredictions.cycle125;
  const series: StockPricePredictionSeries | undefined = cycleMap[sym];
  const points = series?.points || [];

  const width = 940;
  const height = 310;
  const padLeft = 78;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minVal, maxVal, yTicks } = useMemo(() => {
    if (points.length === 0) {
      return { minVal: 0, maxVal: 100, yTicks: [0, 25, 50, 75, 100] };
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of points) {
      lo = Math.min(lo, p.actualClose, p.predictedClose, showBand ? p.bandLower : p.predictedClose);
      hi = Math.max(hi, p.actualClose, p.predictedClose, showBand ? p.bandUpper : p.predictedClose);
    }
    const span = Math.max(hi - lo, hi * 0.02, 0.5);
    const minV = Math.max(0, lo - span * 0.08);
    const maxV = hi + span * 0.08;
    const step = (maxV - minV) / 4;
    return {
      minVal: minV,
      maxVal: maxV,
      yTicks: [minV, minV + step, minV + step * 2, minV + step * 3, maxV],
    };
  }, [points, showBand]);

  const xPos = (i: number) =>
    points.length <= 1 ? padLeft : padLeft + (i / (points.length - 1)) * plotW;

  const yPos = (val: number) => {
    const span = Math.max(maxVal - minVal, 1e-6);
    return padTop + ((maxVal - val) / span) * plotH;
  };

  const actualPath = useMemo(
    () =>
      points
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(p.actualClose).toFixed(1)}`)
        .join(' '),
    [points, minVal, maxVal]
  );

  const predictedPath = useMemo(
    () =>
      points
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xPos(i).toFixed(1)} ${yPos(p.predictedClose).toFixed(1)}`)
        .join(' '),
    [points, minVal, maxVal]
  );

  const bandPolygon = useMemo(() => {
    if (!showBand || points.length === 0) return '';
    const upper = points.map((p, i) => `${xPos(i).toFixed(1)},${yPos(p.bandUpper).toFixed(1)}`);
    const lower = [...points]
      .reverse()
      .map((p, revIdx) => {
        const i = points.length - 1 - revIdx;
        return `${xPos(i).toFixed(1)},${yPos(p.bandLower).toFixed(1)}`;
      });
    return [...upper, ...lower].join(' ');
  }, [points, showBand, minVal, maxVal]);

  const xTickIndices = useMemo(() => {
    if (points.length === 0) return [];
    const last = points.length - 1;
    return Array.from(
      new Set([0, Math.round(last * 0.25), Math.round(last * 0.5), Math.round(last * 0.75), last])
    );
  }, [points.length]);

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  const handleExportCsv = () => {
    if (!series) return;
    const header = [
      'Day',
      'Date',
      'Symbol',
      'ActualClose_INR',
      'PredictedClose_INR',
      'Error_INR',
      'Error_Pct',
      'BandLower_1.6s',
      'BandUpper_1.6s',
      'InsideBand',
      'DirectionCorrect',
    ].join(',');
    const rows = series.points.map((p) =>
      [
        p.day,
        p.dateStr,
        series.symbol,
        p.actualClose.toFixed(2),
        p.predictedClose.toFixed(2),
        p.errorINR.toFixed(2),
        p.errorPct.toFixed(2),
        p.bandLower.toFixed(2),
        p.bandUpper.toFixed(2),
        p.insideBand ? 'YES' : 'NO',
        p.directionCorrect ? 'MATCH' : 'MISS',
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${series.symbol}_Actual_vs_Predicted_${cycleDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!series) {
    return (
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-8 text-center text-xs text-zinc-400">
        No price prediction data available for the loaded CSV dataset.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Control Toolbar */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-zinc-400">
            Strictly Causal 1-Step-Ahead Kinematic Kalman Forecast · p(t|t-1) = p(t-1) + v(t-1)
          </div>
          <div className="text-sm font-semibold text-white mt-0.5 font-mono tabular-nums">
            {series.symbol} · {cycleDays}-Day Cycle ({series.startDate} → {series.endDate}, {series.tradingDays} Trading Days)
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 50d | 125d Cycle Switcher */}
          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black" role="group" aria-label="Prediction cycle">
            <button
              type="button"
              onClick={() => {
                setCycleDays(50);
                setHoverIdx(null);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                cycleDays === 50
                  ? 'bg-sky-500 text-black font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              50-Day Cycle
            </button>
            <button
              type="button"
              onClick={() => {
                setCycleDays(125);
                setHoverIdx(null);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                cycleDays === 125
                  ? 'bg-sky-500 text-black font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
            >
              125-Day Cycle (6 Mo)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowBand((v) => !v)}
            className={`h-8 px-3 text-xs font-mono font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              showBand
                ? 'bg-sky-500/10 text-sky-400 border-sky-500/40'
                : 'bg-black text-zinc-400 border-zinc-800 hover:text-zinc-200'
            }`}
          >
            ±1.6σ Band: {showBand ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-white rounded-md hover:bg-zinc-200 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Equity Selector Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        {dataset.symbols.map((s) => {
          const active = s === sym;
          const sSeries = cycleMap[s];
          return (
            <button
              key={s}
              type="button"
              onClick={() => {
                onSelectSymbol(s);
                setHoverIdx(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? 'bg-sky-500 text-black border-sky-500'
                  : 'bg-[#0A0D14] text-zinc-300 border-zinc-800 hover:border-zinc-600 hover:text-white'
              }`}
            >
              {s}{' '}
              {sSeries && (
                <span className={active ? 'text-black/80 font-normal' : 'text-zinc-500 font-normal'}>
                  ({sSeries.mapePct.toFixed(2)}% MAPE)
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 4-Column Forecast Accuracy KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-4">
          <div className="text-xs text-zinc-400">Mean Abs. % Error (MAPE)</div>
          <div className="text-xl font-mono font-bold tabular-nums text-sky-400 mt-1">
            {series.mapePct.toFixed(2)}%
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 mt-0.5">
            MAE: ₹{series.maeINR.toFixed(2)} / share
          </div>
        </div>

        <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-4">
          <div className="text-xs text-zinc-400">RMSE &amp; Variance Fit (R²)</div>
          <div className="text-xl font-mono font-bold tabular-nums text-white mt-1">
            ₹{series.rmseINR.toFixed(2)}
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 mt-0.5">
            R² Fit: {series.rSquared.toFixed(4)}
          </div>
        </div>

        <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-4">
          <div className="text-xs text-zinc-400">±1.6σ Causal Band Coverage</div>
          <div className="text-xl font-mono font-bold tabular-nums text-emerald-400 mt-1">
            {series.bandCoveragePct.toFixed(1)}%
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 mt-0.5">
            Dir. Hit Rate: {series.directionalAccuracyPct.toFixed(1)}%
          </div>
        </div>

        <div className="bg-[#0A0D14] border border-sky-500/40 rounded-lg p-4">
          <div className="text-xs text-sky-400">Next-Day (T+1) Kalman Forecast</div>
          <div className="text-xl font-mono font-bold tabular-nums text-white mt-1">
            ₹{series.nextDayPredictedClose.toFixed(2)}
          </div>
          <div
            className={`text-xs font-mono tabular-nums mt-0.5 ${
              series.nextDayDriftPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            Last ₹{series.lastActualClose.toFixed(2)} ({series.nextDayDriftPct >= 0 ? '+' : ''}
            {series.nextDayDriftPct.toFixed(2)}%)
          </div>
        </div>
      </div>

      {/* Main Actual vs Predicted Interactive SVG Chart */}
      <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <LineChart className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-white">
              {series.symbol} — Actual Close vs. 1-Step-Ahead Predicted Price ({cycleDays}-Day Cycle)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-zinc-100">
              <span className="w-3 h-0.5 bg-white inline-block" />
              Actual Close (₹)
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-400">
              <span className="w-3 h-0.5 bg-sky-400 inline-block" />
              Predicted p(t|t-1) (₹)
            </span>
            {showBand && (
              <span className="inline-flex items-center gap-1.5 text-zinc-400">
                <span className="w-3 h-2 bg-sky-400/20 border border-sky-400/40 inline-block" />
                ±1.6σ Forecast Band
              </span>
            )}
          </div>
        </div>

        {/* Live Hover Readout Strip */}
        <div className="h-6 mb-2 text-xs font-mono tabular-nums text-zinc-400 flex flex-wrap items-center gap-4">
          {hovered ? (
            <>
              <span className="text-zinc-200 font-semibold">{hovered.dateStr} (Day {hovered.day})</span>
              <span>
                Actual: <strong className="text-white">₹{hovered.actualClose.toFixed(2)}</strong>
              </span>
              <span>
                Predicted: <strong className="text-sky-400">₹{hovered.predictedClose.toFixed(2)}</strong>
              </span>
              <span className={hovered.errorINR >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                Error: {hovered.errorINR >= 0 ? '+' : ''}₹{hovered.errorINR.toFixed(2)} ({hovered.errorPct >= 0 ? '+' : ''}
                {hovered.errorPct.toFixed(2)}%)
              </span>
              <span className="text-zinc-500">
                ±1.6σ Band: ₹{hovered.bandLower.toFixed(2)} – ₹{hovered.bandUpper.toFixed(2)}
              </span>
            </>
          ) : (
            <span>Hover over any trading day to inspect exact Actual vs. Predicted INR values and forecast error.</span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-72 select-none"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            if (points.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * width;
            const clamped = Math.max(0, Math.min(plotW, relX - padLeft));
            const idx = Math.round((clamped / Math.max(plotW, 1)) * (points.length - 1));
            setHoverIdx(idx);
          }}
        >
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
                  ₹{tick.toFixed(tick >= 100 ? 0 : 2)}
                </text>
              </g>
            );
          })}

          {showBand && bandPolygon && (
            <polygon points={bandPolygon} fill="rgba(56, 189, 248, 0.12)" stroke="none" />
          )}

          <path d={predictedPath} fill="none" stroke="#38BDF8" strokeWidth="2" />
          <path d={actualPath} fill="none" stroke="#F8FAFC" strokeWidth="2" />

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
              <circle cx={xPos(hoverIdx)} cy={yPos(hovered.predictedClose)} r="3.5" fill="#38BDF8" />
              <circle cx={xPos(hoverIdx)} cy={yPos(hovered.actualClose)} r="4" fill="#F8FAFC" />
            </g>
          )}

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
              {points[idx]?.dateStr}
            </text>
          ))}
        </svg>
      </section>

      {/* All-Equities Side-by-Side 50d vs 125d Forecast Accuracy Matrix */}
      <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              All Equities — 50-Day vs. 125-Day Cycle Forecast Accuracy Summary
            </h3>
            <p className="text-xs text-zinc-400">
              Side-by-side causal 1-step-ahead Kalman forecast accuracy across both 50d and 125d horizons. Click any row to plot.
            </p>
          </div>
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            Zero Look-Ahead · p(t|t-1)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-black text-zinc-400 font-medium">
                <th className="py-2.5 px-4">Symbol</th>
                <th className="py-2.5 px-3 text-right">50d MAPE / MAE</th>
                <th className="py-2.5 px-3 text-right">50d RMSE / R²</th>
                <th className="py-2.5 px-3 text-right">50d Band Cov.</th>
                <th className="py-2.5 px-3 text-right">125d MAPE / MAE</th>
                <th className="py-2.5 px-3 text-right">125d RMSE / R²</th>
                <th className="py-2.5 px-3 text-right">125d Band Cov.</th>
                <th className="py-2.5 px-4 text-right">Last → T+1 Forecast</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
              {dataset.symbols.map((s) => {
                const s50 = dataset.pricePredictions.cycle50[s];
                const s125 = dataset.pricePredictions.cycle125[s];
                if (!s50 || !s125) return null;
                const isSelected = s === sym;
                return (
                  <tr
                    key={s}
                    onClick={() => {
                      onSelectSymbol(s);
                      setHoverIdx(null);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-500/10' : 'hover:bg-zinc-900/70'
                    }`}
                  >
                    <td className={`py-2.5 px-4 font-semibold ${isSelected ? 'text-sky-400' : 'text-white'}`}>
                      {s}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-200">
                      <span className="text-sky-400 font-semibold">{s50.mapePct.toFixed(2)}%</span>{' '}
                      <span className="text-zinc-500">/ ₹{s50.maeINR.toFixed(2)}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-300">
                      ₹{s50.rmseINR.toFixed(2)} <span className="text-zinc-500">/ {s50.rSquared.toFixed(3)}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-400">
                      {s50.bandCoveragePct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-200">
                      <span className="text-sky-400 font-semibold">{s125.mapePct.toFixed(2)}%</span>{' '}
                      <span className="text-zinc-500">/ ₹{s125.maeINR.toFixed(2)}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-300">
                      ₹{s125.rmseINR.toFixed(2)} <span className="text-zinc-500">/ {s125.rSquared.toFixed(3)}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-400">
                      {s125.bandCoveragePct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <span className="text-zinc-300">₹{s50.lastActualClose.toFixed(2)}</span>{' '}
                      <span className="text-zinc-500">→</span>{' '}
                      <span className={s50.nextDayDriftPct >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                        ₹{s50.nextDayPredictedClose.toFixed(2)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Day-by-Day Actual vs Predicted Ledger */}
      <section className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">
            Daily Actual vs. Predicted Price Table — {series.symbol} ({cycleDays}-Day Cycle, Latest First)
          </h3>
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            {series.tradingDays} Trading Days
          </span>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-black border-b border-zinc-800 text-zinc-400 font-medium">
              <tr>
                <th className="py-2.5 px-4">Day</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3 text-right">Actual Close (₹)</th>
                <th className="py-2.5 px-3 text-right">Predicted p(t|t-1) (₹)</th>
                <th className="py-2.5 px-3 text-right">Error (₹)</th>
                <th className="py-2.5 px-3 text-right">Error (%)</th>
                <th className="py-2.5 px-3 text-right">±1.6σ Band (₹)</th>
                <th className="py-2.5 px-4 text-right">In Band / Dir.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
              {[...series.points].reverse().map((p) => (
                <tr key={p.day} className="hover:bg-zinc-900/60">
                  <td className="py-2 px-4 text-zinc-500">{p.day}</td>
                  <td className="py-2 px-3 text-zinc-200">{p.dateStr}</td>
                  <td className="py-2 px-3 text-right font-semibold text-white">
                    ₹{p.actualClose.toFixed(2)}
                  </td>
                  <td className="py-2 px-3 text-right text-sky-400">
                    ₹{p.predictedClose.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right ${
                      p.errorINR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {p.errorINR >= 0 ? '+' : ''}₹{p.errorINR.toFixed(2)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right ${
                      Math.abs(p.errorPct) <= 2.0 ? 'text-zinc-300' : 'text-amber-400'
                    }`}
                  >
                    {p.errorPct >= 0 ? '+' : ''}
                    {p.errorPct.toFixed(2)}%
                  </td>
                  <td className="py-2 px-3 text-right text-zinc-500">
                    ₹{p.bandLower.toFixed(2)} – ₹{p.bandUpper.toFixed(2)}
                  </td>
                  <td className="py-2 px-4 text-right">
                    <span className={p.insideBand ? 'text-emerald-400' : 'text-amber-400'}>
                      {p.insideBand ? 'IN' : 'OUT'}
                    </span>
                    <span className="text-zinc-600"> · </span>
                    <span className={p.directionCorrect ? 'text-sky-400' : 'text-zinc-500'}>
                      {p.directionCorrect ? 'MATCH' : 'MISS'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
