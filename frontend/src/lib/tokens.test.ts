import { describe, expect, it } from "vitest";
import design from "../../DESIGN.md?raw";
import tokens from "../styles/tokens.css?raw";

const front = design.split(/^---$/m)[1] ?? "";
const lines = front.split("\n");

/** Read one flat `group:` map of `name: value` pairs from the DESIGN.md front matter. */
function group(name: string): Record<string, string> {
  const start = lines.findIndex((line) => line === `${name}:`);
  const out: Record<string, string> = {};
  for (const line of lines.slice(start + 1)) {
    const match = /^ {2}([a-z0-9-]+):\s*"?([^"]+)"?$/.exec(line);
    if (!match) break;
    out[match[1]] = match[2].trim();
  }
  return out;
}

/** Read one nested `group:` map: `name:` entries, each with indented `key: value` pairs. */
function nested(name: string): Record<string, Record<string, string>> {
  const start = lines.findIndex((line) => line === `${name}:`);
  const out: Record<string, Record<string, string>> = {};
  let current: Record<string, string> | null = null;
  for (const line of lines.slice(start + 1)) {
    const entry = /^ {2}([a-z0-9-]+):\s*$/.exec(line);
    const field = /^ {4}([A-Za-z]+):\s*"?([^"]+)"?$/.exec(line);
    if (entry) out[entry[1]] = current = {};
    else if (field && current) current[field[1]] = field[2].trim();
    else break;
  }
  return out;
}

const cssValue = (variable: string) =>
  new RegExp(`--${variable}:\\s*([^;]+);`).exec(tokens)?.[1].trim().toLowerCase();

