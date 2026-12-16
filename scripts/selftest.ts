#!/usr/bin/env bun
/**
 * selftest — the deterministic core, checked in one run.
 *
 * Each block asserts a behaviour the rest of the system depends on. A failure
 * names the behaviour, not the line, because the useful question is "what
 * stopped holding", not "where".
 *
 * Everything here is offline: no model, no network, no engine call. That is
 * the point — the parts that must be true every time are tested every time.
 *
 * Usage: bun scripts/selftest.ts [--json]
 */

import path from "node:path";
import { existsSync, readFileSync, statSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { classify } from "./lib/classify-core.ts";
import { decide, applyAnswer, recordRemainingAssumptions, rank, type Bank } from "./lib/discovery-core.ts";
import { renderBlueprint } from "./lib/blueprint-core.ts";
import {
  blankState, saveState, loadState, listProjects, slugify, isKnown,
  initState, setPath, isSafeId, UNKNOWN,
} from "./lib/state-core.ts";
import { validateRecord, auditSchema } from "./lib/validate-state-core.ts";
import {
  makeRunId, parseEngineLine, summarize, violations, stepVerdict, ceilingFor,
  type Budget, type LedgerEvent,
} from "./lib/ledger-core.ts";
import { audit, deadRules, glob, ownRules, parseJsonc, resolve, REQUIREMENTS, type Rule } from "./lib/permissions-core.ts";
import { sealProblems, validExpectsFrom, judge } from "./lib/sealed-core.ts";

const here = import.meta.dir;
const asJson = process.argv.includes("--json");
const lex = await Bun.file(path.join(here, "../core/lexicon.json")).json();
const bank: Bank = await Bun.file(path.join(here, "../core/questions.json")).json();
const budget: Budget = await Bun.file(path.join(here, "../core/budget.json")).json();

type Result = { check: string; ok: boolean; detail: string };
const results: Result[] = [];

async function check(name: string, fn: () => boolean | Promise<boolean | string>) {
  try {
    const r = await fn();
    results.push({ check: name, ok: r === true, detail: r === true ? "ok" : String(r) });
  } catch (e) {
    results.push({ check: name, ok: false, detail: "threw: " + (e as Error).message });
  }
}

// ── classification ────────────────────────────────────────────────────────
await check("classify: intent beats domain (learn Rust = learning)", () => {
  const r = classify("I want to learn Rust.", lex);
  return r.category === "learning" ? true : "got " + r.category;
});

await check("classify: build verb beats content noun (automation)", () => {
  const r = classify("می‌خواهم یک اتوماسیون برای ارسال فاکتور بنویسم", lex);
  return r.category === "software" ? true : "got " + r.category;
});

await check("classify: unknown text asks instead of guessing", () => {
  const r = classify("ققنوس بنفش", lex);
  return r.category === null && r.clarify ? true : "got " + r.category + ", clarify=" + r.clarify;
});

await check("classify: same input twice = same category", () => {
  const a = classify("می‌خواهم یک CRM بسازم", lex).category;
  const b = classify("می‌خواهم یک CRM بسازم", lex).category;
  return a === b ? true : a + " vs " + b;
});

// ── discovery ─────────────────────────────────────────────────────────────
await check("discovery: first question is the essential one", () => {
  const s = blankState({ id: "t", name: "t", category: "software", level: "L2" });
  const d = decide(bank, s);
  return d.kind === "ask" && d.candidate.q.id === "q.final-output" ? true : "got " + d.kind;
});

await check("discovery: a known fact is never asked again", () => {
  const s = blankState({ id: "t", name: "t", category: "software", level: "L2" });
  applyAnswer(s, bank.questions.find((x) => x.id === "q.final-output")!, "a working CRM");
  const ids = rank(bank, s).map((c) => c.q.id);
  return !ids.includes("q.final-output") ? true : "still ranked after being answered";
});

await check("discovery: it stops when essential facts are covered", () => {
  const s = blankState({ id: "t", name: "t", category: "software", level: "L2" });
  for (const id of ["q.final-output", "q.sw.problem", "q.sw.users", "q.sw.existing"]) {
    applyAnswer(s, bank.questions.find((x) => x.id === id)!, "answered");
  }
  const d = decide(bank, s);
  return d.kind === "stop" ? true : "still asking " + (d.kind === "ask" ? d.candidate.q.id : "");
});

await check("discovery: stopping records assumptions, exactly once", () => {
  const s = blankState({ id: "t", name: "t", category: "learning", level: "L2" });
  recordRemainingAssumptions(bank, s);
  const first = s.assumptions.length;
  recordRemainingAssumptions(bank, s);
  return first > 0 && s.assumptions.length === first ? true : first + " then " + s.assumptions.length;
});

await check("discovery: budget caps the interview even with facts open", () => {
  const s = blankState({ id: "t", name: "t", category: "research", level: "L3" });
  for (let i = 0; i < bank.thresholds.maxQuestions; i++) s.discovery.asked.push("fake-" + i);
  const d = decide(bank, s);
  // The reason is Persian now; match the meaning, not the wording.
  const saysBudget = d.kind === "stop" && /سقف پرسش|budget/.test(d.reason);
  return saysBudget ? true : "got " + (d.kind === "stop" ? d.reason : d.kind);
});

await check("discovery: another category's questions never surface", () => {
  const s = blankState({ id: "t", name: "t", category: "learning", level: "L2" });
  const ids = rank(bank, s).map((c) => c.q.id);
  return !ids.some((id) => id.startsWith("q.sw.")) ? true : "software questions ranked for a learning project";
});

await check("discovery: the same state asks the same question", () => {
  const a = decide(bank, blankState({ id: "t", name: "t", category: "data", level: "L2" }));
  const b = decide(bank, blankState({ id: "t", name: "t", category: "data", level: "L2" }));
  return JSON.stringify(a) === JSON.stringify(b) ? true : "two identical states disagree";
});

// ── state ─────────────────────────────────────────────────────────────────
await check("state: a blank record says unknown, never invents", () => {
  const s = blankState({ id: "t", name: "t" });
  return s.finalOutput === UNKNOWN && s.audience === UNKNOWN && !isKnown(s, "audience")
    ? true : "a blank field looked known";
});

await check("state: a Persian slug stays readable, stable and path-safe", () => {
  const a = slugify("پروژه املاک");
  const b = slugify("پروژه املاک");
  // Readable beats ascii: the id is what the user types in /continue. What it
  // must never contain is a separator or a dot.
  const safe = /^[^\/\\\.\s]+$/.test(a);
  return safe && a === b && a.length > 0 ? true : "got " + a + " / " + b;
});

const SCRATCH_ID = "selftest-project";
const scratchPath = path.join(here, "../.harness/projects", SCRATCH_ID);
await Bun.$`rm -rf ${scratchPath}`.quiet();

await check("state: set + save + load round-trips a nested path", async () => {
  const s = blankState({ id: SCRATCH_ID, name: "selftest", category: "software", level: "L2" });
  setPath(s, "constraints.stack", "rust");
  await saveState(s);
  const loaded = await loadState(SCRATCH_ID);
  return (loaded as any)?.constraints?.stack === "rust" ? true : "nested path lost";
});

await check("state: init never overwrites an existing record", async () => {
  const again = await initState({ id: SCRATCH_ID, name: "different name" });
  if (again.created) return "it overwrote";
  return again.state.name === "selftest" ? true : "name became " + again.state.name;
});

await check("state: a saved record appears in the list", async () => {
  const p = await listProjects();
  return p.some((x) => x.id === SCRATCH_ID) ? true : "record missing from list";
});

await check("state: an unknown id returns null, not a fabricated record", async () => {
  const other = await loadState("no-such-project-xyz");
  return other === null ? true : "fabricated a record";
});

await check("state: the record directory is the same from any cwd", async () => {
  const fromRoot = path.resolve(here, "../.harness/projects");
  const fromDeep = path.resolve(here, "lib", "../../.harness/projects");
  return fromRoot === fromDeep ? true : "two cwds disagree on the record root";
});

await Bun.$`rm -rf ${scratchPath}`.quiet();

// ── ledger and budget ─────────────────────────────────────────────────────
// The budget rule is the part that has to hold every time, so it is checked
// with no engine and no child process: a rule only a model run can verify is a
// rule nobody verifies.

const ledgerBudget = budget;
const stepLine = (input: number, reason = "tool-calls") =>
  JSON.stringify({ type: "step_finish", part: { reason, tokens: { input, output: 100 } } });

await check("ledger: an engine step line becomes one step event", () => {
  const idx = { steps: 0 };
  const ev = parseEngineLine(stepLine(26000), "r", "now", idx);
  return ev.length === 1 && ev[0].kind === "step" && (ev[0] as any).input === 26000 && idx.steps === 1
    ? true : JSON.stringify(ev);
});

await check("ledger: a torn or unknown line yields nothing, never a guess", () => {
  const idx = { steps: 0 };
  const a = parseEngineLine("{not json", "r", "now", idx);
  const b = parseEngineLine(JSON.stringify({ type: "mystery", part: {} }), "r", "now", idx);
  return a.length === 0 && b.length === 0 && idx.steps === 0 ? true : "invented an event";
});

await check("ledger: a step over the level ceiling is refused at that step", () => {
  const l1 = ceilingFor(ledgerBudget, "L1");
  const over = stepVerdict(ledgerBudget, "L1", 1, l1.maxInputTokensPerStep + 1);
  const under = stepVerdict(ledgerBudget, "L1", 1, l1.maxInputTokensPerStep);
  // Exactly at the ceiling is allowed; one token over is not.
  return over.ok === false && under.ok === true ? true : JSON.stringify({ over, under });
});

await check("ledger: too many steps is refused even when each is cheap", () => {
  const l1 = ceilingFor(ledgerBudget, "L1");
  const v = stepVerdict(ledgerBudget, "L1", l1.maxSteps + 1, 1000);
  return v.ok === false && v.rule === "steps" ? true : JSON.stringify(v);
});

await check("ledger: an unknown level is an error, never a silent default", () => {
  try {
    ceilingFor(ledgerBudget, "L9");
    return "returned a ceiling for a level that does not exist";
  } catch {
    return true;
  }
});

await check("ledger: summary and violations agree on a runaway run", () => {
  const events: LedgerEvent[] = [
    { v: 1, run: "r", at: "t", kind: "start", level: "L1", label: "x", engine: "x", prompt: "x" },
    { v: 1, run: "r", at: "t", kind: "step", index: 1, reason: "tool-calls", input: 26000, output: 100 },
    { v: 1, run: "r", at: "t", kind: "step", index: 2, reason: "stop", input: 90000, output: 100 },
    { v: 1, run: "r", at: "t", kind: "exit", code: 1 },
  ];
  const s = summarize(events);
  const v = violations(s, ledgerBudget, "L1");
  return s.steps === 2 && s.input === 116000 && s.maxStepInput === 90000 && v.length === 1 && v[0].rule === "step-input"
    ? true : JSON.stringify({ s, v });
});

await check("ledger: a run inside its ceiling reports no violation", () => {
  const events: LedgerEvent[] = [
    { v: 1, run: "r", at: "t", kind: "start", level: "L1", label: "x", engine: "x", prompt: "x" },
    { v: 1, run: "r", at: "t", kind: "step", index: 1, reason: "stop", input: 25900, output: 100 },
  ];
  return violations(summarize(events), ledgerBudget, "L1").length === 0 ? true : "flagged a clean run";
});

await check("ledger: a run id is sortable, typed and path-safe", () => {
  const a = makeRunId("L2", new Date("2026-12-14T05:00:00Z"), "same");
  const b = makeRunId("L2", new Date("2026-12-14T05:00:00Z"), "same");
  const safe = /^[A-Za-z0-9._-]+$/.test(a) && a.startsWith("L2-");
  return safe && a === b ? true : "got " + a + " / " + b;
});

// ── permissions ───────────────────────────────────────────────────────────
// The security policy is the one part of this repo where a silent break costs
// a credential, and until now the only way to check it was to start the engine.
// The logic lives in lib/permissions-core.ts, so these run offline on every
// selftest — and the last block checks the config we actually ship, which is
// what makes the guard part of the suite rather than a script nobody runs.

const shippedConfig = await Bun.file(path.join(here, "../opencode.jsonc")).text();

/** The shape the shipped policy is supposed to have, for use as a baseline. */
const GOOD_POLICY: Rule[] = [
  { action: "*", resource: "*", effect: "allow" },
  { action: "read", resource: "*.env", effect: "deny" },
  { action: "read", resource: "*.env.*", effect: "deny" },
  { action: "read", resource: "*.env.example", effect: "allow" },
  { action: "external_directory", resource: "*", effect: "ask" },
  { action: "edit", resource: "/*", effect: "ask" },
  { action: "read", resource: "/*", effect: "ask" },
  { action: "shell", resource: "rm *", effect: "ask" },
  { action: "shell", resource: "*Opencode Projects*", effect: "ask" },
  { action: "shell", resource: "*../*", effect: "ask" },
  { action: "skill", resource: "*", effect: "deny" },
  { action: "skill", resource: "harness-*", effect: "allow" },
];

await check("permissions: a wildcard pattern behaves like the engine's glob", () => {
  const hits = glob("*.env", ".env") && glob("*.env.*", ".env.example") && glob("*.env.*", ".env.local");
  // `*.env` does NOT match `.env.local`: measured, and the reason `.env.*` is
  // written as a second rule instead of relying on the first.
  const misses = !glob("*.env", ".env.local") && !glob("*.env", "src/app.ts") && !glob("*.env.example", ".env.local");
  return hits && misses ? true : JSON.stringify({ hits, misses });
});

await check("permissions: the last matching rule wins, not the first", () => {
  const denyThenAllow: Rule[] = [
    { action: "read", resource: "*.env.*", effect: "deny" },
    { action: "read", resource: "*.env.example", effect: "allow" },
  ];
  const forward = resolve(denyThenAllow, "read", ".env.example");
  const reversed = resolve([...denyThenAllow].reverse(), "read", ".env.example");
  return forward === "allow" && reversed === "deny" ? true : JSON.stringify({ forward, reversed });
});

await check("permissions: a policy that lost a deny fails the audit", () => {
  const withoutDeny: Rule[] = [
    { action: "*", resource: "*", effect: "allow" },
    { action: "*", resource: "*", effect: "allow" }, // the late allow that eats everything
  ];
  const v = audit(withoutDeny);
  const ids = v.map((x) => x.id);
  return ids.includes("secrets-denied") && ids.includes("skills-restricted") && v.length >= 5
    ? true : JSON.stringify(ids);
});

await check("permissions: a clean policy passes every probe", () => {
  const v = audit(GOOD_POLICY);
  return v.length === 0 ? true : JSON.stringify(v.map((x) => x.id + ":" + x.got));
});

await check("permissions: order alone can kill a rule, and the audit says so", () => {
  // The exact historical bug: the example allow written above the denies.
  const wrongOrder: Rule[] = [...GOOD_POLICY];
  const example = wrongOrder.findIndex((r) => r.resource === "*.env.example");
  const [line] = wrongOrder.splice(example, 1);
  wrongOrder.splice(1, 0, line); // back above the two denies
  const v = audit(wrongOrder);
  return v.length === 1 && v[0].id === "env-example-readable"
    ? true : JSON.stringify(v.map((x) => x.id + " want=" + x.want + " got=" + x.got));
});

await check("permissions: a rule written twice with two effects is reported dead", () => {
  const rules: Rule[] = [
    { action: "read", resource: "*.env", effect: "deny" },
    { action: "read", resource: "*.env", effect: "allow" },
  ];
  const d = deadRules(rules);
  return d.length === 1 && d[0].rule.effect === "deny" && d[0].by.effect === "allow"
    ? true : JSON.stringify(d);
});

await check("permissions: an overlap that is not a duplicate is not called dead", () => {
  // `allow *.env.example` after `deny *.env.*` restores one file on purpose.
  // A warning here would be noise, and noise is how a real warning gets missed.
  const rules: Rule[] = [
    { action: "read", resource: "*.env.*", effect: "deny" },
    { action: "read", resource: "*.env.example", effect: "allow" },
  ];
  return deadRules(rules).length === 0 ? true : "flagged an intended overlap";
});

await check("permissions: JSONC parsing keeps a // inside a string", () => {
  // The $schema URL is the line a naive comment-stripper eats.
  const parsed = parseJsonc('{ "u": "https://x/y", // note\n "n": 1 }') as { u: string; n: number };
  return parsed.u === "https://x/y" && parsed.n === 1 ? true : JSON.stringify(parsed);
});

await check("permissions: the config we ship holds every promise", () => {
  // Not a fixture. The real file, so a bad edit cannot pass selftest.
  const own = ownRules(shippedConfig);
  if (own.length === 0) return "opencode.jsonc declared no permissions";
  const v = audit(own);
  const d = deadRules(own);
  if (d.length) return "dead rule: " + JSON.stringify(d[0]);
  return v.length === 0 ? true : JSON.stringify(v.map((x) => x.id + " want=" + x.want + " got=" + x.got));
});

// ── engine pin ────────────────────────────────────────────────────────────
// The version was written in five places and they disagreed: the CLI on PATH
// said v2.5.1, the install folder 0.0.0-dev-1441, and core/budget.json plus four
// documents 0.0.0-dev-1428 — not installed. A floor measured on an engine that
// does not exist is a number about nothing. One manifest now holds the pin, and
// this check makes every other copy prove it still matches.

const engineManifest = (await Bun.file(path.join(here, "../core/engine.json")).json()) as {
  version: string;
  binary: string;
};

await check("engine: the manifest names an engine that is actually installed", () => {
  const bin = path.join(process.env.HOME ?? "", engineManifest.binary);
  if (!existsSync(bin)) return "not installed: " + engineManifest.binary;
  const r = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 30_000 });
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  if (!out.includes(engineManifest.version)) {
    return `manifest says ${engineManifest.version}, binary reports ${out.trim().slice(0, 60)}`;
  }
  return true;
});

