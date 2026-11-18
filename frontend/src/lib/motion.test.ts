import { describe, expect, it } from "vitest";
import {
  changeName,
  DRAW_MS,
  entryLength,
  rowDelay,
  SEQUENCE_MS,
  stagger,
  stripName,
  tickDelay,
  TICK_MS,
} from "./motion";

/** Every stylesheet and component source, as text (comments stripped from the CSS). */
const sheets = Object.entries(
  import.meta.glob<string>("../styles/*.css", { query: "?raw", import: "default", eager: true }),
).map(([path, css]) => [path.split("/").pop() ?? path, css.replace(/\/\*[\s\S]*?\*\//g, "")] as const);
const sources = Object.values(
  import.meta.glob<string>(["../**/*.tsx", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true }),
);
const motionCss = sheets.find(([name]) => name === "motion.css")?.[1] ?? "";

/** What may animate (DESIGN.md "Motion"): compositor-friendly properties only. */
const ANIMATABLE = new Set(["transform", "opacity", "clip-path", "stroke-dashoffset"]);
/** The one transition that is not motion: the autofill wash is held off for 600000s (base.css). */
const AUTOFILL_HOLD = "background-color 600000s 0s";

/** All `name: value;` declarations of a property in a stylesheet. */
const declarations = (css: string, property: string) =>
  [...css.matchAll(new RegExp(`(?:^|[;{\\s])${property}\\s*:\\s*([^;{}]+);`, "g"))].map((m) => m[1].trim());

/** Split a comma list at the top level (not inside var() or cubic-bezier()). */
function topLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** A value with its var(...) references removed (what is left must hold no raw timing). */
const withoutVars = (value: string) => value.replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, "");

describe("motion timing", () => {
  it("caps every stagger so a sequence ends by 400ms", () => {
    expect(stagger(0)).toBe(0);
    expect(stagger(1)).toBe(40);
    for (let i = 0; i < 40; i++) expect(stagger(i) + TICK_MS).toBeLessThanOrEqual(SEQUENCE_MS);
    for (let i = 0; i < 40; i++) expect(stagger(i, 120) + 120).toBeLessThanOrEqual(SEQUENCE_MS);
  });

  it("draws trail rows 40ms apart and raises each changed tick as the baseline reaches it", () => {
    expect([0, 1, 2, 3, 4, 9].map(rowDelay)).toEqual([0, 40, 80, 80, 80, 80]);
    expect(tickDelay(2, 0, 600)).toBe(80);
    expect(tickDelay(2, 300, 600)).toBe(80 + DRAW_MS / 2);
    expect(tickDelay(2, 900, 600)).toBe(80 + DRAW_MS);
    // The whole first paint (row stagger, draw, the last tick's rise) stays inside one 400ms sequence.
    for (let row = 0; row < 8; row++) expect(entryLength(row)).toBeLessThanOrEqual(SEQUENCE_MS);
    expect(rowDelay(9)).toBe(rowDelay(2));
  });

  it("names shared elements with valid, stable view-transition names", () => {
    expect(stripName("chatterbox", 7)).toBe("strip-chatterbox-v7");
    expect(stripName("my app.v2", 3)).toMatch(/^[a-zA-Z_][\w-]*$/);
    expect(changeName("v7-c41")).toBe("chg-v7-c41");
    expect(changeName("v7.c41/x")).toMatch(/^[a-zA-Z_][\w-]*$/);
  });
});

describe("motion rules in the stylesheets", () => {
  it("has one reduced-motion rule that stops every animation, transition and view transition", () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*{([\s\S]*?)\n}/.exec(motionCss)?.[1] ?? "";
    expect(block).toMatch(/\*,\s*\*::before,\s*\*::after\s*{[^}]*animation: none !important;[^}]*transition: none !important;/);
    for (const part of ["group", "image-pair", "old", "new"])
      expect(block).toContain(`::view-transition-${part}(*)`);
    expect(block).toMatch(/::view-transition-new\(\*\)\s*{\s*animation: none !important;/);
    // No other stylesheet re-enables motion under reduced motion.
    for (const [name, css] of sheets) {
      if (name === "motion.css") continue;
      for (const m of css.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*{([\s\S]*?)\n}/g))
        expect(m[1], name).not.toMatch(/animation:|transition:/);
    }
  });

  it("transitions only transform, opacity, clip-path and stroke-dashoffset", () => {
    for (const [name, css] of sheets) {
      for (const value of declarations(css, "transition")) {
        if (value === AUTOFILL_HOLD || value === "none" || value.startsWith("none ")) continue;
        for (const part of topLevel(value)) expect(ANIMATABLE, `${name}: transition ${part}`).toContain(part.split(/\s+/)[0]);
      }
      for (const value of declarations(css, "transition-property"))
        for (const part of topLevel(value)) expect(ANIMATABLE, `${name}: ${part}`).toContain(part);
    }
  });

  it("keyframes animate only transform, opacity, clip-path and stroke-dashoffset", () => {
    let count = 0;
    for (const [name, css] of sheets)
      for (const m of css.matchAll(/@keyframes ([\w-]+)\s*{((?:[^{}]*{[^{}]*})*)\s*}/g)) {
        count++;
        for (const decl of m[2].matchAll(/([a-z-]+)\s*:/g))
          expect(ANIMATABLE, `${name} @keyframes ${m[1]}: ${decl[1]}`).toContain(decl[1]);
      }
    expect(count).toBeGreaterThan(10);
  });

  it("takes every duration and easing from the motion tokens", () => {
    for (const [name, css] of sheets) {
      for (const property of ["animation", "transition"])
        for (const value of declarations(css, property)) {
          if (value === AUTOFILL_HOLD || value === "none") continue;
          const raw = withoutVars(value);
          expect(raw, `${name}: ${property}: ${value}`).not.toMatch(/\d+m?s\b/);
          expect(raw, `${name}: ${property}: ${value}`).not.toMatch(/\b(linear|ease|ease-in|ease-out|ease-in-out|cubic-bezier|steps)\b/);
        }
      for (const property of ["animation-duration", "transition-duration"])
        for (const value of declarations(css, property))
          expect(value, `${name}: ${property}`).toMatch(/^var\(--duration-[a-z]+\)$/);
      for (const property of ["animation-timing-function", "transition-timing-function"])
        for (const value of declarations(css, property))
          expect(value, `${name}: ${property}`).toMatch(/^var\(--ease-[a-z]+\)$/);
    }
  });

  it("gives every view-transition class the components use a recipe in motion.css", () => {
    const used = new Set<string>();
    for (const source of sources) {
      for (const m of source.matchAll(/(?:share|enter|exit|update)=\{?"(vt-[a-z-]+)"/g)) used.add(m[1]);
      for (const m of source.matchAll(/"(vt-[a-z-]+|page-(?:forward|back|fade))"/g)) used.add(m[1]);
    }
    expect([...used].sort()).toEqual(
      ["page-back", "page-fade", "page-forward", "vt-fade", "vt-glide", "vt-row-in", "vt-row-out", "vt-strip", "vt-text"],
    );
    for (const name of used) expect(motionCss, name).toMatch(new RegExp(`::view-transition-(?:group|old|new)\\(\\.${name}\\)`));
  });
});
