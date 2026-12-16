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
import { mkdirSync, readFileSync, rmSync, existsSync, writeFileSync } from "node:fs";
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
 * The engine is pinned, never taken from PATH, and the pin lives in
 * core/engine.json — one file every script reads. It used to be a literal here
 * and in sandbox.ts while core/budget.json and four documents named a version
 * that was not installed; that is how a floor gets measured on a product nobody
 * is running.
 */
const ENGINE_MANIFEST = (await Bun.file(path.join(REPO, "core/engine.json")).json()) as {
  version: string;
  binary: string;
};
const ENGINE = opt("engine") ?? path.join(HOME_DIR, ENGINE_MANIFEST.binary);

const prompt = opt("prompt") ?? "/project I want to learn Rust";
const level = (opt("level") ?? "L2").toUpperCase() as Level;
const fixture = opt("fixture");
const timeoutSec = Number(opt("timeout") ?? 600);
const keep = flag("keep");
const asJson = flag("json");
/**
 * Sandboxed is the default. It was opt-in, and an opt-in wall is a wall nobody
 * stands behind: the containment gap measured in phase 2 (§7.2) was reproduced
 * every time someone ran a probe the ordinary way. `--no-sandbox` is the escape
 * hatch, and it says so in the result.
 */
const sandboxed = !flag("no-sandbox");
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
    // A failed run and an unmeasured run are different verdicts. The engine
    // saying "Agent not found" is a failure with a cause, not a missing
    // measurement, and reporting it as NOT RUN hid a broken probe for a whole
    // phase.
    console.log(
      s.errors.length > 0 ? "FAIL  engine error: " + s.errors.join(" · ")
        : s.steps === 0 ? "NOT RUN  no step was measured, so the ceiling is unproven"
        : v.length === 0 ? "PASS  inside the level ceiling"
        : "FAIL  " + v.map((x) => x.detail).join(" · "),
    );
    if (sandboxed) console.log("SANDBOX " + profile + " · workspace " + path.relative(REPO, ws));
    if (!sandboxed) console.log("SANDBOX OFF — containment not proven for this run");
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

/**
 * A sandboxed run lives in an empty workspace, so the agent it was told to use
 * did not exist: the engine answered `Agent not found: "harness"` and the probe
 * called that NOT RUN. The fix is to hand the run its own definitions and
 * scripts READ-ONLY, mounted inside the disposable workspace. Reads come from
 * the repository; every write lands in the workspace, which is deleted after.
 * The policy files are read-only on purpose: a run may obey its rules, never
 * rewrite them.
 */
const READ_ONLY_INSIDE = [".opencode", "opencode.jsonc", "AGENTS.md", "scripts", "core"];
const sandboxArgs = [
  "bun", path.join(here, "sandbox.ts"),
  "--workspace", ws,
  "--profile", profile,
];
if (sandboxed) {
  for (const rel of READ_ONLY_INSIDE) {
    const src = path.join(REPO, rel);
    if (!existsSync(src)) continue;
    sandboxArgs.push("--bind-ro", src + ":" + path.join(ws, rel));
  }
  // The workdir guard is named by its ABSOLUTE path in the gitignored config
  // layer, and the engine looks for it there. Inside the namespace that path does
  // not exist — the repo is only bound under the workspace — so the engine
  // silently falls back to its default shell and the guard never runs. A probe
  // that ran with the guard "wired" would be measuring an unguarded engine and
  // reporting PASS. Two things are needed, and both were measured:
  //
  //   1. the guard file, bound at its own absolute path so the layer's value
  //      resolves;
  //   2. the layer itself, inside the workspace — the engine discovers config
  //      per directory, and without it the workspace has no `shell` key at all.
  const guard = path.join(REPO, "scripts", "pwd-guard.ts");
  if (existsSync(guard)) sandboxArgs.push("--bind-ro", guard + ":" + guard);
  const layer = path.join(REPO, ".opencode", "opencode.jsonc");
  if (existsSync(layer) && existsSync(guard)) {
    // The bind target is inside the disposable workspace, so this is a copy, not
    // a read-only mount: the run owns its config and the repo's file is untouched.
    mkdirSync(path.join(ws, ".opencode"), { recursive: true });
    writeFileSync(path.join(ws, ".opencode", "opencode.jsonc"), readFileSync(layer));
  }
}
sandboxArgs.push("--", "--standalone", ...engineArgs);

const childArgv = sandboxed ? sandboxArgs : [ENGINE, ...engineArgs];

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
