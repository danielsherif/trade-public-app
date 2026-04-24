import { createWorker } from "tesseract.js";

export type TradeScanRow = {
  symbol: string;
  price: number;
  changePercent: number;
  rvol: number;
  totalTrades: number;
  rawLine: string;
};

export type TradeStrategyMode = "early_setup" | "momentum" | "manual_range";

export type TradeStrategyConfig = {
  mode: TradeStrategyMode;
  minChange: number;
  maxChange: number;
  minRvol: number;
  positiveBreakoutPercent: number;
  negativeBreakdownPercent: number;
  maxStretchPercent: number;
  topN: number;
};

export type TradeCandidate = {
  row: TradeScanRow;
  score: number;
  reason: string;
  stopLoss: number;
  takeProfit: number;
};

export type RankedTradeResult = {
  candidates: TradeCandidate[];
  excludedCount: number;
  validRowsCount: number;
  totalRowsCount: number;
};

export async function extractTradeRowsFromScreenshot(
  file: File
): Promise<{ success: true; rows: TradeScanRow[] } | { success: false; error: string }> {
  try {
    const worker = await createWorker("eng");
    const { data } = await worker.recognize(file);
    await worker.terminate();
    const rows = extractTradeRowsFromText(data.text);
    return { success: true, rows };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "OCR extraction failed",
    };
  }
}

export function extractTradeRowsFromHtmlOrText(input: string): TradeScanRow[] {
  const maybeHtml = input.includes("<") && input.includes(">");
  if (!maybeHtml) return extractTradeRowsFromText(input);

  const fromRawMarkup = extractTradeRowsFromRawMarkup(input);
  if (fromRawMarkup.length > 0) return fromRawMarkup;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(input, "text/html");
    const fromDom = extractTradeRowsFromDom(doc);
    if (fromDom.length > 0) return fromDom;

    const collectedParts: string[] = [];
    const bodyText = doc.body?.textContent?.trim();
    if (bodyText) collectedParts.push(bodyText);

    for (const script of Array.from(doc.querySelectorAll("script"))) {
      const scriptContent = script.textContent?.trim();
      if (scriptContent) collectedParts.push(scriptContent);
    }

    const rawText = [input, ...collectedParts].join("\n");
    const fromText = extractTradeRowsFromText(rawText);
    return dedupeBySymbol([...fromDom, ...fromText]).filter(isRowValid);
  } catch {
    return extractTradeRowsFromText(input);
  }
}

export function rankTradeCandidates(rows: TradeScanRow[], config: TradeStrategyConfig): RankedTradeResult {
  const validated = rows.filter(isRowValid);
  const totalRowsCount = rows.length;
  const validRowsCount = validated.length;
  const filtered = validated.filter((row) => passesStrategyFilter(row, config));
  const excludedCount = validRowsCount - filtered.length;

  if (!filtered.length) {
    return { candidates: [], excludedCount, validRowsCount, totalRowsCount };
  }

  const maxRvol = Math.max(...filtered.map((row) => row.rvol), 1);
  const maxTrades = Math.max(...filtered.map((row) => row.totalTrades), 1);
  const maxAbsChange = Math.max(...filtered.map((row) => Math.abs(row.changePercent)), 1);
  const edgeRange = Math.max(0.0001, config.maxChange - config.minChange);

  const candidates = filtered
    .map((row) => {
      const rvolScore = clampPct((row.rvol / maxRvol) * 100);
      const tradesScore = clampPct((row.totalTrades / maxTrades) * 100);
      const edgeDistance = Math.max(
        Math.abs(row.changePercent - config.minChange),
        Math.abs(row.changePercent - config.maxChange)
      );
      const edgeScore = clampPct((edgeDistance / edgeRange) * 100);
      const absChangeScore = clampPct((Math.abs(row.changePercent) / maxAbsChange) * 100);
      const changeScore = config.mode === "early_setup" ? edgeScore : absChangeScore;
      const score = clampPct(rvolScore * 0.45 + tradesScore * 0.35 + changeScore * 0.2);

      return {
        row,
        score,
        reason: buildReason(row, config),
        stopLoss: round2(row.price * (1 - 0.015)),
        takeProfit: round2(row.price * (1 + 0.02)),
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.row.rvol !== a.row.rvol) return b.row.rvol - a.row.rvol;
      if (b.row.totalTrades !== a.row.totalTrades) return b.row.totalTrades - a.row.totalTrades;
      if (config.mode === "early_setup") {
        const aEdge = Math.max(Math.abs(a.row.changePercent - config.minChange), Math.abs(a.row.changePercent - config.maxChange));
        const bEdge = Math.max(Math.abs(b.row.changePercent - config.minChange), Math.abs(b.row.changePercent - config.maxChange));
        return bEdge - aEdge;
      }
      return Math.abs(b.row.changePercent) - Math.abs(a.row.changePercent);
    })
    .slice(0, Math.max(1, config.topN));

  return { candidates, excludedCount, validRowsCount, totalRowsCount };
}

