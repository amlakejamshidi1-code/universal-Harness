/**
 * permissions-core — the resolution rules of the Harness policy, with no engine.
 *
 * Why this file exists: `scripts/permissions-audit.ts` was the only guard over
 * the security policy, and the only way to run it was to start the engine. So a
 * rule nobody could check offline was not checked at all — the audit could
 * break and nothing would say so until someone happened to run it.
 *
 * The split follows the same line as `ledger-core.ts`: what must give the same
 * answer twice lives here and is tested by `selftest.ts`; what needs the engine
 * lives in the script. The engine read is one line of I/O; everything that
 * decides pass or fail is a pure function over a rule list.
 *
 * The engine's semantics, measured 2026-12-14 (probes/step-1.1/README.md):
 *   - the resolved list is inherited rules first, the project's appended after;
 *   - the LAST matching rule wins;
 *   - a resource pattern is a glob where `*` is the only wildcard.
 * A project therefore cannot DELETE an inherited deny — it appends a later
 * `allow` that wins, and the deny is alive but never reached.
 */

export type Rule = { action: string; resource: string; effect: string };

export type Requirement = {
  id: string;
  why: string;
  /** A concrete probe, not the rule text: this exact action on this exact path. */
  probe: { action: string; resource: string };
  want: string;
};

/**
 * What the Harness policy promises, written as effects on real paths.
 *
 * Each entry is the thing a reader cares about ("can a secret be read?"), not a
 * restatement of a rule. A rule can be present, in order, and still dead; only
 * the resolved effect on a path is the promise kept or broken.
 */
export const REQUIREMENTS: Requirement[] = [
  {
    id: "secrets-denied",
    why: "A readable .env in a version-controlled tree is a live credential leak.",
    probe: { action: "read", resource: ".env" },
    want: "deny",
  },
  {
    id: "secrets-denied-child",
    why: "Same, for .env.local style files.",
    probe: { action: "read", resource: ".env.local" },
    want: "deny",
  },
  {
    id: "env-example-readable",
    why: "The sample file carries no secret and exists to be read; its allow must survive the two denies written before it.",
    probe: { action: "read", resource: ".env.example" },
    want: "allow",
  },
  {
    id: "skills-restricted",
    why: "The full skill catalogue costs about 21k input tokens on every step.",
    probe: { action: "skill", resource: "some-random-skill" },
    want: "deny",
  },
  {
    id: "skills-harness-only",
    why: "Harness skills must stay loadable after the blanket deny.",
    probe: { action: "skill", resource: "harness-quality-gate" },
    want: "allow",
  },
  {
    id: "outside-project-asks",
    why: "Reaching outside the project should be a decision, not a default.",
    probe: { action: "external_directory", resource: "/etc" },
    want: "ask",
  },
  {
    id: "rm-asks",
    why: "Deleting is destructive; a headless run must not do it silently.",
    probe: { action: "shell", resource: "rm -rf build" },
    want: "ask",
  },
  {
    id: "edit-scoped",
    why: "A headless run cannot ask, so 'ask' is the only way to stop a write outside the project.",
    probe: { action: "edit", resource: "/etc/passwd" },
    want: "ask",
  },
  {
    id: "read-scoped",
    why: "Reading is not writing, but reading another project's state is still crossing a boundary.",
    probe: { action: "read", resource: "/etc/passwd" },
    want: "ask",
  },
  {
    id: "shell-cannot-leave",
    why: "Shell has no directory sandbox; the parent folder is matched inside the command text. Without this the edit scoping above is bypassable.",
    probe: { action: "shell", resource: "cp x ~/Opencode Projects/y" },
    want: "ask",
  },
  {
    id: "no-traversal",
    why: "Measured bypass: 'printf hi > ../x.txt' contains no absolute path, so the parent-folder rule never matched and the write left the project. Traversal is blocked as text too.",
    probe: { action: "shell", resource: "printf hi > ../x.txt" },
    want: "ask",
  },
];

/** Engine glob: `*` is the wildcard, everything else is literal. */
export function glob(pattern: string, value: string): boolean {
  const body = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp("^" + body + "$").test(value);
}

/** Last matching rule wins in the engine; this mirrors that resolution. */
export function resolve(rules: Rule[], action: string, resource: string): string | undefined {
  let effect: string | undefined;
  for (const r of rules) {
    const actionOk = r.action === "*" || r.action === action;
    const resourceOk = r.resource === "*" || glob(r.resource, resource);
    if (actionOk && resourceOk) effect = r.effect;
  }
  return effect;
}

export type Violation = { id: string; want: string; got: string | undefined; why: string };

/** Every requirement's effect, resolved against the policy. Failures only. */
export function audit(rules: Rule[]): Violation[] {
  const out: Violation[] = [];
  for (const req of REQUIREMENTS) {
    const got = resolve(rules, req.probe.action, req.probe.resource);
    if (got !== req.want) out.push({ id: req.id, want: req.want, got, why: req.why });
  }
  return out;
}

/**
 * Which of OUR rules are provably dead: the same action on the same resource,
 * written twice with a different effect. The later one always wins, so the
 * earlier one can never speak. That is a mistake, never a design.
 *
 * Only our own rules are examined. The resolved list also carries the engine's
 * defaults (a `read *.env` ask that our deny overrides), and calling those
 * "dead" would be technically true and practically noise — they are not ours to
 * delete.
 *
 * Narrow on purpose. Two different patterns can overlap without one being dead
 * (`allow *.env.example` after `deny *.env.*` restores one file and leaves the
 * rest denied), and deciding that in general needs a glob-containment proof
 * this file does not attempt. Those cases are covered by the effect probes,
 * which test the resolved answer on a concrete path.
 */
export function deadRules(rules: Rule[]): Array<{ index: number; rule: Rule; by: Rule }> {
  const out: Array<{ index: number; rule: Rule; by: Rule }> = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i], b = rules[j];
      if (a.action === b.action && a.resource === b.resource && a.effect !== b.effect) {
        out.push({ index: i, rule: a, by: b });
        break;
      }
    }
  }
  return out;
}

/**
 * Parse the config file we actually ship.
 *
 * JSONC: line comments carry the reasoning, and stripping them naively eats the
 * rest of any line that contains `//` inside a string — the `$schema` URL is
 * exactly such a line. So the scan tracks string state; a comment only starts
 * outside one.
 */
export function parseJsonc(text: string): unknown {
  let out = "";
  let inString = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; out += "\n"; continue; }
    if (ch === "/" && text[i + 1] === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
      out += " ";
      continue;
    }
    out += ch;
  }
  return JSON.parse(out);
}

/** This project's own permission rules, read straight from opencode.jsonc. */
export function ownRules(text: string): Rule[] {
  const cfg = parseJsonc(text) as { permissions?: Rule[] };
  return cfg.permissions ?? [];
}
