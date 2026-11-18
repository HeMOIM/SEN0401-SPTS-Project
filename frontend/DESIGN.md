---
version: alpha
name: ClauseTrail Clause Trail
description: Each policy's history drawn as rows of its own clauses; one accent means "this differs", and every control is drawn by the app, never left to browser defaults.
colors:
  primary: "#16191C"
  primary-hover: "#2B3036"
  on-primary: "#FFFFFF"
  page: "#FFFFFF"
  band: "#F0F2EF"
  shade: "#E3E6E2"
  hairline: "#D5D9DD"
  ink: "#16191C"
  muted: "#5B6166"
  tick: "#7A8185"
  tick-clause: "#6E757A"
  accent: "#B93C0B"
  accent-tint: "#FBE6DC"
  on-accent: "#FFFFFF"
  dark-page: "#121417"
  dark-band: "#1B1F23"
  dark-hairline: "#30363D"
  dark-ink: "#E7EAED"
  dark-muted: "#A3AAB2"
  dark-tick: "#7E868F"
  dark-accent: "#F07A4A"
  dark-accent-tint: "#3A2219"
typography:
  display:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 2rem
    fontWeight: 700
    lineHeight: 1.19
  verdict:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 3rem
    fontWeight: 700
    lineHeight: 1.08
  h1-answer:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 1.875rem
    fontWeight: 700
    lineHeight: 1.2
  h2:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 1.1875rem
    fontWeight: 700
    lineHeight: 1.37
  h3:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 1rem
    fontWeight: 700
    lineHeight: 1.5
  body:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 1.0625rem
    fontWeight: 400
    lineHeight: 1.53
  clause:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 1.0625rem
    fontWeight: 400
    lineHeight: 1.59
  label:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 0.875rem
    fontWeight: 600
    lineHeight: 1.43
  data:
    fontFamily: Atkinson Hyperlegible Mono
    fontSize: 0.8125rem
    fontWeight: 400
    lineHeight: 1.54
  hash-group:
    fontFamily: Atkinson Hyperlegible Mono
    fontSize: 1.125rem
    fontWeight: 600
    lineHeight: 1.44
  notice:
    fontFamily: Atkinson Hyperlegible Next
    fontSize: 0.9375rem
    fontWeight: 400
    lineHeight: 1.47
rounded:
  control: 2px
  popover: 4px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xxl: 32px
  xl: 48px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: 12px 20px
    height: 44px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: 44px
  button-secondary-hover:
    backgroundColor: "{colors.band}"
    textColor: "{colors.ink}"
  field:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: 48px
  field-border:
    backgroundColor: "{colors.tick}"
    width: 1.5px
  control-disabled:
    backgroundColor: "{colors.band}"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
  field-hint:
    backgroundColor: "{colors.page}"
    textColor: "{colors.muted}"
  select-trigger:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: 48px
  popover:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.popover}"
    padding: 4px
  option-focused:
    backgroundColor: "{colors.band}"
    textColor: "{colors.ink}"
  option-selected:
    backgroundColor: "{colors.shade}"
    textColor: "{colors.ink}"
  checkbox-checked:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    size: 18px
  tab-selected:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
  trail:
    backgroundColor: "{colors.band}"
    textColor: "{colors.ink}"
    padding: 8px 12px
  tick:
    backgroundColor: "{colors.tick-clause}"
    width: 2px
    height: 20px
  tick-changed:
    backgroundColor: "{colors.accent}"
    width: 3px
    height: 44px
  trail-baseline:
    backgroundColor: "{colors.tick}"
    height: 1px
  tick-selected:
    backgroundColor: "{colors.shade}"
    textColor: "{colors.ink}"
  notice:
    backgroundColor: "{colors.band}"
    textColor: "{colors.ink}"
    padding: 12px 16px
  in-range:
    backgroundColor: "{colors.shade}"
    textColor: "{colors.ink}"
  word-added:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.ink}"
  word-removed:
    backgroundColor: "{colors.page}"
    textColor: "{colors.muted}"
  hash-mismatch:
    backgroundColor: "{colors.page}"
    textColor: "{colors.accent}"
  quote:
    backgroundColor: "{colors.band}"
    textColor: "{colors.ink}"
    padding: 12px 16px
  toast:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.popover}"
  divider:
    backgroundColor: "{colors.hairline}"
    height: 1px
  dark-page-surface:
    backgroundColor: "{colors.dark-page}"
    textColor: "{colors.dark-ink}"
  dark-trail:
    backgroundColor: "{colors.dark-band}"
    textColor: "{colors.dark-ink}"
  dark-meta:
    backgroundColor: "{colors.dark-band}"
    textColor: "{colors.dark-muted}"
  dark-word-added:
    backgroundColor: "{colors.dark-accent-tint}"
    textColor: "{colors.dark-ink}"
  dark-hash-mismatch:
    backgroundColor: "{colors.dark-page}"
    textColor: "{colors.dark-accent}"
  dark-divider:
    backgroundColor: "{colors.dark-hairline}"
    height: 1px
  dark-tick:
    backgroundColor: "{colors.dark-tick}"
    height: 10px