await check("engine: budget.json was measured on the pinned engine", () => {
  const b = JSON.parse(readFileSync(path.join(here, "../core/budget.json"), "utf8")) as {
    measured?: { engine?: string; floorInputTokensPerStep?: number };
  };
  if (!b.measured?.engine) return "budget.json records no measured engine";
  if (b.measured.engine !== engineManifest.version) {
    return `budget measured on ${b.measured.engine}, pin is ${engineManifest.version}`;
  }
  const floor = b.measured.floorInputTokensPerStep ?? 0;
  const ceiling = 40_000; // the L1 ceiling the floor must fit under
  return floor > 0 && floor < ceiling
    ? true
    : `floor ${floor} does not fit under the L1 ceiling ${ceiling}`;
});

await check("engine: no script hardcodes a version instead of reading the manifest", () => {
  // The literal is what drifted last time. A script that needs the engine reads
  // core/engine.json; a script that types a version is the bug returning.
  const offenders: string[] = [];
  for (const f of ["sandbox.ts", "probe.ts"]) {
    const text = readFileSync(path.join(here, f), "utf8");
    if (/0\.0\.0-dev-\d+/.test(text)) offenders.push(f);
  }
  return offenders.length === 0 ? true : "hardcoded version in " + offenders.join(", ");
});

