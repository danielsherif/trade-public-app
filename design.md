# Public Trade Advisor Design Guidelines

This document defines the exact UI style used in the Public Trade Advisor and how any AI agent should reproduce it.

## 1) Design Intent

- Keep the interface clean, dense, and practical for active trading workflows.
- Favor readability and speed over decorative visuals.
- Use low-contrast neutrals for structure, then reserve strong color for state and meaning.
- Build every screen as stacked white cards on a soft slate page background.

## 2) Core Stack and Styling Approach

- Framework: Next.js App Router.
- Styling: Tailwind CSS v4 utility classes (no separate component library).
- Fonts: Geist Sans as primary UI font, Geist Mono available for code-like values when needed.
- Charting: Recharts with simple, low-noise configuration.

## 3) Color System

### Base tokens

- Page background: `slate-50` (or `--background: #f8fafc` in light mode).
- Primary text: `slate-900`.
- Secondary text: `slate-600`.
- Tertiary/meta text: `slate-500`.
- Surface/card background: `white`.
- Border color: default Tailwind border (`border` class, neutral gray).

### Functional colors

- Primary action / active state: `slate-900` background with white text.
- Positive values: `emerald-600`.
- Negative values: `red-600`.
- Selected card background hint: `slate-50`.

### Dark mode behavior

- Global CSS includes a system dark-mode token swap.
- In this app, most explicit utility classes are tuned for the light experience; keep light mode as the visual source of truth unless doing a dedicated dark-mode pass.

## 4) Typography

- App title: `text-2xl font-bold`.
- Section titles: `text-sm font-semibold`.
- Body/supporting copy: `text-sm text-slate-600`.
- Form labels and dense metrics: `text-xs`.
- Keep typography compact; avoid large headline scales beyond the page title.

## 5) Layout Rules

- Root container: `min-h-screen bg-slate-50 text-slate-900`.
- Main content width: centered with `mx-auto max-w-5xl`.
- Page spacing: `px-4 py-8`.
- Vertical rhythm between major sections: `space-y-5`.
- Responsive grids:
  - Control groups: `grid gap-3 md:grid-cols-3` or `md:grid-cols-4`.
  - Two-column detail areas: `grid gap-4 md:grid-cols-2`.

## 6) Surface and Card Pattern

Every major module is a card:

- Base card class: `rounded-lg border bg-white p-4`.
- Info/summary cards may add text tone classes directly (`text-xs text-slate-600`).
- Empty states use dashed borders: `rounded-md border border-dashed p-3 text-xs text-slate-600`.

Do not introduce heavy shadows, gradients, or glassmorphism. The style is intentionally flat and crisp.

## 7) Input and Control Patterns

### Labels and fields

- Labels are compact and stacked: `label` with `text-xs`.
- Inputs/selects use:
  - `mt-1 w-full rounded-md border px-2 py-2`
- Numeric fields keep browser-native number behavior.

### Primary buttons

- Action buttons:
  - `rounded-md bg-slate-900 px-3 py-2 text-sm text-white`
- Width behavior:
  - Full-width when aligned in grid cells (`w-full`).
  - Intrinsic width when inline action is clearer.

### Mode toggle buttons

- Active state:
  - `bg-slate-900 text-white`
- Inactive state:
  - `bg-slate-100`
- Shared shell:
  - `rounded-md px-3 py-2 text-sm`

### Textarea behavior

- Keep the HTML/text paste area intentionally compact:
  - `h-[40px] max-h-[40px] w-full resize-none rounded-md border px-2 py-2 text-xs`

## 8) Data Display Patterns

### Candidate list rows

- Render each candidate as a full-width selectable button-card:
  - `w-full rounded-md border p-3 text-left`
- Selected row adds:
  - `border-slate-900 bg-slate-50`
- Internal structure:
  - Header row with rank/symbol and score.
  - Metric row for price/change/RVol/trades.
  - Risk row for SL/TP.
  - Reason row in lower-emphasis text.

### Metric mini-cards

- Use compact 3-up grid with:
  - `rounded-md border p-2 text-xs`
- Label text subdued (`text-slate-500`), value emphasized (`font-semibold`).

### Scroll regions

- For ladders/lists with many rows:
  - `max-h-48 overflow-y-auto rounded border p-2`

## 9) Chart Style (Recharts)

- Keep charts minimal and readable:
  - No heavy decorations or dense grid styling.
- Current line color: `#6366f1`.
- Reference line for entry price:
  - Neutral gray, dashed (`strokeDasharray="4 3"`).
- Tooltip value format includes currency suffix (`EGP`).

## 10) Interaction and Feedback Guidelines

- Always show immediate status messaging after extraction/ranking.
- Loading state copy is short and plain (for example: "Extracting screenshot data...").
- Empty/filter-result states should explain what to change next.
- Keep interactions single-click and direct; avoid multi-step dialogs.

## 11) Content Tone Guidelines

- Use short, operational phrasing.
- Prioritize action verbs: "Extract", "Re-rank", "Upload", "Enter".
- Keep explanatory text concise and practical; avoid marketing language.

## 12) Reusable Class Recipes

Use these recipes to stay style-consistent:

- `pageShell`: `min-h-screen bg-slate-50 text-slate-900`
- `mainContainer`: `mx-auto max-w-5xl space-y-5 px-4 py-8`
- `sectionCard`: `rounded-lg border bg-white p-4`
- `fieldLabel`: `text-xs`
- `fieldInput`: `mt-1 w-full rounded-md border px-2 py-2`
- `primaryButton`: `rounded-md bg-slate-900 px-3 py-2 text-sm text-white`
- `toggleButton`: `rounded-md px-3 py-2 text-sm`
- `candidateCard`: `w-full rounded-md border p-3 text-left`
- `candidateCardSelected`: `border-slate-900 bg-slate-50`
- `emptyState`: `rounded-md border border-dashed p-3 text-xs text-slate-600`

## 13) Agent Rules for New UI Work

When adding or modifying UI in this project, an AI agent should:

1. Start from existing class recipes before inventing new patterns.
2. Preserve compact spacing and `text-xs`/`text-sm` density in controls and data-heavy regions.
3. Keep card hierarchy and section ordering clear: controls -> extraction input -> summary -> ranked output -> detail.
4. Reuse semantic color mapping:
   - Neutral for structure
   - Emerald for positive
   - Red for negative
5. Prefer straightforward borders and spacing over visual effects.
6. Match existing copy voice: short, practical, and action-oriented.

## 14) Do / Don’t

### Do

- Use white cards on a slate page background.
- Keep forms compact and aligned in simple grids.
- Use clear selected states for interactive list items.
- Keep chart and table-like visual elements minimal.

### Don’t

- Add bright accent palettes unrelated to trading meaning.
- Introduce oversized typography or oversized spacing.
- Use shadow-heavy components, blur effects, or gradient-heavy surfaces.
- Create inconsistent button styles for similar actions.
