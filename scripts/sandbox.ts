#!/usr/bin/env bun
/**
 * sandbox.ts — run opencode inside a bubblewrap namespace.
 *
 * The engine's permission rules match tool ARGUMENTS, not the working
 * directory (verified in R1), so no rule can contain a session that decides
 * to walk into another project. This wrapper is the real wall: the only paths
 * that exist inside the namespace are the ones bound here.
 *
 * Fail-closed. Every precondition failure exits non-zero, with no fallback and
 * nothing written outside the workspace or the opencode state dirs.
 *
 * Usage:
 *   bun scripts/sandbox.ts --workspace <abs path> --profile P1|P2 [--state <dir>]
 *                          [--bind-ro <src>:<dest>]... -- <opencode args...>
 *
 * P1 "sealed": no network at all.
 * P2 "model":  network on (the provider needs it); paths stay isolated.
 *
 * --bind-ro mounts a host path read-only INSIDE the namespace. It exists for one
 * measured reason: a probe's workspace is a fresh empty folder, so the project's
 * `.opencode/` (the agent definitions) and its policy file were not there, and
 * the engine answered `Agent not found: "harness"` — a sandboxed probe could
 * never run the agent it was meant to test. Read-only, so the policy that
 * governs the run cannot be edited by the run.
 */

import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";

const HOME = homedir();
const REPO = resolve(import.meta.dir, "..");

/**
 * The engine is read from core/engine.json, never typed here. It used to be a
 * literal in this file and in probe.ts while core/budget.json and four documents
 * said a different version — one that was not even installed. One source, read
 * by every caller, is the only version of this that stays true.
 */
const ENGINE = (await Bun.file(join(REPO, "core/engine.json")).json()) as {
  version: string;
  binary: string;
};
const BIN = join(HOME, ENGINE.binary);

const argv = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = argv.indexOf("--" + name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const argAll = (name: string): string[] => {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] !== "--" + name) continue;
    const v = argv[i + 1];
    if (v === undefined) fail(`--${name} needs a value`);
    out.push(v);
  }
  return out;
};
const dashDash = argv.indexOf("--");
const workspace = arg("workspace");
const profile = (arg("profile") ?? "P1").toUpperCase();
const stateRoot = arg("state") ?? join(HOME, ".local/state/opencode-sandbox");
const passthrough = dashDash >= 0 ? argv.slice(dashDash + 1) : [];

const fail = (why: string): never => {
  process.stderr.write(`sandbox: REFUSED — ${why}\n`);
  process.exit(2);
};

// ---------- P1 binary ----------
if (!existsSync(BIN)) fail(`target binary missing: ${BIN}`);

// ---------- P2 bubblewrap ----------
const v = spawnSync("bwrap", ["--version"], { encoding: "utf8" });
if (v.status !== 0) fail("bubblewrap not usable");
const ver = (v.stdout || "").match(/(\d+)\.(\d+)\.(\d+)/);
if (!ver || Number(ver[1]) === 0 && Number(ver[2]) < 11) {
  fail(`bubblewrap too old: ${v.stdout?.trim() ?? "unknown"} (need >= 0.11)`);
}
{
  const probe = spawnSync(
    "bwrap",
    ["--unshare-all", "--ro-bind", "/usr", "/usr", "--ro-bind", "/bin", "/bin",
     "--symlink", "/usr/lib", "/lib", "--symlink", "/usr/lib64", "/lib64",
     "/bin/sh", "-c", "exit 0"],
    { encoding: "utf8" },
  );
  if (probe.status !== 0) {
    fail("--unshare-all is not permitted on this kernel: " + (probe.stderr || "").trim());
  }
}

// ---------- P3 workspace ----------
if (!workspace) fail("--workspace is required");
if (!existsSync(workspace)) fail(`workspace does not exist: ${workspace}`);
const wsReal = realpathSync(workspace);
if (!wsReal.startsWith(HOME + sep)) fail(`workspace is outside home: ${wsReal}`);

// ---------- P4 no symlink escape on any component ----------
{
  let cur = wsReal;
  while (cur !== sep) {
    if (realpathSync(cur) !== cur) fail(`symlink in workspace path: ${cur}`);
    cur = resolve(cur, "..");
  }
}

// ---------- P5 profile ----------
if (profile !== "P1" && profile !== "P2") fail(`unknown profile: ${profile}`);