// ── the gate ──────────────────────────────────────────────────────────────
// A guard nobody runs is not a guard. The project shipped selftest for a whole
// phase with no hook and no CI, so this checks the hook is installed AND wired:
// the config points at .githooks, the hooks are executable, and they are the
// ones that run selftest. A fresh clone fails this until install-gate runs,
// which is the honest state — it says "not gated", it does not say "fine".

const hooksDir = path.join(here, "../.githooks");

await check("gate: git is pointed at the project hooks", () => {
  const r = spawnSync("git", ["config", "--get", "core.hooksPath"], { cwd: path.join(here, ".."), encoding: "utf8" });
  const got = (r.stdout ?? "").trim();
  return got === ".githooks" ? true : `core.hooksPath is "${got || "(unset)"}", want ".githooks" — run: bun scripts/install-gate.ts`;
});

for (const hook of ["pre-commit", "pre-push"]) {
  await check(`gate: ${hook} is executable and runs selftest`, () => {
    const f = path.join(hooksDir, hook);
    if (!existsSync(f)) return `${hook} missing — run: bun scripts/install-gate.ts`;
    if (!(statSync(f).mode & 0o111)) return `${hook} is not executable`;
    const text = readFileSync(f, "utf8");
    return text.includes("scripts/selftest.ts") ? true : `${hook} does not call selftest`;
  });
}

