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
    backgroundColor: "{colors.tick}"
    width: 2px
    height: 16px
  tick-changed:
    backgroundColor: "{colors.accent}"
    width: 3px
    height: 40px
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
one character scale per document, so each row's hairline baseline ends where its document ends;
every clause is a thin 2px tick at the position where it starts, so the gaps show clause length.
Clauses that changed since the previous published version stand tall (40px) in the accent and are
focusable: each names its clause in a tooltip and jumps to its row in the change list. A 2px ink
bracket in the left gutter joins the two versions being compared. The trail appears full on the Service page, as a
one-line strip per app on Home, as a cropped evidence map on Answer and as a single row with an
end-cap on Verify.

Tone: quiet, precise, medium-dense, serious. A tool, laptop first (1440x900), complete on phones
(375). The first screen of every tool page is the content itself; no explanatory hero.

**Every control is drawn by the app.** No native browser widget is ever visible: selects, date
pickers, checkboxes, radios, file inputs, tabs, disclosures, dialogs, tooltips, scrollbars,
progress, autofill and text selection are all styled or replaced (see Components).

## Colors

- **Ink (#16191C)** text, primary buttons, focus ring, selection bar. **Muted (#5B6166)** dates,
  counts, hints (6.3:1 on white, 5.57:1 on band). **Page (#FFFFFF)**, **band (#F0F2EF)** behind
  the trail, quotes and hover, **shade (#E3E6E2)** for in-range and selected options,
  **hairline (#D5D9DD)** dividers and control borders at rest.
- **Accent (#B93C0B)** means one thing: *this differs* - changed ticks, the added-word tint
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
- Sentence case. No all-caps labels, no tracked eyebrows.

## Layout

- 48px page margins (16px on phones), content up to 1344px, left aligned, 8px grid.
- Top bar 56px: wordmark, app search (280px), "Verify" and "Review" links; current page marked
  by a 3px ink underline.
- Service: header (app name, document tabs, policy link) -> one-line key -> trail (newest 5 rows,
  3 on phones, older behind "Show N earlier versions") -> ask bar directly under the trail ->
  change list. Trail row (72px): meta 200 (date, vN, From/To) | strip (flex, ~65% of the width)
  | counts 200 (clause count, change counts, proof word, Verify link); a 16px gutter on the left
  holds the From/To bracket. Three alignment lines: content left, strip start, strip end. At 390 a
  row is <= 96px: date line with proof word and a quiet Verify text link (44px hit area), full-width
  strip, one line of counts and categories.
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
  Hover: primary-hover / band. Pressed: content 1px down. Disabled (`control-disabled`): band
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
  bar. Radio / segmented choice - two or more 44px segments with a 3px ink underline on the
  selected one (Verify source: Tracked copy | Upload a file).
- Tabs - document switch: text tabs with a 3px ink underline; arrow keys move between tabs.
- File drop zone - dashed 1.5px band area, "Drop a .txt or .html file, or choose one"; the
  file name and size appear as a row with a remove button.
- Dialog - confirm and reject-reason dialogs: centered, 4px radius, title, body, two buttons,
  focus trapped, Escape closes. Toast - ink background, white text, bottom-left, 4s, aria-live.
- Tooltip - for truncated hashes and shortcut hints: ink background, 13px, appears on hover and
  focus after 400ms. Disclosure - "Show report" rows with a drawn chevron that rotates 90 degrees.
- Progress - 2px ink line under the ask bar; review progress = two segments (decided / pending).
- Skeleton - dashed placeholder rows in the trail and grey bars for text while loading.
- Scrollbars - thin, tick-coloured thumb on band track (scrollbar-color + webkit fallback).
- ::selection - shade background with ink text. Focus - 2px ink ring, 2px offset, everywhere.
- `trail`, `tick`, `tick-changed`, `in-range` - see Overview; the SVG is aria-hidden and each row
  carries a text summary.
- `word-added` / `word-removed` - inside modified clauses: added words on accent tint with a 2px
  ink underline and hidden "Added:"; removed words struck, muted, hidden "Removed:".
- `quote` - quoted clause: band background, 3px ink rule at left, meta line in data type.

## Do's and Don'ts

- Do say everything in words next to any mark: counts, proof state, "Outside 'since'".
- Do keep dashed outlines for pending / not published / drop zones only.
- Do align to three vertical lines on the Service page: content left, strip start, strip end.
- Do keep one accent meaning "differs"; do keep every state of every control designed (default,
  hover, focus-visible, pressed, selected, disabled with reason, loading, empty, error).
- Do respect prefers-reduced-motion: no transitions; lines, ticks and numbers appear final.
- Don't leave any native control visible (no browser select arrow, date picker, file button,
  checkbox or scrollbar look).
- Don't use cards with shadows, pills, gradients, emoji, icon sets, crypto imagery, green
  "verified" badges, colour per ontology kind, or explanatory heroes on tool screens.
- Don't add product features; the screens and data are fixed by the proposal.