// ---------- P5b read-only binds ----------
// Each is `<host path>:<path inside the namespace>`. Both must be absolute, the
// source must exist, and the source must stay inside $HOME — the same rule the
// workspace obeys. Read-only is not optional here: the point of the bind is to
// hand the run its own policy, not to let the run rewrite it.
const roBinds: Array<[string, string]> = [];
for (const spec of argAll("bind-ro")) {
  const cut = spec.lastIndexOf(":");
  if (cut <= 0) fail(`--bind-ro wants <src>:<dest>, got: ${spec}`);
  const src = spec.slice(0, cut);
  const dest = spec.slice(cut + 1);
  if (!src.startsWith(sep) || !dest.startsWith(sep)) fail(`--bind-ro needs absolute paths: ${spec}`);
  if (!existsSync(src)) fail(`--bind-ro source missing: ${src}`);
  const real = realpathSync(src);
  if (!real.startsWith(HOME + sep)) fail(`--bind-ro source is outside home: ${real}`);
  roBinds.push([real, dest]);
}

// ---------- P6 --standalone ----------
// Without it the CLI may attach to the host's background service, and the
// namespace becomes decoration.
if (!passthrough.includes("--standalone")) {
  fail("--standalone is required in the opencode args (or the CLI reaches the host service)");
}

// ---------- XDG ----------
// The CLI appends its own name to each XDG root, so we hand it the PARENT.
// Everything is scoped to one state root, so a sandbox run cannot collide
// with, or read, the host's real session store.
const roots = {
  config: join(stateRoot, "config"),   // "~/.config"    for the child
  data: join(stateRoot, "data"),       // "~/.local/share"
  cache: join(stateRoot, "cache"),     // "~/.cache"
  state: join(stateRoot, "state"),     // "~/.local/state"
};
for (const d of Object.values(roots)) mkdirSync(d, { recursive: true });

// The host config is mounted read-only INTO the child's config root, so the
// CLI finds providers and models, but an agent inside can never rewrite it.
const hostConfig = join(HOME, ".config/opencode");
if (!existsSync(hostConfig)) fail(`host config missing: ${hostConfig}`);
const childConfig = join(roots.config, "opencode");
if (!existsSync(childConfig)) {
  const link = spawnSync("cp", ["-a", hostConfig, childConfig], { encoding: "utf8" });
  if (link.status !== 0) fail("could not seed the sandbox config: " + (link.stderr || "").trim());
}

/**
 * The global `instructions` files are part of the policy a run is measured
 * against, and they live outside the workspace. Without them the engine skips
 * them silently and the sandboxed run measures a different, smaller prompt than
 * the host does — measured: 20,744 tokens inside the namespace against 29,345
 * outside, with the same workspace files.
 *
 * The bind target is the path the CONFIG names, not the resolved one. This
 * machine has `~/.claude/LIFEOS/USER -> ~/.config/LIFEOS/USER`, and the first
 * version bound the resolved path, so the engine looked for the configured path,
 * found nothing, and dropped four of the seven files without a word. The real
 * path is still what gets validated — the escape check must not be defeated by a
 * symlink — but it is not what the mount is named.
 */
const instructionFiles: Array<{ src: string; dest: string }> = [];
{
  const cfgPath = join(hostConfig, "opencode.json");
  if (existsSync(cfgPath)) {
    try {
      const cfg = JSON.parse(readFileSync(cfgPath, "utf8")) as { instructions?: string[] };
      for (const p of cfg.instructions ?? []) {
        if (!p.startsWith(sep)) continue;          // relative paths resolve in the workspace already
        if (!existsSync(p)) continue;              // a missing file is the host's problem, not ours
        const real = realpathSync(p);
        if (!real.startsWith(HOME + sep)) fail(`instruction file outside home: ${real}`);
        instructionFiles.push({ src: real, dest: p });
      }
    } catch (e) {
      fail("could not read the global config to find its instruction files: " + (e as Error).message);
    }
  }
}

/**
 * The engine also discovers `~/.claude/CLAUDE.md` on its own, relative to HOME —
 * not through the config, so the loop above cannot see it. Inside the namespace
 * HOME is an empty tmpfs, so that file vanished and the run measured 18,130
 * tokens against the host's 29,217. The same file mounted at the sandbox HOME
 * closed the gap (27,930), which is what proved the cause instead of guessing at
 * it. Any file the engine reads by HOME-relative convention belongs here.
 */
const sandboxHome = join(HOME, ".sandbox-home");
const homeRelative: Array<{ src: string; dest: string }> = [];
for (const rel of [".claude/CLAUDE.md"]) {
  const src = join(HOME, rel);
  if (!existsSync(src)) continue;
  homeRelative.push({ src: realpathSync(src), dest: join(sandboxHome, rel) });
}