await check("gate: a hook refuses instead of passing when bun is missing", () => {
  // The failure mode that matters: a hook that cannot find its runtime must not
  // exit 0. A missing runtime that reads as "nothing to check" is worse than no
  // hook, because it reports green.
  for (const hook of ["pre-commit", "pre-push"]) {
    const f = path.join(hooksDir, hook);
    if (!existsSync(f)) return `${hook} missing`;
    const text = readFileSync(f, "utf8");
    if (!text.includes("$HOME/.bun/bin/bun")) return `${hook} does not look for bun outside PATH`;
    if (!/no bun runtime found[\s\S]{0,400}exit 2/.test(text)) return `${hook} would not refuse clearly`;
  }
  return true;
});

await check("gate: pre-push covers what --no-verify walks past", () => {
  // `git commit --no-verify` always works — that is git's design, not a bug to
  // fix. The answer is a second gate at the other end, so a bypassed commit can
  // exist locally and still never leave. Verified by hand that --no-verify
  // bypasses pre-commit; this is what catches it on the way out.
  const f = path.join(hooksDir, "pre-push");
  if (!existsSync(f)) return "pre-push missing — run: bun scripts/install-gate.ts";
  const text = readFileSync(f, "utf8");
  const callsSelftest = text.includes("scripts/selftest.ts");
  // The blocking branch: the `if ! ... selftest` failure path must exit non-zero.
  const blocks = /if\s*!\s*"\$BUN"\s+scripts\/selftest\.ts[\s\S]*?exit 1/.test(text);
  return callsSelftest && blocks ? true : "pre-push would not block on failure";
});

