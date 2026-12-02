import React, { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { generateStandalonePythonScript } from '../engine/pythonScriptGenerator';
import { PortfolioAuditDataset } from '../engine/types';

interface DefinitionsScriptTabProps {
  dataset: PortfolioAuditDataset;
}

export const DefinitionsScriptTab: React.FC<DefinitionsScriptTabProps> = ({ dataset }) => {
  const [copied, setCopied] = useState(false);

  const primaryCsvName = dataset.fileNames[0] || 'your_file.csv';
  const scriptContent = useMemo(
    () => generateStandalonePythonScript(primaryCsvName),
    [primaryCsvName]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scriptContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadPy = () => {
    const blob = new Blob([scriptContent], { type: 'text/x-python;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quant_survival_kalman_portfolio.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  const definitions = [
    {
      title: '1. Fixed Exits (-5.0% Stop Loss / > +8.0% Profit Target)',
      formula: 'SL = Entry × 0.95  |  TP = Entry × 1.0801  |  No Dynamic Trailing Threshold',
      body: 'Both Method 1 (Without ML) and Method 2 (With ML) enforce strictly fixed exit barriers with zero dynamic ATR trailing stops or profit-target scaling. Positions exit immediately on any subsequent day if intraday Low breaches -5.00% or intraday High exceeds +8.00%.',
    },
    {
      title: '2. 2-State Kinematic Kalman Filter & Parkinson Noise R_t',
      formula: 'x_t = [p_t, v_t]^T   |   R_t = max(((ln(H_t / L_t))^2 / (4 ln 2)) × p_t^2, 1.0)',
      body: 'Separates latent equilibrium price p_t from daily velocity drift v_t (₹/day). High-low range variance R_t scales measurement trust during wide intraday swings so falling knives with negative velocity drift v_t < 0 are rejected.',
    },
    {
      title: '3. 200-Day EWMA (λ = 0.94) & Actuarial Survival Gating',
      formula: 'σ_t^2 = 0.94·σ_{t-1}^2 + 0.06·r_t^2   |   S(5) = exp(-5·h_t) >= 70%',
      body: 'Tracks instantaneous tail hazard h_t against the fixed -5% barrier. Whenever trailing 5-day survival probability S(5) drops below 70%, the survival gate exits open exposure and preserves 100% Cash with ₹0 drawdown risk until hazard subsides.',
    },
    {
      title: '4. Union Calendar, Eligibility Masking & Top-K Cross-Sectional Allocation',
      formula: 'drift_z = (v_t / Close) / σ_EWMA   |   K = min(25, max(5, round(0.05·N)))   |   Alloc >= 2×Close',
      body: 'Aligns on a union trading calendar without truncating history for late listings. Stocks require >= 200 causal bars and positive volume (liquidated cleanly if halted/missing). Surviving signals are ranked cross-sectionally by dimensionless drift_z (never raw ₹/day) up to Top-K with a single-equity ceiling min(35%, 2/K) and 2×Close order guard.',
    },
    {
      title: '5. Purged Walk-Forward Folds, Market Breadth Governor & Invariants',
      formula: 'ExposureCap = clamp(Breadth × 1.5, 0.15, 1.00)   |   Purge+Embargo = 10 Bars',
      body: 'Method 2 calibrates per-stock entry thresholds inside purged & embargoed folds strictly prior to each window while keeping exits locked at -5% SL and >+8% TP. Active winners carry across 10-day phases until hit or gated, and post-run checks verify |Price-Weight Corr| < 0.25, 0 zero-share starvations, and concentration compliance.',
    },
    {
      title: '6. Cash Reserve Handover & Institutional Sharpe Ratio',
      formula: 'Reserve = Allocated - (Shares × Entry)   |   Sharpe = (Ann_Ret - 6.50%) / Ann_Vol',
      body: 'Integer share sizing tracks leftover cash reserves per trade and restores 100% of proceeds + reserve back into the capital pool on exit. Sharpe annualizes window returns over 250 trading days against the 6.50% Indian 91-Day T-Bill rate.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Plain-English Mathematical Guide */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-5">
        <div className="pb-4 border-b border-zinc-800/80">
          <h2 className="text-base font-semibold text-white">
            Quantitative Methodology &amp; Plain-English Audit Guide
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Exact mathematical specification shared across the live TypeScript dashboard and downloadable Python script
          </p>
        </div>

        <div className="divide-y divide-zinc-800/80">
          {definitions.map((item) => (
            <div key={item.title} className="py-4 first:pt-4 last:pb-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-100">{item.title}</h3>
                <span className="text-xs font-mono text-sky-400">{item.formula}</span>
              </div>
              <p className="text-xs leading-relaxed text-zinc-400 mt-1.5">{item.body}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Standalone Python Script Viewer */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Standalone Python Script v3.0 — <span className="font-mono">quant_survival_kalman_portfolio.py</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Exact mirror of live dashboard (Defensive &amp; Growth Option S+, 200d ±1.6σ bounds, Live 2-Year Comparison &amp; 50d/125d Price Forecasts). Run on 1,000+ equities with{' '}
              <span className="font-mono text-zinc-200">--data-dir &lt;folder&gt;</span> and{' '}
              <span className="font-mono text-zinc-200">--export-dir ./out</span> (zero pip installs).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/quant_momentum_v4_redesign.py"
              download="quant_momentum_v4_redesign.py"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-emerald-400 rounded-md hover:bg-emerald-300 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download v4.0 Redesign (.py)
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-zinc-200 bg-black border border-zinc-800 rounded-md hover:bg-zinc-900 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy v3.0'}
            </button>
            <button
              type="button"
              onClick={handleDownloadPy}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-sky-500 rounded-md hover:bg-sky-400 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download v3.0 (.py)
            </button>
          </div>
        </div>

        <div className="bg-black text-zinc-200 p-4 overflow-x-auto max-h-[460px]">
          <pre className="text-[11.5px] leading-relaxed font-mono">{scriptContent}</pre>
        </div>
      </div>
    </div>
  );
};