/**
 * The toolchain the project runs on, mounted read-only at its real path.
 *
 * Measured, and it cost a real probe: `PATH` was `/usr/bin:/bin`, `bun` lives in
 * `~/.bun/bin`, so every `bun scripts/...` call inside the sandbox failed with
 * "command not found". The agent spent seven steps hunting for the runtime,
 * found nothing, and blew the L2 step ceiling — the sandbox was secure and
 * useless at the same time. A wall that also removes the tools is not
 * containment, it is a broken workspace.
 *
 * The bun install root is mounted, not `$HOME`: the toolchain is what the work
 * needs, and the rest of home stays out of reach.
 */
const toolchainDirs: Array<{ src: string; dest: string }> = [];
for (const rel of [".bun/bin", ".bun/install"]) {
  const src = join(HOME, rel);
  if (!existsSync(src)) continue;
  toolchainDirs.push({ src: realpathSync(src), dest: src });
}
// `bun` also needs its node_modules resolver to find the global package cache.
const bunInstallGlobal = join(HOME, ".bun/install/global");
if (existsSync(bunInstallGlobal)) {
  const real = realpathSync(bunInstallGlobal);
  if (!toolchainDirs.some((d) => d.src === real)) toolchainDirs.push({ src: real, dest: bunInstallGlobal });
}

const toolchainPath = [
  ...toolchainDirs.filter((d) => d.dest.endsWith("/bin")).map((d) => d.dest),
  "/usr/bin", "/bin",
].join(":");

const bwrap: string[] = [
  "bwrap",
  "--unshare-all",
  "--die-with-parent",
  "--new-session",
  "--clearenv",
  "--ro-bind", "/usr", "/usr",
  "--symlink", "/usr/lib", "/lib",
  "--symlink", "/usr/lib64", "/lib64",
  "--ro-bind", "/bin", "/bin",
  "--ro-bind", "/sbin", "/sbin",
  "--ro-bind-try", "/etc/resolv.conf", "/etc/resolv.conf",
  "--ro-bind-try", "/etc/ssl", "/etc/ssl",
  "--ro-bind-try", "/etc/ca-certificates", "/etc/ca-certificates",
  "--ro-bind-try", "/etc/passwd", "/etc/passwd",
  "--ro-bind-try", "/etc/group", "/etc/group",
  "--ro-bind-try", "/etc/nsswitch.conf", "/etc/nsswitch.conf",
  "--ro-bind-try", "/etc/localtime", "/etc/localtime",
  "--ro-bind-try", "/etc/hosts", "/etc/hosts",
  "--proc", "/proc",
  "--dev", "/dev",
  "--tmpfs", "/tmp",
  "--ro-bind", BIN, "/opt/opencode/opencode-cli",
  "--bind", wsReal, wsReal,
  "--bind", roots.data, roots.data,
  "--bind", roots.cache, roots.cache,
  "--bind", roots.state, roots.state,
  "--bind", roots.config, roots.config,
  "--tmpfs", sandboxHome,
  "--setenv", "HOME", sandboxHome,
  "--setenv", "PATH", toolchainPath,
  "--setenv", "TERM", process.env.TERM ?? "xterm-256color",
  "--setenv", "LANG", process.env.LANG ?? "C.UTF-8",
  "--setenv", "XDG_CONFIG_HOME", roots.config,
  "--setenv", "XDG_DATA_HOME", roots.data,
  "--setenv", "XDG_CACHE_HOME", roots.cache,
  "--setenv", "XDG_STATE_HOME", roots.state,
  "--chdir", wsReal,
];

// Read-only binds land after the workspace so a bind can never be shadowed by
// it, and before the exec line so they are part of the namespace the run sees.
// Each instruction file is bound at its own absolute path: the config names that
// exact path, so mounting it anywhere else changes nothing.
for (const f of instructionFiles) bwrap.push("--ro-bind-try", f.src, f.dest);
for (const f of homeRelative) bwrap.push("--ro-bind-try", f.src, f.dest);
for (const d of toolchainDirs) bwrap.push("--ro-bind-try", d.src, d.dest);
for (const [src, dest] of roBinds) bwrap.push("--ro-bind", src, dest);

if (profile === "P2") bwrap.push("--share-net");
bwrap.push("/opt/opencode/opencode-cli", ...passthrough);

if (process.env.SANDBOX_DRY_RUN === "1") {
  process.stdout.write(JSON.stringify({ bwrap, workspace: wsReal, profile, stateRoot, engine: ENGINE.version }, null, 2) + "\n");
  process.exit(0);
}

const r = spawnSync(bwrap[0], bwrap.slice(1), { stdio: "inherit" });
process.exit(r.status ?? 2);
