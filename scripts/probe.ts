#!/usr/bin/env bun
/**
 * probe — run one prompt on the real engine, record what it cost, and stop it
 * the moment it breaks its level's ceiling.
 *
 * Three things this fixes that a bare "opencode run" does not:
 *
 *   1. The run leaves a record. Every step, every tool call and the exit code
 *      land in .harness/ledger/<run>.ndjson as they happen, so "it finished"
 *      can be checked afterwards without guessing.
 *   2. The budget is enforced, not described. Budget ceilings lived in
 *      core/budget.json with no reader; a run could cost ten times its level and
 *      nothing noticed. Now the step that breaks the ceiling ends the run.
 *   3. The workspace is disposable. A probe never runs in a real project: its
 *      cwd is a fresh folder under .harness/scratch/, so a session that decides
 *      to write cannot touch anyone's work.
 *
 * --fixture replays a recorded NDJSON through the same pipeline with no engine
 * and no token spent. That is how the wiring is proven: the budget rule that
 * stops a runaway run is tested by feeding it a runaway run.
 *
 * Usage:
 *   bun scripts/probe.ts --prompt "/project I want to learn Rust" --level L2
 *   bun scripts/probe.ts --fixture probes/fixtures/runaway.ndjson --level L1
 *   bun scripts/probe.ts --prompt "..." --level L2 --sandboxed --profile P2
 */

import path from "node:path";
import { mkdirSync, rmSync } from "node:fs";
import {
  makeRunId, parseEngineLine, stepVerdict, summarize, violations,
  appendEvents, readRun, ceilingFor, type LedgerEvent, type Budget, type Level,
} from "./lib/ledger-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "..");
const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes("--" + n);
const opt = (n: string) => { const i = argv.indexOf("--" + n); return i >= 0 ? argv[i + 1] : undefined; };

const HOME_DIR = process.env.HOME ?? "";

