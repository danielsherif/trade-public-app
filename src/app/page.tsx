"use client";

import { useMemo, useRef, useState } from "react";
import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  extractTradeRowsFromHtmlOrText,
  extractTradeRowsFromScreenshot,
  rankTradeCandidates,
  type TradeCandidate,
  type TradeScanRow,
  type TradeStrategyConfig,
  type TradeStrategyMode,
} from "@/lib/trade/extractor";

export default function Home() {
  const [inputMode, setInputMode] = useState<"html" | "screenshot">("html");
  const [content, setContent] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [rows, setRows] = useState<TradeScanRow[]>([]);
  const [candidates, setCandidates] = useState<TradeCandidate[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [manualTradePrice, setManualTradePrice] = useState("");
  const [excludedCount, setExcludedCount] = useState(0);
  const [validRowsCount, setValidRowsCount] = useState(0);
  const [totalRowsCount, setTotalRowsCount] = useState(0);
  const [message, setMessage] = useState("");
  const [strategyMode, setStrategyMode] = useState<TradeStrategyMode>("early_setup");
  const [minChange, setMinChange] = useState("-4");
  const [maxChange, setMaxChange] = useState("4");
  const [minRvol, setMinRvol] = useState("100");
  const [positiveBreakoutPercent, setPositiveBreakoutPercent] = useState("4");
  const [negativeBreakdownPercent, setNegativeBreakdownPercent] = useState("-4");
  const [maxStretchPercent, setMaxStretchPercent] = useState("12");
  const [topN, setTopN] = useState("5");
  const fileRef = useRef<HTMLInputElement>(null);

  const strategyConfig = useMemo<TradeStrategyConfig>(
    () => ({
      mode: strategyMode,
      minChange: parseOrDefault(minChange, -4),
      maxChange: parseOrDefault(maxChange, 4),
      minRvol: parseOrDefault(minRvol, 100),
      positiveBreakoutPercent: parseOrDefault(positiveBreakoutPercent, 4),
      negativeBreakdownPercent: parseOrDefault(negativeBreakdownPercent, -4),
      maxStretchPercent: parseOrDefault(maxStretchPercent, 12),
      topN: Math.max(1, Math.floor(parseOrDefault(topN, 5))),
    }),
    [
      strategyMode,
      minChange,
      maxChange,
      minRvol,
      positiveBreakoutPercent,
      negativeBreakdownPercent,
      maxStretchPercent,
      topN,
    ]
  );

  const selected = useMemo(
    () => candidates.find((candidate) => candidate.row.symbol === selectedSymbol) ?? candidates[0] ?? null,
    [candidates, selectedSymbol]
  );

  const effectivePrice = useMemo(() => {
    const parsed = parseFloat(manualTradePrice);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    return selected?.row.price ?? 0;
  }, [manualTradePrice, selected]);
  const ladder = useMemo(() => (effectivePrice > 0 ? buildPriceLadder(effectivePrice) : []), [effectivePrice]);

  const applyRanking = (nextRows: TradeScanRow[]) => {
    const ranked = rankTradeCandidates(nextRows, strategyConfig);
    setCandidates(ranked.candidates);
    setExcludedCount(ranked.excludedCount);
    setValidRowsCount(ranked.validRowsCount);
    setTotalRowsCount(ranked.totalRowsCount);
    setSelectedSymbol(ranked.candidates[0]?.row.symbol ?? null);
  };

  const handleExtractFromText = () => {
    if (!content.trim()) {
      setMessage("Paste HTML/body content first.");
      return;
    }
    const nextRows = extractTradeRowsFromHtmlOrText(content);
    setRows(nextRows);
    applyRanking(nextRows);
    setMessage(nextRows.length ? `Parsed ${nextRows.length} valid rows.` : "No valid stock rows were detected.");
  };

  const handleExtractFromScreenshot = async (file: File) => {
    setExtracting(true);
    setMessage("");
    try {
      const result = await extractTradeRowsFromScreenshot(file);
      if (!result.success) {
        setMessage(result.error);
        return;
      }
      setRows(result.rows);
      applyRanking(result.rows);
      setMessage(result.rows.length ? `Parsed ${result.rows.length} valid rows.` : "No valid stock rows detected.");
    } finally {
      setExtracting(false);
    }
  };

  const rerank = () => {
    if (!rows.length) {
      setMessage("Extract rows first.");
      return;
    }
    applyRanking(rows);
    setMessage("Re-ranked with updated mode settings.");
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-8">
        <div>
          <h1 className="text-2xl font-bold">Public Trade Advisor</h1>
          <p className="text-sm text-slate-600">
            Paste Market Watch HTML body or upload a screenshot, then rank candidates by mode.
          </p>
        </div>

        <section className="rounded-lg border bg-white p-4">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="text-xs">
              Mode
              <select
                className="mt-1 w-full rounded-md border px-2 py-2"
                value={strategyMode}
                onChange={(e) => setStrategyMode(e.target.value as TradeStrategyMode)}
              >
                <option value="early_setup">Early Setup</option>
                <option value="momentum">Momentum</option>
                <option value="manual_range">Manual Range</option>
              </select>
            </label>
            <label className="text-xs">
              Top N
              <input className="mt-1 w-full rounded-md border px-2 py-2" type="number" min={1} value={topN} onChange={(e) => setTopN(e.target.value)} />
            </label>
            <div className="flex items-end">
              <button className="w-full rounded-md bg-slate-900 px-3 py-2 text-sm text-white" onClick={rerank}>
                Re-rank
              </button>
            </div>
          </div>

          {(strategyMode === "early_setup" || strategyMode === "manual_range") && (
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <NumberField label="Min Change %" value={minChange} onChange={setMinChange} />
              <NumberField label="Max Change %" value={maxChange} onChange={setMaxChange} />
              <NumberField label="Min RVol %" value={minRvol} onChange={setMinRvol} />
            </div>
          )}

          {strategyMode === "momentum" && (
            <div className="mt-3 grid gap-3 md:grid-cols-4">
              <NumberField label="Positive Breakout %" value={positiveBreakoutPercent} onChange={setPositiveBreakoutPercent} />
              <NumberField label="Negative Breakdown %" value={negativeBreakdownPercent} onChange={setNegativeBreakdownPercent} />
              <NumberField label="Min RVol %" value={minRvol} onChange={setMinRvol} />
              <NumberField label="Max Stretch %" value={maxStretchPercent} onChange={setMaxStretchPercent} />
            </div>
          )}
        </section>

        <section className="rounded-lg border bg-white p-4">
          <div className="mb-2 flex gap-2">
            <button
              className={`rounded-md px-3 py-2 text-sm ${inputMode === "html" ? "bg-slate-900 text-white" : "bg-slate-100"}`}
              onClick={() => setInputMode("html")}
            >
              Paste HTML/Text
            </button>
            <button
              className={`rounded-md px-3 py-2 text-sm ${inputMode === "screenshot" ? "bg-slate-900 text-white" : "bg-slate-100"}`}
              onClick={() => setInputMode("screenshot")}
            >
              Upload Screenshot
            </button>
          </div>

          {inputMode === "html" ? (
            <>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Paste copied body/html here"
                className="h-[40px] max-h-[40px] w-full resize-none rounded-md border px-2 py-2 text-xs"
              />
              <button className="mt-3 rounded-md bg-slate-900 px-3 py-2 text-sm text-white" onClick={handleExtractFromText}>
                Extract & rank candidates
              </button>
            </>
          ) : (
            <div className="space-y-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                disabled={extracting}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleExtractFromScreenshot(file);
                }}
              />
              {extracting && <p className="text-xs text-slate-600">Extracting screenshot data...</p>}
            </div>
          )}
          {message && <p className="mt-3 text-xs text-slate-600">{message}</p>}
        </section>

        {rows.length > 0 && (
          <section className="rounded-lg border bg-white p-4 text-xs text-slate-600">
            Extracted valid rows: <b>{rows.length}</b> · Rows evaluated: <b>{validRowsCount}</b> · Excluded by mode filters:{" "}
            <b>{excludedCount}</b> · Source rows seen: <b>{totalRowsCount}</b>
          </section>
        )}

        {rows.length > 0 && (
          <section className="rounded-lg border bg-white p-4">
            <h2 className="text-sm font-semibold">Ranked Candidates</h2>
            <div className="mt-3 space-y-2">
              {candidates.length === 0 ? (
                <div className="rounded-md border border-dashed p-3 text-xs text-slate-600">
                  No candidates passed the current mode filters. Adjust thresholds or switch mode.
                </div>
              ) : (
                candidates.map((candidate, index) => (
                  <button
                    key={candidate.row.symbol}
                    type="button"
                    onClick={() => {
                      setSelectedSymbol(candidate.row.symbol);
                      setManualTradePrice("");
                    }}
                    className={`w-full rounded-md border p-3 text-left ${
                      selected?.row.symbol === candidate.row.symbol ? "border-slate-900 bg-slate-50" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold">
                        #{index + 1} {candidate.row.symbol}
                      </div>
                      <div className="text-xs text-slate-500">Score {candidate.score.toFixed(1)} / 100</div>
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      Price {candidate.row.price.toFixed(2)} · Change {formatPct(candidate.row.changePercent)} · RVol{" "}
                      {formatPct(candidate.row.rvol)} · Trades {formatCompact(candidate.row.totalTrades)}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">
                      SL -1.5% {candidate.stopLoss.toFixed(2)} · TP +2% {candidate.takeProfit.toFixed(2)}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{candidate.reason}</div>
                  </button>
                ))
              )}
            </div>
          </section>
        )}

        {selected && (
          <section className="rounded-lg border bg-white p-4">
            <h2 className="text-sm font-semibold">Trade Setup — {selected.row.symbol}</h2>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <div className="space-y-3">
                <label className="text-xs">
                  Entry (manual override)
                  <input
                    className="mt-1 w-full rounded-md border px-2 py-2"
                    type="number"
                    step="0.01"
                    min={0}
                    value={manualTradePrice}
                    onChange={(e) => setManualTradePrice(e.target.value)}
                    placeholder={`Detected: ${selected.row.price.toFixed(2)}`}
                  />
                </label>
                <div className="grid gap-2 md:grid-cols-3">
                  <div className="rounded-md border p-2 text-xs">
                    <div className="text-slate-500">Entry</div>
                    <div className="font-semibold">{effectivePrice > 0 ? effectivePrice.toFixed(2) : "—"} EGP</div>
                  </div>
                  <div className="rounded-md border p-2 text-xs">
                    <div className="text-slate-500">TP +1%</div>
                    <div className="font-semibold text-emerald-600">
                      {effectivePrice > 0 ? (effectivePrice * 1.01).toFixed(2) : "—"} EGP
                    </div>
                  </div>
                  <div className="rounded-md border p-2 text-xs">
                    <div className="text-slate-500">SL -1%</div>
                    <div className="font-semibold text-red-600">
                      {effectivePrice > 0 ? (effectivePrice * 0.99).toFixed(2) : "—"} EGP
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-700">TP/SL Ladder (±3%)</h3>
                {ladder.length === 0 ? (
                  <p className="text-xs text-slate-600">Enter trade price to generate ladder.</p>
                ) : (
                  <>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={ladder}>
                          <XAxis dataKey="pct" tickFormatter={(v) => `${v}%`} />
                          <YAxis domain={["auto", "auto"]} />
                          <Tooltip formatter={(v) => `${Number(v).toFixed(2)} EGP`} />
                          <ReferenceLine y={effectivePrice} stroke="#a3a3a3" strokeDasharray="4 3" />
                          <Line type="monotone" dataKey="value" stroke="#6366f1" dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="max-h-48 space-y-1 overflow-y-auto rounded border p-2 text-xs">
                      {ladder.map((row) => (
                        <div key={row.label} className="flex items-center justify-between">
                          <span
                            className={
                              row.kind === "tp" ? "text-emerald-600" : row.kind === "sl" ? "text-red-600" : "font-semibold"
                            }
                          >
                            {row.label}
                          </span>
                          <span className="font-medium">{row.value.toFixed(2)} EGP</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="text-xs">
      {label}
      <input className="mt-1 w-full rounded-md border px-2 py-2" type="number" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function parseOrDefault(value: string, fallback: number): number {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatPct(value: number): string {
  return `${value.toFixed(2)}%`;
}

function formatCompact(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  return value.toFixed(0);
}

function buildPriceLadder(price: number): Array<{
  label: string;
  pct: number;
  value: number;
  kind: "tp" | "sl" | "entry";
}> {
  const rows: Array<{ label: string; pct: number; value: number; kind: "tp" | "sl" | "entry" }> = [];
  for (let pct = 3; pct >= 0.5; pct -= 0.5) {
    rows.push({
      label: `Take Profit +${pct.toFixed(1)}%`,
      pct,
      value: price * (1 + pct / 100),
      kind: "tp",
    });
  }
  rows.push({ label: "Trade Price", pct: 0, value: price, kind: "entry" });
  for (let pct = -0.5; pct >= -3; pct -= 0.5) {
    const abs = Math.abs(pct);
    rows.push({
      label: `Stop Loss -${abs.toFixed(1)}%`,
      pct,
      value: price * (1 + pct / 100),
      kind: "sl",
    });
  }
  return rows;
}
