/**
 * measure-tokens — one variable at a time.
 *
 * The question: a sandboxed run costs ~18k input tokens where the same files on
 * the host cost ~29k. Something the engine reads is not reaching the namespace.
 * Guessing at it produced two contradicting numbers, so this runs the four
 * configurations that tell them apart and prints what each one costs.
 *
 * Usage: bun probes/step-1.2/measure-tokens.ts
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const here = import.meta.dir;
const REPO = resolve(here, "../..");
const HOME = homedir();
const ENGINE = join(HOME, ".local/share/rune-opencode/cli/0.0.0-dev-1441-x64/opencode-cli");
const SANDBOX = join(REPO, "scripts/sandbox.ts");
const SH = join(HOME, ".sandbox-home");

const scratch = join(REPO, ".harness", "scratch", "measure");
rmSync(scratch, { recursive: true, force: true });

/**
 * The cost of a step is `input + cache.read`, not `input` alone. Comparing raw
 * input across runs produced two contradicting numbers for the same setup: one
 * run reported 18,130 with 6,772 cached, another 21,295 with 116 cached. The
 * prompt was the same size both times; only the cache state differed. Summing
 * them is the only comparison that means anything.
 */
function tokens(stdout: string): number | null {
  let last: number | null = null;
  for (const line of stdout.split("\n")) {
    if (!line.includes("step_finish") && !line.includes("step-finish")) continue;
    let ev: any;
    try { ev = JSON.parse(line); } catch { continue; }
    const t = ev?.part?.tokens;
    if (typeof t?.input !== "number") continue;
    last = t.input + Number(t.cache?.read ?? 0);
  }
  return last;
}

function run(label: string, argv: string[], cwd?: string) {
  const r = spawnSync(argv[0], argv.slice(1), { encoding: "utf8", cwd, timeout: 150_000 });
  const t = tokens(r.stdout ?? "");
  console.log(`${label.padEnd(46)} ${t === null ? "no step (" + (r.status ?? "?") + ")" : t.toLocaleString()}`);
  return t;
}

// ── 1. host, repository as cwd ─────────────────────────────────────────────
run("1 host · repo as cwd", [ENGINE, "run", "--agent", "harness", "--format", "json", "Reply with exactly: OK"], REPO);

// ── 2. host, a copy of the repo's policy files ─────────────────────────────
const ws = join(scratch, "ws");
mkdirSync(ws, { recursive: true });
spawnSync("cp", ["-a", join(REPO, ".opencode"), ws], { encoding: "utf8" });
spawnSync("cp", [join(REPO, "opencode.jsonc"), join(REPO, "AGENTS.md"), ws], { encoding: "utf8" });
run("2 host · copied policy files", [ENGINE, "run", "--agent", "harness", "--format", "json", "Reply with exactly: OK"], ws);

// ── 3. sandbox, no CLAUDE.md in the sandbox HOME ───────────────────────────
run("3 sandbox · nothing extra", ["bun", SANDBOX, "--workspace", ws, "--profile", "P2",
  "--", "--standalone", "run", "--agent", "harness", "--format", "json", "Reply with exactly: OK"]);

// ── 4. sandbox + CLAUDE.md mounted at the sandbox HOME ─────────────────────
run("4 sandbox · + ~/.claude/CLAUDE.md", ["bun", SANDBOX, "--workspace", ws, "--profile", "P2",
  "--bind-ro", join(HOME, ".claude/CLAUDE.md") + ":" + join(SH, ".claude/CLAUDE.md"),
  "--", "--standalone", "run", "--agent", "harness", "--format", "json", "Reply with exactly: OK"]);

// ── 5. sandbox + CLAUDE.md at the REAL home path the engine may use ────────
run("5 sandbox · + CLAUDE.md at real HOME", ["bun", SANDBOX, "--workspace", ws, "--profile", "P2",
  "--bind-ro", join(HOME, ".claude/CLAUDE.md") + ":" + join(HOME, ".claude/CLAUDE.md"),
  "--", "--standalone", "run", "--agent", "harness", "--format", "json", "Reply with exactly: OK"]);

console.log("\nThe number to match is line 1 or 2; the line that reaches it names the cause.");
rmSync(scratch, { recursive: true, force: true });
