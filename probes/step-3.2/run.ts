/**
 * Step 3.2 probe — does an invalid record actually get refused?
 *
 * Phase 2 listed this as an open gap: `templates/state.schema.json` had keys
 * named `fields` and `isolation`, which is a prose description, not a schema.
 * Nothing read it, so nothing rejected a malformed record — a task with an
 * impossible status or a date that was not a date loaded clean and produced a
 * wrong answer later, at a distance from the cause.
 *
 * Three questions, and each is answered by running something, not by reading:
 *
 *   1. does the schema accept the records that really exist?
 *   2. does it refuse the records that are broken, and refuse them for the
 *      right reason rather than by accident?
 *   3. does a refusal stop at the writer, so the bad record never reaches disk?
 *
 * The third is the one that matters. A validator you have to remember to run is
 * the same failure this project already paid for with selftest: the guard
 * existed for a whole phase and nothing called it.
 *
 * Usage:
 *   bun probes/step-3.2/run.ts
 */

import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { blankState, isSafeId, loadState, saveState, InvalidRecordError, type ProjectState } from "../../scripts/lib/state-core.ts";
import { validateRecord, auditSchema } from "../../scripts/lib/validate-state-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "../..");

type Case = { name: string; ok: boolean; detail: string };
const cases: Case[] = [];
const record = (name: string, ok: boolean, detail = "") => cases.push({ name, ok, detail });

const schema = await Bun.file(path.join(REPO, "templates/state.schema.json")).json();
const good = await Bun.file(path.join(REPO, ".harness/projects/crm-املاک/state.json")).json();

const clone = (): any => structuredClone(good);

// ── 1. the schema is a schema ──────────────────────────────────────────────
{
  record(
    "schema: it has properties and required, not the old prose keys",
    typeof schema.properties === "object" && Array.isArray(schema.required),
    `keys: ${Object.keys(schema).join(", ")}`,
  );

  record(
    "schema: every keyword it uses is one the validator implements",
    auditSchema(schema).length === 0,
    auditSchema(schema).map((e) => `${e.path}: ${e.message}`).join("; ") || "",
  );

  record(
    "schema: a keyword the validator would ignore is itself an error",
    // The guard against silent green: add a keyword the validator does not know
    // and the audit must complain rather than skip it.
    auditSchema({ ...schema, properties: { ...schema.properties, id: { type: "string", uniqueItemsX: true } } }).length > 0,
    "an unknown keyword was accepted silently",
  );
}

