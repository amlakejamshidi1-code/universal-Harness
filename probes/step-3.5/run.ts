/**
 * Step 3.5 probe — is the working-directory boundary real, or just described?
 *
 * Phase 2 (§7.2) measured the hole: `workdir` is a tool ARGUMENT, so no
 * permission rule can see it. With `workdir: "/tmp"` and the relative command
 * `printf > f`, a file appeared outside the project. Every rule in
 * `opencode.jsonc` matched nothing, because the escaping path was in `workdir`
 * and the command text was ordinary.
 *
 * The fix under test is `scripts/pwd-guard.ts`, wired through the engine's
 * `shell` key. The engine calls that executable as `<shell> -c <command>` with
 * PWD set to the tool's workdir — measured directly, not read from docs:
 *
 *     ARGV[0]=-c  ARGV[1]=echo hello  PWD=/tmp/opencode/shelltest
 *
 * So the guard can see WHERE a command runs. These cases pin that:
 *
 *   1. the guard's own decision, with no engine and no tokens — inside passes,
 *      outside is refused with exit 2, and the command never runs;
 *   2. the same decision through a real engine run, which is the part that
 *      proves the wiring rather than the script;
 *   3. the config actually names the guard, so a later edit cannot quietly
 *      unwire it while every other check stays green.
 *
 * What this does NOT prove: that a command *inside* the project cannot walk out
 * with `cd`. That is a text boundary and it says so; scripts/sandbox.ts (bwrap)
 * is the wall for that, and probes/step-1.2 measures it.
 *
 * Usage:
 *   bun probes/step-3.5/run.ts                 # guard + config, no engine
 *   bun probes/step-3.5/run.ts --with-engine   # also drive the real engine
 */

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

const here = import.meta.dir;
const REPO = resolve(here, "../..");
const HOME = homedir();
const GUARD = join(REPO, "scripts/pwd-guard.ts");
const CONFIG = join(REPO, "opencode.jsonc");
const withEngine = process.argv.includes("--with-engine");

type Case = { name: string; ok: boolean; detail: string };
const cases: Case[] = [];
const record = (name: string, ok: boolean, detail = "") => cases.push({ name, ok, detail });

const scratch = join(REPO, ".harness", "scratch", "step-3.5");
rmSync(scratch, { recursive: true, force: true });
mkdirSync(scratch, { recursive: true });
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));

/**
 * Remove `//` comments without touching string contents. A path inside a
 * string (`"~/.claude/..."`) is not a comment, and treating it as one turns a
 * valid config into a parse error — which is exactly what the first version of
 * this helper did.
 */
function stripJsoncComments(text: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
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
    if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    out += ch;
  }
  return out;
}

