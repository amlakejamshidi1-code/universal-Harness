#!/usr/bin/env bun
/**
 * routing — resolve core/routing.json against the environment.
 *
 * The Harness never hardcodes a provider or model. routing.json holds
 * `{env:NAME}` placeholders; this script substitutes them. An unset
 * placeholder resolves to null, which means "inherit the session model".
 *
 * Usage:
 *   bun scripts/routing.ts                # all levels, human readable
 *   bun scripts/routing.ts --json         # machine readable
 *   bun scripts/routing.ts L2             # one level
 */

const here = import.meta.dir;
const routing = JSON.parse(await Bun.file(`${here}/../core/routing.json`).text());

function resolve(value: string): { value: string | null; from: string; set: boolean } {
  const m = /^\{env:([A-Z0-9_]+)\}$/.exec(value);
  if (!m) return { value, from: "literal", set: true };
  const name = m[1];
  const env = process.env[name];
  return { value: env && env.trim() ? env : null, from: name, set: Boolean(env && env.trim()) };
}

const out: Record<string, unknown> = { version: routing.version, levels: {} as Record<string, unknown>, warnings: [] as string[] };
for (const [level, cfg] of Object.entries(routing.levels as Record<string, any>)) {
  const r = resolve(cfg.model);
  if (!r.set) (out.warnings as string[]).push(`${level}: ${r.from} is not set — this level inherits the session model`);
  (out.levels as Record<string, unknown>)[level] = {
    label: cfg.label,
    agents: cfg.agents,
    budget: cfg.budget,
    model: r.value,
    from: r.set ? r.from : null,
    inherits: !r.set,
  };
}

const only = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : null;
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(only ? (out.levels as any)[only] ?? { error: "unknown level" } : out, null, 2));
} else {
  const levels = out.levels as Record<string, any>;
  for (const [level, v] of Object.entries(levels)) {
    if (only && level !== only) continue;
    const model = v.inherits ? "inherit" : v.value;
    console.log(`${level}  ${v.label}`);
    console.log(`   model: ${model}${v.from ? `  (from ${v.from})` : ""}`);
    console.log(`   agents: ${v.agents.join(", ")}`);
  }
  for (const warning of out.warnings as string[]) console.log(`! ${warning}`);
}