// ── blueprint ─────────────────────────────────────────────────────────────
// The renderer is pure, so the gate can afford to run it: one rich record in,
// one assertion out. The deep cases (fixtures, real records, the CLI contract)
// live in probes/step-3.0/run.ts and are run separately — a gate that takes
// seconds stops being run, which is the failure this whole gate exists for.

await check("blueprint: a rich record renders all sixteen spec sections", () => {
  const rich = blankState({ id: "gate", name: "آزمون", category: "software", level: "L2" });
  rich.objective = "یک هدف روشن";
  const routing = JSON.parse(readFileSync(path.join(here, "../core/routing.json"), "utf8"));
  const b = renderBlueprint({ state: rich, routing, modules: [], generatedAt: "2026-12-15T00:00:00.000Z" });
  const sections = b.markdown.split("\n").filter((l) => /^## [۰-۹]+\./.test(l)).length;
  return sections === 16 && b.totalCount === 16 ? true : `${sections} sections, totalCount ${b.totalCount}`;
});

await check("blueprint: a blank record never invents a fact", () => {
  // The failure this guards: a renderer that fills a gap with a plausible
  // sentence. A bare record has almost nothing, so almost everything must say
  // (نامشخص) — and the two sections that are structurally unprovable from a
  // record stay blank even when every other fact is present.
  const bare = blankState({ id: "gate2", name: "خالی", level: "L1" });
  const routing = JSON.parse(readFileSync(path.join(here, "../core/routing.json"), "utf8"));
  const b = renderBlueprint({ state: bare, routing, modules: [], generatedAt: "2026-12-15T00:00:00.000Z" });
  if (!b.markdown.includes(UNKNOWN)) return "no (نامشخص) anywhere on a blank record";
  if (b.unknownSections.length < 10) return `only ${b.unknownSections.length} sections reported unknown`;
  return true;
});

// ── the record's schema ───────────────────────────────────────────────────
// The template was prose with keys named `fields` and `isolation`: nothing read
// it, so nothing rejected a malformed record. Now saveState refuses one. These
// two checks hold the two halves: the schema is real, and the writer consults it.

await check("schema: the template is a JSON Schema, not prose about one", () => {
  const s = JSON.parse(readFileSync(path.join(here, "../templates/state.schema.json"), "utf8"));
  if (typeof s.properties !== "object") return "no properties — this is not a schema";
  if (!Array.isArray(s.required)) return "no required list";
  if ("fields" in s) return "still has the old prose `fields` key";
  const unknown = auditSchema(s);
  return unknown.length === 0 ? true : `unknown keyword: ${unknown[0].path}: ${unknown[0].message}`;
});

await check("schema: a record with an impossible value is refused by the validator", () => {
  const schema = JSON.parse(readFileSync(path.join(here, "../templates/state.schema.json"), "utf8"));
  const s = blankState({ id: "gate-schema", name: "آزمون", level: "L1" });
  const clean = validateRecord(s, schema);
  if (clean.length) return `a blank record should be valid: ${clean[0].path}: ${clean[0].message}`;
  const broken = validateRecord({ ...s, level: "L9" }, schema);
  return broken.length > 0 ? true : "an impossible level validated clean";
});

await check("schema: an id cannot walk out of the projects directory", () => {
  // Verified by hand before the fix: loadState("../../../../tmp/x") really read
  // a record from outside .harness/projects. The id is a command-line argument,
  // so this was reachable, not theoretical.
  const unsafe = ["../x", "/etc/passwd", "a/b", "a\\b", "", "a\0b"];
  for (const id of unsafe) if (isSafeId(id)) return `isSafeId accepted ${JSON.stringify(id)}`;
  if (!isSafeId("crm-املاک")) return "isSafeId rejected a legitimate Persian id";
  return true;
});

// ── the working-directory boundary ────────────────────────────────────────
// The engine's permission rules match the command TEXT, so `workdir` is invisible
// to every one of them: `workdir: "/tmp"` with `printf > f` wrote outside the
// project and matched nothing (phase-2 report §7.2). The guard is wired through
// the engine's `shell` key, which is the only place PWD is observable.
//
// The deep cases — refusal naming, nested folders, exit-code passthrough, the
// real engine driving it — live in probes/step-3.5/run.ts. These two hold the
// wiring, because a guard nobody wired is a file that never runs.
//
// The wiring lives in the gitignored `.opencode/opencode.jsonc` layer, not in
// the committed config: the engine requires a literal absolute path, does not
// expand `$HOME`, and silently ignores a relative one (measured 2026-12-16 — a
// `"shell": "scripts/pwd-guard.ts"` line in opencode.jsonc never ran the guard
// at all). An absolute path carries a user name, so it cannot be committed.

await check("workdir: the installed layer names the guard with an absolute path", () => {
  const layer = path.join(here, "..", ".opencode", "opencode.jsonc");
  if (!existsSync(layer)) return "no .opencode/opencode.jsonc — run: bun scripts/install-gate.ts";
  const shell = readFileSync(layer, "utf8").match(/"shell"\s*:\s*"([^"]*)"/)?.[1];
  if (!shell) return "the layer has no shell key — workdir is unguarded again";
  if (!shell.includes("pwd-guard")) return `shell names ${shell}, not the guard`;
  // A path under "Opencode Projects" legitimately contains a space. What must be
  // rejected is a command line (`path -x`), which the engine does not split.
  if (/\s+-\S/.test(shell)) return "the value looks like a command line; the engine does not split it, so nothing runs";
  // A relative path is the exact trap this check exists for: the engine ignores
  // it silently and falls back to its default shell.
  if (!path.isAbsolute(shell)) return `relative path: the engine ignores it silently, so the guard never runs`;
  if (!existsSync(shell)) return `the guard is missing: ${shell}`;
  if (!(statSync(shell).mode & 0o111)) return "the guard is not executable — the engine falls back to its default shell silently";
  return true;
});

