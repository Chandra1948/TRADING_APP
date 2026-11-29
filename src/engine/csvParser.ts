import { RawBar } from './types';

function cleanNumeric(val: string | undefined): number {
  if (!val) return NaN;
  const cleaned = val.replace(/[₹$,\s"']/g, '').trim();
  if (!cleaned) return NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function parseFlexibleDate(raw: string): { timestamp: number; normalized: string } | null {
  const s = raw.replace(/["']/g, '').trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const ts = Date.UTC(year, month - 1, day);
    if (!Number.isNaN(ts)) {
      return {
        timestamp: ts,
        normalized: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      };
    }
  }

  // M/D/YYYY or D/M/YYYY (default M/D/YYYY as in NSE/US CSV dumps like 10/1/2020, or D-M-YYYY if day > 12)
  const slashMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s.*)?$/);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;

    let month = p1;
    let day = p2;
    if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    }

    const ts = Date.UTC(year, month - 1, day);
    if (!Number.isNaN(ts) && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        timestamp: ts,
        normalized: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      };
    }
  }

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    return {
      timestamp: Date.UTC(y, m - 1, day),
      normalized: `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  }

  return null;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const cand of candidates) {
    const c = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exactIdx = normalized.indexOf(c);
    if (exactIdx !== -1) return exactIdx;
  }
  for (const cand of candidates) {
    const c = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partialIdx = normalized.findIndex((h) => h.includes(c));
    if (partialIdx !== -1) return partialIdx;
  }
  return -1;
}

export interface ParsedCsvBatch {
  barsBySymbol: Record<string, RawBar[]>;
  symbols: string[];
  totalRows: number;
  skippedRows: number;
}

export function parseCsvFiles(files: { name: string; content: string }[]): ParsedCsvBatch {
  const map = new Map<string, Map<number, RawBar>>();
  let totalRows = 0;
  let skippedRows = 0;

  for (const file of files) {
    const lines = file.content.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) continue;

    const headers = splitCsvLine(lines[0]);
    const idxSymbol = findColumnIndex(headers, ['symbol', 'ticker', 'stock', 'company', 'scrip']);
    const idxDate = findColumnIndex(headers, ['date_partition', 'date', 'timestamp', 'datetime', 'time']);
    const idxOpen = findColumnIndex(headers, ['open', 'openprice']);
    const idxHigh = findColumnIndex(headers, ['high', 'highprice']);
    const idxLow = findColumnIndex(headers, ['low', 'lowprice']);
    const idxClose = findColumnIndex(headers, ['close', 'closeprice', 'adjclose', 'ltp', 'last']);
    const idxVolume = findColumnIndex(headers, ['volume', 'vol', 'qty', 'totaltradedquantity']);

    if (idxDate === -1 || idxOpen === -1 || idxHigh === -1 || idxLow === -1 || idxClose === -1) {
      continue;
    }

    const fallbackSymbol = file.name.replace(/\.csv$/i, '').toUpperCase().slice(0, 14) || 'ASSET';

    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i]);
      if (cols.length < 5) {
        skippedRows++;
        continue;
      }
      totalRows++;

      const rawSymbol = idxSymbol !== -1 ? cols[idxSymbol] : fallbackSymbol;
      const symbol = rawSymbol.replace(/["'\s]/g, '').toUpperCase();
      if (!symbol) {
        skippedRows++;
        continue;
      }

      const dateParsed = parseFlexibleDate(cols[idxDate] || '');
      if (!dateParsed) {
        skippedRows++;
        continue;
      }

      const open = cleanNumeric(cols[idxOpen]);
      const high = cleanNumeric(cols[idxHigh]);
      const low = cleanNumeric(cols[idxLow]);
      const close = cleanNumeric(cols[idxClose]);
      const volume = idxVolume !== -1 ? cleanNumeric(cols[idxVolume]) : 0;

      if (
        !Number.isFinite(open) ||
        !Number.isFinite(high) ||
        !Number.isFinite(low) ||
        !Number.isFinite(close) ||
        close <= 0 ||
        open <= 0 ||
        high <= 0 ||
        low <= 0
      ) {
        skippedRows++;
        continue;
      }

      const safeHigh = Math.max(high, open, close, low);
      const safeLow = Math.min(low, open, close, high);

      if (!map.has(symbol)) {
        map.set(symbol, new Map<number, RawBar>());
      }
      map.get(symbol)!.set(dateParsed.timestamp, {
        symbol,
        dateStr: dateParsed.normalized,
        timestamp: dateParsed.timestamp,
        open,
        high: safeHigh,
        low: safeLow,
        close,
        volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
      });
    }
  }

  const symbols = Array.from(map.keys()).sort();
  const barsBySymbol: Record<string, RawBar[]> = {};

  for (const sym of symbols) {
    barsBySymbol[sym] = Array.from(map.get(sym)!.values()).sort(
      (a, b) => a.timestamp - b.timestamp
    );
  }

  return { barsBySymbol, symbols, totalRows, skippedRows };
}

export function formatINR(value: number, decimals = 0): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return value < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatPct(value: number, decimals = 2, showPlus = true): string {
  const sign = value > 0 && showPlus ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}
