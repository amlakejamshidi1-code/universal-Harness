#!/usr/bin/env bun
/**
 * sealed — the gate that scores the classifier against a set nobody tuned on.
 *
 * WHY the set lives outside the repository: the training set stopped being a
 * measurement the moment it was read while the lexicon was edited. A holdout an
 * agent can open is a holdout an agent will eventually tune against. So the
 * sentences sit in an owner-only file outside the tree, and the repository keeps
 * only a manifest: a hash, a count, a histogram and a date. That is enough to
 * prove which bytes were scored, and not enough to read them.
 *
 * Three verdicts, never two:
 *   PASS     the set matched its lock and scored at or above the gate
 *   FAIL     the set matched its lock and scored below the gate
 *   NOT RUN  there is nothing to score: missing file, changed bytes, unsealed
 *            manifest, or a slot still empty. NOT RUN is never a pass.
 *
 * Usage:
 *   bun scripts/sealed.ts status        # what the lock says, spends nothing
 *   bun scripts/sealed.ts seal          # hash the filled set, write the manifest
 *   bun scripts/sealed.ts check         # run the gate
 *   bun scripts/sealed.ts template      # print the expected slot distribution
 *
 * Override the path with HARNESS_SEALED_SET when the set moves.
 */

import path from "node:path";
import { createHash } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { classify } from "./lib/classify-core.ts";
import {
  sealProblems, histogram, validExpectsFrom, judge, setShape,
  type Slot, type SealedSet, type Manifest,
} from "./lib/sealed-core.ts";

const here = import.meta.dir;
const REPO = path.resolve(here, "..");
const MANIFEST =
  process.env.HARNESS_SEALED_MANIFEST ?? path.join(REPO, "benchmarks/sealed/manifest.json");

const asJson = process.argv.includes("--json");
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const cmd = args[0] ?? "status";

const SET =
  process.env.HARNESS_SEALED_SET ??
  path.join(homedir(), ".secrets/harness/sealed-40.json");


const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/**
 * The seal is only meaningful if the file cannot be reached from inside the
 * tree. This is a check, not a promise: a path given by mistake is caught here
 * rather than quietly scored.
 */
function locationError(file: string): string | null {
  if (!existsSync(file)) return null;
  const real = realpathSync(file);
  const repoReal = realpathSync(REPO);
  if (real === repoReal || real.startsWith(repoReal + path.sep)) {
    return "the sealed set resolves inside the repository (" + path.relative(repoReal, real) + "); an agent could read and tune against it";
  }
  return null;
}

async function load(): Promise<
  | { ok: true; set: SealedSet; manifest: Manifest; bytes: Uint8Array }
  | { ok: false; verdict: "NOT RUN"; reason: string; code: number }
> {
  if (!existsSync(MANIFEST)) {
    return { ok: false, verdict: "NOT RUN", reason: "manifest missing at benchmarks/sealed/manifest.json", code: 5 };
  }
  const manifest = (await Bun.file(MANIFEST).json()) as Manifest;

  if (!existsSync(SET)) {
    return { ok: false, verdict: "NOT RUN", reason: "sealed set not found at " + SET, code: 5 };
  }
  const locErr = locationError(SET);
  if (locErr) return { ok: false, verdict: "NOT RUN", reason: locErr, code: 5 };

  const bytes = new Uint8Array(await Bun.file(SET).arrayBuffer());
  const actual = sha256(bytes);

  if (manifest.status !== "SEALED") {
    return { ok: false, verdict: "NOT RUN", reason: "the set is not sealed yet; run: bun scripts/sealed.ts seal", code: 5 };
  }
  if (!manifest.sha256) {
    return { ok: false, verdict: "NOT RUN", reason: "manifest has no hash; the lock was never written", code: 5 };
  }
  if (manifest.sha256 !== actual) {
    return {
      ok: false, verdict: "NOT RUN",
      reason: "bytes changed since sealing: manifest " + manifest.sha256.slice(0, 16) + "\u2026, file " + actual.slice(0, 16) + "\u2026",
      code: 5,
    };
  }

  let set: SealedSet;
  try {
    set = JSON.parse(new TextDecoder().decode(bytes)) as SealedSet;
  } catch (e) {
    return { ok: false, verdict: "NOT RUN", reason: "the file is not valid JSON: " + (e as Error).message, code: 5 };
  }
  if (!Array.isArray(set.cases) || set.cases.length === 0) {
    return { ok: false, verdict: "NOT RUN", reason: "the file has no cases array", code: 5 };
  }

  const empty = set.cases.filter((c) => !c.text?.trim() || !c.expect);
  if (empty.length > 0) {
    return {
      ok: false, verdict: "NOT RUN",
      reason: empty.length + " of " + set.cases.length + " slots are still empty (" + empty.map((c) => c.id).slice(0, 6).join(", ") + (empty.length > 6 ? "\u2026" : "") + "); nothing was measured",
      code: 5,
    };
  }

  return { ok: true, set, manifest, bytes };
}

