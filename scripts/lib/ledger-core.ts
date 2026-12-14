/**
 * ledger-core — the run record: one append-only NDJSON file per run, and the
 * one place budget ceilings are read.
 *
 * WHY a ledger at all: a run that reports "done" leaves nothing behind to check
 * it against. The ledger is the record of what the run actually cost — every
 * step's input tokens, every tool call, the exit code — so a budget is a
 * measured fact, not an intention. The engine's own session store is not that
 * record: it is one file the whole machine shares, it outlives the run, and it
 * is not scoped to a project.
 *
 * WHY the core is separate from the CLI: the budget rule is the part that must
 * be true every time, so it is tested with no engine, no network and no child
 * process. A rule that can only be checked by running a model is a rule nobody
 * checks.
 *
 * Ceilings come from core/budget.json. Nothing here hardcodes a number.
 */

import path from "node:path";

export type Level = "L1" | "L2" | "L3";

export type Ceiling = { maxInputTokensPerStep: number; maxSteps: number };

export type Budget = {
  version: number;
  budget: Record<Level, Ceiling>;
  measured?: { floorInputTokensPerStep: number; measuredAt: string; engine: string };
};

export type LedgerEvent =
  | { v: 1; run: string; at: string; kind: "start"; level: Level; label: string; engine: string; prompt: string }
  | { v: 1; run: string; at: string; kind: "step"; index: number; reason: string; input: number; output: number }
  | { v: 1; run: string; at: string; kind: "tool"; tool: string; status: string; input: string }
  | { v: 1; run: string; at: string; kind: "text"; text: string }
  | { v: 1; run: string; at: string; kind: "budget"; verdict: "exceeded" | "ok"; rule: string; detail: string }
  | { v: 1; run: string; at: string; kind: "error"; message: string }
  | { v: 1; run: string; at: string; kind: "exit"; code: number };

export type Violation = { rule: "step-input" | "steps"; detail: string; measured: number; ceiling: number };

export type Summary = {
  run: string;
  level: Level | null;
  steps: number;
  input: number;
  output: number;
  toolCalls: number;
  /** The largest single step, which is what a per-step ceiling can trip on. */
  maxStepInput: number;
  exitCode: number | null;
  exceeded: string[];
  /** Engine-reported failures, by message. A run that errored did not pass. */
  errors: string[];
};

/** A run id is meant to be typed and sorted, so it leads with the level. */
export function makeRunId(level: Level, now: Date = new Date(), salt = ""): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp =
    String(now.getFullYear()) + p(now.getMonth() + 1) + p(now.getDate()) + "-" +
    p(now.getHours()) + p(now.getMinutes()) + p(now.getSeconds());
  let h = 0;
  for (const ch of salt + now.getTime()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return `${level}-${stamp}-${h.toString(16).slice(0, 4).padStart(4, "0")}`;
}

/** One engine event line → zero or more ledger events. Unknown lines are dropped, never guessed at. */
export function parseEngineLine(line: string, run: string, at: string, index: { steps: number }): LedgerEvent[] {
  if (!line.trim()) return [];
  let ev: any;
  try { ev = JSON.parse(line); } catch { return []; }

  if (ev?.type === "step_finish") {
    return [{
      v: 1, run, at, kind: "step",
      index: ++index.steps,
      reason: String(ev.part?.reason ?? "unknown"),
      input: Number(ev.part?.tokens?.input ?? 0),
      output: Number(ev.part?.tokens?.output ?? 0),
    }];
  }
  if (ev?.type === "tool_use") {
    const st = ev.part?.state ?? {};
    return [{
      v: 1, run, at, kind: "tool",
      tool: String(ev.part?.tool ?? "unknown"),
      status: String(st.status ?? "unknown"),
      input: JSON.stringify(st.input ?? {}).slice(0, 300),
    }];
  }
  if (ev?.type === "text") {
    return [{ v: 1, run, at, kind: "text", text: String(ev.part?.text ?? "").slice(0, 4000) }];
  }
  /**
   * The engine reports a failed run as an `error` line with a non-zero exit, and
   * an earlier probe turned that into "NOT RUN — no step was measured". That is
   * a false label: a run that never started is not a run that was not measured.
   * The message is kept so the failure can be read, and `summarize` counts it.
   */
  if (ev?.type === "error") {
    return [{ v: 1, run, at, kind: "error", message: String(ev.error?.message ?? "unknown engine error").slice(0, 500) }];
  }
  return [];
}