function extractTradeRowsFromRawMarkup(input: string): TradeScanRow[] {
  const byRowId = new Map<string, Partial<TradeScanRow> & { rawLine?: string }>();
  const rowChunkRegex = /row-id="([^"]+)"([\s\S]*?)(?=row-id="|$)/g;
  let match = rowChunkRegex.exec(input);

  while (match) {
    const rowId = match[1];
    const chunk = match[2];
    const current = byRowId.get(rowId) ?? {};

    const symbolText = extractCellTextByColId(chunk, "reuters");
    const symbol = symbolText ? extractSymbol(symbolText) : null;
    if (symbol && !isNoiseSymbol(symbol)) current.symbol = symbol;

    const priceText = extractCellTextByColId(chunk, "price");
    const changeText = extractCellTextByColId(chunk, "last_change_prc");
    const tradesText = extractCellTextByColId(chunk, "total_trades");
    const rvolText =
      extractCellTextByColId(chunk, "relative_volume") ??
      extractCellTextByColId(chunk, "rvol");

    if (priceText) current.price = parseNumericLoose(priceText) ?? current.price;
    if (changeText) current.changePercent = parsePercentLoose(changeText) ?? current.changePercent;
    if (tradesText) current.totalTrades = parseNumericLoose(tradesText) ?? current.totalTrades;
    if (rvolText) current.rvol = parseNumericLoose(rvolText) ?? current.rvol;

    current.rawLine = `${current.rawLine ?? ""} ${stripTags(chunk)}`.trim();
    byRowId.set(rowId, current);
    match = rowChunkRegex.exec(input);
  }

  const rows: TradeScanRow[] = [];
  for (const value of byRowId.values()) {
    if (!value.symbol) continue;
    const row: TradeScanRow = {
      symbol: value.symbol,
      price: value.price ?? Number.NaN,
      changePercent: value.changePercent ?? Number.NaN,
      rvol: value.rvol ?? Number.NaN,
      totalTrades: value.totalTrades ?? Number.NaN,
      rawLine: value.rawLine ?? value.symbol,
    };
    if (isRowValid(row)) rows.push(row);
  }

  return dedupeBySymbol(rows).filter(isRowValid);
}

function extractTradeRowsFromDom(doc: Document): TradeScanRow[] {
  const rowElements = Array.from(doc.querySelectorAll('[role="row"][row-id], .ag-row[row-id]'));
  const rowParts = new Map<string, string[]>();

  for (const rowElement of rowElements) {
    const rowId = rowElement.getAttribute("row-id");
    if (!rowId) continue;
    const list = rowParts.get(rowId) ?? [];
    list.push(rowElement.innerHTML);
    rowParts.set(rowId, list);
  }

  const rows: TradeScanRow[] = [];
  for (const [rowId, parts] of rowParts.entries()) {
    const mergedMarkup = parts.join(" ");
    const parser = new DOMParser();
    const mergedDoc = parser.parseFromString(`<div>${mergedMarkup}</div>`, "text/html");
    const mergedRoot = mergedDoc.body.firstElementChild;
    if (!mergedRoot) continue;

    const symbolText = getCellText(mergedRoot, ["reuters", "symbol", "ticker"]);
    const symbolMatch = symbolText.toUpperCase().match(/\b([A-Z]{2,6})\b/);
    const symbol = symbolMatch?.[1];
    if (!symbol || isNoiseSymbol(symbol)) continue;

    const row: TradeScanRow = {
      symbol,
      price: parseValueFromCell(mergedRoot, ["price", "last_price"]) ?? Number.NaN,
      changePercent: parsePercentFromCell(mergedRoot, ["last_change_prc", "change_percent", "percent_change"]) ?? Number.NaN,
      rvol: parseValueFromCell(mergedRoot, ["relative_volume", "rvol", "r_vol"]) ?? Number.NaN,
      totalTrades: parseValueFromCell(mergedRoot, ["total_trades", "totaltrades"]) ?? Number.NaN,
      rawLine: `${rowId} ${(mergedRoot.textContent ?? "").trim()}`,
    };

    if (isRowValid(row)) rows.push(row);
  }

  return dedupeBySymbol(rows).filter(isRowValid);
}

