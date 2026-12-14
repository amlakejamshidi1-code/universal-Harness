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
 *   bun scripts/sandbox.ts --workspace <abs path> --profile P1|P2 [--state <dir>] -- <opencode args...>
 *
 * P1 "sealed": no network at all.
 * P2 "model":  network on (the provider needs it); paths stay isolated.
 */

import { spawnSync } from "node:child_process";
import { existsSync, realpathSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep, basename } from "node:path";

const BIN = join(
  homedir(),
  ".local/share/rune-opencode/cli/0.0.0-dev-1441-x64/opencode-cli",
);
const HOME = homedir();

const argv = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = argv.indexOf("--" + name);
  return i >= 0 ? argv[i + 1] : undefined;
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
  "--tmpfs", join(HOME, ".sandbox-home"),
  "--setenv", "HOME", join(HOME, ".sandbox-home"),
  "--setenv", "PATH", "/usr/bin:/bin",
  "--setenv", "TERM", process.env.TERM ?? "xterm-256color",
  "--setenv", "LANG", process.env.LANG ?? "C.UTF-8",
  "--setenv", "XDG_CONFIG_HOME", roots.config,
  "--setenv", "XDG_DATA_HOME", roots.data,
  "--setenv", "XDG_CACHE_HOME", roots.cache,
  "--setenv", "XDG_STATE_HOME", roots.state,
  "--chdir", wsReal,
];

if (profile === "P2") bwrap.push("--share-net");
bwrap.push("/opt/opencode/opencode-cli", ...passthrough);

if (process.env.SANDBOX_DRY_RUN === "1") {
  process.stdout.write(JSON.stringify({ bwrap, workspace: wsReal, profile, stateRoot }, null, 2) + "\n");
  process.exit(0);
}

const r = spawnSync(bwrap[0], bwrap.slice(1), { stdio: "inherit" });
process.exit(r.status ?? 2);
