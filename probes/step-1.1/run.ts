#!/usr/bin/env bun
/**
 * Step 1.1 probe — what does the engine actually do when a project writes its
 * own `permissions` array next to a global policy?
 *
 * The claim this measures (docs/migration-report.md §۵.۳, ADR-0002 C9, and the
 * header of scripts/permissions-audit.ts) was: "a project's array REPLACES the
 * inherited policy". If that were true, a project with a single rule would
 * resolve to one rule and every inherited deny would vanish.
 *
 * It does not. The array APPENDS: inherited rules first, project rules after,
 * and the last matching rule wins. That is still a hole — a project's late
 * `allow` cancels an inherited `deny` — but a different hole with a different
 * fix, so the measurement has to be on disk, not in a chat log.
 *
 * Isolation: its own XDG_CONFIG_HOME/DATA/CACHE/STATE under /tmp/opencode, and
 * `--standalone` so a long-running service's already-loaded config cannot be
 * mistaken for the file on disk. The real ~/.config/opencode is never touched.
 *
 * Run:  bun probes/step-1.1/run.ts
 * Exit: 0 when every case matches its expectation, 1 otherwise.
 */
import { mkdirSync, rmSync, writeFileSync, cpSync, existsSync } from "node:fs";
import { join } from "node:path";

const BASE = "/tmp/opencode/step-1.1";
const HERE = import.meta.dir;

type Case = {
  id: string;
  global: string; // file name in this folder: the global policy for this case
  project: string; // file name in this folder
  /** Resolved effects this case must produce. */
  expect: Array<{ action: string; resource: string; want: string | undefined }>;
};

const CASES: Case[] = [
  {
    id: "A: global with denies + project `edit: allow`",
    global: "global-with-deny.json",
    project: "project-a-edit-allow.json",
    // The old claim said two inherited denies would vanish. They must not.
    expect: [
      { action: "skill", resource: "some-random-skill", want: "deny" },
      { action: "edit", resource: "README.md", want: "allow" },
    ],
  },
  {
    id: "B: global with denies + project that writes nothing",
    global: "global-with-deny.json",
    project: "project-b-silent.json",
    expect: [
      { action: "skill", resource: "some-random-skill", want: "deny" },
      { action: "edit", resource: "README.md", want: "deny" },
    ],
  },
  {
    id: "C: global with denies + project `skill: allow` (late allow)",
    global: "global-with-deny.json",
    project: "project-c-late-allow.json",
    // This is the real hole: the project did not delete anything, it appended an
    // allow that wins, and the inherited deny is dead.
    expect: [{ action: "skill", resource: "some-random-skill", want: "allow" }],
  },
  {
    id: "D: an empty global file + project `edit: allow`",
    global: "global-empty.json",
    project: "project-a-edit-allow.json",
    // Baseline: a global config that parses and declares no rules. The engine's
    // own defaults are still in the resolved list.
    expect: [{ action: "edit", resource: "README.md", want: "allow" }],
  },
];

/** Engine glob: `*` is the wildcard; everything else is literal. */
function glob(pattern: string, value: string): boolean {
  const body = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp("^" + body + "$").test(value);
}

/** Last matching rule wins. */
function resolve(rules: Array<{ action: string; resource: string; effect: string }>, action: string, resource: string): string | undefined {
  let effect: string | undefined;
  for (const r of rules) {
    if ((r.action === "*" || r.action === action) && (r.resource === "*" || glob(r.resource, resource))) {
      effect = r.effect;
    }
  }
  return effect;
}

function setupCase(c: Case): { cwd: string; env: Record<string, string> } {
  const dir = join(BASE, c.id.split(":")[0]);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "global", "opencode"), { recursive: true });
  mkdirSync(join(dir, "project"), { recursive: true });

  cpSync(join(HERE, c.global), join(dir, "global", "opencode", "opencode.json"));
  cpSync(join(HERE, c.project), join(dir, "project", "opencode.json"));

  return {
    cwd: join(dir, "project"),
    env: {
      ...process.env as Record<string, string>,
      XDG_CONFIG_HOME: join(dir, "global"),
      XDG_DATA_HOME: join(dir, "data"),
      XDG_CACHE_HOME: join(dir, "cache"),
      XDG_STATE_HOME: join(dir, "state"),
    },
  };
}

function readResolved(cwd: string, env: Record<string, string>) {
  const proc = Bun.spawnSync(["opencode", "debug", "agents", "--standalone"], {
    stdout: "pipe",
    stderr: "pipe",
    cwd,
    env,
  });
  const text = proc.stdout.toString();
  if (!text.trim()) throw new Error("no agent list: " + proc.stderr.toString().slice(0, 300));
  const agents = JSON.parse(text.slice(text.indexOf("["))) as Array<{ id: string; permissions?: Array<{ action: string; resource: string; effect: string }> }>;
  const primary = agents.find((a) => a.id === "build") ?? agents[0];
  return primary.permissions ?? [];
}

let failed = 0;
const summary: string[] = [];

for (const c of CASES) {
  const { cwd, env } = setupCase(c);
  const rules = readResolved(cwd, env);
  const results = c.expect.map((e) => {
    const got = resolve(rules, e.action, e.resource);
    const ok = got === e.want;
    if (!ok) failed++;
    return { ...e, got, ok };
  });

  console.log(`\n=== ${c.id} ===`);
  console.log(`resolved rules: ${rules.length}`);
  for (const r of results) {
    console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.action} ${r.resource}  want=${r.want ?? "nothing"}  got=${r.got ?? "nothing"}`);
  }
  summary.push(`${c.id} → ${rules.length} rules, ${results.filter((r) => r.ok).length}/${results.length} effects`);
}

console.log("\n=== summary ===");
for (const s of summary) console.log("  " + s);
console.log(`\n${failed === 0 ? "ALL PASS" : `${failed} FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
