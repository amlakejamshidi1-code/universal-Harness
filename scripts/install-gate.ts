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
import { existsSync, statSync } from "node:fs";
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
