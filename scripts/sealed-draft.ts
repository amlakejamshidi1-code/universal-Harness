#!/usr/bin/env bun
/**
 * sealed-draft — turn the hand-editable Markdown draft into the sealed set.
 *
 * The set has to be written in the principal's own words. A JSON file with 40
 * nested objects is not something a person edits comfortably, so the editable
 * form is Markdown and this script is the one path from it back to JSON. Hand
 * copying 40 sentences between formats is the step where a slot silently keeps
 * the assistant's phrasing and the measurement stops being about the principal.
 *
 * The Markdown is a view, not a second source of truth: this file owns nothing
 * and writes both outputs from the Markdown every run. Edit the Markdown only.
 *
 * Usage:
 *   bun scripts/sealed-draft.ts                 # draft.md → draft.json
 *   bun scripts/sealed-draft.ts --md <file>     # another Markdown file
 *   bun scripts/sealed-draft.ts --to-set        # also write the real set file
 *   bun scripts/sealed-draft.ts --check         # report, write nothing
 */

import path from "node:path";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { UNKNOWN_KINDS, sealProblems, validExpectsFrom, type Slot } from "./lib/sealed-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "..");

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes("--" + name);
const value = (name: string): string | undefined => {
  const i = argv.indexOf("--" + name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const SECRETS = path.join(homedir(), ".secrets/harness");
const MD = value("md") ?? path.join(SECRETS, "sealed-40.draft.md");
const JSON_OUT = path.join(SECRETS, "sealed-40.draft.json");
const SET_OUT = path.join(SECRETS, "sealed-40.json");

if (!existsSync(MD)) {
  console.error(`پیش‌نویس پیدا نشد: ${MD}`);
  process.exit(5);
}

/**
 * The Markdown grammar, in full:
 *
 *   ## <slot> — <anything>     opens a category
 *   ### <id>                   opens a slot
 *   <the next non-empty line>  is the sentence
 *   یادداشت: <anything>        is a note, kept for the author, dropped from use
 *
 * Anything before the first `##` is the file's own prose and is ignored, so the
 * header can be rewritten without breaking the parse.
 */
function parse(md: string): { slots: Slot[]; problems: string[] } {
  const lines = md.split("\n");
  const slots: Slot[] = [];
  const problems: string[] = [];

  let slot: string | null = null;
  let id: string | null = null;
  let expectingText = false;

  // The fields a slot block understands. Closed on purpose: a converter that
  // silently drops the line it does not recognise lets an author write
  // `unknown_kind:` and believe it is in the set when it is not. The first
  // version of this file dropped `unknown_kind` and `accept` exactly that way.
  const FIELD: Record<string, string> = {
    "یادداشت": "note",
    "دستهٔ جایگزین": "accept",
    "نوع نامشخص": "unknown_kind",
  };

  let current: Slot | null = null;

  for (const raw of lines) {
    const line = raw.trim();

    const cat = line.match(/^##\s+([A-Za-z_]+)\s*(?:—|–|-)/);
    if (cat) {
      slot = cat[1];
      id = null;
      current = null;
      expectingText = false;
      continue;
    }
    if (/^##\s/.test(line) && !cat) {
      // A `##` heading with no category key is the file's own prose — a note to
      // the reader, a section about the labelling contract. It is not a category
      // and not an error. This used to be reported as a broken heading, which
      // turned a perfectly good document into two complaints.
      id = null;
      current = null;
      expectingText = false;
      continue;
    }

    const item = line.match(/^###\s+(\S+)\s*$/);
    if (item) {
      if (!slot) {
        problems.push(`جایگاه ${item[1]} پیش از هر دسته‌ای آمد`);
        continue;
      }
      id = item[1];
      current = { id, slot: slot!, text: "", expect: slot, note: "" };
      slots.push(current);
      expectingText = true;
      continue;
    }

    if (!current) continue;

    if (expectingText) {
      if (line === "") continue;
      const fieldName = line.match(/^([^:]{1,24}):/)?.[1];
      if (fieldName && fieldName in FIELD) {
        problems.push(`${id}: جمله ندارد، فقط «${fieldName}» دارد`);
        expectingText = false;
        continue;
      }
      current.text = line;
      expectingText = false;
      continue;
    }

    if (line === "") continue;

    // A horizontal rule separates categories. It is punctuation, not content.
    if (/^[-=_]{3,}$/.test(line)) continue;

    // Every non-empty line after the sentence must be a known field. An unknown
    // one is reported, never ignored: it is the difference between "the author
    // wrote nothing" and "the author wrote something that went missing".
    const m = line.match(/^([^:]{1,24}):\s*(.*)$/);
    if (!m) {
      problems.push(`${id}: خط ناشناخته زیر جمله — «${line.slice(0, 40)}»`);
      continue;
    }
    const [_, name, value] = m;
    const field = FIELD[name];
    if (!field) {
      const known = Object.keys(FIELD).join(" | ");
      problems.push(`${id}: فیلد ناشناخته «${name}» — شناخته‌شده‌ها: ${known}`);
      continue;
    }

    if (field === "note") {
      // The kind is often written at the head of the note, the way the review
      // draft does it: `یادداشت: unknown_kind: out_of_scope — ...`. Read it from
      // there rather than make the author retype it on its own line. The prefix
      // is stripped so the note stays a note.
      const inline = value.match(/^`?unknown_kind:\s*([A-Za-z_]+)`?\s*(?:—|–|-)?\s*/);
      if (inline) {
        const kind = inline[1];
        if (!(UNKNOWN_KINDS as readonly string[]).includes(kind)) {
          problems.push(`${id}: نوع نامشخص «${kind}» نیست — ${UNKNOWN_KINDS.join(" | ")}`);
        } else {
          current.unknown_kind = kind as Slot["unknown_kind"];
        }
        current.note = value.slice(inline[0].length).trim();
      } else {
        current.note = value.trim();
      }
    } else if (field === "accept") {
      const alts = value.split(/[,،]/).map((v) => v.trim()).filter(Boolean);
      current.accept = alts;
    } else if (field === "unknown_kind") {
      const kind = value.trim();
      if (!(UNKNOWN_KINDS as readonly string[]).includes(kind)) {
        problems.push(`${id}: نوع نامشخص «${kind}» نیست — ${UNKNOWN_KINDS.join(" | ")}`);
      } else {
        current.unknown_kind = kind as Slot["unknown_kind"];
      }
    }
  }

  return { slots, problems };
}

const md = readFileSync(MD, "utf8");
const { slots, problems } = parse(md);

// The plan and the gate come from the committed manifest, not from the
// Markdown: a count the author can edit is a count the author can shrink.
const manifest = JSON.parse(readFileSync(path.join(REPO, "benchmarks/sealed/manifest.json"), "utf8"));
const planned = manifest.planned as Record<string, number>;
const lex = JSON.parse(readFileSync(path.join(REPO, "core/lexicon.json"), "utf8"));

const bySlot: Record<string, number> = {};
for (const s of slots) bySlot[s.slot] = (bySlot[s.slot] ?? 0) + 1;

const report: string[] = [...problems];

if (slots.length !== manifest.gate.total) {
  report.push(`تعداد جمله‌ها ${slots.length} است، دروازه ${manifest.gate.total} می‌خواهد`);
}
for (const [k, v] of Object.entries(planned)) {
  const found = bySlot[k] ?? 0;
  if (found !== v) report.push(`${k}: برنامه ${v}، پیدا شد ${found}`);
}
for (const k of Object.keys(bySlot)) {
  if (!(k in planned)) report.push(`${k}: در برنامه نیست`);
}

const seen = new Set<string>();
for (const s of slots) {
  if (seen.has(s.id)) report.push(`${s.id}: شناسهٔ تکراری`);
  seen.add(s.id);
  // A sentence typed in Latin script is almost certainly a leftover placeholder.
  if (/^[\x00-\x7F\s]+$/.test(s.text)) report.push(`${s.id}: جملهٔ انگلیسی — احتمالاً جای‌نگهدار مانده`);
}

// The project's Persian standard: Arabic yeh and kaf are never written.
for (const s of slots) {
  for (const ch of ["\u064A", "\u0643", "\u0629", "\u0623", "\u0625", "\u0624", "\u06C0"]) {
    if (s.text.includes(ch)) report.push(`${s.id}: حرف عربی U+${ch.codePointAt(0)!.toString(16).toUpperCase()} در جمله`);
  }
}

// The structural rules the writer and the scorer already share, run here too so
// the draft cannot pass the converter and then be refused by `seal`. An author
// should meet every complaint before the file leaves their hands.
{
  const dryManifest = {
    ...manifest,
    gate: { minAccuracy: manifest.gate.minAccuracy, total: manifest.gate.total, minCorrect: manifest.gate.minCorrect },
  };
  const validExpects = validExpectsFrom(lex);
  for (const p of sealProblems({ version: 1, created: "", cases: slots }, dryManifest, validExpects)) report.push(p);
}

// A field that does not belong to its slot is a fact about the author's intent
// that the set cannot express. Say it here rather than let it sink silently.
for (const s of slots) {
  if (s.unknown_kind && s.expect !== "UNKNOWN") {
    report.push(`${s.id}: «نوع نامشخص» دارد ولی دسته‌اش ${s.expect} است`);
  }
  if (s.expect === "UNKNOWN" && !s.unknown_kind) {
    report.push(`${s.id}: UNKNOWN است ولی «نوع نامشخص» ندارد — out_of_scope یا underspecified؟`);
  }
}

if (flag("check")) {
  for (const r of report) console.log("  " + r);
  console.log(report.length ? `\n${report.length} ایراد` : "\nسالم است");
  process.exit(report.length ? 1 : 0);
}

const out = {
  $comment:
    "Built from sealed-40.draft.md by scripts/sealed-draft.ts. Do not edit this file: edit the Markdown and run the script again.",
  version: 1,
  created: new Date().toISOString().slice(0, 10),
  gate: { minAccuracy: manifest.gate.minAccuracy, total: manifest.gate.total },
  categories: Object.entries(planned).map(([category, n]) => ({ category, planned: n })),
  cases: slots,
};

writeFileSync(JSON_OUT, JSON.stringify(out, null, 2) + "\n", { mode: 0o600 });
console.log(`نوشته شد: ${JSON_OUT}  (${slots.length} جمله)`);

if (flag("to-set")) {
  if (report.length) {
    console.error("\nبه مجموعهٔ واقعی نوشته نشد — اول ایرادها را برطرف کن:");
    for (const r of report) console.error("  " + r);
    process.exit(4);
  }
  writeFileSync(SET_OUT, JSON.stringify(out, null, 2) + "\n", { mode: 0o600 });
  console.log(`نوشته شد: ${SET_OUT}`);
}

if (report.length) {
  console.log("");
  for (const r of report) console.log("  " + r);
  console.log(`\n${report.length} ایراد — فایل JSON نوشته شد ولی هنوز برای قفل کردن آماده نیست.`);
} else {
  console.log("همه‌چیز درست است: ۴۰ جمله، توزیع درست.");
  console.log("قدم بعد: bun scripts/sealed.ts seal");
}
