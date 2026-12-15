#!/usr/bin/env bun
/**
 * blueprint — render the project blueprint from its record, and write it down.
 *
 * The command file `.opencode/commands/blueprint.md` tells the agent what a
 * blueprint must contain. It could not check whether what it wrote actually
 * contained it, and it re-typed the sixteen sections from memory every time.
 * This script is the part that cannot drift: the sections are the spec's, the
 * facts are the record's, and a blank is printed as a blank.
 *
 * A blueprint never invents. Every section is either a fact from state.json, a
 * lookup in routing.json, or (نامشخص). Anything else would be a plausible
 * sentence that reads as knowledge.
 *
 * Usage:
 *   bun scripts/blueprint.ts <project-id>            render, write, and record
 *   bun scripts/blueprint.ts <project-id> --dry-run  render to stdout, write nothing
 *   bun scripts/blueprint.ts <project-id> --json     machine output
 *   bun scripts/blueprint.ts <project-id> --force    overwrite an existing blueprint
 *
 * Exit codes:
 *   0  written (or dry-run printed)
 *   2  bad usage
 *   3  project not found
 *   4  a blueprint already exists and --force was not given
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { loadState, saveStateOrExit, projectDir, isSafeId } from "./lib/state-core.ts";
import { renderBlueprint, type Routing } from "./lib/blueprint-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "..");

const raw = process.argv.slice(2);
const asJson = raw.includes("--json");
const dryRun = raw.includes("--dry-run");
const force = raw.includes("--force");
const args = raw.filter((a) => !a.startsWith("--"));
const id = args[0];

if (!id) {
  console.error("usage: bun scripts/blueprint.ts <project-id> [--dry-run] [--json] [--force]");
  process.exit(2);
}

const state = await loadState(id);
if (!state) {
  console.error(
    isSafeId(id)
      ? `پروژه پیدا نشد: ${projectDir(id)}/state.json`
      : `شناسهٔ پروژه نامعتبر است: ${JSON.stringify(id)} — شناسه یک نام پوشه است، پس نمی‌تواند «/» یا «..» داشته باشد.`,
  );
  process.exit(3);
}

const blueprintPath = path.join(projectDir(id), "blueprint.md");
if (!dryRun && existsSync(blueprintPath) && !force) {
  // Overwriting a blueprint silently would erase decisions the principal may
  // have edited by hand. The record still points at it; refusing is cheaper
  // than a lost file.
  console.error(
    `نقشه از قبل هست: ${blueprintPath}\nبرای بازنویسی: --force   (یا تماشای خروجی با --dry-run)`,
  );
  process.exit(4);
}

const routing = (await Bun.file(path.join(REPO, "core/routing.json")).json()) as Routing;

// Modules are read from disk, not listed by hand: the moment a module directory
// exists it must show up in every blueprint, or the blueprint goes stale.
const modulesDir = path.join(REPO, "modules");
const modules = existsSync(modulesDir)
  ? readdirSync(modulesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(path.join(modulesDir, d.name, "module.json")))
      .map((d) => d.name)
      .sort()
  : [];

const blueprint = renderBlueprint({
  state,
  routing,
  modules,
  generatedAt: new Date().toISOString(),
});

if (dryRun) {
  if (asJson) {
    // --json asks for the object; printing markdown too would make the output
    // unparseable by the very consumer that asked for JSON.
    console.log(
      JSON.stringify(
        {
          id,
          markdown: blueprint.markdown,
          unknownSections: blueprint.unknownSections,
          knownCount: blueprint.knownCount,
          totalCount: blueprint.totalCount,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(blueprint.markdown);
  }
  process.exit(0);
}

await Bun.write(blueprintPath, blueprint.markdown);

// The record is the entry point every other command reads, so the path is
// recorded there and not only in the prose of this script.
state.blueprint = path.relative(REPO, blueprintPath);
await saveStateOrExit(state);

// A blueprint with blanks is still worth writing — it shows where the plan is
// standing on nothing. That is a finding to report, not a failure to hide.
const summary = {
  id,
  path: blueprintPath,
  known: blueprint.knownCount,
  total: blueprint.totalCount,
  unknown: blueprint.unknownSections,
  recordedIn: "state.json#blueprint",
};

if (asJson) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  const faDigits = (n: number | string) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  const lines = [
    `نقشه نوشته شد: ${blueprintPath}`,
    `روشن: ${faDigits(blueprint.knownCount)} از ${faDigits(blueprint.totalCount)} فیلد`,
  ];
  if (blueprint.unknownSections.length) {
    lines.push("", "فیلدهای (نامشخص) — نقشه روی این‌ها ایستاده:");
    for (const s of blueprint.unknownSections) lines.push(`  · ${s}`);
  }
  lines.push("", "در پرونده ثبت شد: state.json#blueprint");
  console.log(lines.join("\n"));
}

// ── a reminder that is a check, not a note ────────────────────────────────
// The command file asks for a milestone per step with a testable acceptance
// criterion. Saying it again here as prose would be the same unenforced rule.
// Instead: report it, so the next step cannot be claimed without noticing.
const noMilestones = (state.milestones ?? []).length === 0;
if (noMilestones) {
  console.error(
    "توجه: پروژه هیچ نقطهٔ عطفی ندارد — نقشهٔ بدون نقطهٔ عطف با معیار پذیرش، برنامه نیست.",
  );
}

// The record remembers which engine wrote it. A record stamped with a different
// engine than the pinned one is not wrong — it is history — but a blueprint
// silently repeating a stale stamp hides that the plan predates the current
// engine. Say it once, in one line.
try {
  const pinned = (await Bun.file(path.join(REPO, "core/engine.json")).json()) as { version: string };
  if (!String(state.engine ?? "").includes(pinned.version)) {
    console.error(
      `توجه: پرونده با موتور «${state.engine}» ساخته شده، ولی پین فعلی ${pinned.version} است.`,
    );
  }
} catch {
  // A missing manifest is reported by selftest, not here; this script's job is
  // the blueprint, and failing it over an unrelated file would hide the work.
}
