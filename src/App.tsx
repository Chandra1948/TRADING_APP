import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Database,
  FileSpreadsheet,
  FileText,
  LineChart,
  Mail,
  Menu,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { AuditComparisonTab, RetainedDatasetSummary } from './components/AuditComparisonTab';
import { DefinitionsScriptTab } from './components/DefinitionsScriptTab';
import { ForensicLedgerTab } from './components/ForensicLedgerTab';
import { PerformanceAttributionTab } from './components/PerformanceAttributionTab';
import { PerStockThresholdsTab } from './components/PerStockThresholdsTab';
import { PricePredictionTab } from './components/PricePredictionTab';
import { V4RedesignTab } from './components/V4RedesignTab';
import { formatINR, parseCsvFiles } from './engine/csvParser';
import { runPortfolioAudit } from './engine/quantEngine';
import { DEFAULT_V4_CONFIG, runV4RedesignAudit, V4Config } from './engine/v4RedesignEngine';
import {
  AuditWindowDays,
  ExitBarrierMode,
  PortfolioAuditDataset,
  RawBar,
  RedeployMode,
  StrategyProfile,
  WindowId,
} from './engine/types';
import { downloadAuditWordReport } from './engine/wordReportGenerator';

type TabId = 'v4' | 'audit' | 'thresholds' | 'ledger' | 'definitions' | 'attribution' | 'predictions';

interface StoredCsvDataset {
  id: string;
  label: string;
  subtitle: string;
  fileNames: string[];
  barsBySymbol: Record<string, RawBar[]>;
}

const DEFAULT_CSV_SETS = [
  {
    id: 'set1',
    label: 'Set 1 · BEL INFY ETC (5)',
    subtitle: 'v4.0 Momentum & v3.0 Audit',
    url: '/assets/aistudio/BEL_INFY_ETC_8ea77ccc.csv',
    fileName: 'BEL INFY ETC.csv',
  },
] as const;

