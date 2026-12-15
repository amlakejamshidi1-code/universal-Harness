/**
 * Step 6 probe — is the sealed set a gate, or just a file that says "sealed"?
 *
 * The whole point of this set is that the classifier cannot be tuned against it.
 * A gate that can be sealed over a broken set, or scored after the bytes changed,
 * is worse than no gate: it reports a number that looks like a measurement.
 *
 * Four questions, each answered by running something:
 *
 *   1. does `status` tell the three verdicts apart, and is an unsealed set
 *      NOT RUN rather than a pass?
 *   2. does `seal` refuse what `check` would later call INVALID? (This is the
 *      bug this probe was written for: both commands used to judge the set
 *      with their own copy of the rules, and `seal` never ran them at all.)
 *   3. does a changed byte break the lock, so a re-scored set is NOT RUN?
 *   4. does a set outside the repository get refused, so a holdout an agent can
 *      read is not a holdout?
 *
 * Every case works on a temporary manifest. The committed one is never written,
 * because a probe that edits the real lock is a probe that can silently re-seal
 * the set it was supposed to protect.
 *
 * Usage:
 *   bun probes/step-6/run.ts
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const here = import.meta.dir;
const REPO = path.resolve(here, "../..");
const SCRIPT = path.join(REPO, "scripts/sealed.ts");
const REAL_MANIFEST = path.join(REPO, "benchmarks/sealed/manifest.json");

type Case = { name: string; ok: boolean; detail: string };
const cases: Case[] = [];
const record = (name: string, ok: boolean, detail = "") => cases.push({ name, ok, detail });

const work = mkdtempSync(path.join(tmpdir(), "harness-step-6-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

/**
 * Every run gets its own *unsealed* manifest, carrying the committed plan and
 * gate but none of its seal state. Seeding from the committed bytes made the
 * probe depend on whether the real set happened to be sealed that day: the day
 * it was, a refusal test started from a sealed lock and "a refusal leaves the
 * lock unsealed" went red for the wrong reason. The probe tests the guard, not
 * the calendar.
 */
function sandbox(name: string) {
  const dir = path.join(work, name);
  const manifest = JSON.parse(readFileSync(REAL_MANIFEST, "utf8"));
  manifest.status = "NOT SEALED";
  manifest.sha256 = null;
  manifest.count = 0;
  manifest.histogram = {};
  manifest.sealedAt = null;
  const file = path.join(work, name + ".manifest.json");
  writeFileSync(file, JSON.stringify(manifest, null, 2));
  return {
    dir,
    manifest: file,
    set: path.join(work, name + ".set.json"),
  };
}

