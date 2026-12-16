#!/usr/bin/env bun
/**
 * install-gate — point git at the project's hooks, and prove it worked.
 *
 * Why a script and not just a line in the README: `core.hooksPath` is local
 * config. A fresh clone has no hook until someone runs this, and "remember to
 * run install-gate" fails the same way "remember to run selftest" did. So this
 * is the one command, it is idempotent, and it verifies the gate fires instead
 * of assuming the setting is enough.
 *
 * It never overwrites a hooksPath someone else set without saying so.
 *
 * Usage:
 *   bun scripts/install-gate.ts          install and verify
 *   bun scripts/install-gate.ts --check  report only, change nothing
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const REPO = path.resolve(import.meta.dir, "..");
const HOOKS = path.join(REPO, ".githooks");
const checkOnly = process.argv.includes("--check");

const git = (args: string[]) =>
  spawnSync("git", args, { cwd: REPO, encoding: "utf8" });

const fail = (why: string): never => {
  console.error("install-gate: REFUSED — " + why);
  process.exit(2);
};

// ── preconditions ─────────────────────────────────────────────────────────
if (!existsSync(path.join(REPO, ".git"))) fail("not a git repository: " + REPO);

const HOOKS_WANTED = ["pre-commit", "pre-push"];
for (const name of HOOKS_WANTED) {
  const f = path.join(HOOKS, name);
  if (!existsSync(f)) fail(`hook file missing: .githooks/${name}`);
  if (!(statSync(f).mode & 0o111)) fail(`.githooks/${name} is not executable (chmod +x it)`);
}

// ── current state ─────────────────────────────────────────────────────────
const current = git(["config", "--get", "core.hooksPath"]).stdout.trim();
const wanted = ".githooks";
const already = current === wanted;

if (checkOnly) {
  console.log(JSON.stringify({
    hooksPath: current || null,
    installed: already,
    hooks: HOOKS_WANTED.map((n) => ({ name: n, executable: Boolean(statSync(path.join(HOOKS, n)).mode & 0o111) })),
  }, null, 2));
  process.exit(already ? 0 : 1);
}

if (already) {
  console.log("install-gate: already installed (core.hooksPath = " + wanted + ")");
} else {
  if (current && current !== wanted) {
    // Someone chose a different hooks directory. Replacing it silently would
    // disable whatever they set up there.
    console.log("install-gate: core.hooksPath was \"" + current + "\"; replacing with " + wanted);
  }
  const r = git(["config", "core.hooksPath", wanted]);
  if (r.status !== 0) fail("git config failed: " + (r.stderr || "").trim());
  console.log("install-gate: core.hooksPath → " + wanted);
}

// ── the working-directory guard ───────────────────────────────────────────
// The engine's `shell` key is the only place WHERE a shell command runs is
// visible: permission rules match the command text, so `workdir` is invisible to
// all of them (measured, phase-2 report §7.2). Three measured constraints decide
// the shape of this step:
//
//   1. A RELATIVE path is silently ignored. The background service has a
//      different CWD, so the engine falls back to its default shell and the guard
//      never runs — no error, no warning. A `"shell": "scripts/pwd-guard.ts"`
//      line in opencode.jsonc was measured to be decoration.
//   2. `$HOME`, `${HOME}` and `~` are not expanded. Only a literal absolute path
//      works.
//   3. An absolute path contains this machine's user name, so it cannot live in
//      a public repository.
//
// So the value is written HERE, into the gitignored `.opencode/opencode.jsonc`
// layer, which the engine merges over the committed config. The repository keeps
// no personal path and the guard still runs.
//
// It runs BEFORE the hook proof below, because selftest checks that the layer is
// installed: writing the layer after the check makes install-gate fail on a
// fresh clone, which is the one moment it must not.
const GUARD = path.join(REPO, "scripts", "pwd-guard.ts");
const LAYER = path.join(REPO, ".opencode", "opencode.jsonc");

if (checkOnly) {
  const installed = existsSync(LAYER) && readFileSync(LAYER, "utf8").includes(GUARD);
  console.log(JSON.stringify({ workdirGuard: installed ? GUARD : null, layer: LAYER }, null, 2));
  process.exit(already && installed ? 0 : 1);
}

if (!existsSync(GUARD)) fail("scripts/pwd-guard.ts is missing");
if (!(statSync(GUARD).mode & 0o111)) fail("scripts/pwd-guard.ts is not executable — the engine would fall back to its default shell silently");

mkdirSync(path.dirname(LAYER), { recursive: true });
const layerBody = `{
  // Written by scripts/install-gate.ts — do not edit, and do not commit.
  // An absolute path is required: the engine silently ignores a relative one
  // (the background service has a different CWD) and does not expand $HOME.
  "$schema": "https://opencode.ai/config.json",
  "shell": ${JSON.stringify(GUARD)}
}
`;
const before = existsSync(LAYER) ? readFileSync(LAYER, "utf8") : "";
if (before === layerBody) {
  console.log("install-gate: workdir guard already installed");
} else {
  if (before && !before.includes(GUARD)) {
    console.log("install-gate: replacing .opencode/opencode.jsonc (it did not name the guard)");
  }
  writeFileSync(LAYER, layerBody);
  console.log("install-gate: workdir guard → " + GUARD);
}

// Prove it, rather than assuming the file is enough. A guard that is written but
// never consulted is the exact failure this step exists to prevent.
{
  const inside = spawnSync(process.execPath, [GUARD, "-c", "echo inside"], { cwd: REPO, encoding: "utf8", timeout: 60_000 });
  if (inside.status !== 0) fail(`the guard refused a command inside the project (exit ${inside.status})`);
  const outside = spawnSync(process.execPath, [GUARD, "-c", "echo outside"], { cwd: tmpdir(), encoding: "utf8", timeout: 60_000 });
  if (outside.status !== 2) fail(`the guard allowed a command outside the project (exit ${outside.status})`);
  console.log("install-gate: workdir guard refuses an outside cwd and allows an inside one");
}

// ── prove the gate fires ──────────────────────────────────────────────────
// A setting that points at a hook git never runs is the same failure as no
// hook. `git hook run` exists for exactly this: it runs the hook the way git
// would, without making a commit or a push.
for (const name of HOOKS_WANTED) {
  const run = spawnSync("git", ["hook", "run", name], {
    cwd: REPO,
    encoding: "utf8",
    timeout: 120_000,
  });

  if (run.status !== 0) {
    console.error(`install-gate: ${name} is configured but did not pass when run.`);
    console.error((run.stderr || run.stdout || "").trim().slice(0, 800));
    process.exit(1);
  }

  const verdict = (run.stderr || "").split("\n")
    .filter((l) => l.includes(name + ":") || l.includes("pre-commit:") || l.includes("pre-push:"))
    .join("\n");
  console.log(verdict || `install-gate: ${name} ran clean`);
}

console.log("install-gate: OK — every commit and every push runs selftest first");
