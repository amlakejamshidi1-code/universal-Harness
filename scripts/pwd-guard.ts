#!/usr/bin/env bun
/**
 * pwd-guard — refuse a shell command whose working directory is outside the
 * project.
 *
 * WHY this exists: the engine's permission rules match tool ARGUMENTS, not the
 * working directory. A `workdir` of `/tmp` with a relative command (`printf > f`)
 * writes outside the project and matches no text rule at all — measured in
 * phase 2 §7.2. No policy line can see it.
 *
 * WHAT the engine gives us: the `shell` config key names an executable, and the
 * engine calls it as `<shell> -c <command>` with PWD set to the tool's workdir
 * (measured: `ARGV[0]=-c`, `PWD=/tmp` when workdir was `/tmp`). So the working
 * directory is observable here and nowhere else.
 *
 * This is a BOUNDARY, not a sandbox: it stops the ordinary path — a tool call
 * that names another directory — not a command inside the project that walks out
 * with `cd`. That second class is what scripts/sandbox.ts (bwrap) is for, and it
 * is the default for probes.
 *
 * Exit 2 is the same refusal code scripts/sandbox.ts uses, so one signal means
 * "refused, nothing ran".
 */

import { realpathSync } from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);

// `<shell> -c <command>` — anything else is not the shape the engine sends, and
// guessing at it would run a command we did not understand.
if (argv[0] !== "-c" || argv.length < 2) {
  process.stderr.write("pwd-guard: REFUSED — expected `-c <command>`\n");
  process.exit(2);
}

/**
 * The root is the directory this script sits in, one level up: the guard lives
 * at <repo>/scripts/pwd-guard.ts. Deriving it from `import.meta.dir` rather
 * than hardcoding a path keeps the guard working after a clone, in a worktree,
 * and inside the sandbox namespace where the repo is bound at its real path.
 */
const root = (() => {
  const here = import.meta.dir;
  const candidate = path.resolve(here, "..");
  try {
    return realpathSync(candidate);
  } catch {
    return candidate;
  }
})();

const here = (() => {
  try {
    return realpathSync(process.cwd());
  } catch {
    return null;
  }
})();

if (!here) {
  process.stderr.write("pwd-guard: REFUSED — could not resolve the working directory\n");
  process.exit(2);
}

const inside = here === root || here.startsWith(root + path.sep);
if (!inside) {
  process.stderr.write("pwd-guard: REFUSED — working directory is outside the project\n");
  process.stderr.write("  workdir: " + here + "\n");
  process.stderr.write("  allowed: " + root + "\n");
  process.exit(2);
}

// Hand the command to a real shell, unchanged. `exec` keeps the exit code the
// command produced, so the engine sees what actually happened.
const child = Bun.spawnSync(["/bin/bash", ...argv], {
  cwd: here,
  stdio: ["inherit", "inherit", "inherit"],
  env: process.env,
});
process.exit(child.exitCode ?? 2);
