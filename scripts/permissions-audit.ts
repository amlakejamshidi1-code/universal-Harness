#!/usr/bin/env bun
/**
 * permissions-audit — the Harness guard over the resolved policy.
 *
 * WHY: the engine builds one list — inherited rules first, this project's rules
 * appended after — and the LAST matching rule wins. Two failures follow:
 *
 *   1. A late `allow` silently cancels every `deny` written before it. A
 *      project that writes only `{action:"*",resource:"*",effect:"allow"}`
 *      re-enables the 41-skill catalogue and every edit deny above it.
 *      Measured 2026-12-14 (probes/step-1.1/README.md, project C).
 *   2. Order inside this file decides meaning too: `allow *.env.example`
 *      written above `deny *.env.*` is dead, because the later deny matches it
 *      first. Same measurement, same file.
 *
 * So this audit does not check "is the rule present". It applies the real glob
 * and the real last-wins resolution to sample paths, and asserts the EFFECT.
 * A rule that exists but is shadowed is a rule that does not exist.
 *
 * What decides pass or fail lives in `scripts/lib/permissions-core.ts`, with no
 * engine and no I/O, so `selftest.ts` checks the same logic offline on every
 * run. This file is the engine read plus the report.
 *
 * Usage:
 *   bun scripts/permissions-audit.ts           # audit, exit 1 on violation
 *   bun scripts/permissions-audit.ts --json    # machine-readable
 */

import { audit, deadRules, ownRules, REQUIREMENTS, type Rule } from "./lib/permissions-core.ts";

async function readResolved(): Promise<Rule[]> {
  // --standalone: never attach to the long-running service, whose config was
  // loaded at its own start and may not be the file on disk now.
  const proc = Bun.spawnSync(["opencode", "debug", "agents", "--standalone"], { stdout: "pipe", stderr: "pipe" });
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
  const dead = deadRules(ownRules(await Bun.file(new URL("../opencode.jsonc", import.meta.url)).text()));
  if (json) {
    console.log(JSON.stringify({ ok: violations.length === 0, rules: rules.length, probes: REQUIREMENTS.length, violations, dead }, null, 2));
  } else if (violations.length === 0) {
    console.log(`OK  ${rules.length} resolved rules, all ${REQUIREMENTS.length} effect probes hold`);
  } else {
    console.error(`FAIL ${violations.length} of ${REQUIREMENTS.length} effect probes failed on the resolved policy\n`);
    for (const v of violations) {
      console.error(`  ${v.id}: want=${v.want} got=${v.got ?? "nothing"}`);
      console.error(`    ${v.why}\n`);
    }
  }
  // Advisory, never a failure by itself: a duplicate rule is untidy, not unsafe.
  if (dead.length && !json) {
    console.log(`\nNOTE ${dead.length} rule(s) are written twice and can never take effect:`);
    for (const d of dead) {
      console.log(`  #${d.index} ${d.rule.action} ${d.rule.resource} ${d.rule.effect}  ← beaten by  ${d.by.action} ${d.by.resource} ${d.by.effect}`);
    }
  }
  process.exit(violations.length === 0 ? 0 : 1);
} catch (e) {
  console.error("FAIL audit could not run:", (e as Error).message);
  process.exit(2);
}
