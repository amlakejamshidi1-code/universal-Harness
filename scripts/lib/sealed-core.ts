/**
 * sealed-core — the judgment about whether a set is the set its lock describes,
 * and the one rule that scores it.
 *
 * This lives on its own for one measured reason: `seal` and `check` each used to
 * carry their own copy of these rules, and `seal` had no copy at all. A 40-case
 * set with every case in one category sealed without complaint, and the very
 * next `check` called it INVALID. The lock could be written over a broken set,
 * which makes the lock decoration.
 *
 * The scoring rule lives here for the same reason: a rule that only exists
 * inside a CLI cannot be tested except by running the CLI on a real set, so a
 * wrong rule hides until someone reads the number and disbelieves it.
 */

export type Slot = {
  id: string;
  slot: string;
  text: string;
  expect: string | null;
  note?: string;
  /** A second label that is also defensible. Reported, never hidden. */
  accept?: string[];
  /**
   * Why the slot is UNKNOWN, when it is. The two kinds need different repairs:
   * `out_of_scope` means the taxonomy is missing a category, `underspecified`
   * means the classifier should have asked a question instead of guessing.
   */
  unknown_kind?: "out_of_scope" | "underspecified";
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

export const UNKNOWN_KINDS = ["out_of_scope", "underspecified"] as const;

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
 * `validExpects` is the list the classifier can actually return. It is passed in
 * rather than read here so this module stays pure: the caller knows where the
 * lexicon lives, this function only needs the names.
 */
export function sealProblems(set: SealedSet, manifest: Manifest, validExpects: string[]): string[] {
  const cases = set.cases ?? [];
  const out: string[] = [];
  const allowed = new Set([...validExpects, "UNKNOWN"]);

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
  for (const c of cases) {
    if (c.expect && !allowed.has(c.expect)) {
      out.push(`${c.id}: expect "${c.expect}" is not a category the classifier can return`);
    }
  }

  // `accept` is a label the scorer will honour, so it needs the same scrutiny as
  // `expect`. Measured before this check: a slot carrying `accept: ["gardening"]`
  // passed `seal`, because only `expect` was ever inspected. An unchecked
  // `accept` is how a bad sentence gets covered up.
  for (const c of cases) {
    if (!c.accept) continue;
    if (!Array.isArray(c.accept) || c.accept.length === 0) {
      out.push(`${c.id}: accept is present but empty`);
      continue;
    }
    for (const a of c.accept) {
      if (!allowed.has(a)) out.push(`${c.id}: accept "${a}" is not a category the classifier can return`);
    }
    if (c.expect && !c.accept.includes(c.expect)) {
      out.push(`${c.id}: expect "${c.expect}" is not in its own accept list`);
    }
  }

  // `unknown_kind` only means something where the answer is UNKNOWN.
  for (const c of cases) {
    if (!c.unknown_kind) continue;
    if (c.expect !== "UNKNOWN") {
      out.push(`${c.id}: unknown_kind is set but expect is "${c.expect}", not UNKNOWN`);
    }
    if (!(UNKNOWN_KINDS as readonly string[]).includes(c.unknown_kind)) {
      out.push(`${c.id}: unknown_kind "${c.unknown_kind}" is not one of ${UNKNOWN_KINDS.join(" | ")}`);
    }
  }

  return out;
}

/**
 * How wide the set's escape hatches are. Neither number is a failure; both are
 * facts the report has to state, because a set where half the slots carry a
 * second acceptable label measures less than its count suggests.
 */
export type Shape = {
  withAccept: number;
  unknownKind: Record<string, number>;
};

export function setShape(cases: Slot[]): Shape {
  const unknownKind: Record<string, number> = {};
  for (const c of cases) {
    if (c.unknown_kind) unknownKind[c.unknown_kind] = (unknownKind[c.unknown_kind] ?? 0) + 1;
  }
  return { withAccept: cases.filter((c) => c.accept?.length).length, unknownKind };
}

export type Classified = { category: string | null; clarify?: boolean; confidence: string };

export type Judged = {
  id: string;
  expect: string;
  got: string | null;
  clarify: boolean;
  confidence: string;
  ok: boolean;
  /** The classifier declined to choose and asked a question instead. */
  asked: boolean;
  unknown_kind?: string;
};

/**
 * Score a set against a classifier.
 *
 * The UNKNOWN rule is the strict one, and it changed after measurement. It used
 * to be `category === null || clarify === true`, which meant a classifier that
 * named a category and then offered to clarify counted as correctly silent. The
 * slot's claim is about the TEXT — "no work category follows from this sentence"
 * — so naming one contradicts it. Asking is still the right behaviour, so it is
 * counted, separately, in `asked`. Two numbers, never one: the first says
 * whether the classifier understood, the second says whether it put the user at
 * risk.
 */
export function judge(cases: Slot[], classify: (text: string) => Classified): Judged[] {
  return cases.map((c) => {
    const r = classify(c.text);
    const asked = r.clarify === true;
    let ok: boolean;
    if (c.expect === "UNKNOWN") {
      ok = r.category === null;
    } else {
      const accepted = c.accept ?? [c.expect!];
      ok = r.category !== null && accepted.includes(r.category);
    }
    return {
      id: c.id,
      expect: c.expect!,
      got: r.category,
      clarify: asked,
      confidence: r.confidence,
      ok,
      asked,
      unknown_kind: c.unknown_kind,
    };
  });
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