// ── 2. records that really exist pass ─────────────────────────────────────
{
  const projectsDir = path.join(REPO, ".harness/projects");
  const { readdirSync } = await import("node:fs");
  const realIds = existsSync(projectsDir)
    ? readdirSync(projectsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(path.join(projectsDir, d.name, "state.json")))
        .map((d) => d.name)
    : [];

  record("real: at least one record exists to validate", realIds.length > 0, "none under .harness/projects");

  // One check for all real records, not one per record: a per-record check made
  // the total move with the number of projects on disk (37 with three, 36 with
  // two), so every document that quoted the count went stale on its own. The
  // detail still names the record that failed.
  const failures: string[] = [];
  for (const id of realIds) {
    const rec = await Bun.file(path.join(projectsDir, id, "state.json")).json();
    const errors = validateRecord(rec, schema);
    if (errors.length) failures.push(`${id}: ${errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
  }
  record(
    `real: every record on disk validates clean (${realIds.length})`,
    failures.length === 0,
    failures.join(" | "),
  );
}

// ── 3. records that are broken are refused, for the right reason ──────────
type Broken = { name: string; build: () => any; expect: RegExp };
const broken: Broken[] = [
  {
    name: "a required field is missing",
    build: () => { const x = clone(); delete x.objective; return x; },
    expect: /objective/,
  },
  {
    name: "a task status is not one of the four",
    build: () => { const x = clone(); x.tasks[0].status = "finished"; return x; },
    expect: /tasks\[0\]\.status/,
  },
  {
    name: "a verification label invents a verdict",
    build: () => { const x = clone(); x.verifications[0].label = "OK"; return x; },
    expect: /verifications\[0\]\.label/,
  },
  {
    name: "a date is shaped like one but is not a date",
    build: () => { const x = clone(); x.createdAt = "2026-13-45T99:99:99Z"; return x; },
    expect: /createdAt/,
  },
  {
    name: "a timestamp is a word",
    build: () => { const x = clone(); x.updatedAt = "yesterday"; return x; },
    expect: /updatedAt/,
  },
  {
    name: "constraints is an array, which the old template claimed",
    build: () => { const x = clone(); x.constraints = ["time", "money"]; return x; },
    expect: /constraints/,
  },
  {
    name: "the level is outside the enum",
    build: () => { const x = clone(); x.level = "L9"; return x; },
    expect: /level/,
  },
  {
    name: "an id tries to walk out of the projects directory",
    build: () => { const x = clone(); x.id = "../../etc"; return x; },
    expect: /id/,
  },
  {
    name: "an id is empty",
    build: () => { const x = clone(); x.id = ""; return x; },
    expect: /id/,
  },
  {
    name: "a milestone has no acceptance criterion",
    build: () => { const x = clone(); delete x.milestones[0].acceptance; return x; },
    expect: /milestones\[0\]/,
  },
  {
    name: "a discovery answer is missing its provenance",
    // This one was a real hole in the validator: `additionalProperties` given as
    // a schema (a map) was skipped entirely, so an answer with no `at` and no
    // `source` validated clean. The check exists because the hole did.
    build: () => { const x = clone(); x.discovery.answers = { "q.x": { value: "v" } }; return x; },
    expect: /discovery\.answers\.q\.x/,
  },
  {
    name: "an assumption has an invented status",
    build: () => { const x = clone(); x.assumptions = [{ text: "t", status: "maybe" }]; return x; },
    expect: /assumptions\[0\]\.status/,
  },
];

for (const b of broken) {
  const errors = validateRecord(b.build(), schema);
  const matched = errors.some((e) => b.expect.test(e.path) || b.expect.test(e.message));
  record(
    `broken: ${b.name} is refused`,
    errors.length > 0 && matched,
    errors.length === 0 ? "accepted silently" : `refused, but not at ${b.expect}: ${errors.map((e) => e.path).join(", ")}`,
  );
}

// ── 4. a refusal stops at the writer ──────────────────────────────────────
// The validator existing is not enough; the question is whether a record can
// reach the disk without meeting it.
{
  const id = "probe-3-2-writer";
  const projectDir = path.join(REPO, ".harness/projects", id);
  rmSync(projectDir, { recursive: true, force: true });

  const ok = blankState({ id, name: "آزمون", level: "L1" });

  let validSaved = false;
  try {
    await saveState(ok);
    validSaved = existsSync(path.join(projectDir, "state.json"));
  } catch {
    /* reported below */
  }
  record("writer: a valid record still saves", validSaved, "a valid record was refused");

  let refused = false;
  let refusedWithReason = false;
  try {
    await saveState({ ...ok, level: "L9" } as ProjectState);
  } catch (e) {
    refused = true;
    refusedWithReason = e instanceof InvalidRecordError && e.problems.length > 0;
  }
  record("writer: an invalid record is refused", refused, "an invalid record reached the disk");
  record("writer: the refusal names the field", refusedWithReason, "refused without a readable reason");

  // And the record on disk is still the valid one, not a half-written blend.
  const onDisk = await Bun.file(path.join(projectDir, "state.json")).json();
  record(
    "writer: a refused save leaves the previous record untouched",
    onDisk.level === "L1",
    `level on disk is ${onDisk.level}`,
  );

  rmSync(projectDir, { recursive: true, force: true });
}

// ── 5. the id guard, including the escape that was real ───────────────────
{
  record("id: a leading .. is refused", !isSafeId("../evil"), "");
  record("id: an absolute path is refused", !isSafeId("/etc/passwd"), "");
  record("id: a separator is refused", !isSafeId("a/b"), "");
  record("id: a NUL byte is refused", !isSafeId("a\0b"), "");
  record("id: an empty string is refused", !isSafeId(""), "");
  record("id: a normal latin slug is allowed", isSafeId("my-project"), "");
  record("id: a Persian slug is allowed", isSafeId("crm-املاک"), "");

  // The escape this guard was written for: reading a record from outside the
  // projects directory. Verified by hand before the fix, and asserted here so it
  // stays fixed.
  const outside = "/tmp/harness-escape-probe";
  try {
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(outside, { recursive: true });
    writeFileSync(path.join(outside, "state.json"), JSON.stringify({ id: "x", name: "بیرون" }));
    const loaded = await loadState("../../../../../../" + outside.slice(1));
    record("id: loadState cannot read a record from outside the projects dir", loaded === null, "it read a file from outside");
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
}

// ── 6. the CLI reports instead of crashing ────────────────────────────────
{
  const cli = (args: string[]) =>
    spawnSync("bun", ["scripts/validate-state.ts", ...args], { cwd: REPO, encoding: "utf8", timeout: 60_000 });

  const all = cli(["--all"]);
  record("cli: --all exits 0 when every record is valid", all.status === 0, `exit ${all.status}: ${all.stderr.slice(0, 120)}`);

  const json = cli(["--all", "--json"]);
  let parsed: any = null;
  try { parsed = JSON.parse(json.stdout); } catch { /* reported next */ }
  record(
    "cli: --json reports a count and a per-record verdict",
    parsed && typeof parsed.checked === "number" && Array.isArray(parsed.results) && parsed.invalid === 0,
    "stdout was not the expected JSON shape",
  );

  const usage = cli([]);
  record("cli: no argument exits 2", usage.status === 2, `exit ${usage.status}`);

  const missing = cli(["no-such-project-xyz"]);
  record("cli: a missing record exits 1 and says so", missing.status === 1, `exit ${missing.status}`);

  const schemaOnly = cli(["--schema-only"]);
  record("cli: --schema-only passes on the shipped schema", schemaOnly.status === 0, `exit ${schemaOnly.status}`);

  // The writer's refusal must be a readable sentence, not Bun's crash dump.
  const badSet = spawnSync("bun", ["scripts/project.ts", "set", "crm-املاک", "level", "L9"], {
    cwd: REPO,
    encoding: "utf8",
    timeout: 60_000,
  });
  const stderr = (badSet.stderr ?? "") + (badSet.stdout ?? "");
  record(
    "cli: a refused write prints a sentence, not a stack trace",
    badSet.status === 1 && stderr.includes("طرح نمی‌خواند") && !stderr.includes("at saveState"),
    `exit ${badSet.status}, stack trace: ${stderr.includes("at saveState")}`,
  );
}

// ── report ─────────────────────────────────────────────────────────────────
const failed = cases.filter((c) => !c.ok);
for (const c of cases) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.ok || !c.detail ? "" : `  → ${c.detail}`}`);
console.log("");
if (failed.length) {
  console.log(`FAIL  ${failed.length}/${cases.length} failed`);
  process.exit(1);
}
console.log(`ALL PASS  ${cases.length}/${cases.length}`);