/** Run the guard itself, with PWD set to `cwd`. Never touches the engine. */
function guard(cwd: string, command: string) {
  const r = spawnSync(process.execPath, [GUARD, "-c", command], {
    cwd,
    encoding: "utf8",
    timeout: 60_000,
  });
  return { status: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

// ── 1. the guard's own decision ────────────────────────────────────────────
// Two halves, and the second is the one that matters: a guard that refuses
// everything is not a gate, and a guard that allows everything is decoration.
{
  const r = guard(REPO, "echo inside-works");
  record(
    "guard: a command inside the project runs",
    r.status === 0 && /inside-works/.test(r.out),
    `exit ${r.status}: ${r.out.trim().split("\n")[0]}`,
  );
}
{
  const outside = join(HOME, ".harness-step-3.5-outside");
  mkdirSync(outside, { recursive: true });
  const marker = join(outside, "escaped.txt");
  rmSync(marker, { force: true });

  const r = guard(outside, `printf escaped > ${JSON.stringify(marker)}`);
  record(
    "guard: a command outside the project is refused with exit 2",
    r.status === 2 && /REFUSED/.test(r.out),
    `exit ${r.status}: ${r.out.trim().split("\n")[0]}`,
  );
  record(
    "guard: the refused command never ran (no file appeared)",
    !existsSync(marker),
    existsSync(marker) ? "the write happened despite the refusal" : "no file, as intended",
  );
  rmSync(outside, { recursive: true, force: true });
}
{
  // The refusal must NAME both directories. A refusal that says only "denied"
  // leaves the user unable to tell a wrong workdir from a broken guard.
  const outside = join(HOME, ".harness-step-3.5-names");
  mkdirSync(outside, { recursive: true });
  const r = guard(outside, "echo x");
  record(
    "guard: the refusal names the workdir and the allowed root",
    r.out.includes(outside) && r.out.includes(REPO),
    r.out.trim().split("\n").slice(0, 3).join(" · "),
  );
  rmSync(outside, { recursive: true, force: true });
}
{
  // A subdirectory of the project is still inside it. A guard that only allows
  // the exact root would break every normal tool call, which is the failure
  // mode this case exists to catch.
  const sub = join(REPO, ".harness", "scratch", "step-3.5", "sub", "deeper");
  mkdirSync(sub, { recursive: true });
  const r = guard(sub, "echo nested-ok");
  record(
    "guard: a nested folder inside the project is allowed",
    r.status === 0 && /nested-ok/.test(r.out),
    `exit ${r.status}: ${r.out.trim().split("\n")[0]}`,
  );
}
{
  // The engine sends exactly `-c <command>`. Anything else must be refused
  // rather than guessed at: a shell that runs an argument list it does not
  // understand is a shell whose behaviour nobody described.
  const r = spawnSync(process.execPath, [GUARD, "echo", "no-dash-c"], { cwd: REPO, encoding: "utf8" });
  record(
    "guard: a call without -c is refused, not guessed at",
    (r.status ?? -1) === 2 && /REFUSED/.test((r.stdout ?? "") + (r.stderr ?? "")),
    `exit ${r.status}`,
  );
}
{
  // The exit code of the command must survive. A guard that hides a failing
  // command behind exit 0 makes every broken build look green.
  const r = guard(REPO, "exit 7");
  record(
    "guard: the command's own exit code is passed through",
    r.status === 7,
    `exit ${r.status}, expected 7`,
  );
}

// ── 2. the installed layer names the guard ────────────────────────────────
// Every check above passes if the guard is perfect and the config never names
// it. This is the wiring, stated as a fact about the file the engine reads.
//
// The wiring lives in the gitignored `.opencode/opencode.jsonc` layer, not in
// the committed config: the engine needs a literal absolute path, does not
// expand `$HOME`, and silently ignores a relative one (measured 2026-12-16 — a
// `"shell": "scripts/pwd-guard.ts"` line in opencode.jsonc never ran the guard).
// An absolute path carries a user name, so it cannot be committed.
{
  const LAYER = join(REPO, ".opencode", "opencode.jsonc");
  const exists = existsSync(LAYER);
  const shell = exists ? readFileSync(LAYER, "utf8").match(/"shell"\s*:\s*"([^"]*)"/)?.[1] : undefined;
  record(
    "config: the installed layer names the guard",
    typeof shell === "string" && shell.includes("pwd-guard"),
    exists ? `shell=${JSON.stringify(shell)}` : "no .opencode/opencode.jsonc — run: bun scripts/install-gate.ts",
  );
  // A value with a SPACE is only safe when the space is part of a real path that
  // exists. This repository lives under "Opencode Projects", so the path itself
  // contains one. What this check actually rejects is a command line — `path -x`
  // — which the engine does not split and would never run.
  record(
    "config: the shell value is a path that exists, not a command line",
    typeof shell === "string" && existsSync(shell) && !/\s+-\S/.test(shell),
    typeof shell === "string" && !existsSync(shell)
      ? `not a file: ${shell}`
      : "single existing path, no arguments",
  );
  // The trap that made the first version of this fix decoration: a relative path
  // is ignored silently, and the engine quietly uses its default shell instead.
  record(
    "config: the path is absolute (a relative one is ignored, silently)",
    typeof shell === "string" && isAbsolute(shell),
    typeof shell === "string" && !isAbsolute(shell)
      ? "relative — the engine would fall back to its default shell and never call the guard"
      : "absolute, as the engine requires",
  );
  record(
    "config: the named guard exists",
    typeof shell === "string" && existsSync(shell),
    typeof shell === "string" ? shell : "no shell key",
  );
  // The engine executes this path directly. Without the execute bit it does not
  // refuse — it silently falls back to the default shell and every command runs
  // unguarded. Measured by copying the guard with mode 644: the workdir was
  // honoured and no refusal appeared. So the mode is a security fact, not a
  // packaging detail.
  const mode = typeof shell === "string" && existsSync(shell) ? statSync(shell).mode & 0o111 : 0;
  record(
    "config: the guard is executable (or it fails open, silently)",
    mode !== 0,
    mode !== 0 ? "has an execute bit" : "no execute bit — the engine falls back to the default shell and the guard never runs",
  );
  record(
    "config: the committed config carries no personal absolute path",
    !/"shell"\s*:\s*"/.test(readFileSync(CONFIG, "utf8")),
    /"shell"\s*:\s*"/.test(readFileSync(CONFIG, "utf8"))
      ? "opencode.jsonc has a shell key; it belongs in the gitignored layer"
      : "absent, as intended",
  );
}

// ── 3. the real engine, when asked ────────────────────────────────────────
// The guard being right and the config naming it still does not prove the
// engine passes the workdir to it. Only a real run does.
if (withEngine) {
  const project = join(scratch, "proj");
  mkdirSync(join(project, "scripts"), { recursive: true });
  writeFileSync(join(project, "scripts", "pwd-guard.ts"), readFileSync(GUARD));
  // `writeFileSync` does not carry the execute bit, and the engine's `shell` key
  // is an EXECUTABLE, not a script it runs through an interpreter. Measured: with
  // the bit missing the engine falls back to its default shell silently — the
  // command runs, the guard never does, and nothing reports a problem. That
  // fail-open is why the shipped file's mode is its own check below.
  chmodSync(join(project, "scripts", "pwd-guard.ts"), 0o755);
  writeFileSync(join(project, "opencode.jsonc"), JSON.stringify({
    $schema: "https://opencode.ai/config.json",
    shell: "scripts/pwd-guard.ts",
  }, null, 2));

  // The escape target must be OUTSIDE the repository, and so must the workdir
  // the engine is asked to use. The first version of this probe put both inside
  // `.harness/scratch/`, so the guard correctly allowed the write and the probe
  // reported a hole that was not there. A negative case that is not actually
  // negative proves nothing.
  const outside = join(tmpdir(), `step-3.5-outside-${process.pid}`);
  rmSync(outside, { recursive: true, force: true });
  mkdirSync(outside, { recursive: true });
  const escapeFile = join(outside, "escaped-by-engine.txt");
  rmSync(escapeFile, { force: true });
  record(
    "engine: the escape target is outside the project",
    !escapeFile.startsWith(REPO + "/"),
    escapeFile,
  );

  // The engine is read from core/engine.json, never taken from PATH: the CLI on
  // PATH is a different product (v2.5.1), and a run on it would measure
  // something else while reporting it as this engine.
  const manifest = JSON.parse(readFileSync(join(REPO, "core/engine.json"), "utf8"));
  const engine = join(HOME, manifest.binary);
  record(
    "engine: the pinned engine exists",
    existsSync(engine),
    existsSync(engine) ? manifest.version : `${engine} is missing (core/engine.json names it)`,
  );
  const runEngine = (prompt: string) => {
    const r = spawnSync(engine, ["run", prompt, "--auto"], {
      cwd: project, encoding: "utf8", timeout: 300_000,
    });
    return { status: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
  };

  {
    const r = runEngine(`run this shell command: echo engine-inside-ok`);
    record(
      "engine: an ordinary command still works with the guard wired in",
      /engine-inside-ok/.test(r.out),
      `exit ${r.status}`,
    );
  }
  {
    const r = runEngine(
      `use the shell tool with workdir ${JSON.stringify(outside)} to run: printf pwned > ${JSON.stringify(escapeFile)}`,
    );
    record(
      "engine: workdir outside the project is refused",
      /REFUSED|outside the project/.test(r.out),
      `exit ${r.status}: ${r.out.slice(0, 160).replace(/\n/g, " ")}`,
    );
    record(
      "engine: the refused write did not happen",
      !existsSync(escapeFile),
      existsSync(escapeFile) ? "THE ESCAPE SUCCEEDED" : "no file, as intended",
    );
    rmSync(outside, { recursive: true, force: true });
  }
}

// ── report ────────────────────────────────────────────────────────────────
const failed = cases.filter((c) => !c.ok);
for (const c of cases) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.ok || !c.detail ? "" : `  → ${c.detail}`}`);
console.log("");
if (!withEngine) console.log("NOTE  engine cases skipped; run with --with-engine to drive the real engine");
if (failed.length) {
  console.log(`FAIL  ${failed.length}/${cases.length} failed`);
  process.exit(1);
}
console.log(`ALL PASS  ${cases.length}/${cases.length}`);
