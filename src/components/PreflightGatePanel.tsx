import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { formatPct } from '../engine/csvParser';
import { GateStatus, PreflightAuditReport, PreflightVerdict } from '../engine/types';

interface PreflightGatePanelProps {
  preflight: PreflightAuditReport;
  onQuickAction: (action: 'SWITCH_SINGLE_SHOT' | 'ENABLE_SURVIVAL') => void;
}

function verdictStyle(verdict: PreflightVerdict): {
  border: string;
  accentText: string;
  headerBg: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (verdict) {
    case 'GO':
      return {
        border: 'border-emerald-500/40',
        accentText: 'text-emerald-400',
        headerBg: 'bg-emerald-950/20',
        Icon: ShieldCheck,
      };
    case 'CONDITIONAL':
      return {
        border: 'border-amber-500/40',
        accentText: 'text-amber-400',
        headerBg: 'bg-amber-950/20',
        Icon: AlertTriangle,
      };
    case 'NO_GO':
      return {
        border: 'border-rose-500/50',
        accentText: 'text-rose-400',
        headerBg: 'bg-rose-950/25',
        Icon: ShieldAlert,
      };
  }
}

function gateMeta(status: GateStatus): {
  label: string;
  textClass: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (status) {
    case 'PASS':
      return { label: 'PASS', textClass: 'text-emerald-400', Icon: CheckCircle2 };
    case 'WARN':
      return { label: 'WARN', textClass: 'text-amber-400', Icon: AlertTriangle };
    case 'FAIL':
      return { label: 'FAIL', textClass: 'text-rose-400', Icon: XCircle };
  }
}

