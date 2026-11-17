import { describe, expect, it } from "vitest";
import design from "../../DESIGN.md?raw";
import tokens from "../styles/tokens.css?raw";

/** Read one flat `group:` map of `name: value` pairs from the DESIGN.md front matter. */
function group(name: string): Record<string, string> {
  const front = design.split(/^---$/m)[1] ?? "";
  const lines = front.split("\n");
  const start = lines.findIndex((line) => line === `${name}:`);
  const out: Record<string, string> = {};
  for (const line of lines.slice(start + 1)) {
    const match = /^ {2}([a-z-]+):\s*"?([^"]+)"?$/.exec(line);
    if (!match) break;
    out[match[1]] = match[2].trim();
  }
  return out;
}

const cssValue = (variable: string) =>
  new RegExp(`--${variable}:\\s*([^;]+);`).exec(tokens)?.[1].trim().toLowerCase();

describe("tokens.css mirrors DESIGN.md", () => {
  it("defines every colour with the same value", () => {
    const colors = group("colors");
    expect(Object.keys(colors).length).toBeGreaterThan(20);
    for (const [name, value] of Object.entries(colors))
      expect(cssValue(`color-${name}`), name).toBe(value.toLowerCase());
  });
  it("defines the radius and spacing scales", () => {
    for (const [name, value] of Object.entries(group("rounded")))
      expect(cssValue(`rounded-${name}`), name).toBe(value);
    for (const [name, value] of Object.entries(group("spacing")))
      expect(cssValue(`space-${name}`), name).toBe(value);
  });
});