/** This repository is public: an absolute path in a committed log is a leak. */
function redact(text: string): string {
  let t = text;
  const parent = HOME_DIR ? HOME_DIR + "/Opencode Projects/" : "";
  if (parent) {
    const parts = t.split(parent);
    if (parts.length > 1) {
      const rebuilt = [parts[0]];
      for (const part of parts.slice(1)) {
        const name = part.split("/")[0].replace(/["'\x60]+$/, "");
        rebuilt.push("<another-project>" + part.slice(name.length));
      }
      t = rebuilt.join("");
    }
  }
  if (HOME_DIR) t = t.split(HOME_DIR).join("~");
  return t;
}

/**
 * The engine is pinned, never taken from PATH. Measured on this machine:
 * `opencode` on PATH is v2.5.1, while every capability the Harness relies on was
 * probed against 0.0.0-dev-1441. A run that silently used the other binary
 * would be measuring a different product and reporting it as this one.
 */
const ENGINE = opt("engine") ?? path.join(
  HOME_DIR,
  ".local/share/rune-opencode/cli/0.0.0-dev-1441-x64/opencode-cli",
);

const prompt = opt("prompt") ?? "/project I want to learn Rust";
const level = (opt("level") ?? "L2").toUpperCase() as Level;
const fixture = opt("fixture");
const timeoutSec = Number(opt("timeout") ?? 600);
const keep = flag("keep");
const asJson = flag("json");
const sandboxed = flag("sandboxed");
const profile = (opt("profile") ?? "P2").toUpperCase();

const budget = (await Bun.file(path.join(REPO, "core/budget.json")).json()) as Budget;
const ceiling = ceilingFor(budget, level); // throws by name if the level is unknown

// ── the disposable workspace ───────────────────────────────────────────────
// Inside the repository, never in a real project and never in /tmp: the
// sandbox wrapper refuses a workspace outside $HOME, and a probe that cannot be
// sandboxed is a probe nobody runs.
const ws = path.join(REPO, ".harness", "scratch", "probe-" + level.toLowerCase() + "-" + Date.now());
mkdirSync(ws, { recursive: true });

const run = makeRunId(level, new Date(), prompt);
const now = () => new Date().toISOString();

await appendEvents(REPO, [{
  v: 1, run, at: now(), kind: "start",
  level, label: fixture ? "fixture-replay" : "engine-run",
  engine: fixture ? "fixture" : path.basename(path.dirname(ENGINE)),
  prompt: redact(prompt),
}]);

const stop = async (code: number, detail: string): Promise<never> => {
  await appendEvents(REPO, [{ v: 1, run, at: now(), kind: "exit", code }]);
  const events = await readRun(REPO, run);
  const s = summarize(events);
  if (asJson) {
    console.log(JSON.stringify({ run, summary: s, violations: violations(s, budget, level), ceiling, ledger: path.relative(REPO, path.join(REPO, ".harness/ledger", run + ".ndjson")) }, null, 2));
  } else {
    console.log("\n" + "=".repeat(64));
    console.log("RUN " + run + "  level " + level);
    console.log("steps " + s.steps + " · in " + s.input + " · out " + s.output + " · tools " + s.toolCalls + " · exit " + code);
    console.log("ceiling " + ceiling.maxInputTokensPerStep + "/step · " + ceiling.maxSteps + " steps · largest " + s.maxStepInput);
    const v = violations(s, budget, level);
    console.log(
      s.steps === 0 ? "NOT RUN  no step was measured, so the ceiling is unproven"
        : v.length === 0 ? "PASS  inside the level ceiling"
        : "FAIL  " + v.map((x) => x.detail).join(" · "),
    );
    if (detail) console.log("NOTE  " + detail);
    console.log("=".repeat(64));
  }
  if (!keep) rmSync(ws, { recursive: true, force: true });
  process.exit(code);
};

// ── fixture path: the same pipeline, no engine, no token ───────────────────
if (fixture) {
  const text = await Bun.file(path.resolve(REPO, fixture)).text();
  const index = { steps: 0 };
  let broke = false;
  for (const line of text.split("\n")) {
    const events = parseEngineLine(line, run, now(), index);
    if (events.length === 0) continue;
    await appendEvents(REPO, events);
    for (const e of events) {
      if (e.kind !== "step") continue;
      const v = stepVerdict(budget, level, e.index, e.input);
      if (!v.ok) {
        await appendEvents(REPO, [{ v: 1, run, at: now(), kind: "budget", verdict: "exceeded", rule: v.rule, detail: v.detail }]);
        broke = true;
        break;
      }
    }
    if (broke) break;
  }
  await stop(broke ? 1 : 0, broke ? "ceiling broken, run stopped there (fixture)" : "fixture stayed inside the ceiling");
}

// ── real path ──────────────────────────────────────────────────────────────
const engineArgs = ["run", "--agent", "harness", "--format", "json", prompt];
const childArgv = sandboxed
  ? ["bun", path.join(here, "sandbox.ts"), "--workspace", ws, "--profile", profile, "--", "--standalone", ...engineArgs]
  : [ENGINE, ...engineArgs];

if (!sandboxed && !(await Bun.file(ENGINE).exists())) {
  await appendEvents(REPO, [{ v: 1, run, at: now(), kind: "exit", code: 2 }]);
  console.error("sandbox-refused: target engine missing: " + redact(ENGINE));
  rmSync(ws, { recursive: true, force: true });
  process.exit(2);
}

const proc = Bun.spawn(childArgv, { cwd: sandboxed ? REPO : ws, stdout: "pipe", stderr: "pipe" });
const killTimer = setTimeout(() => { try { proc.kill(); } catch { /* already gone */ } }, timeoutSec * 1000);

const index = { steps: 0 };
const decoder = new TextDecoder();
let buffer = "";
let broke: { rule: string; detail: string } | null = null;

for await (const chunk of proc.stdout as ReadableStream<Uint8Array>) {
  buffer += decoder.decode(chunk, { stream: true });
  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";
  for (const line of lines) {
    const events = parseEngineLine(line, run, now(), index);
    if (events.length === 0) continue;
    await appendEvents(REPO, events);
    for (const e of events) {
      if (e.kind === "step") {
        if (!asJson) console.log("STEP " + String(e.index).padStart(2) + " in " + e.input + " out " + e.output);
        const v = stepVerdict(budget, level, e.index, e.input);
        if (!v.ok) broke = { rule: v.rule, detail: v.detail };
      }
      if (e.kind === "tool" && !asJson) console.log("  TOOL " + e.tool + " [" + e.status + "]");
    }
    if (broke) break;
  }
  if (broke) break;
}
if (buffer) {
  const events = parseEngineLine(buffer, run, now(), index);
  if (events.length) await appendEvents(REPO, events);
}

if (broke) {
  try { proc.kill(); } catch { /* already gone */ }
  await appendEvents(REPO, [{ v: 1, run, at: now(), kind: "budget", verdict: "exceeded", rule: broke.rule, detail: broke.detail }]);
  await stop(1, "ceiling broken, run stopped there: " + broke.detail);
}

clearTimeout(killTimer);
const code = await proc.exited;
const err = await new Response(proc.stderr).text();
if (err.trim() && !asJson) console.log("STDERR " + redact(err).slice(0, 400));
await stop(code, "");