function extractTradeRowsFromText(text: string): TradeScanRow[] {
  const lines = normalizeDenseText(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const rows: TradeScanRow[] = [];

  for (const line of lines) {
    const symbol = extractSymbol(line);
    if (!symbol || isNoiseSymbol(symbol)) continue;
    const price = findPriceFromLine(line);
    const percents = extractPercentageTokens(line);
    const compactTokens = line.match(/[-+]?\d+(?:\.\d+)?\s*[KMB]/gi) ?? [];
    const row: TradeScanRow = {
      symbol,
      price: price ?? Number.NaN,
      changePercent: pickLikelyChangePercent(percents) ?? Number.NaN,
      rvol: pickLikelyRvol(percents) ?? Number.NaN,
      totalTrades: pickLikelyTradesFromTokens(compactTokens) ?? Number.NaN,
      rawLine: line,
    };
    if (isRowValid(row)) rows.push(row);
  }

  return dedupeBySymbol(rows).filter(isRowValid);
}

function passesStrategyFilter(row: TradeScanRow, config: TradeStrategyConfig): boolean {
  if (config.mode === "early_setup") {
    return row.changePercent >= config.minChange && row.changePercent <= config.maxChange && row.rvol >= config.minRvol;
  }
  if (config.mode === "momentum") {
    const breakout =
      row.changePercent >= config.positiveBreakoutPercent || row.changePercent <= config.negativeBreakdownPercent;
    return breakout && row.rvol >= config.minRvol && Math.abs(row.changePercent) <= config.maxStretchPercent;
  }
  return row.changePercent >= config.minChange && row.changePercent <= config.maxChange && row.rvol >= config.minRvol;
}

function buildReason(row: TradeScanRow, config: TradeStrategyConfig): string {
  if (config.mode === "early_setup") {
    return `Inside ${config.minChange}%..${config.maxChange}% and RVol ${row.rvol.toFixed(2)}% >= ${config.minRvol}%.`;
  }
  if (config.mode === "momentum") {
    return `Momentum move ${row.changePercent.toFixed(2)}% with RVol ${row.rvol.toFixed(2)}% and stretch <= ${config.maxStretchPercent}%.`;
  }
  return `Manual range ${config.minChange}%..${config.maxChange}% with RVol ${row.rvol.toFixed(2)}%.`;
}

function isRowValid(row: TradeScanRow): boolean {
  return (
    !!row.symbol &&
    !isNoiseSymbol(row.symbol) &&
    Number.isFinite(row.price) &&
    Number.isFinite(row.changePercent) &&
    Number.isFinite(row.rvol) &&
    Number.isFinite(row.totalTrades)
  );
}

function extractCellTextByColId(chunk: string, colId: string): string | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${chunk}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  if (root) {
    const target = colId.toLowerCase();
    const cells = Array.from(root.querySelectorAll("[col-id]"));
    for (const cell of cells) {
      const cellId = cell.getAttribute("col-id")?.toLowerCase() ?? "";
      if (!cellId) continue;
      if (cellId === target || cellId.includes(target)) {
        const text = cell.textContent?.replace(/\s+/g, " ").trim();
        if (isUsableToken(text)) return text;
      }
    }
  }

  // Fallback for malformed/fragmented row chunks where DOM parsing drops nodes.
  const regex = new RegExp(`col-id="${escapeRegExp(colId)}"[\\s\\S]*?<\\/div>`, "i");
  const match = chunk.match(regex);
  if (!match?.[0]) return null;
  const text = stripTags(match[0]).replace(/\s+/g, " ").trim();
  return isUsableToken(text) ? text : null;
}

function stripTags(value: string): string {
  return value.replace(/<[^>]*>/g, " ");
}

