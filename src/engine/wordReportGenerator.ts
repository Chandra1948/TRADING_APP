import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { formatINR, formatPct } from './csvParser';
import {
  buildExecutiveBriefData,
  EXECUTIVE_EMAIL_SUBJECT,
} from './executiveBriefGenerator';
import { computeWindowAttribution, PerformanceStatus } from './performanceDiagnostics';
import { TRADING_DAYS_PER_YEAR } from './quantEngine';
import { PortfolioAuditDataset } from './types';

const BORDER_COLOR = 'CBD5E1';
const HEADER_FILL = '0F172A';
const SUBHEADER_FILL = '1E293B';
const ZEBRA_FILL = 'F8FAFC';
const ACCENT_BLUE = '0369A1';
const GREEN_HEX = '059669';
const AMBER_HEX = 'B45309';
const RED_HEX = 'DC2626';
const SLATE_TEXT = '334155';
const MUTED_TEXT = '64748B';

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
  left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
  right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
};

const CELL_MARGINS = {
  top: 85,
  bottom: 85,
  left: 115,
  right: 115,
};

function statusHex(status: PerformanceStatus): string {
  switch (status) {
    case 'EXCEEDED_PROFIT_GOAL':
      return GREEN_HEX;
    case 'OUTPERFORMED_BH':
      return ACCENT_BLUE;
    case 'BELOW_BUY_HOLD':
      return AMBER_HEX;
    case 'NEGATIVE_RETURN':
      return RED_HEX;
  }
}

