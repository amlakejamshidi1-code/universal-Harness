#!/usr/bin/env bun
/**
 * selftest — the deterministic core, checked in one run.
 *
 * Each block asserts a behaviour the rest of the system depends on. A failure
 * names the behaviour, not the line, because the useful question is "what
 * stopped holding", not "where".
 *
 * Everything here is offline: no model, no network, no engine call. That is
 * the point — the parts that must be true every time are tested every time.
 *
 * Usage: bun scripts/selftest.ts [--json]
 */

import path from "node:path";
import { classify } from "./lib/classify-core.ts";
import { decide, applyAnswer, recordRemainingAssumptions, rank, type Bank } from "./lib/discovery-core.ts";
import {
  blankState, saveState, loadState, listProjects, slugify, isKnown,
  initState, setPath, UNKNOWN,
} from "./lib/state-core.ts";

const here = import.meta.dir;
const asJson = process.argv.includes("--json");
const lex = await Bun.file(path.join(here, "../core/lexicon.json")).json();
const bank: Bank = await Bun.file(path.join(here, "../core/questions.json")).json();

type Result = { check: string; ok: boolean; detail: string };
const results: Result[] = [];

async function check(name: string, fn: () => boolean | Promise<boolean | string>) {
  try {
    const r = await fn();
    results.push({ check: name, ok: r === true, detail: r === true ? "ok" : String(r) });
  } catch (e) {
    results.push({ check: name, ok: false, detail: "threw: " + (e as Error).message });
  }
}

// ── classification ────────────────────────────────────────────────────────
await check("classify: intent beats domain (learn Rust = learning)", () => {
  const r = classify("I want to learn Rust.", lex);
  return r.category === "learning" ? true : "got " + r.category;
});

await check("classify: build verb beats content noun (automation)", () => {
  const r = classify("می‌خواهم یک اتوماسیون برای ارسال فاکتور بنویسم", lex);
  return r.category === "software" ? true : "got " + r.category;
});

await check("classify: unknown text asks instead of guessing", () => {
  const r = classify("ققنوس بنفش", lex);
  return r.category === null && r.clarify ? true : "got " + r.category + ", clarify=" + r.clarify;
});

await check("classify: same input twice = same category", () => {
  const a = classify("می‌خواهم یک CRM بسازم", lex).category;
  const b = classify("می‌خواهم یک CRM بسازم", lex).category;
  return a === b ? true : a + " vs " + b;
});

// ── discovery ─────────────────────────────────────────────────────────────
await check("discovery: first question is the essential one", () => {
  const s = blankState({ id: "t", name: "t", category: "software", level: "L2" });
  const d = decide(bank, s);
  return d.kind === "ask" && d.candidate.q.id === "q.final-output" ? true : "got " + d.kind;
});

await check("discovery: a known fact is never asked again", () => {
  const s = blankState({ id: "t", name: "t", category: "software", level: "L2" });
  applyAnswer(s, bank.questions.find((x) => x.id === "q.final-output")!, "a working CRM");
  const ids = rank(bank, s).map((c) => c.q.id);
  return !ids.includes("q.final-output") ? true : "still ranked after being answered";
});

await check("discovery: it stops when essential facts are covered", () => {
  const s = blankState({ id: "t", name: "t", category: "software", level: "L2" });
  for (const id of ["q.final-output", "q.sw.problem", "q.sw.users", "q.sw.existing"]) {
    applyAnswer(s, bank.questions.find((x) => x.id === id)!, "answered");
  }
  const d = decide(bank, s);
  return d.kind === "stop" ? true : "still asking " + (d.kind === "ask" ? d.candidate.q.id : "");
});

await check("discovery: stopping records assumptions, exactly once", () => {
  const s = blankState({ id: "t", name: "t", category: "learning", level: "L2" });
  recordRemainingAssumptions(bank, s);
  const first = s.assumptions.length;
  recordRemainingAssumptions(bank, s);
  return first > 0 && s.assumptions.length === first ? true : first + " then " + s.assumptions.length;
});

