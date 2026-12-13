#!/usr/bin/env bun
/**
 * eval-intake — score the classifier against the hand-built dataset.
 *
 * Accuracy alone hides the interesting failure: two categories trading places.
 * So this prints the confusion pairs and every miss, which is what makes a fix
 * targeted instead of a guess.
 *
 * A rate is reported with its fraction (18/24), never a bare percentage: a
 * percentage on 24 cases reads like precision it does not have.
 *
 * Usage: bun scripts/eval-intake.ts [--json]
 */

import { classify } from "./lib/classify-core.ts";

const here = import.meta.dir;
const asJson = process.argv.includes("--json");
const dataArg = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "intake-24.json";
const ds = await Bun.file(`${here}/../benchmarks/scenarios/${dataArg}`).json();
const lex = await Bun.file(`${here}/../core/lexicon.json`).json();

type Row = { text: string; expect: string; got: string | null; confidence: string; rule: string; ok: boolean };
const rows: Row[] = [];
let forks = 0;
for (const c of ds.cases as Array<{ text: string; expect: string; accept?: string[] }>) {
  const r = classify(c.text, lex);
  const accepted = c.accept ?? [c.expect];
  const ok = r.category !== null && accepted.includes(r.category);
  if (c.accept) forks++;
  rows.push({ text: c.text, expect: c.expect, got: r.category, confidence: r.confidence, rule: r.rule, ok });
}

const ok = rows.filter((r) => r.ok).length;
const byCategory: Record<string, { n: number; ok: number }> = {};
for (const r of rows) {
  if (!byCategory[r.expect]) byCategory[r.expect] = { n: 0, ok: 0 };
  byCategory[r.expect].n++;
  if (r.ok) byCategory[r.expect].ok++;
}
const confusion: Record<string, number> = {};
for (const r of rows.filter((x) => !x.ok)) {
  const key = `${r.expect} -> ${r.got ?? "null"}`;
  confusion[key] = (confusion[key] ?? 0) + 1;
}
const confidentWrong = rows.filter((r) => !r.ok && r.confidence === "high").length;

if (asJson) {
  console.log(JSON.stringify({ ok, total: rows.length, byCategory, confusion, confidentWrong, rows }, null, 2));
} else {
  console.log(`داده: ${dataArg}  ·  دقت: ${ok}/${rows.length}`);
  console.log("");
  console.log("به تفکیک دسته:");
  for (const [cat, v] of Object.entries(byCategory).sort()) {
    console.log(`  ${cat.padEnd(10)} ${v.ok}/${v.n}`);
  }
  if (Object.keys(confusion).length) {
    console.log("");
    console.log("اشتباه‌ها:");
    for (const [k, n] of Object.entries(confusion)) console.log(`  ${k}  x${n}`);
  }
  const misses = rows.filter((r) => !r.ok);
  if (misses.length) {
    console.log("");
    console.log("موارد خطا:");
    for (const m of misses) console.log(`  [${m.confidence}/${m.rule}] ${m.text}  ->  ${m.got ?? "null"} (انتظار: ${m.expect})`);
  }
  console.log("");
  if (forks) console.log(`موارد دووجهی (هر دو جواب پذیرفته): ${forks}`);
  console.log(`اطمینان بالا و اشتباه: ${confidentWrong} — این‌ها گران‌ترین خطاها هستند.`);
}