function parsePercentLoose(value: string): number | null {
  const token = value.match(/[-+]?\d+(?:\.\d+)?(?=%)?/)?.[0];
  if (!token) return null;
  const parsed = parseFloat(token);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseNumericLoose(value: string): number | null {
  const token = value.match(/[-+]?\d+(?:\.\d+)?\s*[KMB]?/i)?.[0];
  if (!token) return null;
  const parsed = parseCompact(token);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeDenseText(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/[|;,]+/g, "\n")
    .replace(/\s+/g, " ")
    .replace(/\\n/g, "\n");
}

function extractPercentageTokens(line: string): number[] {
  return (line.match(/[-+]?\d+(?:\.\d+)?(?=%)/g) ?? [])
    .map((value) => parseFloat(value))
    .filter((value) => Number.isFinite(value));
}

function findPriceFromLine(line: string): number | null {
  const matches = line.match(/[-+]?\d+(?:\.\d+)?\s*[KMB]?/gi) ?? [];
  for (const token of matches) {
    const value = parseCompact(token);
    if (value > 0 && value < 100_000) return value;
  }
  return null;
}

function pickLikelyChangePercent(percents: number[]): number | undefined {
  if (!percents.length) return undefined;
  const inRange = percents.find((value) => Math.abs(value) <= 25);
  return inRange ?? percents[0];
}

function pickLikelyRvol(percents: number[]): number | undefined {
  if (!percents.length) return undefined;
  const highs = percents.filter((value) => value > 20);
  if (!highs.length) return undefined;
  return Math.max(...highs);
}

function pickLikelyTradesFromTokens(tokens: string[]): number | undefined {
  const values = tokens.map((token) => parseCompact(token));
  const filtered = values.filter((value) => value >= 500 && value <= 5_000_000);
  if (!filtered.length) return undefined;
  return Math.max(...filtered);
}

function parseCompact(value: string): number {
  const token = value.replace(/\s+/g, "").replace(/,/g, "").toUpperCase();
  const numberPart = parseFloat(token.replace(/[KMB]/g, ""));
  if (!Number.isFinite(numberPart)) return Number.NaN;
  if (token.endsWith("B")) return numberPart * 1_000_000_000;
  if (token.endsWith("M")) return numberPart * 1_000_000;
  if (token.endsWith("K")) return numberPart * 1_000;
  return numberPart;
}

function parseValueFromCell(row: Element, colIds: string[]): number | null {
  const text = getCellText(row, colIds);
  if (!text) return null;
  const token = text.match(/[-+]?\d+(?:\.\d+)?\s*[KMB]?/i)?.[0];
  if (!token) return null;
  const value = parseCompact(token);
  return Number.isFinite(value) ? value : null;
}

function parsePercentFromCell(row: Element, colIds: string[]): number | null {
  const text = getCellText(row, colIds);
  if (!text) return null;
  const token = text.match(/[-+]?\d+(?:\.\d+)?(?=%)?/)?.[0];
  if (!token) return null;
  const value = parseFloat(token);
  return Number.isFinite(value) ? value : null;
}

function getCellText(row: Element, colIds: string[]): string {
  const targets = colIds.map((id) => id.toLowerCase());
  const cells = Array.from(row.querySelectorAll("[col-id]"));
  for (const cell of cells) {
    const colId = cell.getAttribute("col-id")?.toLowerCase() ?? "";
    if (!colId) continue;
    if (targets.some((target) => colId === target || colId.includes(target))) {
      const text = cell.textContent?.trim();
      if (isUsableToken(text)) return text;
    }
  }
  return "";
}

function extractSymbol(text: string): string | null {
  const match = text.match(/\b[A-Z]{2,6}\b/);
  return match?.[0] ?? null;
}

function isNoiseSymbol(symbol: string): boolean {
  return ["EGP", "USD", "PTS", "EGX", "MKT", "GDP", "AVG", "VOL"].includes(symbol);
}

function isUsableToken(value: string | null | undefined): value is string {
  if (!value) return false;
  const token = value.trim().toUpperCase();
  if (!token) return false;
  return !["—", "--", "N/A", "NA", "NULL"].includes(token);
}

function dedupeBySymbol(rows: TradeScanRow[]): TradeScanRow[] {
  const map = new Map<string, TradeScanRow>();
  for (const row of rows) {
    const existing = map.get(row.symbol);
    if (!existing) {
      map.set(row.symbol, row);
      continue;
    }
    const existingQuality = getRowQuality(existing);
    const rowQuality = getRowQuality(row);
    if (rowQuality > existingQuality) {
      map.set(row.symbol, row);
    }
  }
  return Array.from(map.values());
}

function getRowQuality(row: TradeScanRow): number {
  return [row.price, row.changePercent, row.rvol, row.totalTrades].filter((value) => Number.isFinite(value)).length;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