await check("workdir: the committed config carries no personal absolute path", () => {
  // The other half of the same decision. A `"shell"` line in the committed file
  // would either be relative (and ignored) or absolute (and leak a user name
  // into a public repository). Neither is acceptable, so the key must be absent.
  const raw = readFileSync(path.join(here, "../opencode.jsonc"), "utf8");
  const shell = raw.match(/"shell"\s*:\s*"([^"]*)"/)?.[1];
  if (shell) return `opencode.jsonc carries shell=${shell}; it belongs in the gitignored layer`;
  return true;
});

await check("workdir: the guard refuses a cwd outside the project and allows one inside", () => {
  const guard = path.join(here, "..", "scripts", "pwd-guard.ts");
  if (!existsSync(guard)) return "scripts/pwd-guard.ts is missing";
  const inside = spawnSync(process.execPath, [guard, "-c", "echo in"], { cwd: path.join(here, ".."), encoding: "utf8" });
  if (inside.status !== 0) return `refused a command inside the project (exit ${inside.status})`;
  const outside = spawnSync(process.execPath, [guard, "-c", "echo out"], { cwd: tmpdir(), encoding: "utf8" });
  if (outside.status !== 2) return `allowed a command outside the project (exit ${outside.status})`;
  if (!/REFUSED/.test((outside.stdout ?? "") + (outside.stderr ?? ""))) return "refused without saying why";
  return true;
});

