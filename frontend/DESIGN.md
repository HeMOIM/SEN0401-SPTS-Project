---
version: alpha
name: ClauseTrail Redline
description: A privacy-terms tracker that reads like a marked-up legal document - redline edits, highlighter evidence and a notary seal for on-chain proof.
colors:
  primary: "#172033"
  primary-hover: "#24314D"
  on-primary: "#FFFFFF"
  paper: "#F6F7F9"
  surface: "#FFFFFF"
  ink: "#172033"
  ink-muted: "#5A6475"
  rule: "#D9DEE5"
  redline: "#B3261E"
  redline-wash: "#FBE9E7"
  insert: "#11724B"
  insert-wash: "#E3F3EA"
  highlighter: "#FFE066"
  kind-data: "#3B5BA9"
  kind-purpose: "#8A4FB0"
  kind-recipient: "#9C4F17"
  kind-retention: "#2E7470"
  kind-right: "#4D7A2A"
  dark-paper: "#0F1420"
  dark-surface: "#161C2B"
  dark-ink: "#E8ECF3"
  dark-ink-muted: "#9AA4B5"
  dark-rule: "#2A3346"
  dark-redline: "#F2817A"
  dark-insert: "#5CC99A"
typography:
  display:
    fontFamily: Source Serif 4
    fontSize: 2.5625rem
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  h1:
    fontFamily: Source Serif 4
    fontSize: 2.125rem
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  h2:
    fontFamily: Public Sans
    fontSize: 1.4375rem
    fontWeight: 650
    lineHeight: 1.25
  h3:
    fontFamily: Public Sans
    fontSize: 1.1875rem
    fontWeight: 600
    lineHeight: 1.3
  body-md:
    fontFamily: Public Sans
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.55
  body-sm:
    fontFamily: Public Sans
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: Public Sans
    fontSize: 0.8125rem
    fontWeight: 600
    lineHeight: 1.3
  clause:
    fontFamily: Source Serif 4
    fontSize: 1.0625rem
    fontWeight: 400
    lineHeight: 1.65
  hash:
    fontFamily: IBM Plex Mono
    fontSize: 0.8125rem
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"zero\" 1"
rounded:
  tag: 4px
  control: 6px
  sheet: 10px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  xxl: 64px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: 12px 18px
    height: 44px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: 44px
  button-destructive:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.redline}"
    rounded: "{rounded.control}"
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    padding: 24px
  page:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  meta-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-muted}"
  divider:
    backgroundColor: "{colors.rule}"
    height: 1px
  diff-removed:
    backgroundColor: "{colors.redline-wash}"
    textColor: "{colors.redline}"
  diff-added:
    backgroundColor: "{colors.insert-wash}"
    textColor: "{colors.insert}"
  evidence-highlight:
    backgroundColor: "{colors.highlighter}"
    textColor: "{colors.ink}"
  seal-match:
    backgroundColor: "{colors.insert}"
    textColor: "{colors.on-primary}"
  seal-mismatch:
    backgroundColor: "{colors.redline}"
    textColor: "{colors.on-primary}"
  tag-data:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.kind-data}"
    rounded: "{rounded.tag}"
  tag-purpose:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.kind-purpose}"
    rounded: "{rounded.tag}"
  tag-recipient:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.kind-recipient}"
    rounded: "{rounded.tag}"
  tag-retention:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.kind-retention}"
    rounded: "{rounded.tag}"
  tag-right:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.kind-right}"
    rounded: "{rounded.tag}"
  dark-page:
    backgroundColor: "{colors.dark-paper}"
    textColor: "{colors.dark-ink}"
  dark-sheet:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-ink}"
  dark-meta-text:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-ink-muted}"
  dark-divider:
    backgroundColor: "{colors.dark-rule}"
    height: 1px
  dark-diff-removed:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-redline}"
  dark-diff-added:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-insert}"
---

## Overview

ClauseTrail shows what changed in the privacy terms of apps students use, quotes the exact clauses,
and proves on Ethereum that a version existed. The subject's own vernacular drives the look:

- **Redline.** Legal documents are compared with redlines: removed words struck through in red,
  inserted words underlined in green. Every change in ClauseTrail is shown this way, down to the word
  for modified clauses.
- **Highlighter.** When an answer cites a clause, the cited words are marked with a yellow
  highlighter stroke - the one bold, memorable element. Nothing else uses yellow.
- **Seal.** On-chain proof is presented like a notary seal: a compact stamp with the block time,
  never a crypto-style gradient badge.

Policy text is set in a serif (it is a document being quoted); the interface around it is a calm,
civic sans. Content is left-aligned on a 1120px column. Dense where people work (review queue,
compare), roomy where people read (answers, clauses).

