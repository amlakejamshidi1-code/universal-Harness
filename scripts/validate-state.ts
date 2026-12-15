#!/usr/bin/env bun
/**
 * validate-state — check a record against templates/state.schema.json.
 *
 * The template described the record in prose with keys named `fields` and
 * `isolation`. Nothing read it, so nothing rejected a malformed record: a
 * missing field, a task with an impossible status, or a date that is not a date
 * all loaded without complaint and surfaced later as a wrong answer.
 *
 * This is the validator, and it is wired where records are actually read — see
 * state-core.ts's loadState — so "validate" is not another command to remember.
 *
 * Usage:
 *   bun scripts/validate-state.ts <project-id>
 *   bun scripts/validate-state.ts --all
 *   bun scripts/validate-state.ts --all --json
 *   bun scripts/validate-state.ts <project-id> --schema-only
 *
 * Exit codes:
 *   0  every record checked is valid
 *   1  at least one record is invalid
 *   2  bad usage
 *   3  the schema itself has an unsupported keyword (never a silent pass)
 */

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { projectDir } from "./lib/state-core.ts";
import { validateRecord, auditSchema, type SchemaError } from "./lib/validate-state-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "..");
const PROJECTS = path.join(REPO, ".harness/projects");
const SCHEMA_PATH = path.join(REPO, "templates/state.schema.json");

const raw = process.argv.slice(2);
const asJson = raw.includes("--json");
const all = raw.includes("--all");
const schemaOnly = raw.includes("--schema-only");
const ids = raw.filter((a) => !a.startsWith("--"));

const schema = await Bun.file(SCHEMA_PATH).json();

// A schema problem is reported before any record is judged: a validator that
// ignored a keyword it did not understand would pass documents it never read,
// and that is the failure mode this whole task exists to remove.
const schemaProblems = auditSchema(schema);

if (schemaProblems.length) {
  console.error("طرح معتبر نیست — واژه‌کلید ناشناخته دارد:");
  for (const e of schemaProblems) console.error(`  ${e.path}: ${e.message}`);
  process.exit(3);
}

if (schemaOnly) {
  // Checking the schema means auditing its keywords, NOT validating an empty
  // object against it: an empty object legitimately fails every `required`, and
  // reporting that as 23 schema defects made the one command whose job is
  // "is the schema sound?" answer a different question.
  if (asJson) console.log(JSON.stringify({ schemaProblems: [], keywords: "all understood" }, null, 2));
  else console.log("طرح سالم است — همهٔ واژه‌کلیدهایش پشتیبانی می‌شوند.");
  process.exit(0);
}

if (!all && ids.length === 0) {
  console.error("usage: bun scripts/validate-state.ts <project-id> | --all | --schema-only  [--json]");
  process.exit(2);
}

const targets = all
  ? existsSync(PROJECTS)
    ? readdirSync(PROJECTS, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(path.join(PROJECTS, d.name, "state.json")))
        .map((d) => d.name)
    : []
  : ids;

if (targets.length === 0) {
  // An empty check is not a pass. Saying "valid" when nothing was read is the
  // exact green-that-means-nothing this project keeps finding.
  if (asJson) console.log(JSON.stringify({ checked: 0, invalid: 0, results: [] }, null, 2));
  else console.log("هیچ پرونده‌ای برای بررسی نبود — این «سبز» نیست، «بررسی‌نشده» است.");
  process.exit(all ? 0 : 3);
}

type Result = { id: string; path: string; ok: boolean; errors: SchemaError[] };
const results: Result[] = [];

for (const id of targets) {
  const file = path.join(projectDir(id), "state.json");
  if (!existsSync(file)) {
    results.push({ id, path: file, ok: false, errors: [{ path: "$", message: "پرونده وجود ندارد." }] });
    continue;
  }
  let record: unknown;
  try {
    record = await Bun.file(file).json();
  } catch (e) {
    results.push({
      id,
      path: file,
      ok: false,
      errors: [{ path: "$", message: `JSON نامعتبر: ${(e as Error).message}` }],
    });
    continue;
  }
  const errors = validateRecord(record, schema);
  results.push({ id, path: file, ok: errors.length === 0, errors });
}

const invalid = results.filter((r) => !r.ok);

if (asJson) {
  console.log(JSON.stringify({ checked: results.length, invalid: invalid.length, results }, null, 2));
} else {
  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.id}`);
    } else {
      console.log(`BAD   ${r.id}  (${r.errors.length} ایراد)`);
      for (const e of r.errors) console.log(`        ${e.path}: ${e.message}`);
    }
  }
  console.log("");
  console.log(
    invalid.length
      ? `BAD  ${invalid.length}/${results.length} پرونده نامعتبر`
      : `OK  ${results.length}/${results.length} پرونده معتبر`,
  );
}

process.exit(invalid.length ? 1 : 0);
