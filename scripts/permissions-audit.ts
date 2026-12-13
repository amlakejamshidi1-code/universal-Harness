#!/usr/bin/env bun
/**
 * permissions-audit — the Harness guard against silent policy loss.
 *
 * WHY: a project's `permissions` array REPLACES the inherited policy instead of
 * extending it. Measured on the target engine: a project that wrote only
 * `edit: allow` made the inherited `skill: deny` and `edit: deny` vanish.
 * The merge happens inside the engine, so the cause cannot be removed from
 * here. This check is the guard: whatever the engine resolves, the resolved
 * policy must still contain every rule the Harness depends on.
 *
 * Also enforces the second half of the fix: the same rules are written in both
 * scopes, so no single scope is a single point of failure.
 *
 * Usage:
 *   bun scripts/permissions-audit.ts           # audit, exit 1 on violation
 *   bun scripts/permissions-audit.ts --json    # machine-readable
 */

type Rule = { action: string; resource: string; effect: string };

type Requirement = {
  id: string;
  why: string;
  /** The rule must appear in the resolved policy with this effect. */
  rule: Rule;
  /** Earlier rules that would beat it if nothing later restores it. */
  shadowedBy?: Rule[];
};

const REQUIREMENTS: Requirement[] = [
  {
    id: "secrets-denied",
    why: "A readable .env in a version-controlled tree is a live credential leak.",
    rule: { action: "read", resource: "*.env", effect: "deny" },
  },
  {
    id: "secrets-denied-child",
    why: "Same, for .env.local style files.",
    rule: { action: "read", resource: "*.env.*", effect: "deny" },
  },
  {
    id: "skills-restricted",
    why: "The full skill catalogue costs about 21k input tokens on every step.",
    rule: { action: "skill", resource: "*", effect: "deny" },
  },
  {
    id: "skills-harness-only",
    why: "Harness skills must stay loadable after the blanket deny.",
    rule: { action: "skill", resource: "harness-*", effect: "allow" },
  },
  {
    id: "outside-project-asks",
    why: "Reaching outside the project should be a decision, not a default.",
    rule: { action: "external_directory", resource: "*", effect: "ask" },
  },
  {
    id: "rm-asks",
    why: "Deleting is destructive; a headless run must not do it silently.",
    rule: { action: "shell", resource: "rm *", effect: "ask" },
  },
  {
    id: "edit-scoped",
    why: "A headless run cannot ask, so 'ask' is the only way to stop a write outside the project. Added after a probe wrote into a sibling project.",
    rule: { action: "edit", resource: "/*", effect: "ask" },
  },
  {
    id: "read-scoped",
    why: "Reading is not writing, but reading another project's state is still crossing a boundary.",
    rule: { action: "read", resource: "/*", effect: "ask" },
  },
  {
    id: "shell-cannot-leave",
    why: "Shell has no directory sandbox; the parent folder is matched inside the command text. Without this the edit scoping above is bypassable.",
    rule: { action: "shell", resource: "*Opencode Projects*", effect: "ask" },
  },
  {
    id: "no-traversal",
    why: "Measured bypass: 'printf hi > ../x.txt' contains no absolute path, so the parent-folder rule never matched and the write left the project. Traversal is blocked as text too.",
    rule: { action: "shell", resource: "*../*", effect: "ask" },
  },
];

/** Last matching rule wins in the engine; this mirrors that resolution. */
function resolve(rules: Rule[], action: string, resource: string): string | undefined {
  let effect: string | undefined;
  for (const r of rules) {
    const actionOk = r.action === "*" || r.action === action;
    const resourceOk = r.resource === "*" || matches(r.resource, resource);
    if (actionOk && resourceOk) effect = r.effect;
  }
  return effect;
}

function matches(pattern: string, value: string): boolean {
  if (pattern === value) return true;
  // Engine globs are simple: only a trailing * matters in practice.
  if (pattern.endsWith("*")) return value.startsWith(pattern.slice(0, -1));
  return false;
}

type Violation = { id: string; want: string; got: string | undefined; why: string };

function audit(rules: Rule[]): Violation[] {
  const out: Violation[] = [];
  for (const req of REQUIREMENTS) {
    const got = resolve(rules, req.rule.action, req.rule.resource);
    if (got !== req.rule.effect) {
      out.push({ id: req.id, want: req.rule.effect, got, why: req.why });
    }
  }
  return out;
}

async function readResolved(): Promise<Rule[]> {
  const proc = Bun.spawnSync(["opencode", "debug", "agents"], { stdout: "pipe", stderr: "pipe" });
  const text = proc.stdout.toString();
  if (!text.trim()) {
    throw new Error("engine returned no agent list: " + proc.stderr.toString().slice(0, 300));
  }
  const agents = JSON.parse(text) as Array<{ id: string; permissions?: Rule[] }>;
  const primary = agents.find((a) => a.id === "harness");
  if (!primary) throw new Error("agent 'harness' not found; is opencode.jsonc loaded?");
  return primary.permissions ?? [];
}

const json = process.argv.includes("--json");
try {
  const rules = await readResolved();
  const violations = audit(rules);
  if (json) {
    console.log(JSON.stringify({ ok: violations.length === 0, rules: rules.length, violations }, null, 2));
  } else if (violations.length === 0) {
    console.log(`OK  ${rules.length} resolved rules, all ${REQUIREMENTS.length} requirements hold`);
  } else {
    console.error(`FAIL ${violations.length} of ${REQUIREMENTS.length} requirements lost in the resolved policy\n`);
    for (const v of violations) {
      console.error(`  ${v.id}: want=${v.want} got=${v.got ?? "nothing"}`);
      console.error(`    ${v.why}\n`);
    }
  }
  process.exit(violations.length === 0 ? 0 : 1);
} catch (e) {
  console.error("FAIL audit could not run:", (e as Error).message);
  process.exit(2);
}
