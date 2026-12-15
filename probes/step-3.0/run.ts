/**
 * Step 3.0 probe — does the blueprint tell the truth about the record?
 *
 * The claim under test: the blueprint is a rendering of the record, so a fact
 * in the record appears in the blueprint, a blank in the record is a blank in
 * the blueprint, and nothing appears that the record does not support.
 *
 * These run against the pure renderer with in-memory records. No engine, no
 * tokens, no disk writes: the interesting failures here are logic failures, and
 * a filesystem would only make them slower to find.
 *
 * The record shapes are chosen to hit different paths, not to look busy:
 *
 *   1. a rich record      every section has a fact; the blueprint must have no
 *                         invented filler, and its only blanks are the two the
 *                         record structurally cannot answer.
 *   2. a bare record      only a name and a level; almost everything is blank,
 *                         and the blueprint must say so rather than smooth it
 *                         over.
 *   3. a contradictory    an open issue AND a failing verification AND an
 *      record             unconfirmed assumption. The risk section must carry
 *                         all three; a renderer that drops one is the bug this
 *                         case exists for.
 *   4. a real record      one of the two projects on disk, read exactly as it
 *                         is. Fixtures prove the logic; this proves the logic
 *                         survives contact with a record a person wrote.
 *
 * A final group checks the CLI contract (exit codes, --force, JSON shape)
 * against a temporary project, because "refuses to overwrite" is behaviour,
 * not prose.
 *
 * Usage:
 *   bun probes/step-3.0/run.ts
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderBlueprint, SECTION_TITLES, fa, type Routing } from "../../scripts/lib/blueprint-core.ts";
import { blankState, UNKNOWN, type ProjectState } from "../../scripts/lib/state-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "../..");

type Case = { name: string; ok: boolean; detail: string };
const cases: Case[] = [];
const record = (name: string, ok: boolean, detail = "") => cases.push({ name, ok, detail });

const routing: Routing = await Bun.file(path.join(REPO, "core/routing.json")).json();

const now = "2026-12-15T00:00:00.000Z";

// ── 1. a rich record ───────────────────────────────────────────────────────
const rich: ProjectState = {
  ...blankState({ id: "rich", name: "پروژهٔ کامل", category: "software", level: "L2" }),
  objective: "یک API برای مدیریت سفارش",
  finalOutput: "API که ۱۰۰ سفارش در دقیقه را بدون خطا سرویس می‌دهد",
  audience: "تیم فروش",
  constraints: { stack: "TypeScript + bun", resources: "دو نفر، ۴۰ ساعت در هفته", scope: "فقط سفارش، نه پرداخت" },
  assumptions: [{ text: "کاربران فعلی زیر ۵۰۰ نفرند", status: "assumed" }],
  milestones: [
    { id: "M1", title: "مدل داده", acceptance: "مهاجرت روی پایگاه تست بدون خطا اجرا شود" },
    { id: "M2", title: "نقطهٔ پایانی سفارش", acceptance: "پاسخ ۲۰۱ با شناسه در آزمون یکپارچه" },
  ],
  verifications: [{ what: "آزمون دود", label: "PASS", evidence: "۷ از ۷" }],
};

{
  const b = renderBlueprint({ state: rich, routing, modules: [], generatedAt: now });

  record(
    "rich: a fact in the record reaches the blueprint",
    b.markdown.includes("API که ۱۰۰ سفارش در دقیقه را بدون خطا سرویس می‌دهد"),
    "finalOutput missing from the render",
  );

  record(
    "rich: the stack constraint becomes the tools section, not a guess",
    b.markdown.includes("TypeScript + bun"),
    "constraints.stack missing",
  );

  record(
    "rich: every milestone acceptance criterion survives",
    b.markdown.includes("مهاجرت روی پایگاه تست بدون خطا اجرا شود") &&
      b.markdown.includes("پاسخ ۲۰۱ با شناسه در آزمون یکپارچه"),
    "a milestone acceptance was dropped",
  );

  record(
    "rich: agent assignments come from routing.json for the record's level",
    routing.levels[rich.level].agents.every((a) => b.markdown.includes(a)),
    "routing agents missing",
  );

  // Risk and modules are unprovable from a record by design, so even a rich
  // record has exactly two blanks. If a future edit makes that three or one,
  // the count says so instead of quietly shifting.
  record(
    "rich: exactly the two unprovable sections stay blank",
    b.unknownSections.length === 2 &&
      b.unknownSections.includes("ریسک‌ها و کاهش آن‌ها") &&
      b.unknownSections.includes("ماژول‌های لازم"),
    `got ${b.unknownSections.length}: ${b.unknownSections.join(" | ")}`,
  );

  record(
    "rich: no invented section title beyond the spec's sixteen",
    b.markdown.split("\n").filter((l) => /^## [۰-۹]+\./.test(l)).length === 16,
    "section count is not sixteen",
  );

  // The header and the open-questions list must agree, because a header that
  // says "2 unknown" above a list of three is the kind of quiet lie a reader
  // stops checking after the first time. Compared against fa()'s own output
  // rather than a hand-written digit class: the first attempt used a [۰-۹]
  // range, which is not a range at all, and read 14 out of "۱۴ از ۱۶".
  const headerLine = b.markdown.split("\n").find((l) => l.includes("فیلد روشن")) ?? "";
  const listed = b.markdown.split("## سؤال‌های باز")[1]?.split("\n").filter((l) => l.startsWith("- **")).length ?? -1;
  record(
    "rich: the header's counts match the open-questions list",
    headerLine.includes(`${fa(b.knownCount)} از ${fa(b.totalCount)}`) &&
      headerLine.includes(`${fa(b.totalCount - b.knownCount)} (نامشخص)`) &&
      listed === b.unknownSections.length,
    `header="${headerLine.trim()}" known=${b.knownCount} listed=${listed} unknownSections=${b.unknownSections.length}`,
  );
}

// ── 2. a bare record ───────────────────────────────────────────────────────
{
  const bare = blankState({ id: "bare", name: "پروژهٔ خالی", level: "L1" });
  const b = renderBlueprint({ state: bare, routing, modules: [], generatedAt: now });

  record(
    "bare: a blank record produces a mostly blank blueprint, not a plausible one",
    b.knownCount <= 4,
    `claimed ${b.knownCount} known sections out of ${b.totalCount}`,
  );

  record(
    "bare: the blank marker appears in the body, not only in a list",
    b.markdown.includes(UNKNOWN),
    "no (نامشخص) in the rendered body",
  );

  record(
    "bare: the open questions list names every blank section",
    b.unknownSections.every((t) => b.markdown.includes(`**${t}**`)),
    "a blank section is not listed as an open question",
  );

  record(
    "bare: the header line states the known/total count",
    b.markdown.includes(`${fa(b.knownCount)} از ${fa(b.totalCount)}`),
    "header count missing",
  );

  record(
    "bare: an unknown level is named as unknown, not mapped to a default",
    renderBlueprint({
      state: { ...bare, level: "LX" as ProjectState["level"] },
      routing,
      modules: [],
      generatedAt: now,
    }).markdown.includes("در routing.json نیست"),
    "an unmapped level was silently accepted",
  );
}

// ── 3. a contradictory record ──────────────────────────────────────────────
{
  const messy: ProjectState = {
    ...blankState({ id: "messy", name: "پروژهٔ مشکل‌دار", category: "software", level: "L2" }),
    objective: "چیزی که دو بار شکست",
    openIssues: ["انتشار دامنه معطل DNS است"],
    verifications: [
      { what: "آزمون یکپارچه", label: "FAIL", evidence: "۳ از ۹" },
      { what: "آزمون دود", label: "NOT RUN", evidence: "ابزار نصب نیست" },
    ],
    assumptions: [{ text: "بودجه تا اسفند کافی است", status: "assumed" }],
  };
  const b = renderBlueprint({ state: messy, routing, modules: [], generatedAt: now });
  const risk = b.markdown.split("## ۱۴. ریسک‌ها و کاهش آن‌ها")[1] ?? "";

  record(
    "messy: an open issue lands in the risk section",
    risk.includes("انتشار دامنه معطل DNS است"),
    "open issue missing from risks",
  );

  record(
    "messy: a failing verification lands in the risk section",
    risk.includes("۳ از ۹"),
    "FAIL verification missing from risks",
  );

  record(
    "messy: a not-run verification lands in the risk section",
    risk.includes("ابزار نصب نیست"),
    "NOT RUN verification missing from risks",
  );

  record(
    "messy: an unconfirmed assumption lands in the risk section",
    risk.includes("بودجه تا اسفند کافی است"),
    "assumed assumption missing from risks",
  );

  record(
    "messy: the definition-of-done checklist is not all ticked",
    /- \[ \]/.test(b.markdown),
    "every DoD item ticked on a record with failures",
  );

  record(
    "messy: a failing verification is never rendered as passing",
    !/✅ آزمون یکپارچه/.test(b.markdown),
    "a FAIL verification was rendered with a pass mark",
  );
}

// ── 4. a real record, exactly as it sits on disk ───────────────────────────
// Fixtures are written by the same hand that wrote the renderer, so they can
// only ever agree with it. A real record was written by someone solving a
// different problem, and is the one that finds out whether the renderer
// survives contact with data it did not author.
{
  const projectsDir = path.join(REPO, ".harness/projects");
  const realIds = existsSync(projectsDir)
    ? readdirSync(projectsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(path.join(projectsDir, d.name, "state.json")))
        .map((d) => d.name)
    : [];

  record("real: there is at least one real record to render", realIds.length > 0, "no records under .harness/projects");

  let rendered = 0;
  for (const id of realIds) {
    const state = (await Bun.file(path.join(projectsDir, id, "state.json")).json()) as ProjectState;
    const b = renderBlueprint({ state, routing, modules: [], generatedAt: now });
    rendered++;

    // Every real record must render to sixteen sections with no crash, no
    // undefined leaking into prose, and a count that matches its own list.
    const sections = b.markdown.split("\n").filter((l) => /^## [۰-۹]+\./.test(l)).length;
    record(
      `real[${id}]: renders sixteen sections without leaking undefined`,
      sections === 16 && !b.markdown.includes("undefined") && !b.markdown.includes("[object Object]"),
      `sections=${sections}${b.markdown.includes("undefined") ? ", contains undefined" : ""}${b.markdown.includes("[object Object]") ? ", contains [object Object]" : ""}`,
    );

    record(
      `real[${id}]: its objective appears in the blueprint`,
      !state.objective || state.objective === UNKNOWN || b.markdown.includes(state.objective),
      "objective from the record is not in the render",
    );
  }

  record("real: every record on disk rendered", rendered === realIds.length, `${rendered} of ${realIds.length}`);
}

// ── 5. the CLI contract ────────────────────────────────────────────────────
const cli = (args: string[]) =>
  spawnSync("bun", ["scripts/blueprint.ts", ...args], { cwd: REPO, encoding: "utf8", timeout: 60_000 });

const cliId = "probe-3-0-blueprint";
const cliDir = path.join(REPO, ".harness/projects", cliId);
rmSync(cliDir, { recursive: true, force: true });
mkdirSync(cliDir, { recursive: true });
writeFileSync(
  path.join(cliDir, "state.json"),
  JSON.stringify({ ...blankState({ id: cliId, name: "پروژهٔ آزمون", level: "L1" }), objective: "آزمایش CLI" }, null, 2),
);

{
  const missing = cli(["no-such-project-xyz"]);
  record("cli: an unknown project exits 3, never renders", missing.status === 3, `exit ${missing.status}`);

  const usage = spawnSync("bun", ["scripts/blueprint.ts"], { cwd: REPO, encoding: "utf8" });
  record("cli: no argument exits 2 with usage", usage.status === 2 && usage.stderr.includes("usage"), `exit ${usage.status}`);

  const dry = cli([cliId, "--dry-run"]);
  record(
    "cli: --dry-run writes nothing",
    dry.status === 0 && !existsSync(path.join(cliDir, "blueprint.md")),
    dry.status !== 0 ? `exit ${dry.status}: ${dry.stderr.slice(0, 120)}` : "blueprint.md was created by --dry-run",
  );

  const first = cli([cliId]);
  record(
    "cli: a real run writes blueprint.md",
    first.status === 0 && existsSync(path.join(cliDir, "blueprint.md")),
    first.status !== 0 ? `exit ${first.status}: ${first.stderr.slice(0, 160)}` : "no blueprint.md",
  );

  const again = cli([cliId]);
  record(
    "cli: a second run refuses to overwrite without --force",
    again.status === 4,
    `exit ${again.status} — an existing blueprint was overwritten`,
  );

  const forced = cli([cliId, "--force"]);
  record("cli: --force overwrites on request", forced.status === 0, `exit ${forced.status}`);

  // The record must point at the file, or every other command loses the thread.
  const saved = JSON.parse(await Bun.file(path.join(cliDir, "state.json")).text()) as ProjectState;
  record(
    "cli: the record's blueprint path points at the file it wrote",
    typeof saved.blueprint === "string" &&
      existsSync(path.join(REPO, saved.blueprint)) &&
      saved.blueprint.endsWith("blueprint.md"),
    `blueprint field = ${String(saved.blueprint)}`,
  );

  const jsonOut = cli([cliId, "--dry-run", "--json"]);
  let parsed = false;
  try {
    const obj = JSON.parse(jsonOut.stdout);
    parsed = typeof obj.markdown === "string" && Array.isArray(obj.unknownSections);
  } catch {
    /* not valid JSON: the check below reports it */
  }
  record("cli: --json emits one parseable object, not markdown plus JSON", parsed, "stdout was not a single JSON object");

  // A record written before this script existed has no blueprint field at all.
  // Rendering it must not fail, and must fill the field in.
  writeFileSync(
    path.join(cliDir, "state.json"),
    JSON.stringify({ ...blankState({ id: cliId, name: "قدیمی", level: "L1" }) }, null, 2),
  );
  const legacy = cli([cliId, "--force"]);
  const legacySaved = JSON.parse(await Bun.file(path.join(cliDir, "state.json")).text()) as ProjectState;
  record(
    "cli: a record with no blueprint field still renders and gains the field",
    legacy.status === 0 && typeof legacySaved.blueprint === "string" && legacySaved.blueprint.endsWith("blueprint.md"),
    `exit ${legacy.status}, blueprint=${String(legacySaved.blueprint)}`,
  );
}

rmSync(cliDir, { recursive: true, force: true });

// ── 6. the sections are the spec's, in the spec's order ────────────────────
{
  record(
    "spec: all sixteen sections exist and none is unnamed",
    SECTION_TITLES.length === 16 && SECTION_TITLES.every((t) => t.trim().length > 0),
    `${SECTION_TITLES.length} titles`,
  );
  const spec = await Bun.file(path.join(REPO, "PROJECT_SPEC.md")).text();
  const specBlock = spec.slice(spec.indexOf("# 6. Project Blueprint Generator"), spec.indexOf("## 6.1"));
  const specCount = (specBlock.match(/^\d+\.\s/gm) ?? []).length;
  record(
    "spec: the renderer covers exactly the sections the spec lists",
    specCount === SECTION_TITLES.length,
    `spec lists ${specCount}, renderer has ${SECTION_TITLES.length}`,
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
