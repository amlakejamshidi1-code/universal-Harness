/**
 * bisect-tokens — which single change costs the ~2,060 tokens?
 *
 * Two measurements are stable and they disagree: the same policy files on the
 * host cost 30,100 tokens, inside the namespace 28,040. The gap survived a full
 * `~/.claude` mount, a `--standalone` toggle and an empty-HOME test, so it is
 * one specific difference, not noise. This runs the candidates one at a time.
 *
 * Usage: bun probes/step-1.2/bisect-tokens.ts
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const REPO = resolve(import.meta.dir, "../..");
const HOME = homedir();
const ENGINE = join(HOME, ".local/share/rune-opencode/cli/0.0.0-dev-1441-x64/opencode-cli");
const SANDBOX = join(REPO, "scripts/sandbox.ts");

const scratch = join(REPO, ".harness", "scratch", "bisect");
rmSync(scratch, { recursive: true, force: true });
const ws = join(scratch, "ws");
mkdirSync(ws, { recursive: true });
spawnSync("cp", ["-a", join(REPO, ".opencode"), ws]);
spawnSync("cp", [join(REPO, "opencode.jsonc"), join(REPO, "AGENTS.md"), ws]);

function total(stdout: string): string {
  let input = 0, cache = 0, steps = 0;
  for (const l of stdout.split("\n")) {
    if (!l.includes("step_finish")) continue;
    try {
      const e = JSON.parse(l);
      input += e.part.tokens.input;
      cache += e.part.tokens.cache?.read ?? 0;
      steps++;
    } catch { /* not a step line */ }
  }
  return steps === 0 ? "no step" : `${(input + cache).toLocaleString()} (in ${input.toLocaleString()} + cache ${cache.toLocaleString()}, ${steps} step${steps > 1 ? "s" : ""})`;
}

function go(label: string, argv: string[], cwd: string, env?: Record<string, string>) {
  const r = spawnSync(argv[0], argv.slice(1), {
    encoding: "utf8", cwd, timeout: 180_000,
    env: env ? { ...process.env, ...env } : process.env,
  });
  console.log(`${label.padEnd(52)} ${total(r.stdout ?? "")}`);
}

const q = "Reply with exactly: OK";
const engineRun = ["run", "--agent", "harness", "--format", "json", q];

go("1 host · normal", [ENGINE, ...engineRun], ws);
go("2 host · HOME moved to the sandbox home", [ENGINE, ...engineRun], ws,
  { HOME: join(HOME, ".sandbox-home") });
go("3 sandbox · P2, no extra binds", ["bun", SANDBOX, "--workspace", ws, "--profile", "P2",
  "--", "--standalone", ...engineRun], REPO);
go("4 sandbox · P2 + full ~/.claude in the sandbox home", ["bun", SANDBOX, "--workspace", ws, "--profile", "P2",
  "--bind-ro", join(HOME, ".claude") + ":" + join(HOME, ".sandbox-home/.claude"),
  "--", "--standalone", ...engineRun], REPO);
go("5 sandbox · P2 + ~/.claude at the real path", ["bun", SANDBOX, "--workspace", ws, "--profile", "P2",
  "--bind-ro", join(HOME, ".claude") + ":" + join(HOME, ".claude"),
  "--", "--standalone", ...engineRun], REPO);

console.log("\n1 is the target. The line that reaches it names the cause; a line that does not is not it.");
rmSync(scratch, { recursive: true, force: true });
