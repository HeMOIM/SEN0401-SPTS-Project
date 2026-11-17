/** Word-level redline: LCS over word, whitespace and punctuation tokens. */
export type DiffType = "equal" | "removed" | "added";
export interface DiffPart {
  type: DiffType;
  text: string;
}

// A token is a run of whitespace, a word (letters, digits, marks, joined by ' ’ . , -), or one
// other character. Every character of the input belongs to exactly one token.
const TOKEN = /\s+|[\p{L}\p{N}\p{M}]+(?:['’.,-][\p{L}\p{N}\p{M}]+)*|[^\s\p{L}\p{N}\p{M}]/gu;
const MAX_CELLS = 250_000;

export function tokenize(text: string): string[] {
  return text.match(TOKEN) ?? [];
}

function lcsOps(a: string[], b: string[]): DiffPart[] {
  const n = a.length,
    m = b.length;
  if (n * m > MAX_CELLS) {
    return [
      ...(n ? [{ type: "removed" as const, text: a.join("") }] : []),
      ...(m ? [{ type: "added" as const, text: b.join("") }] : []),
    ];
  }
  // dp[i][j] = LCS length of a[i:] and b[j:]
  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * width + j] =
        a[i] === b[j]
          ? dp[(i + 1) * width + j + 1] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
  const ops: DiffPart[] = [];
  let i = 0,
    j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: "equal", text: a[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      ops.push({ type: "removed", text: a[i++] });
    } else {
      ops.push({ type: "added", text: b[j++] });
    }
  }
  while (i < n) ops.push({ type: "removed", text: a[i++] });
  while (j < m) ops.push({ type: "added", text: b[j++] });
  return ops;
}

/** Merge runs so each change reads as one struck phrase followed by one inserted phrase. */
function tidy(ops: DiffPart[]): DiffPart[] {
  // Whitespace kept between two changes belongs to both sides of the change.
  const expanded: DiffPart[] = [];
  ops.forEach((op, k) => {
    const between =
      op.type === "equal" &&
      /^\s+$/.test(op.text) &&
      ops[k - 1] &&
      ops[k - 1].type !== "equal" &&
      ops[k + 1] &&
      ops[k + 1].type !== "equal";
    if (between)
      expanded.push(
        { type: "removed", text: op.text },
        { type: "added", text: op.text },
      );
    else expanded.push(op);
  });
  const out: DiffPart[] = [];
  let removed = "",
    added = "";
  const flush = () => {
    if (removed) out.push({ type: "removed", text: removed });
    if (added) out.push({ type: "added", text: added });
    removed = added = "";
  };
  for (const op of expanded) {
    if (op.type === "removed") removed += op.text;
    else if (op.type === "added") added += op.text;
    else {
      flush();
      const last = out[out.length - 1];
      if (last?.type === "equal") last.text += op.text;
      else out.push({ type: "equal", text: op.text });
    }
  }
  flush();
  return out;
}

export function diffWords(before: string, after: string): DiffPart[] {
  const a = tokenize(before),
    b = tokenize(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length,
    endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const ops: DiffPart[] = [
    ...a.slice(0, start).map((text) => ({ type: "equal" as const, text })),
    ...lcsOps(a.slice(start, endA), b.slice(start, endB)),
    ...a.slice(endA).map((text) => ({ type: "equal" as const, text })),
  ];
  return tidy(ops);
}

/** The parts that make up one side of the diff: "old" drops insertions, "new" drops deletions. */
export function side(parts: DiffPart[], which: "old" | "new"): DiffPart[] {
  return parts.filter((p) => p.type !== (which === "old" ? "added" : "removed"));
}

export function diffCounts(parts: DiffPart[]) {
  return {
    removed: parts.filter((p) => p.type === "removed").length,
    added: parts.filter((p) => p.type === "added").length,
  };
}