const TABS: { id: TabId; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'v4', label: 'v4.0 · Momentum Redesign', shortLabel: 'v4.0 Redesign', icon: TrendingUp },
  { id: 'audit', label: 'Tab 1 · Method 1 vs. Method 2 Audit', shortLabel: 'Tab 1: M1 vs M2 Audit', icon: BarChart3 },
  { id: 'thresholds', label: 'Tab 2 · Per-Stock ML Thresholds', shortLabel: 'Tab 2: ML Thresholds', icon: SlidersHorizontal },
  { id: 'ledger', label: 'Tab 3 · Forensic Trade Ledger', shortLabel: 'Tab 3: Forensic Ledger', icon: Activity },
  { id: 'definitions', label: 'Tab 4 · Definitions & Python Script', shortLabel: 'Tab 4: Guide & Script', icon: BookOpen },
  { id: 'attribution', label: 'Tab 5 · Email Attachment', shortLabel: 'Tab 5: Email Attachment', icon: Mail },
  { id: 'predictions', label: 'Tab 6 · Actual vs. Predicted Price', shortLabel: 'Tab 6: Price Forecast', icon: LineChart },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('v4');
  const [v4Config, setV4Config] = useState<V4Config>(DEFAULT_V4_CONFIG);
  const [activeWindowId, setActiveWindowId] = useState<WindowId>('window2');
  const [auditWindowDays, setAuditWindowDays] = useState<AuditWindowDays>(50);
  const [strategyProfile, setStrategyProfile] = useState<StrategyProfile>('GROWTH');
  const [redeployMode, setRedeployMode] = useState<RedeployMode>('MULTI_TRADE');
  const [exitBarrierMode, setExitBarrierMode] = useState<ExitBarrierMode>('DYNAMIC_200D_SIGMA');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('');
  const [survivalEnabled, setSurvivalEnabled] = useState<boolean>(true);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

  const handleChangeStrategyProfile = useCallback((next: StrategyProfile) => {
    setStrategyProfile(next);
    setRedeployMode(next === 'GROWTH' ? 'MULTI_TRADE' : 'SINGLE_SHOT');
  }, []);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [exportingDocx, setExportingDocx] = useState<boolean>(false);

  const [storedDatasets, setStoredDatasets] = useState<StoredCsvDataset[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>('set1');
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDefaultDatasets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const retryDelaysMs = [0, 600, 1200, 2000, 3000, 4000];
    let lastError: unknown = null;

    for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
      if (retryDelaysMs[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      }
      try {
        const cacheBust = Date.now();
        const fetched = await Promise.all(
          DEFAULT_CSV_SETS.map(async (cfg) => {
            const resp = await fetch(`${cfg.url}?t=${cacheBust}`, { cache: 'no-store' });
            if (!resp.ok) {
              throw new Error(`Unable to fetch ${cfg.fileName} (${resp.status}).`);
            }
            const text = await resp.text();
            // Guard against cloud cold-start HTML wake-up page returned instead of CSV
            if (text.trimStart().startsWith('<')) {
              throw new Error(`Server is waking up (${cfg.fileName}); retrying...`);
            }
            const parsed = parseCsvFiles([{ name: cfg.fileName, content: text }]);
            if (parsed.symbols.length === 0) {
              throw new Error(`${cfg.fileName} contained zero valid equity OHLCV rows.`);
            }
            return {
              id: cfg.id,
              label: cfg.label,
              subtitle: cfg.subtitle,
              fileNames: [cfg.fileName],
              barsBySymbol: parsed.barsBySymbol,
            } satisfies StoredCsvDataset;
          })
        );

        setStoredDatasets(fetched);
        setActiveDatasetId('set1');
        const set1Symbols = Object.keys(fetched[0].barsBySymbol).sort();
        setSelectedSymbol(set1Symbols[0] || '');
        setActiveWindowId('window2');
        setErrorMsg(null);
        setLoading(false);
        return;
      } catch (err) {
        lastError = err;
      }
    }

    setErrorMsg(lastError instanceof Error ? lastError.message : 'Failed to load default datasets.');
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDefaultDatasets();
  }, [loadDefaultDatasets]);

  // Auto-recover cleanly whenever the laptop wakes from sleep or reconnects to the network
  useEffect(() => {
    const recoverIfStale = () => {
      if (document.visibilityState !== 'hidden' && !loading && (storedDatasets.length === 0 || errorMsg)) {
        void loadDefaultDatasets();
      }
    };
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted || storedDatasets.length === 0 || errorMsg) {
        void loadDefaultDatasets();
      }
    };
    document.addEventListener('visibilitychange', recoverIfStale);
    window.addEventListener('online', recoverIfStale);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('visibilitychange', recoverIfStale);
      window.removeEventListener('online', recoverIfStale);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [loading, storedDatasets.length, errorMsg, loadDefaultDatasets]);

  const processUploadedFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.name.toLowerCase().endsWith('.csv') || f.type.includes('csv') || f.type === 'text/plain'
    );
    if (files.length === 0) {
      setErrorMsg('Please upload one or more valid .csv OHLCV files.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const contents = await Promise.all(
        files.map(async (file) => ({
          name: file.name,
          content: await file.text(),
        }))
      );
      const parsed = parseCsvFiles(contents);
      if (parsed.symbols.length === 0) {
        throw new Error(
          'No valid OHLCV rows detected. Expected columns: Symbol, Date, Open, High, Low, Close, Volume.'
        );
      }
      const newId = `upload-${Date.now()}`;
      const baseTitle = files[0].name.replace(/\.csv$/i, '').slice(0, 26);
      setStoredDatasets((prev) => {
        const nextNum = prev.filter((p) => p.id !== 'combined').length + 1;
        const newEntry: StoredCsvDataset = {
          id: newId,
          label: `Set ${nextNum} · ${baseTitle}`,
          subtitle: 'Uploaded Session',
          fileNames: files.map((f) => f.name),
          barsBySymbol: parsed.barsBySymbol,
        };
        return [newEntry, ...prev];
      });
      setActiveDatasetId(newId);
      setSelectedSymbol(parsed.symbols[0]);
      setActiveWindowId('window2');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'CSV parsing failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  const { retainedDatasets, computeError } = useMemo(() => {
    if (storedDatasets.length === 0) {
      return { retainedDatasets: [] as RetainedDatasetSummary[], computeError: null as string | null };
    }
    const results: RetainedDatasetSummary[] = [];
    let firstErr: string | null = null;
    for (const stored of storedDatasets) {
      try {
        const computed = runPortfolioAudit(
          stored.fileNames,
          stored.barsBySymbol,
          survivalEnabled,
          auditWindowDays,
          redeployMode,
          exitBarrierMode,
          strategyProfile
        );
        results.push({
          id: stored.id,
          label: stored.label,
          subtitle: stored.subtitle,
          dataset: computed,
        });
      } catch (err) {
        if (!firstErr) {
          firstErr = err instanceof Error ? err.message : `Computation error on ${stored.label}.`;
        }
      }
    }
    return { retainedDatasets: results, computeError: firstErr };
  }, [storedDatasets, survivalEnabled, auditWindowDays, redeployMode, exitBarrierMode, strategyProfile]);

  const effectiveErrorMsg = errorMsg || computeError;

  const activeRetained = useMemo(() => {
    return retainedDatasets.find((r) => r.id === activeDatasetId) || retainedDatasets[0] || null;
  }, [retainedDatasets, activeDatasetId]);

  const activeStored = useMemo(() => {
    return storedDatasets.find((s) => s.id === activeDatasetId) || storedDatasets[0] || null;
  }, [storedDatasets, activeDatasetId]);

  const { v4Report, v4Error } = useMemo(() => {
    if (!activeStored) return { v4Report: null, v4Error: null as string | null };
    try {
      return {
        v4Report: runV4RedesignAudit(activeStored.barsBySymbol, v4Config),
        v4Error: null as string | null,
      };
    } catch (err) {
      return {
        v4Report: null,
        v4Error: err instanceof Error ? err.message : 'Unable to run v4.0 engine on this dataset.',
      };
    }
  }, [activeStored, v4Config]);

  const dataset: PortfolioAuditDataset | null = activeRetained?.dataset || null;

  useEffect(() => {
    if (dataset && (!selectedSymbol || !dataset.symbols.includes(selectedSymbol))) {
      setSelectedSymbol(dataset.symbols[0] || '');
    }
    if (dataset && !dataset.availableWindowIds.includes(activeWindowId)) {
      setActiveWindowId(dataset.availableWindowIds[0] || 'window2');
    }
  }, [dataset, selectedSymbol, activeWindowId]);

  const activeTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0];
  const activeWindowTitle = dataset?.windows[activeWindowId]?.title || 'Window 2';

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processUploadedFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      className="min-h-screen flex bg-[#000000] text-[#F8FAFC]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Drag Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-[#0A0D14] border border-sky-500 rounded-lg px-8 py-6 text-center shadow-2xl">
            <Upload className="w-7 h-7 text-sky-400 mx-auto mb-2" />
            <div className="text-sm font-semibold text-white">Drop CSV File(s) to Recompute Audit</div>
            <div className="text-xs text-zinc-400 mt-1">
              Supports multi-stock OHLCV files with Symbol, Date, Open, High, Low, Close, Volume
            </div>
          </div>
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void processUploadedFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#07090E] border-r border-zinc-800 flex flex-col justify-between transition-transform lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="h-14 px-5 border-b border-zinc-800 flex items-center justify-between">
            <div>
              <div className="text-sm font-bold tracking-tight text-white">
                QuantSurvival Audit
              </div>
              <div className="text-[11px] text-zinc-400">Option S vs. Option S+</div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1 text-zinc-400 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Strictly 4 Top-Level Navigation Tabs */}
          <nav className="p-3 space-y-1" aria-label="Primary Tabs">
            <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Research Workspace
            </div>
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md text-left transition-colors ${
                    isActive
                      ? 'bg-sky-500 text-black font-semibold'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Retained Audit Datasets Switcher */}
          {retainedDatasets.length > 0 && (
            <div className="mx-3 mt-2 pt-3 border-t border-zinc-800 space-y-1">
              <div className="px-2.5 pb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <Database className="w-3 h-3" />
                  Retained Audit Sets
                </span>
                <span className="font-mono text-zinc-400 tabular-nums">{retainedDatasets.length}</span>
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {retainedDatasets.map((entry) => {
                  const isActive = entry.id === activeDatasetId;
                  const verdict = entry.dataset.preflight.verdict;
                  const vColor =
                    verdict === 'GO'
                      ? isActive
                        ? 'text-emerald-300'
                        : 'text-emerald-400'
                      : verdict === 'CONDITIONAL'
                        ? 'text-amber-400'
                        : 'text-rose-400';
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        setActiveDatasetId(entry.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-md text-left transition-colors border ${
                        isActive
                          ? 'bg-sky-500/15 border-sky-500/40 text-white'
                          : 'bg-transparent border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-medium truncate">{entry.label}</span>
                        <span className={`text-[10px] font-mono font-semibold shrink-0 ${vColor}`}>
                          {verdict === 'NO_GO' ? 'NO-GO' : verdict}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500 tabular-nums truncate">
                        {entry.dataset.symbolCount} eq · {entry.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Exit & Risk Contract */}
          <div className="mx-3 mt-3 pt-3 border-t border-zinc-800 px-2.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {strategyProfile === 'GROWTH' ? 'Growth Risk Contract' : 'Defensive Contract'}
              </span>
              <span
                className={`text-[10px] font-mono font-semibold ${
                  strategyProfile === 'GROWTH' ? 'text-emerald-400' : 'text-sky-400'
                }`}
              >
                {strategyProfile}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Stop Loss</span>
              <span className="font-mono font-semibold text-rose-400 tabular-nums">
                {exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                  ? strategyProfile === 'GROWTH'
                    ? 'Neg Avg - 1.8σ'
                    : 'Neg Avg - 1.6σ'
                  : strategyProfile === 'GROWTH'
                    ? '-6.00% Fixed'
                    : '-5.00% Fixed'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Profit Exit</span>
              <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                {strategyProfile === 'GROWTH'
                  ? '2.5×ATR Trailing'
                  : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                    ? 'Pos Avg + 1.6σ'
                    : '> +8.00% Fixed'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Breakeven / Trail</span>
              <span className="font-mono font-medium text-emerald-400 tabular-nums">
                {strategyProfile === 'GROWTH'
                  ? '+4.5% → Trail'
                  : exitBarrierMode === 'DYNAMIC_200D_SIGMA'
                    ? '0.55×TP → +0.25%'
                    : '+3.5% → +0.25%'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Sizing / Trend</span>
              <span className="font-mono font-medium text-zinc-200 tabular-nums">
                {strategyProfile === 'GROWTH' ? '1.75% · >EMA200' : '0.65% · >EMA50'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Redeploy Rule</span>
              <span className="font-mono font-medium text-sky-400 tabular-nums">
                {redeployMode === 'SINGLE_SHOT' ? '1st Exit Lock' : 'Multi-Trade'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Meta-ML Engine</span>
              <span className="font-mono font-medium text-zinc-200">Payoff-Ridge</span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-zinc-400">Survival Gate S(5)</span>
              <button
                type="button"
                onClick={() => setSurvivalEnabled((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-mono font-semibold tabular-nums transition-colors ${
                  survivalEnabled
                    ? 'bg-sky-500/10 text-sky-400 border-sky-500/40 hover:bg-sky-500/20'
                    : 'bg-black text-zinc-400 border-zinc-800 hover:text-zinc-200'
                }`}
              >
                <Shield className="w-3 h-3" />
                {survivalEnabled ? 'ON (>=70%)' : 'OFF'}
              </button>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">T-Bill Cash Sweep</span>
              <span className="font-mono text-zinc-300 tabular-nums">6.50% p.a. (Rf)</span>
            </div>
          </div>
        </div>

        {/* Live Universe Footer */}
        <div className="p-4 border-t border-zinc-800 bg-black text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
            <FileSpreadsheet className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span className="truncate" title={dataset?.fileNames.join(', ') || 'Audit Dataset'}>
              {dataset ? dataset.fileNames.join(', ') : 'Loading CSV...'}
            </span>
          </div>
          {dataset && (
            <>
              <div className="flex justify-between text-zinc-400 font-mono tabular-nums">
                <span>Equities (N)</span>
                <span className="text-zinc-100 font-medium">{dataset.symbolCount}</span>
              </div>
              <div className="flex justify-between text-zinc-400 font-mono tabular-nums">
                <span>Capital Pool</span>
                <span className="text-zinc-100 font-medium">
                  {formatINR(dataset.initialCapitalPool)}
                </span>
              </div>
              <div className="text-[11px] text-zinc-500 font-mono tabular-nums pt-0.5">
                {dataset.dateRange.start} → {dataset.dateRange.end}
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 bg-black">
        {/* Top Bar Contract: Breadcrumb on Left, 2 Action Controls on Right */}
        <header className="h-14 bg-[#07090E] border-b border-zinc-800 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-zinc-300 hover:text-white border border-zinc-800 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs sm:text-sm text-zinc-400 truncate">
              <span className="hidden sm:inline">QuantSurvival Audit / </span>
              <span className="font-semibold text-white">{activeTabMeta.label}</span>
              {activeRetained && (
                <span className="hidden md:inline text-sky-400 font-medium">
                  {' '}
                  / {activeRetained.label}
                </span>
              )}
              {dataset && (
                <span className="hidden xl:inline text-zinc-500"> / {activeWindowTitle}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {dataset && (
              <button
                type="button"
                disabled={exportingDocx}
                onClick={async () => {
                  setExportingDocx(true);
                  try {
                    await downloadAuditWordReport(dataset);
                  } finally {
                    setExportingDocx(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-sky-400 rounded-md hover:bg-sky-300 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                {exportingDocx ? 'Generating...' : 'Download Word (.docx)'}
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadDefaultDatasets()}
              disabled={loading}
              title="Reload data & refresh screen"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-zinc-200 bg-black border border-zinc-800 rounded-md hover:bg-zinc-900 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-black bg-white rounded-md hover:bg-zinc-200 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload CSV
            </button>
          </div>
        </header>

        {/* Visible Horizontal 4-Tab Bar on Compact Viewports (< lg where sidebar collapses) */}
        <div className="lg:hidden bg-[#07090E] border-b border-zinc-800 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="inline-flex items-center gap-1">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'bg-sky-500 text-black font-semibold'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                  }`}
                >
                  {tab.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSurvivalEnabled((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-medium rounded border whitespace-nowrap shrink-0 ${
              survivalEnabled
                ? 'bg-sky-500/10 text-sky-400 border-sky-500/40'
                : 'bg-black text-zinc-400 border-zinc-800'
            }`}
          >
            <Shield className="w-3 h-3" />
            {survivalEnabled ? 'Survival: ON' : 'Survival: OFF'}
          </button>
        </div>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-14 bg-[#0A0D14] border border-zinc-800 rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="h-52 bg-[#0A0D14] border border-zinc-800 rounded-lg animate-pulse" />
                <div className="h-52 bg-[#0A0D14] border border-zinc-800 rounded-lg animate-pulse" />
                <div className="h-52 bg-[#0A0D14] border border-zinc-800 rounded-lg animate-pulse" />
              </div>
              <div className="h-80 bg-[#0A0D14] border border-zinc-800 rounded-lg animate-pulse" />
            </div>
          ) : effectiveErrorMsg ? (
            <div className="bg-[#0A0D14] border border-rose-500/40 rounded-lg p-8 text-center max-w-lg mx-auto my-12">
              <h2 className="text-base font-semibold text-white">Unable to Process CSV Dataset</h2>
              <p className="text-xs text-rose-400 mt-2">{effectiveErrorMsg}</p>
              <div className="flex items-center justify-center gap-3 mt-5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-3.5 text-xs font-semibold text-black bg-white rounded-md hover:bg-zinc-200"
                >
                  Upload Another CSV
                </button>
                <button
                  type="button"
                  onClick={() => void loadDefaultDatasets()}
                  className="h-8 px-3.5 text-xs font-medium text-zinc-200 bg-black border border-zinc-800 rounded-md hover:bg-zinc-900"
                >
                  Reload Attached Datasets
                </button>
              </div>
            </div>
          ) : !dataset ? (
            <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-10 text-center max-w-lg mx-auto my-12">
              <h2 className="text-base font-semibold text-white">No Equity Data Loaded</h2>
              <p className="text-xs text-zinc-400 mt-2">
                Upload one or more equity OHLCV CSV files to compute Option S (Without ML) vs. Option S+ (With ML) live.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 h-8 px-4 text-xs font-semibold text-black bg-white rounded-md hover:bg-zinc-200"
              >
                Upload CSV File(s)
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'v4' &&
                (v4Report ? (
                  <V4RedesignTab
                    report={v4Report}
                    config={v4Config}
                    onChangeConfig={setV4Config}
                    datasetLabel={activeRetained?.label || dataset.fileNames.join(', ')}
                  />
                ) : (
                  <div className="bg-[#0A0D14] border border-zinc-800 rounded-lg p-8 text-center max-w-lg mx-auto my-8">
                    <h2 className="text-sm font-semibold text-white">v4.0 Momentum Requires &gt;= 265 Clean Trading Days</h2>
                    <p className="text-xs text-zinc-400 mt-2">{v4Error || 'Upload an equity CSV with at least 13 months of OHLCV history.'}</p>
                  </div>
                ))}

              {activeTab === 'audit' && (
                <AuditComparisonTab
                  dataset={dataset}
                  activeDatasetId={activeRetained?.id || activeDatasetId}
                  retainedDatasets={retainedDatasets}
                  onSelectDataset={setActiveDatasetId}
                  activeWindowId={activeWindowId}
                  onSelectWindow={setActiveWindowId}
                  auditWindowDays={auditWindowDays}
                  onChangeWindowDays={setAuditWindowDays}
                  redeployMode={redeployMode}
                  onChangeRedeployMode={setRedeployMode}
                  exitBarrierMode={exitBarrierMode}
                  onChangeExitBarrierMode={setExitBarrierMode}
                  strategyProfile={strategyProfile}
                  onChangeStrategyProfile={handleChangeStrategyProfile}
                  onEnableSurvival={() => setSurvivalEnabled(true)}
                  onInspectStock={(sym) => {
                    setSelectedSymbol(sym);
                    setActiveTab('thresholds');
                  }}
                />
              )}

              {activeTab === 'thresholds' && (
                <PerStockThresholdsTab
                  dataset={dataset}
                  activeWindowId={activeWindowId}
                  selectedSymbol={selectedSymbol}
                  onSelectSymbol={setSelectedSymbol}
                  onOpenLedger={(sym) => {
                    setSelectedSymbol(sym);
                    setActiveTab('ledger');
                  }}
                />
              )}

              {activeTab === 'ledger' && (
                <ForensicLedgerTab
                  dataset={dataset}
                  activeWindowId={activeWindowId}
                  selectedSymbol={selectedSymbol}
                  onSelectSymbol={setSelectedSymbol}
                />
              )}

              {activeTab === 'definitions' && <DefinitionsScriptTab dataset={dataset} />}

              {activeTab === 'attribution' && (
                <PerformanceAttributionTab
                  dataset={dataset}
                  activeWindowId={activeWindowId}
                  onSelectWindow={setActiveWindowId}
                  auditWindowDays={auditWindowDays}
                  onChangeWindowDays={setAuditWindowDays}
                  redeployMode={redeployMode}
                  onChangeRedeployMode={setRedeployMode}
                  onOpenLedger={(sym) => {
                    setSelectedSymbol(sym);
                    setActiveTab('ledger');
                  }}
                />
              )}

              {activeTab === 'predictions' && (
                <PricePredictionTab
                  dataset={dataset}
                  selectedSymbol={selectedSymbol}
                  onSelectSymbol={setSelectedSymbol}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