function run(args: string[], env: Record<string, string>) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: REPO,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { status: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

const PLAN: Record<string, number> = {
  software: 5, learning: 5, research: 5, planning: 5,
  business: 4, technical: 4, writing: 4, data: 4, UNKNOWN: 4,
};

/** A set with the planned distribution, and one authored sentence per slot. */
function wellFormed(distribution: Record<string, number> = PLAN, total = 40) {
  const cases: any[] = [];
  let n = 0;
  for (const [slot, count] of Object.entries(distribution)) {
    for (let i = 0; i < count; i++) {
      n++;
      cases.push({ id: `${slot.slice(0, 2)}${String(n).padStart(2, "0")}`, slot, text: `جملهٔ آزمایشی شمارهٔ ${n} دربارهٔ ${slot}`, expect: slot, note: "" });
    }
  }
  return {
    version: 1,
    created: "2026-12-15",
    gate: { minAccuracy: 0.8, total },
    categories: Object.entries(distribution).map(([category, planned]) => ({ category, planned })),
    cases,
  };
}

const writeSet = (file: string, set: unknown) => writeFileSync(file, JSON.stringify(set, null, 2));

// ── 0. the committed lock is untouched by running this ─────────────────────
const manifestBefore = readFileSync(REAL_MANIFEST, "utf8");
{
  const manifest = JSON.parse(manifestBefore);
  // The committed lock has two valid shapes, and nothing in between: unsealed
  // with no hash, or sealed with a hash, the gate's count and a date. A half
  // lock (status SEALED without a hash, or a hash on an unsealed one) is the
  // broken case, whichever side of sealing the repository is on today.
  const sealState = (() => {
    if (manifest.status === "NOT SEALED") {
      return manifest.sha256 === null && manifest.count === 0 && manifest.sealedAt === null
        ? "unsealed"
        : "broken";
    }
    if (manifest.status === "SEALED") {
      return /^[0-9a-f]{64}$/.test(manifest.sha256 ?? "") &&
        manifest.count === manifest.gate.total &&
        typeof manifest.sealedAt === "string"
        ? "sealed"
        : "broken";
    }
    return "broken";
  })();
  record(
    "lock: the committed manifest is either wholly unsealed or wholly sealed",
    sealState !== "broken",
    `status=${manifest.status} sha256=${manifest.sha256} count=${manifest.count} sealedAt=${manifest.sealedAt}`,
  );
  record(
    "lock: it plans a distribution that adds up to the gate's total",
    Object.values(manifest.planned as Record<string, number>).reduce((a, b) => a + b, 0) === manifest.gate.total,
    `planned sums to ${Object.values(manifest.planned as Record<string, number>).reduce((a, b) => a + b, 0)}, gate expects ${manifest.gate.total}`,
  );
}

// ── 1. NOT RUN is not a pass ───────────────────────────────────────────────
{
  const s = sandbox("unsealed");
  writeSet(s.set, wellFormed());
  const r = run(["status"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "status: an unsealed set is NOT RUN, never a pass",
    r.status === 5 && /NOT RUN/.test(r.out),
    `exit ${r.status}: ${r.out.split("\n")[0]}`,
  );
}
{
  const s = sandbox("missing");
  const r = run(["status"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "status: a missing set is NOT RUN with exit 5",
    r.status === 5 && /not found/.test(r.out),
    `exit ${r.status}: ${r.out.split("\n")[0]}`,
  );
}
{
  // The set as it really is today: forty slots, none written. The honest verdict
  // is that there is nothing to measure — not that accuracy is zero.
  const s = sandbox("empty-slots");
  const set = wellFormed();
  for (const c of set.cases) { c.text = ""; c.expect = null as any; }
  writeSet(s.set, set);
  const r = run(["seal"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "seal: forty unwritten slots are refused, not sealed as a blank",
    r.status === 4 && /still empty/.test(r.out),
    `exit ${r.status}: ${r.out.split("\n")[0]}`,
  );
}

// ── 2. seal and check judge a set the same way ─────────────────────────────
// The bug: `seal` wrote a lock over any set whose slots were merely non-empty.
// A 40-case set that was all one category sealed, and the very next `check`
// called it INVALID. The lock could be written over a broken set.
{
  const s = sandbox("wrong-distribution");
  writeSet(s.set, wellFormed({ software: 40 }, 40));
  const r = run(["seal"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  const manifest = JSON.parse(readFileSync(s.manifest, "utf8"));
  record(
    "seal: a set with the wrong distribution is refused",
    r.status === 4 && /does not match the lock/.test(r.out),
    `exit ${r.status}: ${r.out.split("\n")[0]}`,
  );
  record(
    "seal: a refusal leaves the lock unsealed",
    manifest.status === "NOT SEALED" && manifest.sha256 === null,
    `status=${manifest.status} sha256=${manifest.sha256}`,
  );
}
{
  // A count mismatch is the quiet version of the same bug: ten cases where the
  // gate expects forty would "pass" at 8/10 correct.
  const s = sandbox("short");
  writeSet(s.set, wellFormed({ software: 5, learning: 5 }, 10));
  const r = run(["seal"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "seal: a set shorter than the gate's total is refused",
    r.status === 4 && /count is 10/.test(r.out),
    `exit ${r.status}: ${r.out.split("\n")[0]}`,
  );
}
{
  // An `expect` the classifier can never return is a slot that cannot be right.
  const s = sandbox("bad-expect");
  const set = wellFormed();
  set.cases[0].expect = "gardening";
  writeSet(s.set, set);
  const r = run(["seal"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "seal: an expect outside the classifier's categories is refused",
    r.status === 4 && /gardening/.test(r.out),
    `exit ${r.status}: ${r.out.split("\n")[0]}`,
  );
}
{
  // The happy path must still work: a refusal that refuses everything is not a
  // gate either. This set seals, then scores.
  const s = sandbox("happy");
  writeSet(s.set, wellFormed());
  const sealed = run(["seal"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "seal: a well-formed set seals and records a hash",
    sealed.status === 0 && /SEALED/.test(sealed.out),
    `exit ${sealed.status}: ${sealed.out.split("\n")[0]}`,
  );
  record(
    "seal: the report names the manifest it actually wrote",
    sealed.out.includes(s.manifest),
    `the output did not name ${s.manifest}`,
  );

  const manifest = JSON.parse(readFileSync(s.manifest, "utf8"));
  record(
    "seal: the manifest carries the hash, the count and the histogram",
    manifest.status === "SEALED" &&
      /^[0-9a-f]{64}$/.test(manifest.sha256 ?? "") &&
      manifest.count === 40 &&
      Object.keys(manifest.histogram).length === 9,
    `status=${manifest.status} count=${manifest.count} hist=${Object.keys(manifest.histogram ?? {}).length}`,
  );

  const checked = run(["check"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "check: the set it just sealed is scored, not called INVALID",
    checked.status === 0 || checked.status === 1,
    `exit ${checked.status} (0=PASS 1=FAIL, both mean it scored): ${checked.out.split("\n")[0]}`,
  );
  record(
    "check: the score is printed against the hash it was scored on",
    /sha256 [0-9a-f]{16}/.test(checked.out),
    checked.out.trim().split("\n").slice(-1)[0] ?? "",
  );

  // ── 3. a changed byte breaks the lock ────────────────────────────────────
  const bytes = readFileSync(s.set, "utf8");
  writeFileSync(s.set, bytes.replace("جملهٔ آزمایشی شمارهٔ 1", "جملهٔ دیگر"));
  const after = run(["status"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "status: one changed character turns the lock into NOT RUN",
    after.status === 5 && /bytes changed/.test(after.out),
    `exit ${after.status}: ${after.out.split("\n")[1] ?? after.out.split("\n")[0]}`,
  );

  const scored = run(["check"], { HARNESS_SEALED_SET: s.set, HARNESS_SEALED_MANIFEST: s.manifest });
  record(
    "check: a changed set is never re-scored, it is NOT RUN",
    scored.status === 5 && /NOT RUN/.test(scored.out),
    `exit ${scored.status}: ${scored.out.split("\n")[0]}`,
  );
}

// ── 4. the holdout cannot live inside the tree ─────────────────────────────
{
  // A set an agent can open is a set an agent will tune against. This is checked,
  // not promised: the path is resolved and compared to the repository root.
  const inside = path.join(REPO, "benchmarks/sealed/inside-the-tree.json");
  writeSet(inside, wellFormed());
  const r = run(["seal"], { HARNESS_SEALED_SET: inside, HARNESS_SEALED_MANIFEST: path.join(work, "inside.manifest.json") });
  rmSync(inside, { force: true });
  record(
    "seal: a set that resolves inside the repository is refused",
    r.status === 4 && /inside the repository/.test(r.out),
    `exit ${r.status}: ${r.out.split("\n")[0]}`,
  );
}

// ── 5. the draft converter is closed against fields it does not know ───────
// A converter that silently drops the line it does not recognise lets an author
// write `unknown_kind:` and believe it is in the set. The first version of the
// converter dropped `unknown_kind` and `accept` exactly that way.
{
  const good = [
    "# draft",
    "",
    "## software — نرم‌افزار (1)",
    "",
    "### sw01",
    "یک برنامه برای داروخانه بساز",
    "یادداشت: ساخت نرم‌افزار.",
    "",
  ].join("\n");
  const bad = [
    "# draft",
    "",
    "## software — نرم‌افزار (1)",
    "",
    "### sw01",
    "یک برنامه برای داروخانه بساز",
    "فیلد ساختگی: مقدار",
    "",
  ].join("\n");

  const runDraft = (text: string) => {
    const f = path.join(work, `draft-${Math.random().toString(36).slice(2)}.md`);
    writeFileSync(f, text);
    const r = spawnSync(process.execPath, [path.join(REPO, "scripts/sealed-draft.ts"), "--md", f, "--check"], {
      cwd: REPO, encoding: "utf8",
    });
    rmSync(f, { force: true });
    return { status: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
  };

  // The fixture has one slot where the gate wants forty, so the count complaint
  // is expected too. What is being checked is that the unknown field is NAMED:
  // a converter that drops it exits 0 with no mention of it anywhere.
  const refused = runDraft(bad);
  record(
    "draft: an unknown field is refused, not dropped",
    refused.status !== 0 && /فیلد ساختگی/.test(refused.out),
    `exit ${refused.status}: ${refused.out.trim().split("\n")[0]}`,
  );

  // A `##` heading that is not a category is prose, not a broken category.
  const prose = runDraft(good.replace("# draft", "# draft\n\n## قرارداد برچسب‌گذاری\n\n- هر نمونه یک expect دارد.\n"));
  record(
    "draft: a prose heading is not mistaken for a category",
    !/سرفصل دسته شناخته نشد/.test(prose.out),
    prose.out.trim().split("\n")[0] ?? "",
  );

  // `unknown_kind` written inside the note must survive into the set.
  const inline = runDraft([
    "# draft",
    "",
    "## UNKNOWN — نامشخص (1)",
    "",
    "### un01",
    "از کجا شروع کنم؟",
    "یادداشت: `unknown_kind: underspecified` — موضوع معلوم نیست.",
    "",
  ].join("\n"));
  record(
    "draft: unknown_kind written inside the note is carried",
    !/نوع نامشخص ندارد/.test(inline.out),
    inline.out.trim().split("\n")[0] ?? "",
  );
}

// ── 6. the probe left the committed lock alone ─────────────────────────────
record(
  "lock: the committed manifest is byte-identical after the probe",
  readFileSync(REAL_MANIFEST, "utf8") === manifestBefore,
  "the probe re-sealed the real lock; it never should",
);

// ── report ────────────────────────────────────────────────────────────────
const failed = cases.filter((c) => !c.ok);
for (const c of cases) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.ok || !c.detail ? "" : `  → ${c.detail}`}`);
console.log("");
if (failed.length) {
  console.log(`FAIL  ${failed.length}/${cases.length} failed`);
  process.exit(1);
}
console.log(`ALL PASS  ${cases.length}/${cases.length}`);