// ── the sealed set ────────────────────────────────────────────────────────
// `seal` and `check` each used to carry their own copy of the rules, and `seal`
// had no copy at all: a 40-case set in one category sealed, and the next `check`
// called it INVALID. The lock could be written over a broken set, which is not a
// lock. One function now answers for both, and these two checks hold it.

await check("sealed: seal and check judge a set by the same rules", () => {
  const manifest = JSON.parse(readFileSync(path.join(here, "../benchmarks/sealed/manifest.json"), "utf8"));
  const planned = Object.entries(manifest.planned as Record<string, number>);
  const cases = planned.flatMap(([slot, n]) =>
    Array.from({ length: n }, (_, i) => ({ id: `${slot}${i}`, slot, text: "متن", expect: slot, note: "" })),
  );
  const good = sealProblems({ version: 1, created: "x", cases }, manifest, planned.map(([k]) => k));
  if (good.length) return `a well-formed set was refused: ${good[0]}`;

  // Everything in one slot is the case that sealed for real before the fix.
  const skewed = cases.map((c) => ({ ...c, expect: "software" }));
  if (!sealProblems({ version: 1, created: "x", cases: skewed }, manifest, planned.map(([k]) => k)).length) {
    return "a set with every case in one category was accepted";
  }

  // A gate you can shrink is not a gate: ten cases where it expects forty.
  const short = cases.slice(0, 10);
  if (!sealProblems({ version: 1, created: "x", cases: short }, manifest, planned.map(([k]) => k)).length) {
    return "a set shorter than the gate's total was accepted";
  }
  return true;
});

await check("sealed: an expect the classifier cannot return is refused", () => {
  const lex = JSON.parse(readFileSync(path.join(here, "../core/lexicon.json"), "utf8"));
  const valid = validExpectsFrom(lex);
  if (valid.length < 8) return `only ${valid.length} categories read from the lexicon`;
  const manifest = JSON.parse(readFileSync(path.join(here, "../benchmarks/sealed/manifest.json"), "utf8"));
  const planned = Object.entries(manifest.planned as Record<string, number>);
  const cases = planned.flatMap(([slot, n]) =>
    Array.from({ length: n }, (_, i) => ({ id: `${slot}${i}`, slot, text: "متن", expect: slot, note: "" })),
  );
  cases[0].expect = "gardening";
  const problems = sealProblems({ version: 1, created: "x", cases }, manifest, valid);
  return problems.some((p) => p.includes("gardening")) ? true : "an impossible expect was accepted";
});