if (cmd === "template") {
  const set = existsSync(SET) ? ((await Bun.file(SET).json()) as SealedSet) : null;
  const plan = set?.categories ?? [];
  if (asJson) { console.log(JSON.stringify({ set: SET, plan }, null, 2)); process.exit(0); }
  console.log("sealed set: " + SET);
  console.log(existsSync(SET) ? "  exists" : "  MISSING — create it from the skeleton");
  console.log("");
  for (const c of plan) console.log("  " + c.category.padEnd(12) + String(c.planned).padStart(2) + " slots");
  const total = plan.reduce((n, c) => n + c.planned, 0);
  console.log("  " + "total".padEnd(12) + String(total).padStart(2) + " slots");
  process.exit(0);
}

if (cmd === "seal") {
  if (!existsSync(SET)) { console.error("sealed set not found: " + SET); process.exit(5); }
  const locErr = locationError(SET);
  if (locErr) { console.error("REFUSED — " + locErr); process.exit(4); }

  const bytes = new Uint8Array(await Bun.file(SET).arrayBuffer());
  const set = JSON.parse(new TextDecoder().decode(bytes)) as SealedSet;
  const cases = set.cases ?? [];
  const manifest = (await Bun.file(MANIFEST).json()) as Manifest;

  const empty = cases.filter((c) => !c.text?.trim() || !c.expect);
  if (empty.length > 0) {
    console.error("REFUSED — " + empty.length + " slots are still empty; a seal over unwritten data would lock in a blank.");
    console.error("  empty: " + empty.map((c) => c.id).join(", "));
    process.exit(4);
  }

  // A seal that accepts a set the checker will then call INVALID makes the lock
  // a way to commit a broken set: measured once — a 40-case set whose
  // distribution was all `software` sealed, and `check` rejected it afterwards.
  // The two commands must judge the set by the same standard, so the same
  // comparison runs here before a single byte is written.
  const lex = await Bun.file(path.join(REPO, "core/lexicon.json")).json();
  const validExpects = validExpectsFrom(lex);
  const problems = sealProblems(set, manifest, validExpects);
  if (problems.length > 0) {
    console.error("REFUSED — the set does not match the lock it would replace:");
    for (const p of problems) console.error("  " + p);
    process.exit(4);
  }

  const unknown = cases.filter((c) => c.expect === "UNKNOWN").length;
  const h = histogram(cases);

  manifest.status = "SEALED";
  manifest.sha256 = sha256(bytes);
  manifest.count = cases.length;
  manifest.histogram = h;
  manifest.sealedAt = new Date().toISOString();

  await Bun.write(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  console.log("SEALED");
  console.log("  file:     " + SET);
  console.log("  sha256:   " + manifest.sha256);
  console.log("  count:    " + manifest.count + " (" + unknown + " UNKNOWN)");
  // The real path, not the repo-relative one it usually is. This line used to
  // print the fixed string `benchmarks/sealed/manifest.json` while writing
  // wherever `HARNESS_SEALED_MANIFEST` pointed, so a probe run read as if it had
  // re-sealed the committed lock. A report that names the wrong file is the same
  // class of bug as a converter that drops a field.
  console.log("  manifest: " + MANIFEST);
  process.exit(0);
}

if (cmd === "status") {
  const loaded = await load();
  const manifest = existsSync(MANIFEST) ? ((await Bun.file(MANIFEST).json()) as Manifest) : null;
  if (!manifest) { console.error("manifest missing"); process.exit(5); }

  if (!loaded.ok) {
    if (asJson) console.log(JSON.stringify({ verdict: loaded.verdict, reason: loaded.reason, manifest }, null, 2));
    else {
      console.log("verdict: NOT RUN");
      console.log("reason:  " + loaded.reason);
      console.log("lock:    " + (manifest.status === "SEALED" ? "sealed " + String(manifest.sha256).slice(0, 16) + "\u2026" : "not sealed yet"));
    }
    process.exit(loaded.code);
  }

  const h = histogram(loaded.set.cases);
  if (asJson) {
    console.log(JSON.stringify({ verdict: "READY", manifest: loaded.manifest, histogram: h, count: loaded.set.cases.length }, null, 2));
  } else {
    console.log("verdict: READY — the set matches its lock and is fully filled");
    console.log("count:   " + loaded.set.cases.length);
    console.log("sha256:  " + String(loaded.manifest.sha256).slice(0, 16) + "\u2026 (matches)");
    for (const [k, v] of Object.entries(h).sort()) console.log("  " + k.padEnd(12) + String(v).padStart(2));
  }
  process.exit(0);
}

if (cmd === "check") {
  const loaded = await load();
  if (!loaded.ok) {
    if (asJson) console.log(JSON.stringify({ verdict: loaded.verdict, reason: loaded.reason }, null, 2));
    else { console.log("NOT RUN — " + loaded.reason); }
    process.exit(loaded.code);
  }

  const lex = await Bun.file(path.join(REPO, "core/lexicon.json")).json();
  const gate = loaded.manifest.gate;

  const validExpects = validExpectsFrom(lex);
  const problems = sealProblems(loaded.set, loaded.manifest, validExpects);
  if (problems.length > 0) {
    if (asJson) console.log(JSON.stringify({ verdict: "INVALID", problems }, null, 2));
    else {
      console.log("INVALID — the set is not the one the lock describes:");
      for (const p of problems) console.log("  " + p);
    }
    process.exit(4);
  }

  const rows = judge(loaded.set.cases, (text) => classify(text, lex) as any);
  const shape = setShape(loaded.set.cases);

  const correct = rows.filter((r) => r.ok).length;
  const total = rows.length;
  const accuracy = correct / total;

  // Two numbers for the unknown slots, never one. The first says whether the
  // classifier understood the sentence; the second says whether it put the user
  // at risk by guessing. A classifier that declines on everything scores full on
  // the second and zero on the first, which is exactly what the pair is for.
  const unknownRows = rows.filter((r) => r.expect === "UNKNOWN");
  const unknownRight = unknownRows.filter((r) => r.ok).length;
  const unknownAsked = unknownRows.filter((r) => r.asked).length;

  // A miss that came with a question is cheaper than a confident wrong label:
  // the user can fix the first by typing one more sentence. Reported apart so a
  // failure the system would have caught is never mixed in with one it would not.
  const misses = rows.filter((r) => !r.ok);
  const missUnderspecified = misses.filter((m) => m.unknown_kind === "underspecified").length;
  const missOutOfScope = misses.filter((m) => m.unknown_kind === "out_of_scope").length;
  const missWrongCategory = misses.length - missUnderspecified - missOutOfScope;

  const pass = correct >= gate.minCorrect;
  const byCategory: Record<string, { n: number; ok: number }> = {};
  for (const r of rows) {
    const k = r.expect;
    byCategory[k] ??= { n: 0, ok: 0 };
    byCategory[k].n += 1;
    if (r.ok) byCategory[k].ok += 1;
  }

  if (asJson) {
    console.log(JSON.stringify({
      verdict: pass ? "PASS" : "FAIL",
      correct, total, accuracy, gate, byCategory,
      unknown: { right: unknownRight, asked: unknownAsked, n: unknownRows.length },
      misses: {
        total: misses.length,
        wrongCategory: missWrongCategory,
        underspecified: missUnderspecified,
        outOfScope: missOutOfScope,
      },
      shape,
      missRows: misses.map((r) => ({
        id: r.id, expect: r.expect, got: r.got, confidence: r.confidence,
        clarify: r.clarify, unknown_kind: r.unknown_kind ?? null,
      })),
      sha256: loaded.manifest.sha256,
    }, null, 2));
    process.exit(pass ? 0 : 1);
  }

  console.log((pass ? "PASS" : "FAIL") + "  " + correct + "/" + total + "  (" + Math.round(accuracy * 100) + "%)  gate " + gate.minCorrect + "/" + gate.total);
  console.log("");
  for (const [k, v] of Object.entries(byCategory).sort()) console.log("  " + k.padEnd(12) + v.ok + "/" + v.n);

  if (unknownRows.length) {
    console.log("");
    console.log("UNKNOWN — two numbers, never one:");
    console.log("  " + unknownRight + "/" + unknownRows.length + "  named no category (understood the text)");
    console.log("  " + unknownAsked + "/" + unknownRows.length + "  asked a question (did not guess)");
  }

  if (misses.length) {
    console.log("");
    console.log("misses: " + misses.length + "  (wrong category " + missWrongCategory + " · underspecified " + missUnderspecified + " · out of scope " + missOutOfScope + ")");
    for (const m of misses) {
      const kind = m.unknown_kind ? " [" + m.unknown_kind + "]" : "";
      console.log("  " + m.id + "  " + m.expect + " -> " + (m.got ?? "null") + "  [" + m.confidence + "]" + kind);
    }
  }

  if (shape.withAccept || Object.keys(shape.unknownKind).length) {
    console.log("");
    console.log("shape — how wide the set's escape hatches are:");
    console.log("  " + shape.withAccept + "/" + total + "  slots accept a second label");
    for (const [k, v] of Object.entries(shape.unknownKind).sort()) console.log("  " + String(v).padStart(2) + "  UNKNOWN slots typed " + k);
  }

  console.log("");
  console.log("scored against sha256 " + String(loaded.manifest.sha256).slice(0, 16) + "\u2026");
  process.exit(pass ? 0 : 1);
}

console.error("usage: sealed.ts <status|seal|check|template> [--json]");
process.exit(2);