---

## Overview

ClauseTrail tracks the privacy policies and terms of apps students use. North star: each
document's history is one picture made of its own clauses; every change, answer and proof is a
place on that picture, and every place is also said in plain words.

The **trail** is the identity and the working surface: one row per version (newest on top);
one character scale per document, so each row's 1px baseline (#7A8185) ends where its document
ends; every clause is a 2x20px tick (#6E757A, 4.2:1 on band) at the position where it starts, so
the gaps show clause length. Accented ticks (3x44px) always describe the comparison on screen:
with a From/To pair picked, the To row accents the clauses added or changed in that comparison and
the From row the clauses removed or changed (their old side); rows outside the pair dim their
ticks to 30% and keep their own changes since the version before. With no pair, every row accents
its changes since the version before. On Answer the oldest version read is the baseline (no
accents) and each later row accents its changes against the row below it. A 1px accent connector
joins a changed clause to its old position in the row directly below (adjacent, undimmed rows
only), so a change reads as one trail across versions. Accented ticks are focusable: each names
its clause in a tooltip and jumps to its row in the change list. A selected tick keeps its accent
and gains a 2px ink cap and a shade column the height of its row. Each published row of a
comparable document carries an 18px compare toggle; a 2px ink bracket in the left gutter joins
From and To. The trail appears full on the Service page, as a one-line strip per app on Home, as
a cropped evidence map on Answer and as a single row with an end-cap on Verify.

Tone: quiet, precise, medium-dense, serious. A tool, laptop first (1440x900), complete on phones
(375). The first screen of every tool page is the content itself; no explanatory hero.

**Every control is drawn by the app.** No native browser widget is ever visible: selects, date
pickers, checkboxes, radios, file inputs, tabs, disclosures, dialogs, tooltips, scrollbars,
progress, autofill and text selection are all styled or replaced (see Components).

## Colors

- **Ink (#16191C)** text, primary buttons, focus ring, selection bar. **Muted (#5B6166)** dates,
  counts, hints (6.3:1 on white, 5.57:1 on band). **Page (#FFFFFF)**, **band (#F0F2EF)** behind
  the trail, quotes and hover, **shade (#E3E6E2)** for in-range and selected options and the
  selected tick's column, **hairline (#D5D9DD)** dividers and control borders at rest.
  **Tick (#7A8185)** trail baselines and field borders; **tick-clause (#6E757A)** clause ticks
  (4.2:1 on band).
- **Accent (#B93C0B)** means one thing: *this differs* - changed ticks and their connectors (a
  selected changed tick stays accent; it is never recoloured ink), the added-word tint
  (#FBE6DC with ink text), mismatching hash groups. Never on buttons, links or decoration; never
  as text on shade (4.49:1).
- Proof states are words plus a square: Anchored = ink filled square; Anchor pending = dashed
  square; Not anchored = hollow muted square; Mismatch = accent + "≠".
- Dark scheme (prefers-color-scheme: dark) uses the `dark-*` tokens.

## Typography

- **Atkinson Hyperlegible Next** (variable, @fontsource-variable/atkinson-hyperlegible-next) for
  everything readable: display 32/38 bold, answer title 30/36, body 17/26, quoted clauses 17/27
  (evidence is never smaller than the text explaining it), labels 14/20 semibold, verdict 48/52.
- **Atkinson Hyperlegible Mono** (@fontsource-variable/atkinson-hyperlegible-mono) for ids
  (`v7-c41`), version numbers, dates in data, counts and hashes: 13/20; Verify hash groups 18/26
  semibold. Tabular figures everywhere numbers line up.
- Notice 15/22 regular (the ask bar's one-version notice). Prose uses proportional figures; mono
  and data cells keep tabular figures. Dates never break: day, month and year are joined by
  non-breaking spaces, and so is a following "(v7)".
- Sentence case. No all-caps labels, no tracked eyebrows.

## Layout

- 48px page margins (16px on phones), content up to 1344px, left aligned, 8px grid.
- Top bar 56px: wordmark, app search (280px), "Verify" and "Review" links; current page marked
  by a 3px ink underline.
- Service: header (app name, document tabs, policy link) -> one-line key with the fixed since
  slot -> trail (instruction line, then the newest 5 rows, 3 on phones, older behind "Show N
  earlier versions") -> ask bar directly under the trail (the one-version notice directly above
  its field) -> change list (rows separated by 24px of space; by category, one 1px rule above
  each heading). Trail row (76px): meta 200 (toggle, date, From/To; vN) | strip (flex, ~65% of
  the width) | counts 200 (clause count, change counts, proof word, Verify link); a 16px gutter on
  the left holds the From/To bracket. Three alignment lines: content left, strip start, strip end.
  At 390 a row is <= 96px: toggle + date line with proof word and a quiet Verify text link (44px
  hit area), full-width strip, one line of counts and categories; rows 16px apart, the bracket 8px
  in from the screen edge.
- Answer: context link, question (h1), answer sentences, quoted clauses, disclaimer; evidence map
  as a 420px sticky right column at 1440, after the quotes at 375.
- Verify: one instrument column (max 760px) then the result. Review: one queue column (max
  960px).

## Elevation & Depth

Flat. Depth only for floating layers (select listbox, date popover, concept picker, dialog,
toast, tooltip): 1px hairline border + `0 8px 24px rgba(22,25,28,.14)`. No other shadows.

## Shapes

2px radius on controls and the trail band, 4px on floating layers, square ticks, squares for proof
states. Nothing pill-shaped, nothing circular except the focus of a radio dot.

## Components

All built from accessible headless primitives (react-aria-components) and styled with the tokens;
no native browser rendering is visible.

- `button-primary` / `button-secondary` - 44px, 2px radius, 1.5px ink stroke on secondary.
  Hover: primary-hover / band. Pressed (pointer): the button scales to 0.98 in 80ms; a keyboard
  press shows no scale, so the focus ring never moves. Disabled (`control-disabled`): band
  background, muted text, solid hairline border, reason text - never faded, never dashed. Buttons
  in a row with fields are 48px tall.
  Loading: label changes ("Asking..."), width fixed, no spinner glyph.
- `field` - text input / textarea: 48px, 1.5px #7A8185 border at rest (>= 3:1), ink when focused, 2px
  ink focus ring with 2px offset; placeholder muted; label above (14px semibold), hint below
  (`field-hint`), error below in ink with a "!" square. Autofill keeps page colours.
- `select-trigger` + `popover` + `option-*` - custom listbox (select-only combobox pattern):
  trigger shows value + a drawn chevron; listbox opens below, 4px radius, options 40px, focused
  option band, selected option shade + check mark; type-ahead, Home/End, Escape closes.
- Date field - segmented date input with a calendar popover (grid of days, month switch, today
  marked by an underline, selected day ink fill). Used for the "A date..." choice of "since".
- Checkbox - 18px square, 1.5px ink stroke; checked = ink fill with a drawn check; indeterminate
  bar. Radio / segmented choice - two or more 44px keys joined inside the 1.5px field border, 1px
  dividers; the selected key is ink with page-coloured text (Verify source: Tracked copy | Upload
  a file; change list order).
- Tabs - document switch: text tabs with a 3px ink underline; arrow keys move between tabs.
- File drop zone - dashed 1.5px band area, "Drop a .txt or .html file, or choose one"; the
  file name and size appear as a row with a remove button.
- Dialog - confirm and reject-reason dialogs: centered, 4px radius, title, body, two buttons,
  focus trapped, Escape closes. Toast - ink background, white text, bottom-left, 4s, aria-live.
- Tooltip - for truncated hashes and shortcut hints: ink background, 13px, appears on hover and
  focus after 400ms. Tick tooltips sit 8px above their row's strip column (above the whole row on
  phones, where the date line is over the strip), inside the strip column's x-range, and flip
  below only when there is no room: they never cover their own row label or a link.
- `notice` - the one honest blocking state of the ask bar (one published version, nothing to
  compare yet): band background, 4px ink bar at the left, 15/22 ink text, directly above the
  question field; Ask is disabled with the notice as its reason.
- Demo notice - under /demo only (the demo with fictional apps): a slim band strip on top of the top
  bar, the notice's 4px ink bar and 15/22 ink text ("Demo with fictional apps. Not real companies'
  terms.") and a "Go to the live tracker" link. The demo's Review starts with a "Demo website"
  section in the queue's row style.
- Disclosure - "Show report" rows with a drawn chevron that rotates 90 degrees.
- Progress - 2px ink line under the ask bar; review progress = two segments (decided / pending).
- Skeleton - dashed placeholder rows in the trail and grey bars for text while loading.
- Scrollbars - thin, tick-coloured thumb on band track (scrollbar-color + webkit fallback).
- ::selection - shade background with ink text. Focus - 2px ink ring, 2px offset, everywhere.
- `trail`, `tick`, `tick-changed`, `trail-baseline`, `tick-selected`, `in-range` - see Overview;
  the SVG is aria-hidden and each row carries a text summary. Compare toggle - the Checkbox look
  (18px, 1.5px ink stroke; picked = ink fill + drawn check) at the left of each published row's
  meta column, "From"/"To" next to the date when picked; the whole date cell is the hit area
  (>= 24px, 44px on phones), Enter/Space on the focused row toggles it. "Select two versions to
  compare them." sits directly above the rows on the toggle column. The since range never
  reflows: its caption has a fixed slot in the key line and its cut is a 2px ink line drawn
  between rows.
- `word-added` / `word-removed` - inside modified clauses: added words on accent tint with a 2px
  ink underline and hidden "Added:"; removed words struck, muted, hidden "Removed:".
- `quote` - quoted clause: band background, 3px ink rule at left, meta line in data type.

## Motion

Every movement says something about the record: a clause appears, a change differs, a version is
being read, the same picture goes deeper. Nothing decorative: no bounce, no parallax, no idle loop
except while something is genuinely in progress.

- Tokens (the DESIGN.md token schema has no motion group, so they live in this table; tokens.css
  mirrors it as `--<token>` and tokens.test.ts checks both):

  | Token | Value | Used for |
  | --- | --- | --- |
  | `ease-enter` | `cubic-bezier(0.2, 0, 0, 1)` | everything that enters or moves |
  | `ease-progress` | `linear` | progress, draws, exits |
  | `duration-press` | `80ms` | pressed buttons, a hovered tick growing, the page being left |
  | `duration-fade` | `120ms` | exits, colour cross-fades of ticks, caps, label swaps |
  | `duration-tick` | `160ms` | rising ticks, the baseline draw, drawn checks and strokes |
  | `duration-state` | `160ms` | toggles, dimming, the bracket, popovers, dialogs, toasts |
  | `duration-move` | `240ms` | glides, the page rise, shared elements |
  | `duration-sequence` | `400ms` | the cap for any sequence, staggers included |
  | `stagger-tick` | `40ms` | rows, ticks, sentences and hash groups in reading order |
  | `duration-sweep` | `600ms` | the band sweep that marks where a jump landed (exception) |
  | `duration-scan` | `900ms` | one scan pass while an answer is read (repeats only then) |

  A sequence never runs past 400ms: staggers are capped. The sweep and the scan are the two named
  exceptions.
- Only transform, opacity, clip-path and stroke-dashoffset animate (plus view transitions). Colour
  and border changes on hover, focus and selection are instant. Focus rings never animate.
- Motion never delays input or content: every page is usable on its first paint, nothing waits for
  an animation, and the ask field never moves.
- Route continuity (view transitions): forward pages rise 8px and fade in, back pages settle from
  8px above; the browser's own Back is a plain cross-fade; document tabs cross-fade the panel only.
  Shared elements: a Home row strip becomes the app's newest trail row; the asked question becomes
  the answer's heading and goes back into the field on "Change the question". The top bar stays
  live.
- Trail: on first paint each row's baseline draws left to right (160ms) and its changed ticks rise
  as the line reaches them (rows 40ms apart, the newest three staggered; the whole paint ends by
  400ms). A compare pick draws the toggle's check, cross-fades accented ticks (120ms), glides the
  bracket and fades rows outside the pair to 30%. A hovered or focused changed tick grows 4px from
  its baseline (80ms). While an answer is read, a 1px ink scan line passes across the in-range
  strips.
- Lists keep identity: the change list's order switch, Home's filter and Review's decisions glide
  the rows that stay; leaving rows fade and collapse. A jump to a change or quote sweeps a band
  across it from left to right.
- Controls: checks draw, radio dots scale from the centre, one tab underline and one segmented
  ink thumb slide between options, popovers drop 4px into place, dialogs scale from 0.98, toasts
  rise 8px, chevrons rotate, Copy swaps to a drawn check and "Copied" for 1.5s.
- Review's tracked apps: a followed re-crawl's status rises 4px into place under its row with the
  progress line running while the run is queued or fetching; each document's new result fades in
  where the old words were (120ms), and a new version's accent tick rises like a trail tick. The
  status keeps its room when the run ends, so the results never jump.
- prefers-reduced-motion: every state is final at once and view transitions do not animate.

## Do's and Don'ts

- Do say everything in words next to any mark: counts, proof state, "Outside 'since'".
- Do keep dashed outlines for pending / not published / drop zones only.
- Do align to three vertical lines on the Service page: content left, strip start, strip end.
- Do keep one accent meaning "differs"; do keep every state of every control designed (default,
  hover, focus-visible, pressed, selected, disabled with reason, loading, empty, error).
- Do respect prefers-reduced-motion: no transitions, no animations, no view-transition animation;
  lines, ticks and numbers appear final.
- Don't leave any native control visible (no browser select arrow, date picker, file button,
  checkbox or scrollbar look).
- Don't use cards with shadows, pills, gradients, emoji, icon sets, crypto imagery, green
  "verified" badges, colour per ontology kind, or explanatory heroes on tool screens.
- Don't add product features; the screens and data are fixed by the proposal.