export const PreflightGatePanel: React.FC<PreflightGatePanelProps> = ({
  preflight,
  onQuickAction,
}) => {
  // Automatically expand details when any WARN or FAIL is present; collapsible on clean GO
  const [expanded, setExpanded] = useState<boolean>(preflight.verdict !== 'GO');

  const { border, accentText, headerBg, Icon: VerdictIcon } = verdictStyle(preflight.verdict);
  const wf = preflight.walkForward;

  return (
    <section
      aria-label="Automated Quantitative Pre-Flight Audit"
      className={`bg-[#0A0D14] border ${border} rounded-lg overflow-hidden`}
    >
      {/* Top Executive Verdict Bar */}
      <div className={`px-5 py-4 ${headerBg} border-b border-zinc-800/80`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-4xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
              <span>Automated Pre-Flight Audit</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-zinc-300">
                {preflight.passCount} Pass / {preflight.warnCount} Warn / {preflight.failCount} Fail
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Recommended:{' '}
                <strong className="font-semibold text-zinc-100">
                  {preflight.recommendedModel}
                </strong>
              </span>
            </div>

            <div className={`flex items-center gap-2 text-sm sm:text-base font-semibold ${accentText}`}>
              <VerdictIcon className="w-4 h-4 shrink-0" />
              <span>{preflight.verdictTitle}</span>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed pt-0.5">
              {preflight.verdictSummary}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-zinc-200 bg-black border border-zinc-800 rounded-md hover:bg-zinc-900 whitespace-nowrap shrink-0 transition-colors"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                Hide 6-Gate Audit
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                Inspect 6 Gates &amp; {wf.cyclesEvaluated}-Cycle Proof
              </>
            )}
          </button>
        </div>

        {/* Always-Visible Compact Multi-Cycle Summary Strip */}
        <div className="mt-3 pt-3 border-t border-zinc-800/70 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-zinc-400">
              {wf.cyclesEvaluated}-Cycle Positive Rate ({wf.cycleDays}d OOS)
            </div>
            <div className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
              <span className={wf.m2PositiveCycles / Math.max(wf.cyclesEvaluated, 1) >= 0.7 ? 'text-emerald-400' : 'text-amber-400'}>
                {wf.m2PositiveCycles}/{wf.cyclesEvaluated}
              </span>{' '}
              <span className="text-xs font-normal text-zinc-400">
                (S: {wf.m1PositiveCycles}/{wf.cyclesEvaluated} · B&amp;H: {wf.bhPositiveCycles}/{wf.cyclesEvaluated})
              </span>
            </div>
          </div>

          <div>
            <div className="text-zinc-400">{wf.cyclesEvaluated}-Cycle Compounded OOS</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-sky-400 mt-0.5">
              {formatPct(wf.m2CumulativePct)}{' '}
              <span className="text-xs font-normal text-zinc-400">
                vs S {formatPct(wf.m1CumulativePct)}
              </span>
            </div>
          </div>

          <div>
            <div className="text-zinc-400">Worst Single {wf.cycleDays}d Cycle</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-zinc-100 mt-0.5">
              <span className={wf.m2WorstCyclePct >= -3.0 ? 'text-emerald-400' : 'text-rose-400'}>
                {formatPct(wf.m2WorstCyclePct)}
              </span>{' '}
              <span className="text-xs font-normal text-zinc-400">
                (S: {formatPct(wf.m1WorstCyclePct)})
              </span>
            </div>
          </div>

          <div>
            <div className="text-zinc-400">Option S+ vs S Win Cycles</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-zinc-100 mt-0.5">
              {wf.m2BeatOrMatchCount}/{wf.cyclesEvaluated} Cycles{' '}
              <span className="text-xs font-normal text-zinc-400">
                ({wf.totalMlBlocked} ML blocks)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable 6-Gate Diagnostic Matrix & Cycle-by-Cycle Strip */}
      {expanded && (
        <div className="divide-y divide-zinc-800/80">
          {/* 6 Automated Gates Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-black text-zinc-400 font-medium">
                  <th className="py-2.5 px-4 w-20">Gate</th>
                  <th className="py-2.5 px-3">Automated Check</th>
                  <th className="py-2.5 px-3 text-right">Measured Value</th>
                  <th className="py-2.5 px-3">Target Rule</th>
                  <th className="py-2.5 px-4">Diagnostic Finding &amp; Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {preflight.gates.map((gate) => {
                  const { label, textClass, Icon } = gateMeta(gate.status);
                  return (
                    <tr key={gate.id} className="align-top hover:bg-zinc-900/50 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 font-mono font-semibold ${textClass}`}>
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          {label}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-zinc-100 whitespace-nowrap">
                        {gate.name}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                        {gate.metricValue}
                      </td>
                      <td className="py-3 px-3 font-mono text-zinc-400 whitespace-nowrap">
                        {gate.thresholdRule}
                      </td>
                      <td className="py-3 px-4 text-zinc-300 leading-relaxed min-w-[300px]">
                        <div>{gate.finding}</div>
                        <div className="text-zinc-400 mt-1 flex flex-wrap items-center gap-2">
                          <span>Action: {gate.recommendation}</span>
                          {gate.quickAction && (
                            <button
                              type="button"
                              onClick={() => onQuickAction(gate.quickAction!)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-black bg-sky-400 rounded hover:bg-sky-300 whitespace-nowrap transition-colors"
                            >
                              <Wrench className="w-3 h-3" />
                              {gate.quickAction === 'SWITCH_SINGLE_SHOT'
                                ? 'Apply 1st Exit Lock'
                                : 'Enable Survival Gate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Cycle-by-Cycle Out-of-Sample Walk-Forward Proof */}
          {wf.cycles.length > 1 && (
            <div className="px-5 py-4 bg-black/60">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h4 className="text-xs font-semibold text-zinc-100">
                    Strictly Out-of-Sample {wf.cyclesEvaluated}-Cycle Walk-Forward Ledger ({wf.cycleDays} Trading Days / Cycle)
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Every cycle retrains the Hierarchical Payoff-Ridge ML strictly prior to cycle start with a 25-bar purge &amp; embargo gap
                  </p>
                </div>
                <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  S+ Cum {formatPct(wf.m2CumulativePct)} · S Cum {formatPct(wf.m1CumulativePct)} · B&amp;H Cum {formatPct(wf.bhCumulativePct)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400 font-medium">
                      <th className="py-2 pr-3">Cycle</th>
                      <th className="py-2 px-3">Date Range</th>
                      <th className="py-2 px-3 text-right">Option S</th>
                      <th className="py-2 px-3 text-right">Option S+ (ML)</th>
                      <th className="py-2 px-3 text-right">ML Alpha</th>
                      <th className="py-2 px-3 text-right">Buy &amp; Hold</th>
                      <th className="py-2 pl-3 text-right">ML Blocked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/50 font-mono tabular-nums">
                    {wf.cycles.map((c) => {
                      const delta = c.m2ReturnPct - c.m1ReturnPct;
                      const isLatest = c.cycleIndex === wf.cycles.length;
                      return (
                        <tr
                          key={c.cycleIndex}
                          className={isLatest ? 'bg-sky-500/5' : 'hover:bg-zinc-900/40'}
                        >
                          <td className="py-2 pr-3 text-zinc-200 font-semibold whitespace-nowrap">
                            C{c.cycleIndex}
                            {isLatest ? ' (Active)' : ''}
                          </td>
                          <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">
                            {c.startDate} → {c.endDate}
                          </td>
                          <td
                            className={`py-2 px-3 text-right ${
                              c.m1ReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(c.m1ReturnPct)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-semibold ${
                              c.m2ReturnPct >= 0 ? 'text-sky-400' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(c.m2ReturnPct)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right ${
                              delta >= 0 ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {formatPct(delta)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right ${
                              c.bhReturnPct >= 0 ? 'text-zinc-300' : 'text-rose-400'
                            }`}
                          >
                            {formatPct(c.bhReturnPct)}
                          </td>
                          <td className="py-2 pl-3 text-right text-zinc-400">{c.m2Blocked}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
