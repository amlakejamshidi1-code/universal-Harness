#!/usr/bin/env bun
/**
 * discovery — the adaptive interview, one question at a time.
 *
 * The interview is a loop over the project record, not a session transcript:
 * the record says which facts are known, so a new session resumes the same
 * interview at the same place.
 *
 * Commands (all idempotent against the record):
 *   bun scripts/discovery.ts next <project-id>
 *   bun scripts/discovery.ts answer <project-id> <question-id> "<value>"
 *   bun scripts/discovery.ts assume <project-id> <question-id> "<value>"
 *   bun scripts/discovery.ts status <project-id>
 *   bun scripts/discovery.ts --json ...
 */

import { loadState, saveStateOrExit, projectDir, isSafeId } from "./lib/state-core.ts";
import { decide, applyAnswer, recordRemainingAssumptions, rank, type Bank } from "./lib/discovery-core.ts";

const here = import.meta.dir;
const argv = process.argv.filter((a) => a !== "--");
const asJson = argv.includes("--json");
const args = argv.slice(2).filter((a) => !a.startsWith("--"));
const [cmd, id, qid, value] = args;

if (!cmd || !id) {
  console.error("usage: bun scripts/discovery.ts <next|answer|assume|status> <project-id> [question-id] [value]");
  process.exit(2);
}

const bank: Bank = await Bun.file(`${here}/../core/questions.json`).json();
const state = await loadState(id);
if (!state) {
  console.error(`پروژه پیدا نشد: ${isSafeId(id) ? projectDir(id) + "/state.json" : "شناسهٔ نامعتبر " + JSON.stringify(id)}`);
  process.exit(3);
}

function out(obj: unknown, human: string) {
  console.log(asJson ? JSON.stringify(obj, null, 2) : human);
}

if (cmd === "next") {
  const d = decide(bank, state);
  if (d.kind === "stop") {
    recordRemainingAssumptions(bank, state);
    state.discovery.stoppedReason = d.reason;
    await saveStateOrExit(state);
    out({ decision: d, state: state.discovery }, `پرسشی باقی نماند — دلیل: ${d.reason}\n${d.doneBecause.map((x) => "· " + x).join("\n") || ""}`);
  } else {
    const q = d.candidate.q;
    const opts = q.options ? `\nگزینه‌ها: ${q.options.join(" | ")}` : "";
    out({ decision: d }, `${q.question}\n\nچرا: ${q.why}\n[شناسه: ${q.id} · ${q.essential ? "ضروری" : "اختیاری"} · امتیاز ${d.candidate.score.toFixed(1)} · باقی‌مانده ${d.remaining}]${opts}`);
  }
} else if (cmd === "answer" || cmd === "assume") {
  const q = bank.questions.find((x) => x.id === qid);
  if (!q) { console.error(`سؤال ناشناخته: ${qid}`); process.exit(4); }
  if (!value?.trim()) { console.error("جواب خالی است."); process.exit(5); }
  applyAnswer(state, q, value.trim(), cmd === "assume" ? "assumed" : "user");
  await saveStateOrExit(state);
  const d = decide(bank, state);
  out(
    { saved: { [qid!]: value }, decision: d },
    `ثبت شد: ${qid} = ${value}\nنوبت بعد: ${d.kind === "ask" ? d.candidate.q.question : "پایان پرسش — " + d.reason}`,
  );
} else if (cmd === "status") {
  const d = decide(bank, state);
  const ranked = rank(bank, state).slice(0, 5);
  const human = [
    `پروژه: ${state.name}  (${state.id})`,
    `دسته: ${state.category ?? "؟"} · سطح: ${state.level}`,
    `پرسیده‌شده: ${state.discovery.asked.length} · فرض‌ها: ${state.assumptions.length}`,
    `تصمیم: ${d.kind === "ask" ? "پرسیدن — " + d.candidate.q.id : "توقف — " + d.reason}`,
    "",
    "پرسش‌های بعدی به ترتیب:",
    ...ranked.map((c, i) => `${i + 1}. ${c.q.id}  ${c.score.toFixed(1)}  ${c.q.question}`),
  ].join("\n");
  out({ decision: d, next5: ranked.map((r) => ({ id: r.q.id, score: r.score })), state: state.discovery }, human);
} else {
  console.error(`دستور ناشناخته: ${cmd}`);
  process.exit(6);
}
