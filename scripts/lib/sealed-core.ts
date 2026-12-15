/**
 * sealed-core — the judgment about whether a set is the set its lock describes.
 *
 * This lives on its own for one measured reason: `seal` and `check` each used to
 * carry their own copy of these rules, and `seal` had no copy at all. A 40-case
 * set with every case in one category sealed without complaint, and the very
 * next `check` called it INVALID. The lock could be written over a broken set,
 * which makes the lock decoration.
 *
 * One function, three callers: the writer, the scorer and the gate.
 */

export type Slot = {
  id: string;
  slot: string;
  text: string;
  expect: string | null;
  note?: string;
  accept?: string[];
};

export type SealedSet = {
  version: number;
  created: string;
  gate?: { minAccuracy?: number; total?: number };
  categories?: Array<{ category: string; planned: number }>;
  cases: Slot[];
};

export type Manifest = {
  version: number;
  set: string;
  status: "NOT SEALED" | "SEALED";
  sha256: string | null;
  count: number;
  histogram: Record<string, number>;
  planned: Record<string, number>;
  gate: { minAccuracy: number; total: number; minCorrect: number };
  sealedAt: string | null;
};

export const histogram = (cases: Slot[]): Record<string, number> => {
  const h: Record<string, number> = {};
  for (const c of cases) {
    const k = c.expect ?? "UNASSIGNED";
    h[k] = (h[k] ?? 0) + 1;
  }
  return h;
};

/**
 * Everything wrong with a set, as sentences a person can act on. An empty array
 * means the set is the one the lock describes.
 *
 * `validExpects` is the list the classifier can actually return plus UNKNOWN. It
 * is passed in rather than read here so this module stays pure: the caller knows
 * where the lexicon lives, this function only needs the names.
 */
export function sealProblems(set: SealedSet, manifest: Manifest, validExpects: string[]): string[] {
  const cases = set.cases ?? [];
  const out: string[] = [];

  // The gate's own count, not the file's. Ten cases where the gate says forty
  // would "pass" at 8/10 correct, and a gate you can shrink is not a gate.
  if (cases.length !== manifest.gate.total) {
    out.push(`count is ${cases.length}, the gate expects ${manifest.gate.total}`);
  }

  const hist = histogram(cases);
  for (const [k, v] of Object.entries(manifest.planned ?? {})) {
    const found = hist[k] ?? 0;
    if (found !== v) out.push(`${k} planned ${v}, found ${found}`);
  }
  for (const k of Object.keys(hist)) {
    if (!(k in (manifest.planned ?? {}))) out.push(`${k} found ${hist[k]}, but the lock does not plan it`);
  }

  // An `expect` the classifier can never return is a slot that cannot be right:
  // it costs one of forty silently and looks like a classifier miss.
  const allowed = new Set([...validExpects, "UNKNOWN"]);
  for (const c of cases) {
    if (c.expect && !allowed.has(c.expect)) {
      out.push(`${c.id}: expect "${c.expect}" is not a category the classifier can return`);
    }
  }

  return out;
}

/**
 * The categories the classifier can return, read from the lexicon rather than
 * typed here: a list copied by hand drifts from the thing it describes.
 */
export function validExpectsFrom(lex: {
  intents: Record<string, { category: string }>;
  domains: Record<string, unknown>;
}): string[] {
  return [
    ...Object.values(lex.intents).map((b) => b.category),
    ...Object.keys(lex.domains),
  ];
}