Surfaces: Home is **Explore** (search first, recent changes as a change log, no marketing hero).
Service is **Inspect** (one app: revision history + ask + compare). Answer is **Inspect** (claims
with evidence). Verify is **Command** (one instrument, one result). Review is **Operate** (a queue
with keyboard flow).

## Colors

- **Ink (#172033):** text, primary buttons, focus outline. The interface has no separate brand blue.
- **Paper (#F6F7F9) / Surface (#FFFFFF):** a cool page grey with white sheets for documents. Not cream.
- **Ink muted (#5A6475):** dates, counts, secondary text (4.9:1 on white).
- **Rule (#D9DEE5):** 1px dividers and control borders.
- **Redline (#B3261E) + wash (#FBE9E7):** removed text, Mismatch, destructive actions.
- **Insert (#11724B) + wash (#E3F3EA):** added text, Match, anchored state.
- **Highlighter (#FFE066):** background behind cited evidence words only, always with ink text.
- **Concept kinds:** five muted hues shown as a 8px square marker inside an ink-text tag -
  data category #3B5BA9, purpose #8A4FB0, recipient #9C4F17, retention #2E7470, user right #4D7A2A.
  Colour never carries meaning alone: the tag text names the concept and the kind is in its title.
- **Dark scheme** (prefers-color-scheme: dark): the `dark-*` tokens; highlighter keeps ink text.

## Typography

- **Source Serif 4** (variable, self-hosted via @fontsource) - page titles and every quoted clause.
  Clause text 17px/1.65, max 72ch.
- **Public Sans** (variable) - all interface text. Body 16px/1.55, labels 13px semibold in sentence
  case. No all-caps eyebrows, no tracked-out labels.
- **IBM Plex Mono** - only for hashes, transaction ids and clause ids (`v7-c41`), with slashed zero.
- Scale: 13 / 14 / 16 / 19 / 23 / 34 / 41 px. Numbers in tables and counters use tabular figures.

## Layout

- Max width 1120px, 24px gutters (16px on phones), left-aligned.
- Header: serif wordmark at left, three nav links at right (Home, Verify, Review); current page
  marked with an underline, not a pill.
- Service page desktop: two columns - revision history (left, 5/12, sticky) and ask + compare
  (right, 7/12). Below 900px they stack: ask first, then history, then compare.
- Breakpoints checked: 375, 768, 1024, 1440.
- Spacing scale 4 / 8 / 16 / 24 / 40 / 64. Sections separated by space and a heading, not by boxes.

## Elevation & Depth

Flat. Sheets are white on the paper grey with a 1px rule border. One shadow exists, for floating
layers only (concept picker, toasts): `0 8px 24px rgba(23,32,51,.14)`.

## Shapes

Radius scale with meaning: 4px tags (like document tabs), 6px controls, 10px sheets. Seals are
circles. Nothing else is round.

## Components

- `button-primary` - one per view, ink fill, 44px tall, verb + object labels ("Ask ClauseTrail",
  "Verify this version", "Publish version 2"). No arrow glyphs in labels.
- `button-secondary` / `button-destructive` - white with rule border; destructive text in redline.
- `sheet` - document container for clauses and answers.
- `diff-removed` / `diff-added` - word-level redline inside a clause: removed words struck through,
  added words underlined (2px, offset 3px) on the wash colour. Fully added or removed clauses use
  the same treatment on the whole clause.
- `evidence-highlight` - highlighter sweep on cited words (background-size animates 0 -> 100% once,
  500ms, on first view only).
- `seal-match` / `seal-mismatch` - 56px circle stamp with a check or cross glyph plus the words
  "Match" / "Mismatch" beside it; block time under it.
- `tag-*` - concept tags: ink text, kind-coloured square marker, 4px radius, 1px rule border.

States for every interactive component: default, hover, focus-visible (2px ink outline, 2px
offset), active (scale .98), disabled (40% opacity, not-allowed cursor), loading (inline spinner
or skeleton of the final layout), empty (one sentence telling what to do next), error (what
happened + how to fix, in redline text with an icon).

## Do's and Don'ts

- Do show every change as a redline; do quote clause text exactly, in serif.
- Do give each view one orchestrated motion moment: Answer = highlighter sweep, Verify = hash
  characters settle then the seal stamps, Service = selected version expands. Respect
  prefers-reduced-motion by switching these to instant state changes.
- Do support the keyboard everywhere: `/` focuses search, arrow keys move through results and the
  review queue, and visible shortcut hints on the review page.
- Don't use gradients, glass, blobs, emoji, decorative icons, ALL-CAPS eyebrows, "A · B · C" meta
  strings, or arrows appended to button text.
- Don't use colour alone for meaning (Match/Mismatch, change types and concept kinds always have text).
- Don't add product features: the screens and data are fixed by the proposal; this system changes
  how they look and respond.
