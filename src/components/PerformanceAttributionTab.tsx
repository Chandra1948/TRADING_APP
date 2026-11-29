import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Mail,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatPct } from '../engine/csvParser';
import { buildExecutiveBriefData } from '../engine/executiveBriefGenerator';
import {
  computeWindowAttribution,
  MethodAttributionReport,
  PerformanceStatus,
} from '../engine/performanceDiagnostics';
import { AuditWindowDays, PortfolioAuditDataset, RedeployMode, WindowId } from '../engine/types';
import { downloadAuditWordReport } from '../engine/wordReportGenerator';

interface PerformanceAttributionTabProps {
  dataset: PortfolioAuditDataset;
  activeWindowId: WindowId;
  onSelectWindow: (id: WindowId) => void;
  auditWindowDays: AuditWindowDays;
  onChangeWindowDays: (days: AuditWindowDays) => void;
  redeployMode: RedeployMode;
  onChangeRedeployMode: (mode: RedeployMode) => void;
  onOpenLedger: (symbol: string) => void;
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

function statusMeta(status: PerformanceStatus): {
  textClass: string;
  borderClass: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (status) {
    case 'EXCEEDED_PROFIT_GOAL':
      return {
        textClass: 'text-emerald-400',
        borderClass: 'border-emerald-500/40',
        Icon: TrendingUp,
      };
    case 'OUTPERFORMED_BH':
      return {
        textClass: 'text-sky-400',
        borderClass: 'border-sky-500/40',
        Icon: CheckCircle2,
      };
    case 'BELOW_BUY_HOLD':
      return {
        textClass: 'text-amber-400',
        borderClass: 'border-amber-500/40',
        Icon: AlertTriangle,
      };
    case 'NEGATIVE_RETURN':
      return {
        textClass: 'text-rose-400',
        borderClass: 'border-rose-500/40',
        Icon: TrendingDown,
      };
  }
}

const MethodDiagnosticCard: React.FC<{ report: MethodAttributionReport }> = ({ report }) => {
  const { textClass, borderClass, Icon } = statusMeta(report.status);
  return (
    <div className={`bg-[#0A0D14] border ${borderClass} rounded-lg p-5 space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-zinc-800/80">
        <div>
          <div className="text-xs font-medium text-zinc-400">{report.methodName}</div>
          <div className={`inline-flex items-center gap-1.5 text-sm font-semibold mt-0.5 ${textClass}`}>
            <Icon className="w-4 h-4 shrink-0" />
            {report.statusLabel}
          </div>
        </div>
        <div className="text-right font-mono tabular-nums text-xs">
          <div className={`text-base font-semibold ${report.netReturnPct >= 0 ? 'text-white' : 'text-rose-400'}`}>
            {formatPct(report.netReturnPct)}
          </div>
          <div className={report.vsBuyHoldPct >= 0 ? 'text-emerald-400' : 'text-amber-400'}>
            {formatPct(report.vsBuyHoldPct)} vs B&amp;H ({formatPct(report.buyHoldReturnPct)})
          </div>
        </div>
      </div>

      <p className="text-xs font-medium text-zinc-200 leading-relaxed">{report.summaryLine}</p>

      <ul className="space-y-2 text-xs text-zinc-400 leading-relaxed">
        {report.reasons.map((reason, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span className="text-sky-400 font-mono mt-0.5">•</span>
            <span>{reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const PerformanceAttributionTab: React.FC<PerformanceAttributionTabProps> = ({
  dataset,
  activeWindowId,
  auditWindowDays,
  onChangeWindowDays,
  redeployMode,
  onChangeRedeployMode,
  onOpenLedger,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'ALERT' | 'EXCEEDED'>('ALL');
  const [exportingDocx, setExportingDocx] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const brief = useMemo(() => buildExecutiveBriefData(dataset), [dataset]);

  const analysis = useMemo(
    () => computeWindowAttribution(dataset, activeWindowId),
    [dataset, activeWindowId]
  );

  const filteredEquities = useMemo(() => {
    if (filter === 'EXCEEDED') return analysis.exceededGoalEquities;
    if (filter === 'ALERT') return analysis.underperformingEquities;
    return analysis.equities;
  }, [analysis, filter]);

  const handleDownloadWord = async () => {
    setExportingDocx(true);
    try {
      await downloadAuditWordReport(dataset);
    } finally {
      setExportingDocx(false);
    }
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(brief.plainTextEmail);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = brief.plainTextEmail;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2500);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Email Brief & Latest Word (.docx) Attachment Panel */}
      <div className="bg-[#0A0D14] border border-sky-500/40 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 bg-black/70 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-400">
              <Mail className="w-3.5 h-3.5" />
              Email Body &amp; Latest Word (.docx) Attachment — Ready to Send
            </div>
            <h2 className="text-sm sm:text-base font-semibold text-white leading-snug">
              Subject: {brief.subject}
            </h2>
            <div className="text-xs font-mono text-zinc-400">
              Attachment: <span className="text-zinc-200">{brief.attachmentLabel}</span>
              {' · '}
              Pre-Flight:{' '}
              <span
                className={
                  dataset.preflight.verdict === 'GO'
                    ? 'text-emerald-400 font-semibold'
                    : dataset.preflight.verdict === 'CONDITIONAL'
                      ? 'text-amber-400 font-semibold'
                      : 'text-rose-400 font-semibold'
                }
              >
                {dataset.preflight.verdict} ({dataset.preflight.passCount}/6)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyEmail()}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-zinc-100 bg-zinc-900 border border-zinc-700 rounded-md hover:bg-zinc-800 whitespace-nowrap transition-colors"
            >
              {copiedEmail ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Email Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-zinc-300" />
                  Copy Email Body
                </>
              )}
            </button>

            <button
              type="button"
              disabled={exportingDocx}
              onClick={() => void handleDownloadWord()}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-sky-400 rounded-md hover:bg-sky-300 disabled:opacity-60 whitespace-nowrap transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              {exportingDocx ? 'Generating...' : 'Download Latest Word (.docx)'}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs text-zinc-300 leading-relaxed">
          <p className="text-zinc-200">{brief.openingParagraph}</p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {brief.sections.map((section, idx) => (
              <div
                key={idx}
                className="bg-black border border-zinc-800 rounded-md p-4 space-y-2.5"
              >
                <h3 className="text-xs font-semibold text-sky-400">{section.heading}</h3>
                {section.paragraphs?.map((para, pIdx) => (
                  <p key={pIdx} className="text-xs text-zinc-300 leading-relaxed">
                    {para}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="space-y-1.5 text-xs text-zinc-400 leading-relaxed">
                    {section.bullets.map((bullet, bIdx) => (
                      <li key={bIdx} className="flex items-start gap-2">
                        <span className="text-sky-400 font-mono mt-0.5">•</span>
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          <div className="bg-black border border-zinc-800 rounded-md px-4 py-3 text-xs text-zinc-200 leading-relaxed">
            <span className="font-semibold text-white">Bottom Line: </span>
            {brief.closingParagraph}
          </div>
        </div>
      </div>

      {/* Window Switcher + Performance Attribution Sub-Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0A0D14] border border-zinc-800 rounded-lg px-4 py-3">
        <div>
          <div className="text-xs font-medium text-zinc-400">
            Included Audit Diagnostics · {analysis.dateRange}
          </div>
          <div className="text-sm font-semibold text-zinc-100 mt-0.5">
            {analysis.windowTitle} — Explaining Negative Returns, Buy &amp; Hold Lag &amp; &gt; +8.0% Profit Goal Hits
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black">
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

          <div className="inline-flex gap-1 border border-zinc-800 rounded-md p-1 bg-black">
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
        </div>
      </div>

      {/* Portfolio-Level Explanations: Option S vs Option S+ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <MethodDiagnosticCard report={analysis.method1} />
        <MethodDiagnosticCard report={analysis.method2} />
      </div>

      {/* Per-Equity Attribution & Diagnostic Table */}
      <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Per-Equity Attribution &amp; Explanations ({analysis.windowTitle})
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Click any symbol row to inspect its day-by-day forensic trade ledger
            </p>
          </div>

          <div className="inline-flex border border-zinc-800 rounded-md p-0.5 bg-black">
            {(
              [
                ['ALL', `All (${analysis.equities.length})`],
                ['ALERT', `Negative / < B&H (${analysis.underperformingEquities.length})`],
                ['EXCEEDED', `Exceeded +8% (${analysis.exceededGoalEquities.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  filter === key
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-black text-zinc-400 font-medium">
                <th className="py-2.5 px-4">Equity</th>
                <th className="py-2.5 px-3">Outcome Status</th>
                <th className="py-2.5 px-3 text-right">B&amp;H %</th>
                <th className="py-2.5 px-3 text-right">Option S %</th>
                <th className="py-2.5 px-3 text-right">Option S+ %</th>
                <th className="py-2.5 px-3 text-right">S+ +8/-5</th>
                <th className="py-2.5 px-4">Brief Diagnostic Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filteredEquities.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-zinc-500">
                    No equities match this filter in {analysis.windowTitle}.
                  </td>
                </tr>
              ) : (
                filteredEquities.map((row) => {
                  const { textClass } = statusMeta(row.status);
                  return (
                    <tr
                      key={row.symbol}
                      onClick={() => onOpenLedger(row.symbol)}
                      className="hover:bg-zinc-900/70 cursor-pointer transition-colors align-top"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-white whitespace-nowrap">
                        {row.symbol}
                      </td>
                      <td className={`py-3 px-3 font-medium whitespace-nowrap ${textClass}`}>
                        {row.statusLabel}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.buyHoldReturnPct >= 0 ? 'text-zinc-300' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(row.buyHoldReturnPct)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                          row.m1ReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(row.m1ReturnPct)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          row.m2ReturnPct >= 0 ? 'text-sky-400' : 'text-rose-400'
                        }`}
                      >
                        {formatPct(row.m2ReturnPct)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                        <span className="text-emerald-400">{row.m2TpHits}</span> /{' '}
                        <span className="text-rose-400">{row.m2SlHits}</span>
                      </td>
                      <td className="py-3 px-4 text-zinc-300 leading-relaxed min-w-[320px]">
                        {row.explanation}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
