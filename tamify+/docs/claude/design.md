# Tamify design system — "Indigo & Saffron"

Professional, calm, Tamil-first. Light by default, dark via `.dark` on `<html>`
(toggle: `src/components/ThemeToggle.tsx`). Tokens + utilities live in `src/index.css`.

## Hard rules
- **No raw colours.** Never `#hex`, `text-white`, `bg-black`, `gray-*`, or inline
  `style={{ color: '#…' }}`. Use tokens (below) so both themes work. Exceptions:
  `text-white` on `brand-gradient`; modal backdrop `bg-black/50 backdrop-blur-sm`.
- **Do not change behaviour:** no logic, state, handlers, props, or element `id`s
  (tests and scripts rely on ids). Markup/layout/classes/copy styling only.
- Keep every feature reachable; don't delete buttons. You may regroup them
  (e.g. secondary actions into a row of ghost buttons).

## Tokens (Tailwind classes)
| Role | Classes |
|---|---|
| Page / cards / insets | `bg-bg`, `bg-surface` (cards), `bg-surface-2` (inset wells), `bg-surface-3` (pressed/chips) |
| Document sheets (letter previews) | `bg-paper` + `text-paper-ink` — stays light in dark mode, like real paper |
| Borders | `border-line` (default), `border-line-strong` (inputs, emphasis) |
| Text | `text-ink` (primary), `text-ink-2` (secondary), `text-muted` (hints, meta) |
| Brand | `primary` indigo (`bg-primary text-on-primary`, `bg-primary-soft text-primary`), `accent` saffron (highlights, badges, Tamil flourishes — sparingly) |
| Status | `success`, `warning`, `danger`, `info` each with `-soft` background |
| Hover overlay | `hover:bg-ink/5` |

## Components (utilities in index.css)
- Cards: `card` (radius 1rem, soft shadow), padding `p-5 sm:p-6`; inner wells `card-inset p-4`.
- Buttons: `btn` + one of `btn-primary | btn-secondary | btn-ghost | btn-success | btn-accent | btn-danger`, size `btn-sm`.
  **One `btn-primary` per view** (the main action). Exports: the tab's main export
  is primary, the other format `btn-secondary`. Utilities (copy/share/txt/listen) = `btn-ghost btn-sm`.
- Inputs/selects/textareas: `input`; labels: `label`.
- Badges: `chip-primary | chip-accent | chip-success | chip-danger | chip-muted`.
- Headings: `section-title`; small caps label: `eyebrow` (the ONLY place uppercase is allowed).
- Tamil body text: `tamil` class (Noto Sans Tamil), `leading-relaxed`.
- Brand moments: `brand-gradient` (logo tile, hero strip), `kolam-dots` texture (subtle, hero only).

## Typography & copy
- Default font is sans (Plus Jakarta + Noto Sans Tamil). **Monospace only** for codes,
  numbers, file names, G.O. numbers, sizes (`font-mono text-xs`).
- Remove `uppercase tracking-wider font-black` styling everywhere except `eyebrow`.
  Weights: titles `font-bold`, buttons `font-semibold`, body normal.
- Bilingual labels: Tamil first, English as a quieter secondary span, e.g.
  `<span>மாற்றுக</span> <span className="text-muted font-normal">Convert</span>`
  — not "மாற்றுக (CONVERT)" in caps. Keep existing wording; just restyle.

## Layout & feel
- Spacing scale: gaps `gap-3`/`gap-4`/`gap-6`; sections `space-y-6`.
- Rounded everything: cards `rounded-2xl` (via `card`), controls `rounded-xl`, chips full.
- Empty states: centred, icon inside `w-14 h-14 rounded-2xl bg-primary-soft text-primary`, title `text-ink font-semibold`, hint `text-muted text-sm`.
- Motion: `transition-colors`/`transition-all duration-150`; no flashing/neon glows.
- Mobile first (Android WebView ~360–412px): tap targets ≥ 40px, no horizontal
  overflow, stack columns below `lg`.
- Must look right in **both** themes — check screenshots light and dark.

## Screenshot tool
Dev server: http://localhost:5173 (already running, HMR). Do not start another.
`node D:/re-suite/temp/claude/s/075198886908/scratchpad/shot/shoot.mjs <outDir> <light|dark> <width> <screens>`
Screens: `convert-empty, convert-result, excel, reply, batch, reader, organizer, searchable`.
View PNGs with the Read tool. Use your own `<outDir>`.