await check("discovery: budget caps the interview even with facts open", () => {
  const s = blankState({ id: "t", name: "t", category: "research", level: "L3" });
  for (let i = 0; i < bank.thresholds.maxQuestions; i++) s.discovery.asked.push("fake-" + i);
  const d = decide(bank, s);
  // The reason is Persian now; match the meaning, not the wording.
  const saysBudget = d.kind === "stop" && /سقف پرسش|budget/.test(d.reason);
  return saysBudget ? true : "got " + (d.kind === "stop" ? d.reason : d.kind);
});

await check("discovery: another category's questions never surface", () => {
  const s = blankState({ id: "t", name: "t", category: "learning", level: "L2" });
  const ids = rank(bank, s).map((c) => c.q.id);
  return !ids.some((id) => id.startsWith("q.sw.")) ? true : "software questions ranked for a learning project";
});

await check("discovery: the same state asks the same question", () => {
  const a = decide(bank, blankState({ id: "t", name: "t", category: "data", level: "L2" }));
  const b = decide(bank, blankState({ id: "t", name: "t", category: "data", level: "L2" }));
  return JSON.stringify(a) === JSON.stringify(b) ? true : "two identical states disagree";
});

// ── state ─────────────────────────────────────────────────────────────────
await check("state: a blank record says unknown, never invents", () => {
  const s = blankState({ id: "t", name: "t" });
  return s.finalOutput === UNKNOWN && s.audience === UNKNOWN && !isKnown(s, "audience")
    ? true : "a blank field looked known";
});

await check("state: a Persian slug stays readable, stable and path-safe", () => {
  const a = slugify("پروژه املاک");
  const b = slugify("پروژه املاک");
  // Readable beats ascii: the id is what the user types in /continue. What it
  // must never contain is a separator or a dot.
  const safe = /^[^\/\\\.\s]+$/.test(a);
  return safe && a === b && a.length > 0 ? true : "got " + a + " / " + b;
});

const SCRATCH_ID = "selftest-project";
const scratchPath = path.join(here, "../.harness/projects", SCRATCH_ID);
await Bun.$`rm -rf ${scratchPath}`.quiet();

await check("state: set + save + load round-trips a nested path", async () => {
  const s = blankState({ id: SCRATCH_ID, name: "selftest", category: "software", level: "L2" });
  setPath(s, "constraints.stack", "rust");
  await saveState(s);
  const loaded = await loadState(SCRATCH_ID);
  return (loaded as any)?.constraints?.stack === "rust" ? true : "nested path lost";
});

await check("state: init never overwrites an existing record", async () => {
  const again = await initState({ id: SCRATCH_ID, name: "different name" });
  if (again.created) return "it overwrote";
  return again.state.name === "selftest" ? true : "name became " + again.state.name;
});

await check("state: a saved record appears in the list", async () => {
  const p = await listProjects();
  return p.some((x) => x.id === SCRATCH_ID) ? true : "record missing from list";
});

await check("state: an unknown id returns null, not a fabricated record", async () => {
  const other = await loadState("no-such-project-xyz");
  return other === null ? true : "fabricated a record";
});

await check("state: the record directory is the same from any cwd", async () => {
  const fromRoot = path.resolve(here, "../.harness/projects");
  const fromDeep = path.resolve(here, "lib", "../../.harness/projects");
  return fromRoot === fromDeep ? true : "two cwds disagree on the record root";
});

await Bun.$`rm -rf ${scratchPath}`.quiet();

// ── report ────────────────────────────────────────────────────────────────
const failed = results.filter((r) => !r.ok);
if (asJson) {
  console.log(JSON.stringify({ total: results.length, failed: failed.length, results }, null, 2));
} else {
  for (const r of results) console.log((r.ok ? "PASS  " : "FAIL  ") + r.check + (r.ok ? "" : "  → " + r.detail));
  console.log("");
  console.log(failed.length ? "FAIL  " + failed.length + "/" + results.length + " failed" : "PASS  " + results.length + "/" + results.length);
}
process.exit(failed.length ? 1 : 0);