function makeCell(
  text: string,
  options?: {
    bold?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    color?: string;
    fill?: string;
    size?: number;
    widthPct?: number;
    columnSpan?: number;
  }
): TableCell {
  return new TableCell({
    columnSpan: options?.columnSpan,
    width: options?.widthPct
      ? { size: options.widthPct, type: WidthType.PERCENTAGE }
      : undefined,
    shading: options?.fill
      ? { type: ShadingType.CLEAR, color: 'auto', fill: options.fill }
      : undefined,
    borders: CELL_BORDERS,
    margins: CELL_MARGINS,
    children: [
      new Paragraph({
        alignment: options?.align ?? AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            bold: options?.bold ?? false,
            color: options?.color ?? '0F172A',
            size: options?.size ?? 18,
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

function sectionHeading(title: string, subtitle?: string): Paragraph[] {
  const paras: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 280, after: subtitle ? 40 : 120 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: '0284C7', space: 4 },
      },
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 24,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
  ];
  if (subtitle) {
    paras.push(
      new Paragraph({
        spacing: { before: 40, after: 120 },
        children: [
          new TextRun({
            text: subtitle,
            italics: true,
            size: 18,
            color: MUTED_TEXT,
            font: 'Calibri',
          }),
        ],
      })
    );
  }
  return paras;
}

export function buildAuditWordDocument(dataset: PortfolioAuditDataset): Document {
  const w2 = dataset.windows.window2;
  const m1 = w2.method1;
  const m2 = w2.method2;
  const bh = w2.buyHold;
  const reportDate = new Date().toISOString().slice(0, 10);

  const w2Attr = computeWindowAttribution(dataset, 'window2');
  const briefData = buildExecutiveBriefData(dataset);
  const pf = dataset.preflight;
  const wf = pf.walkForward;

  const preflightColor =
    pf.verdict === 'GO' ? GREEN_HEX : pf.verdict === 'CONDITIONAL' ? AMBER_HEX : RED_HEX;

  const preflightTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Gate', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, widthPct: 10, size: 16, align: AlignmentType.CENTER }),
          makeCell('Automated Pre-Flight Check', { bold: true, color: 'FFFFFF', fill: SUBHEADER_FILL, widthPct: 24, size: 16 }),
          makeCell('Measured Value', { bold: true, color: 'FFFFFF', fill: SUBHEADER_FILL, widthPct: 22, size: 16, align: AlignmentType.RIGHT }),
          makeCell('Diagnostic Finding & Recommendation', { bold: true, color: 'FFFFFF', fill: ACCENT_BLUE, widthPct: 44, size: 16 }),
        ],
      }),
      ...pf.gates.map((g, idx) => {
        const fill = idx % 2 === 1 ? ZEBRA_FILL : undefined;
        const gCol = g.status === 'PASS' ? GREEN_HEX : g.status === 'WARN' ? AMBER_HEX : RED_HEX;
        return new TableRow({
          children: [
            makeCell(g.status, { bold: true, color: gCol, fill, align: AlignmentType.CENTER, size: 16 }),
            makeCell(g.name, { bold: true, fill, size: 16 }),
            makeCell(g.metricValue, { align: AlignmentType.RIGHT, fill, size: 16 }),
            makeCell(`${g.finding} Action: ${g.recommendation}`, { color: SLATE_TEXT, fill, size: 16 }),
          ],
        });
      }),
    ],
  });

  const briefParagraphs: Paragraph[] = [
    new Paragraph({
      spacing: { before: 80, after: 100 },
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E0F2FE' },
      border: {
        top: { style: BorderStyle.SINGLE, size: 4, color: '0284C7' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: '0284C7' },
        left: { style: BorderStyle.SINGLE, size: 16, color: '0284C7' },
        right: { style: BorderStyle.SINGLE, size: 4, color: '0284C7' },
      },
      children: [
        new TextRun({
          text: `  Subject: ${briefData.subject}`,
          bold: true,
          size: 19,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 60, after: 100 },
      children: [
        new TextRun({
          text: briefData.openingParagraph,
          size: 18,
          color: SLATE_TEXT,
          font: 'Calibri',
        }),
      ],
    }),
  ];

  for (const sec of briefData.sections) {
    briefParagraphs.push(
      new Paragraph({
        spacing: { before: 120, after: 50 },
        children: [
          new TextRun({
            text: sec.heading,
            bold: true,
            size: 19,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      })
    );
    if (sec.paragraphs) {
      for (const p of sec.paragraphs) {
        briefParagraphs.push(
          new Paragraph({
            spacing: { before: 20, after: 70 },
            children: [
              new TextRun({
                text: p,
                size: 17,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
            ],
          })
        );
      }
    }
    if (sec.bullets) {
      for (const b of sec.bullets) {
        briefParagraphs.push(
          new Paragraph({
            spacing: { before: 20, after: 45 },
            indent: { left: 260 },
            children: [
              new TextRun({
                text: `• ${b}`,
                size: 17,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
            ],
          })
        );
      }
    }
  }

  briefParagraphs.push(
    new Paragraph({
      spacing: { before: 100, after: 120 },
      children: [
        new TextRun({
          text: 'Bottom Line: ',
          bold: true,
          size: 18,
          color: '0F172A',
          font: 'Calibri',
        }),
        new TextRun({
          text: briefData.closingParagraph,
          size: 18,
          color: SLATE_TEXT,
          font: 'Calibri',
        }),
      ],
    })
  );

  // 1. Portfolio Equities Overview Table
  const equityRows = dataset.symbols.map((sym, idx) => {
    const fill = idx % 2 === 1 ? ZEBRA_FILL : undefined;
    const bars = dataset.totalBarsPerSymbol[sym] || 0;
    const prof = w2.thresholds[sym];
    return new TableRow({
      children: [
        makeCell(String(idx + 1), { align: AlignmentType.CENTER, fill, color: MUTED_TEXT }),
        makeCell(sym, { bold: true, fill }),
        makeCell(prof ? prof.method2.betaClass : 'Balanced', { fill, color: SLATE_TEXT }),
        makeCell(String(bars), { align: AlignmentType.RIGHT, fill }),
        makeCell(formatINR(dataset.capitalPerSymbol), { align: AlignmentType.RIGHT, fill }),
      ],
    });
  });

  const equitiesTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('#', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, align: AlignmentType.CENTER, widthPct: 8 }),
          makeCell('Equity Symbol', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, widthPct: 28 }),
          makeCell('Volatility Class', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, widthPct: 22 }),
          makeCell('History Bars', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, align: AlignmentType.RIGHT, widthPct: 18 }),
          makeCell('Unit Allocation', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, align: AlignmentType.RIGHT, widthPct: 24 }),
        ],
      }),
      ...equityRows,
      new TableRow({
        children: [
          makeCell('Total Portfolio Pool', {
            bold: true,
            fill: 'E2E8F0',
            columnSpan: 4,
          }),
          makeCell(formatINR(dataset.initialCapitalPool), {
            bold: true,
            fill: 'E2E8F0',
            align: AlignmentType.RIGHT,
          }),
        ],
      }),
    ],
  });

  // 2. Window 2 Executive Comparison Table
  const kpiMetricRows: [string, string, string, string, string?, string?][] = [
    [
      'Beginning Capital',
      formatINR(m1.startingCapital),
      formatINR(m2.startingCapital),
      formatINR(bh.startingCapital),
    ],
    [
      'Ending Capital',
      formatINR(m1.endingCapital),
      formatINR(m2.endingCapital),
      formatINR(bh.endingCapital),
      m1.netReturnPct >= 0 ? GREEN_HEX : RED_HEX,
      m2.netReturnPct >= 0 ? ACCENT_BLUE : RED_HEX,
    ],
    [
      'Net Return (%)',
      formatPct(m1.netReturnPct),
      formatPct(m2.netReturnPct),
      formatPct(bh.netReturnPct),
      m1.netReturnPct >= 0 ? GREEN_HEX : RED_HEX,
      m2.netReturnPct >= 0 ? ACCENT_BLUE : RED_HEX,
    ],
    [
      'Annualized Return (% p.a., 250d)',
      formatPct(m1.annualizedReturnPct),
      formatPct(m2.annualizedReturnPct),
      formatPct(bh.annualizedReturnPct),
      m1.annualizedReturnPct >= 0 ? GREEN_HEX : RED_HEX,
      m2.annualizedReturnPct >= 0 ? ACCENT_BLUE : RED_HEX,
    ],
    [
      'Annualized Volatility (% p.a.)',
      `${m1.annualizedVolPct.toFixed(2)}%`,
      `${m2.annualizedVolPct.toFixed(2)}%`,
      `${bh.annualizedVolPct.toFixed(2)}%`,
    ],
    [
      'Sharpe Ratio (Rf = 6.50% p.a.)',
      m1.sharpeRatio.toFixed(2),
      m2.sharpeRatio.toFixed(2),
      bh.sharpeRatio.toFixed(2),
      m1.sharpeRatio >= 0 ? GREEN_HEX : RED_HEX,
      m2.sharpeRatio >= 0 ? ACCENT_BLUE : RED_HEX,
    ],
    [
      'Max Drawdown (%)',
      `${m1.maxDrawdownPct.toFixed(2)}%`,
      `${m2.maxDrawdownPct.toFixed(2)}%`,
      `${bh.maxDrawdownPct.toFixed(2)}%`,
      RED_HEX,
      RED_HEX,
    ],
    [
      'Win Rate (%) & Trades',
      `${m1.winRatePct.toFixed(1)}% (${m1.winningTrades}/${m1.totalTrades})`,
      `${m2.winRatePct.toFixed(1)}% (${m2.winningTrades}/${m2.totalTrades})`,
      'N/A (Passive)',
    ],
    [
      'Fixed +8% Profit / -5% Stop Hits',
      `${m1.targetHits8Pct} TP / ${m1.stopLossHits5Pct} SL (${m1.breakevenLockExits} BE)`,
      `${m2.targetHits8Pct} TP / ${m2.stopLossHits5Pct} SL (${m2.breakevenLockExits} BE)`,
      'No Stop / Target',
    ],
    [
      'Liquid T-Bill Cash Yield (6.50% p.a.)',
      formatINR(m1.tbillIncomeINR),
      formatINR(m2.tbillIncomeINR),
      '₹0 (100% Invested)',
    ],
    [
      'False Breakouts Blocked (Meta-ML)',
      '0 (Static Rules)',
      `${m2.falseBreakoutsBlocked} Signals Blocked`,
      'N/A',
      MUTED_TEXT,
      ACCENT_BLUE,
    ],
    [
      'Actuarial Survival Gates (S(5)<70%)',
      `${m1.survivalGatedEvents} Events (Avg Cash ${m1.avgCashPreservedPct.toFixed(1)}%)`,
      `${m2.survivalGatedEvents} Events (Avg Cash ${m2.avgCashPreservedPct.toFixed(1)}%)`,
      'Unfiltered',
    ],
  ];

  const window2SummaryTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Performance Metric (Window 2)', {
            bold: true,
            color: 'FFFFFF',
            fill: HEADER_FILL,
            widthPct: 34,
          }),
          makeCell('Option S Baseline (Without ML)', {
            bold: true,
            color: 'FFFFFF',
            fill: SUBHEADER_FILL,
            align: AlignmentType.RIGHT,
            widthPct: 22,
          }),
          makeCell('Option S+ Adaptive ML (With ML)', {
            bold: true,
            color: 'FFFFFF',
            fill: ACCENT_BLUE,
            align: AlignmentType.RIGHT,
            widthPct: 24,
          }),
          makeCell('Buy & Hold Ref', {
            bold: true,
            color: 'FFFFFF',
            fill: '475569',
            align: AlignmentType.RIGHT,
            widthPct: 20,
          }),
        ],
      }),
      ...kpiMetricRows.map(([label, v1, v2, vBh, c1, c2], idx) => {
        const fill = idx % 2 === 1 ? ZEBRA_FILL : undefined;
        return new TableRow({
          children: [
            makeCell(label, { bold: idx < 6 || idx === 8, fill }),
            makeCell(v1, {
              bold: idx === 1 || idx === 2 || idx === 5,
              align: AlignmentType.RIGHT,
              color: c1 ?? '0F172A',
              fill,
            }),
            makeCell(v2, {
              bold: idx === 1 || idx === 2 || idx === 5,
              align: AlignmentType.RIGHT,
              color: c2 ?? '0F172A',
              fill,
            }),
            makeCell(vBh, {
              align: AlignmentType.RIGHT,
              color: MUTED_TEXT,
              fill,
            }),
          ],
        });
      }),
    ],
  });

  // 3. Per-Equity Breakdown Table for Window 2
  const perEquityRows = dataset.symbols.map((sym, idx) => {
    const s1 = m1.stockSummaries[sym];
    const s2 = m2.stockSummaries[sym];
    const ann1 = (s1.netReturnPct / Math.max(w2.tradingDays, 1)) * TRADING_DAYS_PER_YEAR;
    const ann2 = (s2.netReturnPct / Math.max(w2.tradingDays, 1)) * TRADING_DAYS_PER_YEAR;
    const fill = idx % 2 === 1 ? ZEBRA_FILL : undefined;
    return new TableRow({
      children: [
        makeCell(sym, { bold: true, fill, size: 17 }),
        makeCell(formatINR(s1.endingCapital), { align: AlignmentType.RIGHT, fill, size: 17 }),
        makeCell(`${formatPct(s1.netReturnPct)} (${formatPct(ann1, 1)} p.a.)`, {
          align: AlignmentType.RIGHT,
          color: s1.netReturnPct >= 0 ? GREEN_HEX : RED_HEX,
          fill,
          size: 17,
        }),
        makeCell(`${s1.targetHitCount} / ${s1.stopLossCount}`, {
          align: AlignmentType.RIGHT,
          fill,
          size: 17,
        }),
        makeCell(formatINR(s2.endingCapital), { align: AlignmentType.RIGHT, fill, size: 17 }),
        makeCell(`${formatPct(s2.netReturnPct)} (${formatPct(ann2, 1)} p.a.)`, {
          align: AlignmentType.RIGHT,
          bold: true,
          color: s2.netReturnPct >= 0 ? ACCENT_BLUE : RED_HEX,
          fill,
          size: 17,
        }),
        makeCell(`${s2.targetHitCount} / ${s2.stopLossCount}`, {
          align: AlignmentType.RIGHT,
          fill,
          size: 17,
        }),
        makeCell(String(s2.falseBreakoutsBlocked), {
          align: AlignmentType.RIGHT,
          color: ACCENT_BLUE,
          fill,
          size: 17,
        }),
      ],
    });
  });

  const perEquityTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Equity', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, size: 17 }),
          makeCell('S End Cap (₹1L)', { bold: true, color: 'FFFFFF', fill: SUBHEADER_FILL, align: AlignmentType.RIGHT, size: 17 }),
          makeCell('S Return (Ann)', { bold: true, color: 'FFFFFF', fill: SUBHEADER_FILL, align: AlignmentType.RIGHT, size: 17 }),
          makeCell('S +8/-5', { bold: true, color: 'FFFFFF', fill: SUBHEADER_FILL, align: AlignmentType.RIGHT, size: 17 }),
          makeCell('S+ End Cap (₹1L)', { bold: true, color: 'FFFFFF', fill: ACCENT_BLUE, align: AlignmentType.RIGHT, size: 17 }),
          makeCell('S+ Return (Ann)', { bold: true, color: 'FFFFFF', fill: ACCENT_BLUE, align: AlignmentType.RIGHT, size: 17 }),
          makeCell('S+ +8/-5', { bold: true, color: 'FFFFFF', fill: ACCENT_BLUE, align: AlignmentType.RIGHT, size: 17 }),
          makeCell('ML Blk', { bold: true, color: 'FFFFFF', fill: ACCENT_BLUE, align: AlignmentType.RIGHT, size: 17 }),
        ],
      }),
      ...perEquityRows,
    ],
  });

  // 4. Per-Equity Diagnostic Explanations Table (Window 2)
  const equityAttributionTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('Equity', { bold: true, color: 'FFFFFF', fill: HEADER_FILL, widthPct: 14, size: 17 }),
          makeCell('Status', { bold: true, color: 'FFFFFF', fill: SUBHEADER_FILL, widthPct: 18, size: 17 }),
          makeCell('B&H / S / S+', { bold: true, color: 'FFFFFF', fill: SUBHEADER_FILL, align: AlignmentType.RIGHT, widthPct: 22, size: 17 }),
          makeCell('Brief Diagnostic Explanation', { bold: true, color: 'FFFFFF', fill: ACCENT_BLUE, widthPct: 46, size: 17 }),
        ],
      }),
      ...w2Attr.equities.map((eq, idx) => {
        const fill = idx % 2 === 1 ? ZEBRA_FILL : undefined;
        return new TableRow({
          children: [
            makeCell(eq.symbol, { bold: true, fill, size: 16 }),
            makeCell(eq.statusLabel, {
              bold: true,
              color: statusHex(eq.status),
              fill,
              size: 16,
            }),
            makeCell(
              `${formatPct(eq.buyHoldReturnPct, 1)} / ${formatPct(eq.m1ReturnPct, 1)} / ${formatPct(eq.m2ReturnPct, 1)}`,
              { align: AlignmentType.RIGHT, fill, size: 16 }
            ),
            makeCell(eq.explanation, { color: SLATE_TEXT, fill, size: 16 }),
          ],
        });
      }),
    ],
  });

  // Helper to build portfolio attribution bullet paragraphs for Window 2
  const buildMethodAttributionParagraphs = (
    title: string,
    statusLabel: string,
    statusColor: string,
    summaryLine: string,
    reasons: string[]
  ): Paragraph[] => [
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({
          text: `${title} — `,
          bold: true,
          size: 19,
          color: '0F172A',
          font: 'Calibri',
        }),
        new TextRun({
          text: statusLabel,
          bold: true,
          size: 19,
          color: statusColor,
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 0, after: 50 },
      children: [
        new TextRun({
          text: summaryLine,
          bold: true,
          size: 18,
          color: SLATE_TEXT,
          font: 'Calibri',
        }),
      ],
    }),
    ...reasons.map(
      (r) =>
        new Paragraph({
          spacing: { before: 20, after: 40 },
          indent: { left: 260 },
          children: [
            new TextRun({
              text: `• ${r}`,
              size: 17,
              color: SLATE_TEXT,
              font: 'Calibri',
            }),
          ],
        })
    ),
  ];

  return new Document({
    creator: 'QuantSurvival Portfolio Audit Platform',
    title: EXECUTIVE_EMAIL_SUBJECT,
    description:
      'Executive Methodology Defense Brief, Option S Baseline vs. Option S+ Adaptive ML audit report with Fixed +8% Profit Target, Fixed -5% Stop Loss, Actuarial Survival Gating, and Performance Attribution Explanations.',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 850,
              bottom: 850,
              left: 850,
              right: 850,
            },
          },
        },
        children: [
          // Title Banner
          new Paragraph({
            spacing: { before: 0, after: 80 },
            children: [
              new TextRun({
                text: 'QUANTSURVIVAL PORTFOLIO AUDIT REPORT (EMAIL ATTACHMENT)',
                bold: true,
                size: 30,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 0, after: 180 },
            children: [
              new TextRun({
                text: `Subject: ${EXECUTIVE_EMAIL_SUBJECT}`,
                size: 20,
                color: ACCENT_BLUE,
                bold: true,
                font: 'Calibri',
              }),
            ],
          }),

          // Metadata Summary Box
          new Paragraph({
            spacing: { before: 40, after: 60 },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: ZEBRA_FILL },
            border: {
              top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
              left: { style: BorderStyle.SINGLE, size: 16, color: '0284C7' },
              right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR },
            },
            children: [
              new TextRun({
                text: `  Report Generated: ${reportDate}   |   Source File(s): ${dataset.fileNames.join(', ')}`,
                size: 18,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
              new TextRun({
                break: 1,
                text: `  Active Cycle: ${w2.title} (${w2.startDate} to ${w2.endDate}, ${w2.tradingDays} Trading Days)   |   Full History: ${dataset.dateRange.start} to ${dataset.dateRange.end}`,
                size: 18,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
              new TextRun({
                break: 1,
                text: `  Risk Contract: Fixed -5.00% SL | Fixed > +8.00% TP | Breakeven Lock @ +3.5% | Mode: ${dataset.redeployMode === 'SINGLE_SHOT' ? '1st Exit Lock (Single-Shot)' : 'Multi-Trade Redeploy'} | Survival S(5)>=70%: ${dataset.survivalGatingEnabled ? 'ON' : 'OFF'} | T-Bill: 6.50% p.a.`,
                size: 18,
                bold: true,
                color: '0F172A',
                font: 'Calibri',
              }),
              new TextRun({
                break: 1,
                text: `  Automated Pre-Flight Gate: ${pf.verdictTitle} (${pf.passCount}/6 PASS · ${wf.m2PositiveCycles}/${wf.cyclesEvaluated} OOS Cycles Positive · Cum ${formatPct(wf.m2CumulativePct)})`,
                size: 18,
                bold: true,
                color: preflightColor,
                font: 'Calibri',
              }),
            ],
          }),

          // Section 1: Executive Methodology Defense Brief (Email Cover Note)
          ...sectionHeading(
            '1. Executive Defense Brief — Why Quantitative Risk Engineering Beats Static Chart Rules',
            'Ready-to-mail executive cover note detailing mathematical principles, price-only scope, and Phase 2 Transformer + FII/FPI/DII roadmap'
          ),
          ...briefParagraphs,

          // Section 1B: Automated 6-Gate Pre-Flight Audit & Multi-Cycle OOS Stress Test
          ...sectionHeading(
            `Automated Pre-Flight Go/No-Go Gate — ${pf.verdict} (${pf.passCount}/6 Passed)`,
            `${wf.cyclesEvaluated}-Cycle strictly out-of-sample walk-forward audit (${wf.cycleDays}d/cycle): Option S+ ${wf.m2PositiveCycles}/${wf.cyclesEvaluated} positive (${formatPct(wf.m2CumulativePct)} cum, worst ${formatPct(wf.m2WorstCyclePct)}) vs. Option S ${wf.m1PositiveCycles}/${wf.cyclesEvaluated} positive (${formatPct(wf.m1CumulativePct)} cum)`
          ),
          preflightTable,

          // Section 2: Equities Included
          ...sectionHeading(
            `2. Portfolio Equities Included (${dataset.symbolCount} Equities)`,
            `Equities: ${dataset.symbols.join(', ')} — Dynamic Capital Pool = ${dataset.symbolCount} × ₹1,00,000 = ${formatINR(dataset.initialCapitalPool)}`
          ),
          equitiesTable,

          // Section 3: Window 2 Headline Comparison
          ...sectionHeading(
            '3. Window 2 Audit Summary — Option S Baseline vs. Option S+ Adaptive ML',
            'Beginning Capital, Ending Capital, Net Return, Annualized Return (250d), Sharpe Ratio (Rf = 6.50% p.a.), and Fixed +8% / -5% Exit Metrics'
          ),
          window2SummaryTable,

          // Section 4: Window 2 Performance Attribution & Diagnostic Explanations
          ...sectionHeading(
            '4. Window 2 Performance Attribution & Explanations',
            'Forensic explanation of upper profit goal (> +8.0%) achievement, negative returns, or underperformance vs. Buy & Hold'
          ),
          ...buildMethodAttributionParagraphs(
            w2Attr.method1.methodName,
            w2Attr.method1.statusLabel,
            statusHex(w2Attr.method1.status),
            w2Attr.method1.summaryLine,
            w2Attr.method1.reasons
          ),
          ...buildMethodAttributionParagraphs(
            w2Attr.method2.methodName,
            w2Attr.method2.statusLabel,
            statusHex(w2Attr.method2.status),
            w2Attr.method2.summaryLine,
            w2Attr.method2.reasons
          ),

          // Section 5: Window 2 Per-Equity Breakdown & Diagnostic Explanations
          ...sectionHeading(
            '5. Window 2 Per-Equity Breakdown & Individual Explanations',
            'Unit ₹1,00,000 results, Fixed +8% TP / -5% SL hits, and specific diagnostic reason for each equity'
          ),
          perEquityTable,
          new Paragraph({ spacing: { before: 120, after: 60 }, children: [] }),
          equityAttributionTable,

          // Section 6: Post-Run Quantitative Invariants
          ...sectionHeading(
            '6. Window 2 Quantitative Invariants & Breadth Governor Checks',
            'Automated post-run audit verifying dimensionless drift_z allocation, zero-share starvation guard (2× Close), and concentration limits'
          ),
          new Paragraph({
            spacing: { before: 40, after: 100 },
            children: [
              new TextRun({
                text: `• Price-Weight Correlation (Target |r| < 0.25): Option S = ${m1.invariants.priceWeightCorr >= 0 ? '+' : ''}${m1.invariants.priceWeightCorr.toFixed(3)} | Option S+ = ${m2.invariants.priceWeightCorr >= 0 ? '+' : ''}${m2.invariants.priceWeightCorr.toFixed(3)} (${m2.invariants.priceWeightPass ? 'PASS' : 'WARN'})`,
                size: 18,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
              new TextRun({
                break: 1,
                text: `• Zero-Share Starvation Count: Option S = ${m1.invariants.zeroShareStarvationCount} | Option S+ = ${m2.invariants.zeroShareStarvationCount} missed fills (2× Close order guard enforced)`,
                size: 18,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
              new TextRun({
                break: 1,
                text: `• Max Single-Stock Concentration vs. Ceiling (${m2.invariants.concentrationCapPct.toFixed(1)}% Top-${m2.invariants.topKLimit}): Option S = ${m1.invariants.maxConcentrationPct.toFixed(1)}% | Option S+ = ${m2.invariants.maxConcentrationPct.toFixed(1)}%`,
                size: 18,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
              new TextRun({
                break: 1,
                text: `• Market Breadth & Holding Persistence: Avg Breadth = ${m2.invariants.avgBreadthPct.toFixed(1)}% | Avg Exposure Cap = ${m2.invariants.avgExposureCapPct.toFixed(1)}% | Avg Holding Days: Option S = ${m1.invariants.avgHoldingDays.toFixed(1)}d, Option S+ = ${m2.invariants.avgHoldingDays.toFixed(1)}d`,
                size: 18,
                color: SLATE_TEXT,
                font: 'Calibri',
              }),
            ],
          }),

          // Footer Note
          new Paragraph({
            spacing: { before: 220, after: 0 },
            children: [
              new TextRun({
                text: 'Methodology Note: Both Option S Baseline and Option S+ Hierarchical Payoff-Ridge ML share the 2-State Kinematic Kalman Filter (Parkinson intraday variance), Primary Trend Dual Momentum (Close > EMA50, rising EMA21, 60d return >= +1.5%), Anti-Chase Band (Spread <= +4.5%, RSI <= 68), 200-Day EWMA Actuarial Survival Gate S(5) >= 70%, Inverse-Volatility Risk-Parity sizing, Market Breadth 0% bear-regime gate, LiquidBees/91-Day GOI T-Bill cash sweep (6.50% p.a.), +3.5% Breakeven Profit Lock, and strictly fixed -5.00% Stop Loss / > +8.00% Profit Target exits. Option S+ adds 2-Stage Hierarchical Empirical-Bayes Payoff-Ridge Meta-ML trained on de-duplicated independent trades (25-bar embargo) across 6 Z-scored non-chasing features, blocking E[R] < 0% setups and scaling conviction 0.85×–1.65×. Every run is audited by the Automated 6-Gate Pre-Flight & Multi-Cycle Walk-Forward Validator.',
                italics: true,
                size: 16,
                color: MUTED_TEXT,
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });
}

export async function downloadAuditWordReport(dataset: PortfolioAuditDataset): Promise<void> {
  const doc = buildAuditWordDocument(dataset);
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = dataset.windows.window2.endDate || new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `QuantSurvival_Email_Attachment_Audit_Report_${dateStamp}.docx`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
