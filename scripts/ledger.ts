#!/usr/bin/env bun
/**
 * ledger — what a run cost, read back from the record.
 *
 * A completed run writes .harness/ledger/<run>.ndjson as it goes. This script
 * reads that record and answers the only three questions worth asking: did it
 * stay inside its level's ceiling, where did the tokens go, and how does it
 * compare to the measured floor.
 *
 * It never talks to the engine and never spends a token: the record has to be
 * readable on its own, or it is useless precisely when it matters.
 *
 * Usage:
 *   bun scripts/ledger.ts list                     # every recorded run
 *   bun scripts/ledger.ts show <run>               # one run, step by step
 *   bun scripts/ledger.ts check <run> [--json]     # exit 1 if the ceiling was broken
 *   bun scripts/ledger.ts floor                    # the measured floor vs each ceiling
 */

import path from "node:path";
import {
  readRun, listRuns, summarize, violations, ceilingFor, type Budget,
} from "./lib/ledger-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "..");
const asJson = process.argv.includes("--json");
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const cmd = args[0];

const budget = (await Bun.file(path.join(REPO, "core/budget.json")).json()) as Budget;

const f = (n: number) => n.toLocaleString("en-US");

if (cmd === "list") {
  const runs = await listRuns(REPO);
  if (asJson) { console.log(JSON.stringify(runs, null, 2)); process.exit(0); }
  if (runs.length === 0) { console.log("هیچ اجرایی ثبت نشده است."); process.exit(0); }
  console.log("run".padEnd(28) + " " + "size".padStart(8) + "  written");
  for (const r of runs) console.log(r.run.padEnd(28) + " " + f(r.size).padStart(8) + "  " + r.mtime);
  process.exit(0);
}

if (cmd === "show") {
  const run = args[1];
  if (!run) { console.error("usage: ledger.ts show <run>"); process.exit(2); }
  const events = await readRun(REPO, run);
  if (events.length === 0) { console.error("اجرایی با این شناسه پیدا نشد: " + run); process.exit(3); }
  const s = summarize(events);
  if (asJson) { console.log(JSON.stringify({ summary: s, events }, null, 2)); process.exit(0); }

  console.log("run: " + s.run + "   level: " + (s.level ?? "?"));
  console.log("steps: " + s.steps + "   in: " + f(s.input) + "   out: " + f(s.output) + "   tools: " + s.toolCalls + "   exit: " + (s.exitCode ?? "?"));
  const c = s.level ? ceilingFor(budget, s.level) : null;
  if (c) console.log("ceiling: " + f(c.maxInputTokensPerStep) + "/step, " + c.maxSteps + " steps   largest step: " + f(s.maxStepInput));
  console.log("");
  for (const e of events) {
    if (e.kind === "start") console.log("START  " + e.label + "  «" + e.prompt.slice(0, 70) + "»");
    if (e.kind === "step") console.log("STEP " + String(e.index).padStart(2) + "  " + e.reason.padEnd(10) + " in " + f(e.input).padStart(7) + "  out " + f(e.output).padStart(5));
    if (e.kind === "tool") console.log("  TOOL  " + e.tool + " [" + e.status + "] " + e.input.slice(0, 90));
    if (e.kind === "budget") console.log("BUDGET " + e.verdict.toUpperCase() + "  " + e.detail);
    if (e.kind === "exit") console.log("EXIT  " + e.code);
  }
  const v = s.level ? violations(s, budget, s.level) : [];
  console.log("");
  console.log(
    s.steps === 0 ? "NOT RUN  هیچ گامی ثبت نشد؛ چیزی اندازه‌گیری نشده."
      : v.length === 0 ? "PASS  داخل سقف سطح ماند"
      : "FAIL  " + v.map((x) => x.detail).join(" · "),
  );
  process.exit(0);
}

if (cmd === "check") {
  const run = args[1];
  if (!run) { console.error("usage: ledger.ts check <run>"); process.exit(2); }
  const events = await readRun(REPO, run);
  if (events.length === 0) { console.error("اجرایی با این شناسه پیدا نشد: " + run); process.exit(3); }
  const s = summarize(events);
  if (!s.level) { console.error("این اجرا سطح ندارد؛ سقفی برای سنجیدن نیست."); process.exit(4); }
  // A run with no steps measured nothing. Counting it as a pass is the exact
  // failure this ledger exists to prevent, so it gets its own verdict.
  if (s.steps === 0) {
    if (asJson) console.log(JSON.stringify({ summary: s, verdict: "NOT RUN", reason: "no step_finish event was recorded; nothing was measured" }, null, 2));
    else console.log("NOT RUN  " + s.run + "  هیچ گامی ثبت نشد؛ چیزی اندازه‌گیری نشده.");
    process.exit(5);
  }
  const v = violations(s, budget, s.level);
  const c = ceilingFor(budget, s.level);
  if (asJson) {
    console.log(JSON.stringify({ summary: s, violations: v, ceiling: c }, null, 2));
  } else if (v.length === 0) {
    console.log("PASS  " + s.run + "  " + s.steps + " step · largest " + f(s.maxStepInput) + " ≤ " + f(c.maxInputTokensPerStep));
  } else {
    for (const x of v) console.log("FAIL  " + x.rule + ": " + x.detail);
  }
  process.exit(v.length === 0 ? 0 : 1);
}

if (cmd === "floor") {
  const floor = budget.measured?.floorInputTokensPerStep ?? null;
  const rows = Object.entries(budget.budget).map(([level, c]) => ({
    level, ceiling: c.maxInputTokensPerStep, maxSteps: c.maxSteps,
    headroom: floor == null ? null : c.maxInputTokensPerStep - floor,
    stepsPossible: floor == null ? null : Math.floor(c.maxInputTokensPerStep / floor),
  }));
  if (asJson) { console.log(JSON.stringify({ floor, measured: budget.measured ?? null, rows }, null, 2)); process.exit(0); }
  console.log("کف اندازه‌گیری‌شده: " + (floor == null ? "(ثبت نشده)" : f(floor) + " توکن/گام"));
  if (budget.measured) console.log("  سنجیده‌شده در " + budget.measured.measuredAt + " روی موتور " + budget.measured.engine);
  console.log("");
  for (const r of rows) {
    const room = r.headroom == null ? "?" : f(r.headroom);
    console.log(r.level + "  ceiling " + f(r.ceiling).padStart(7) + "/step  " + String(r.maxSteps).padStart(2) + " steps  headroom " + room.padStart(7) + "  ~" + (r.stepsPossible ?? "?") + " steps at the floor");
  }
  process.exit(0);
}

console.error("usage: ledger.ts <list|show|check|floor> [args] [--json]");
process.exit(2);