describe("tokens.css mirrors DESIGN.md", () => {
  it("defines every colour with the same value", () => {
    const colors = group("colors");
    expect(Object.keys(colors)).toEqual(
      expect.arrayContaining([
        "primary",
        "page",
        "band",
        "shade",
        "hairline",
        "ink",
        "muted",
        "tick",
        "tick-clause",
        "accent",
        "accent-tint",
        "dark-page",
        "dark-accent",
      ]),
    );
    expect(Object.keys(colors).length).toBe(22);
    for (const [name, value] of Object.entries(colors))
      expect(cssValue(`color-${name}`), name).toBe(value.toLowerCase());
  });

  it("defines the radius and spacing scales", () => {
    const rounded = group("rounded");
    expect(Object.keys(rounded)).toEqual(["control", "popover"]);
    for (const [name, value] of Object.entries(rounded))
      expect(cssValue(`rounded-${name}`), name).toBe(value);
    const spacing = group("spacing");
    expect(Object.keys(spacing)).toEqual(["xs", "sm", "md", "lg", "xxl", "xl"]);
    for (const [name, value] of Object.entries(spacing)) expect(cssValue(`space-${name}`), name).toBe(value);
    // The spacing scale is exactly 4 / 8 / 16 / 24 / 32 / 48.
    expect(Object.values(spacing).sort((a, b) => parseInt(a) - parseInt(b))).toEqual([
      "4px",
      "8px",
      "16px",
      "24px",
      "32px",
      "48px",
    ]);
  });

  it("defines every type role with its family, size, weight and line height", () => {
    const typography = nested("typography");
    expect(Object.keys(typography)).toEqual([
      "display",
      "verdict",
      "h1-answer",
      "h2",
      "h3",
      "body",
      "clause",
      "label",
      "data",
      "hash-group",
      "notice",
    ]);
    const families: Record<string, string> = {
      "Atkinson Hyperlegible Next": "font-next",
      "Atkinson Hyperlegible Mono": "font-mono",
    };
    for (const [family, variable] of Object.entries(families))
      expect(cssValue(variable)).toContain(family.toLowerCase());
    for (const [name, role] of Object.entries(typography)) {
      expect(cssValue(`type-${name}-family`), name).toBe(`var(--${families[role.fontFamily]})`);
      expect(cssValue(`type-${name}-size`), name).toBe(role.fontSize);
      expect(cssValue(`type-${name}-weight`), name).toBe(role.fontWeight);
      expect(cssValue(`type-${name}-line`), name).toBe(role.lineHeight);
    }
  });

  it("uses the component sizes from DESIGN.md", () => {
    const components = nested("components");
    expect(cssValue("height-button")).toBe(components["button-primary"].height);
    expect(cssValue("height-button")).toBe(components["button-secondary"].height);
    expect(cssValue("height-field")).toBe(components.field.height);
    expect(cssValue("height-field")).toBe(components["select-trigger"].height);
    expect(cssValue("size-checkbox")).toBe(components["checkbox-checked"].size);
    expect(cssValue("height-tick")).toBe(components.tick.height);
    expect(cssValue("height-tick-changed")).toBe(components["tick-changed"].height);
    expect(cssValue("width-tick")).toBe(components.tick.width);
    expect(cssValue("width-tick-changed")).toBe(components["tick-changed"].width);
    expect(components.tick.backgroundColor).toBe("{colors.tick-clause}");
    expect(components["trail-baseline"]).toMatchObject({ backgroundColor: "{colors.tick}", height: "1px" });
    expect(components["tick-selected"].backgroundColor).toBe("{colors.shade}");
    expect(cssValue("padding-notice")).toBe(components.notice.padding);
    expect(cssValue("width-field-border")).toBe(components["field-border"].width);
    expect(components["field-border"].backgroundColor).toBe("{colors.tick}");
    expect(cssValue("color-field-border")).toBe("var(--color-tick)");
    expect(components["control-disabled"]).toMatchObject({
      backgroundColor: "{colors.band}",
      textColor: "{colors.muted}",
    });
    expect(cssValue("padding-button")).toBe(components["button-primary"].padding);
    expect(cssValue("padding-trail")).toBe(components.trail.padding);
    expect(cssValue("padding-quote")).toBe(components.quote.padding);
    expect(cssValue("padding-popover")).toBe(components.popover.padding);
  });

  it("defines every motion token from the DESIGN.md Motion table with the same value", () => {
    // The DESIGN.md token schema has no motion group, so the tokens live in a table in "## Motion".
    const section = design.split(/^## Motion$/m)[1]?.split(/^## /m)[0] ?? "";
    const motion = Object.fromEntries(
      [...section.matchAll(/^\s*\| `([a-z-]+)` \| `([^`]+)` \|/gm)].map((m) => [m[1], m[2]]),
    );
    expect(Object.keys(motion)).toEqual([
      "ease-enter",
      "ease-progress",
      "duration-press",
      "duration-fade",
      "duration-tick",
      "duration-state",
      "duration-move",
      "duration-sequence",
      "stagger-tick",
      "duration-sweep",
      "duration-scan",
    ]);
    for (const [name, value] of Object.entries(motion)) expect(cssValue(name), name).toBe(value);
    expect(motion["ease-enter"]).toBe("cubic-bezier(0.2, 0, 0, 1)");
    expect(motion["ease-progress"]).toBe("linear");
    // 80-240ms for micro-interactions; nothing but the two named exceptions runs past the 400ms cap.
    const ms = (name: string) => parseInt(motion[name], 10);
    for (const name of ["duration-press", "duration-fade", "duration-tick", "duration-state", "duration-move"]) {
      expect(ms(name), name).toBeGreaterThanOrEqual(80);
      expect(ms(name), name).toBeLessThanOrEqual(240);
    }
    expect(ms("duration-sequence")).toBe(400);
    expect(Object.keys(motion).filter((name) => name.startsWith("duration-") && ms(name) > 400)).toEqual([
      "duration-sweep",
      "duration-scan",
    ]);
  });

  it("maps every semantic colour to its light and dark token", () => {
    const pairs: [string, string, string][] = [
      ["page", "page", "dark-page"],
      ["band", "band", "dark-band"],
      ["hairline", "hairline", "dark-hairline"],
      ["ink", "ink", "dark-ink"],
      ["muted", "muted", "dark-muted"],
      ["tick", "tick", "dark-tick"],
      ["tick-clause", "tick-clause", "dark-tick"],
      ["accent", "accent", "dark-accent"],
      ["accent-tint", "accent-tint", "dark-accent-tint"],
    ];
    for (const [semantic, light, dark] of pairs)
      expect(cssValue(semantic), semantic).toBe(`light-dark(var(--color-${light}), var(--color-${dark}))`);
  });
});
