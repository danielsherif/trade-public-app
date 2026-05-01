# Architecture

## System Structure

- Single-page Next.js App Router app (`src/app/page.tsx`).
- Client-side extraction and ranking engine in `src/lib/trade/extractor.ts`.
- Design and UI replication standard documented in `design.md`.
- No authentication, no backend API routes, no database.

## Data Model

### `TradeScanRow`
- `symbol`: uppercase ticker.
- `price`: parsed numeric price.
- `changePercent`: parsed percentage change.
- `rvol`: parsed relative volume percentage.
- `totalTrades`: parsed trades count.
- `rawLine`: original extracted line/chunk text.

### `TradeStrategyConfig`
- `mode`: `early_setup | momentum | manual_range`.
- Mode thresholds for change/rvol and ranking behavior.
- `topN`: max candidates returned.

### `TradeCandidate`
- `row`: source `TradeScanRow`.
- `score`: 0-100 weighted score.
- `reason`: human-readable inclusion reason.
- `stopLoss`: computed SL price.
- `takeProfit`: computed TP price.

## Extraction Pipeline

1. `extractTradeRowsFromHtmlOrText` routes input:
   - HTML path: raw-markup parser first, DOM parser fallback, text fallback.
   - Text path: dense text parser.
2. Raw parser assembles fragmented AG-grid rows by `row-id`.
3. Field mapping by `col-id`:
   - `reuters` for symbol
   - `price`
   - `last_change_prc`
   - `total_trades`
   - `relative_volume`
4. Strict row validation rejects rows missing required numeric fields.
5. Dedupe by symbol keeps highest-quality row.

## Ranking Engine

- Filters rows by selected strategy mode:
  - **Early Setup**: in range (`minChange..maxChange`) + min RVol.
  - **Momentum**: breakout/breakdown thresholds + min RVol + max stretch.
  - **Manual Range**: in range + min RVol.
- Score composition:
  - RVol 45%
  - Total Trades 35%
  - Change behavior 20% (edge proximity for Early Setup, absolute move otherwise)
- Returns ranked top N list with exclusion counters and rationale.

## UI Flow

`Paste HTML / Upload Screenshot -> Extract -> Rank -> Pick Candidate -> View SL/TP`

- Input modes:
  - Compact 40px paste field
  - Screenshot upload via Tesseract OCR
- Controls:
  - Mode selector
  - Numeric thresholds
  - Top N
- Output:
  - Validation summary (`valid`, `excluded`, `source`)
  - Ranked candidate cards
  - Candidate-specific trade setup card with SL/TP

## Component and Style Hierarchy

- `src/app/layout.tsx`
  - Registers global Geist font variables and root typography defaults.
- `src/app/globals.css`
  - Defines background/foreground CSS variables and Tailwind theme bindings.
- `src/app/page.tsx`
  - Implements UI composition and all current surface/control patterns:
    - Header/title block
    - Strategy controls card
    - Extraction input card
    - Extraction summary card
    - Ranked candidates list card
    - Trade setup and TP/SL ladder card
