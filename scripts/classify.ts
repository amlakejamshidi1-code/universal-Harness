#!/usr/bin/env bun
/**
 * classify — category and work level for one natural sentence.
 *
 * Deterministic by construction: the same sentence always yields the same
 * answer, the words that decided it are named, and a low-confidence verdict
 * asks for one clarification instead of guessing. The agent is free to
 * disagree; what it may not do is disagree silently.
 *
 * Usage:
 *   bun scripts/classify.ts "میخواهم یک CRM برای مشاور املاک بسازم"
 *   bun scripts/classify.ts --json "I want to learn Rust."
 *   echo "..." | bun scripts/classify.ts
 */

import { classify } from "./lib/classify-core.ts";

const here = import.meta.dir;
const asJson = process.argv.includes("--json");
const argv = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const input = argv.join(" ").trim() || (await new Response(Bun.stdin.stream()).text()).trim();

if (!input) {
  console.error('usage: bun scripts/classify.ts "the goal, in the user\'s own words"');
  process.exit(2);
}

const lex = JSON.parse(await Bun.file(`${here}/../core/lexicon.json`).text());
const r = classify(input, lex);

if (asJson) {
  console.log(JSON.stringify({ input, ...r }, null, 2));
} else {
  const cat = r.category ?? "(روشن نیست)";
  const confFa = { high: "بالا", medium: "متوسط", low: "کم" }[r.confidence];
  console.log(`دسته: ${cat}${r.subCategories.length ? ` (فرعی: ${r.subCategories.join(", ")})` : ""}`);
  console.log(`سطح: ${r.level}`);
  console.log(`اطمینان: ${confFa} — فاصله از رقیب: ${r.margin} — قاعده: ${r.rule}`);
  if (r.matched.intent.length) console.log(`فعل تصمیم‌ساز: ${r.matched.intent.join("، ")}`);
  const domWords = Object.entries(r.matched.domain);
  if (domWords.length) console.log(`موضوع: ${domWords.map(([c, t]) => `${c}(${t.join("، ")})`).join(" | ")}`);
  if (r.clarify) console.log("! یک سؤال روشن‌سازی لازم است — تصمیم را حدس نزن.");
}
