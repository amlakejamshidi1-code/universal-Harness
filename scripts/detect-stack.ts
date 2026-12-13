#!/usr/bin/env bun
/**
 * detect-stack — what a directory is, and what can verify it.
 *
 * A project can hold more than one stack (a Laravel app with a Vite frontend is
 * two). Detection therefore returns an ordered list, primary first, and never
 * invents a verdict for a directory it cannot read.
 *
 * A missing tool is reported as absent. An absent tool must become NOT RUN,
 * never PASS — that rule is why this script reports rather than assumes.
 *
 * Tool resolution order: the project's own binary (node_modules/.bin, .venv/bin,
 * vendor/bin) → PATH → absent.
 *
 * Usage:
 *   bun scripts/detect-stack.ts [dir] [--json]
 */

type Step = { name: string; command: string[]; source: "project" | "path" | "absent" };
type Stack = { language: string; markers: string[]; module: string; tools: Step[]; notes: string[] };

const args = process.argv.slice(2);
const root = args.find((a) => !a.startsWith("--")) ?? process.cwd();
const asJson = args.includes("--json");

const has = (rel: string) => Bun.file(`${root}/${rel}`).exists();

function onPath(bin: string): boolean {
  const p = Bun.spawnSync(["sh", "-lc", `command -v ${bin} >/dev/null 2>&1`], { stdout: "pipe", stderr: "pipe" });
  return p.exitCode === 0;
}

async function pick(name: string, projectCandidates: string[], projectBin: string, globalCmd: string[]): Promise<Step> {
  for (const c of projectCandidates) {
    if (await has(`${projectBin}/${c}`)) return { name, command: [`${root}/${projectBin}/${c}`], source: "project" };
  }
  if (globalCmd.length && onPath(globalCmd[0])) return { name, command: globalCmd, source: "path" };
  return { name, command: [], source: "absent" };
}

async function detectRust(): Promise<Stack> {
  const cargo = onPath("cargo");
  const at = (cmd: string[]): Step => ({ name: cmd[1], command: cargo ? cmd : [], source: cargo ? "path" : "absent" });
  return {
    language: "rust",
    markers: ["Cargo.toml"],
    module: "software-engineering/rust",
    tools: [
      at(["cargo", "build"]),
      at(["cargo", "test"]),
      at(["cargo", "fmt", "--", "--check"]),
      at(["cargo", "clippy", "--", "-D", "warnings"]),
    ],
    notes: [],
  };
}

async function detectNode(): Promise<Stack> {
  const tools: Step[] = [
    await pick("typecheck", ["tsc"], "node_modules/.bin", ["tsc", "--noEmit"]),
    await pick("test", ["vitest", "jest"], "node_modules/.bin", onPath("bun") ? ["bun", "test"] : ["node", "--test"]),
    await pick("lint", ["eslint"], "node_modules/.bin", ["eslint"]),
    await pick("format-check", ["prettier"], "node_modules/.bin", ["prettier", "--check"]),
  ];
  return {
    language: (await has("tsconfig.json")) ? "typescript" : "javascript",
    markers: ["package.json"],
    module: `software-engineering/${(await has("tsconfig.json")) ? "typescript" : "javascript"}`,
    tools,
    notes: ["A global tsc is often absent; its absence is NOT RUN, not a pass."],
  };
}

async function detectPhp(): Promise<Stack> {
  return {
    language: "php",
    markers: ["composer.json"],
    module: "software-engineering/php",
    tools: [
      await pick("test", ["phpunit"], "vendor/bin", ["phpunit"]),
      await pick("lint", ["phpstan"], "vendor/bin", ["phpstan", "analyse"]),
      await pick("format-check", ["pint"], "vendor/bin", ["pint", "--test"]),
    ],
    notes: [],
  };
}

async function detectPython(): Promise<Stack> {
  const markers = (await has("pyproject.toml")) ? ["pyproject.toml"] : ["requirements.txt"];
  return {
    language: "python",
    markers,
    module: "software-engineering/python",
    tools: [
      await pick("test", ["pytest"], ".venv/bin", ["pytest"]),
      await pick("lint", ["ruff"], ".venv/bin", ["ruff", "check"]),
      await pick("typecheck", ["mypy"], ".venv/bin", ["mypy"]),
    ],
    notes: ["A project virtualenv at .venv is preferred over a global binary."],
  };
}

async function detect(): Promise<{ stacks: Stack[]; notes: string[] }> {
  const stacks: Stack[] = [];
  // Primary first: a server-side marker outranks a bundled frontend.
  if (await has("Cargo.toml")) stacks.push(await detectRust());
  if (await has("composer.json")) stacks.push(await detectPhp());
  if (await has("pyproject.toml") || (await has("requirements.txt"))) stacks.push(await detectPython());
  if (await has("package.json")) stacks.push(await detectNode());

  const notes: string[] = [];
  if (stacks.length > 1) {
    notes.push(`${stacks.length} stacks found: ${stacks.map((s) => s.language).join(", ")} — the first is primary.`);
  }
  if (stacks.length === 0) {
    const g = new Bun.Glob("docs/*");
    let hasDocs = false;
    for await (const _ of g.scan({ cwd: root, onlyFiles: false })) { hasDocs = true; break; }
    if (hasDocs) {
      notes.push("No code toolchain; docs/ present. This reads as writing, research or planning.");
      return { stacks: [], notes };
    }
    notes.push("No marker matched. Ask what this is; do not guess.");
  }
  return { stacks, notes };
}

const { stacks, notes } = await detect();
const absent = stacks.flatMap((s) => s.tools.filter((t) => t.source === "absent").map((t) => `${s.language}:${t.name}`));

if (asJson) {
  console.log(JSON.stringify({ root, stacks, notes, absentTools: absent }, null, 2));
} else {
  console.log(`root: ${root}`);
  if (!stacks.length) console.log("stacks: none");
  for (const s of stacks) {
    console.log(`\n${s.language}  (${s.markers.join(", ")})`);
    console.log(`  module: ${s.module}`);
    for (const t of s.tools) {
      console.log(`  ${t.name.padEnd(14)} ${t.source === "absent" ? "NOT RUN (tool absent)" : `${t.source}: ${t.command.join(" ")}`}`);
    }
    for (const n of s.notes) console.log(`  ! ${n}`);
  }
  for (const n of notes) console.log(`\n! ${n}`);
  if (absent.length) console.log(`! absent, reported as NOT RUN: ${absent.join(", ")}`);
}
