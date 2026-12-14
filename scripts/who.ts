#!/usr/bin/env bun
/**
 * who — resolve a project alias to a path, on demand.
 *
 * This replaces injecting PROJECTS.md into every session, which put one
 * project's absolute path in front of every agent everywhere. The table
 * stays in core/projects.json and is read only when something asks.
 *
 * Usage:
 *   bun scripts/who.ts <alias...>        resolve one alias
 *   bun scripts/who.ts --list            every project
 *   bun scripts/who.ts --json <alias>    machine-readable
 */

import { homedir } from "node:os";
import { join } from "node:path";
import { existsSync } from "node:fs";

const REG = join(import.meta.dir, "../core/projects.json");

type Project = {
  alias: string[];
  name: string;
  path: string;
  stack: string;
  git: boolean;
  agents_md: boolean;
};

const reg = (await Bun.file(REG).json()) as { projects: Project[] };
const raw = process.argv.slice(2);
const asJson = raw.includes("--json");
const args = raw.filter((a) => !a.startsWith("--"));

const expand = (p: string) => (p.startsWith("~/") ? join(homedir(), p.slice(2)) : p);
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

const live = (p: Project) => {
  const abs = expand(p.path);
  return { ...p, abs, exists: existsSync(abs) };
};

if (raw.includes("--list")) {
  const rows = reg.projects.map(live);
  if (asJson) { console.log(JSON.stringify(rows, null, 2)); process.exit(0); }
  for (const r of rows) {
    console.log(`${(r.exists ? "✅" : "❌")} ${r.name.padEnd(30)} ${r.abs}`);
  }
  process.exit(0);
}

if (args.length === 0) {
  console.error("usage: who.ts <alias...> | --list | --json <alias>");
  process.exit(2);
}

const q = norm(args.join(" "));
const hits = reg.projects
  .map(live)
  .filter((p) => p.alias.some((a) => norm(a) === q) || norm(p.name) === q);

if (hits.length === 0) {
  console.error(`no project matches "${q}"`);
  process.exit(1);
}
if (hits.length > 1) {
  console.error(`"${q}" is ambiguous: ${hits.map((h) => h.name).join(", ")}`);
  process.exit(1);
}

const p = hits[0];
if (asJson) { console.log(JSON.stringify(p, null, 2)); process.exit(0); }
console.log(`${p.name}`);
console.log(`  path:      ${p.abs}${p.exists ? "" : "  (MISSING)"}`);
console.log(`  stack:     ${p.stack}`);
console.log(`  git:       ${p.git ? "yes" : "no"}   AGENTS.md: ${p.agents_md ? "yes" : "no"}`);