await check("sealed-draft: the Markdown round-trips into the set", () => {
  // The Markdown is the form a person edits; the JSON is what the gate reads. If
  // the converter silently drops a sentence, the set scores something nobody
  // wrote. Built here from a tiny fixture so the check never reads the real
  // draft, which is owner-only and may legitimately be mid-edit.
  const md = [
    "# draft",
    "",
    "## software — نرم‌افزار (1)",
    "",
    "### sw01",
    "برای داروخانه یک برنامهٔ مدیریت انبار لازم دارم",
    "یادداشت: برنامه‌ساختن، صریح.",
    "",
    "## UNKNOWN — نامشخص (1)",
    "",
    "### un01",
    "از کجا شروع کنم؟",
    "",
  ].join("\n");
  const tmp = path.join(here, "../.harness/sealed-roundtrip.md");
  mkdirSync(path.dirname(tmp), { recursive: true });
  try {
    writeFileSync(tmp, md);
    const r = spawnSync(process.execPath, [path.join(here, "sealed-draft.ts"), "--md", tmp, "--check"], { encoding: "utf8" });
    // Two slots where the gate wants forty must fail the count, and the failure
    // has to name it — a converter that reports "clean" here is the bug.
    if (r.status === 0) return "two slots passed a forty-slot gate";
    if (!/40/.test(r.stdout + r.stderr)) return "the refusal did not name the count";
    return true;
  } finally {
    rmSync(tmp, { force: true });
  }
});

await check("sealed: a named category is not a correct UNKNOWN, and asking is counted apart", () => {
  // The rule this replaced counted `clarify: true` as a correct UNKNOWN, so a
  // classifier that guessed and then offered to clarify scored full on every
  // unknown slot. Measured: the change moves no number today, it changes what
  // the gate rewards tomorrow.
  const cases = [{ id: "un01", slot: "UNKNOWN", text: "x", expect: "UNKNOWN" }];
  const guessed = judge(cases, () => ({ category: "research", clarify: true, confidence: "low" }))[0];
  if (guessed.ok) return "a named category counted as a correct UNKNOWN";
  if (!guessed.asked) return "the clarify flag was not reported";
  const silent = judge(cases, () => ({ category: null, clarify: true, confidence: "low" }))[0];
  return silent.ok && silent.asked ? true : "a silent classifier with clarify was not counted correct and asking";
});

await check("sealed: accept is scrutinised like expect, and unknown_kind must fit its slot", () => {
  const manifest = JSON.parse(readFileSync(path.join(here, "../benchmarks/sealed/manifest.json"), "utf8"));
  const planned = Object.entries(manifest.planned as Record<string, number>);
  const valid = planned.map(([k]) => k);
  const full = planned.flatMap(([slot, n]) =>
    Array.from({ length: n }, (_, i) => ({ id: `${slot}${i}`, slot, text: "متن", expect: slot, note: "" })),
  );
  const check1 = (mutate: (c: any[]) => void) => {
    const cases: any[] = structuredClone(full);
    mutate(cases);
    return sealProblems({ version: 1, created: "x", cases }, manifest, valid);
  };

  if (!check1((c) => (c[0].accept = ["gardening"])).length) return "accept naming a nonexistent category was accepted";
  if (!check1((c) => (c[0].accept = ["data"])).length) return "accept without its own expect was accepted";
  if (check1((c) => (c[0].accept = [c[0].expect, "data"])).length) return "a valid accept list was refused";
  if (!check1((c) => (c[0].unknown_kind = "underspecified")).length) return "unknown_kind on a non-UNKNOWN slot was accepted";
  if (!check1((c) => (c[0].accept = [])).length) return "an empty accept list was accepted";
  return true;
});

// ── report ────────────────────────────────────────────────────────────────
const failed = results.filter((r) => !r.ok);
if (asJson) {
  console.log(JSON.stringify({ total: results.length, failed: failed.length, results }, null, 2));
} else {
  for (const r of results) console.log((r.ok ? "PASS  " : "FAIL  ") + r.check + (r.ok ? "" : "  → " + r.detail));
  console.log("");
  console.log(failed.length ? "FAIL  " + failed.length + "/" + results.length + " failed" : "PASS  " + results.length + "/" + results.length);
}
process.exit(failed.length ? 1 : 0);