export function summarize(events: LedgerEvent[]): Summary {
  const start = events.find((e) => e.kind === "start") as Extract<LedgerEvent, { kind: "start" }> | undefined;
  const s: Summary = {
    run: events[0]?.run ?? "",
    level: start?.level ?? null,
    steps: 0, input: 0, output: 0, toolCalls: 0, maxStepInput: 0, exitCode: null, exceeded: [], errors: [],
  };
  for (const e of events) {
    if (e.kind === "step") {
      s.steps += 1;
      s.input += e.input;
      s.output += e.output;
      if (e.input > s.maxStepInput) s.maxStepInput = e.input;
    }
    if (e.kind === "tool") s.toolCalls += 1;
    if (e.kind === "error") s.errors.push(e.message);
    if (e.kind === "exit") s.exitCode = e.code;
    if (e.kind === "budget" && e.verdict === "exceeded") s.exceeded.push(e.rule);
  }
  return s;
}

/** The ceilings for one level, or a named refusal. A missing level is an error, not a default. */
export function ceilingFor(budget: Budget, level: string): Ceiling {
  const c = budget.budget?.[level as Level];
  if (!c) throw new Error(`level "${level}" has no ceiling in core/budget.json`);
  return c;
}

/** Everything a finished run broke. Empty means the run stayed inside its level. */
export function violations(summary: Summary, budget: Budget, level: string): Violation[] {
  const c = ceilingFor(budget, level);
  const out: Violation[] = [];
  if (summary.maxStepInput > c.maxInputTokensPerStep) {
    out.push({
      rule: "step-input",
      detail: `largest step ${summary.maxStepInput} > ${c.maxInputTokensPerStep}`,
      measured: summary.maxStepInput, ceiling: c.maxInputTokensPerStep,
    });
  }
  if (summary.steps > c.maxSteps) {
    out.push({
      rule: "steps",
      detail: `${summary.steps} steps > ${c.maxSteps}`,
      measured: summary.steps, ceiling: c.maxSteps,
    });
  }
  return out;
}

/**
 * The mid-run check. Called after every step, so a run that is about to blow
 * its ceiling is stopped at the step that did it rather than at the end.
 */
export function stepVerdict(
  budget: Budget, level: string, stepIndex: number, stepInput: number,
): { ok: boolean; rule: string; detail: string } {
  const c = ceilingFor(budget, level);
  if (stepInput > c.maxInputTokensPerStep) {
    return { ok: false, rule: "step-input", detail: `step ${stepIndex} used ${stepInput} > ${c.maxInputTokensPerStep}` };
  }
  if (stepIndex > c.maxSteps) {
    return { ok: false, rule: "steps", detail: `step ${stepIndex} > ${c.maxSteps} allowed` };
  }
  return { ok: true, rule: "", detail: "" };
}

/** Ledger root, anchored to the repository rather than the shell's cwd. */export function ledgerRoot(repoRoot: string): string {
  return path.join(repoRoot, ".harness", "ledger");
}

export function runPath(repoRoot: string, run: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(run)) throw new Error(`bad run id: ${run}`);
  return path.join(ledgerRoot(repoRoot), `${run}.ndjson`);
}

export async function appendEvents(repoRoot: string, events: LedgerEvent[]): Promise<void> {
  if (events.length === 0) return;
  const f = runPath(repoRoot, events[0].run);
  const cur = (await Bun.file(f).exists()) ? await Bun.file(f).text() : "";
  await Bun.write(f, cur + events.map((e) => JSON.stringify(e)).join("\n") + "\n");
}

export async function readRun(repoRoot: string, run: string): Promise<LedgerEvent[]> {
  const f = runPath(repoRoot, run);
  if (!(await Bun.file(f).exists())) return [];
  const text = await Bun.file(f).text();
  const out: LedgerEvent[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line) as LedgerEvent); } catch { /* a torn line is skipped, never repaired */ }
  }
  return out;
}

export async function listRuns(repoRoot: string): Promise<Array<{ run: string; size: number; mtime: string }>> {
  const dir = ledgerRoot(repoRoot);
  const g = new Bun.Glob("*.ndjson");
  const out: Array<{ run: string; size: number; mtime: string }> = [];
  if (!(await Bun.file(dir).exists())) return out;
  for await (const p of g.scan({ cwd: dir, absolute: true })) {
    const st = await Bun.file(p).stat();
    out.push({ run: path.basename(p, ".ndjson"), size: st?.size ?? 0, mtime: st ? new Date(st.mtime).toISOString() : "" });
  }
  return out.sort((a, b) => (a.run < b.run ? 1 : -1));
}
