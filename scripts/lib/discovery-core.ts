/**
 * discovery-core — which question to ask next, and when to stop asking.
 *
 * The engine asks one question at a time. After each answer the state changes,
 * so the next question is recomputed rather than read off a fixed list: a
 * question whose fact is now known drops out, and a question whose category
 * no longer fits disappears.
 *
 * Score = priority × uncertainty ÷ effort, where uncertainty is 1 for an
 * unknown essential fact and 0.5 for a fact a reasonable default could cover.
 * It is a heuristic with a stated formula — not a model's guess — so the same
 * state always produces the same question, and a test can assert it.
 *
 * Stopping is a first-class outcome, with a recorded reason. Asking forever
 * is a failure mode, not thoroughness.
 */

import type { ProjectState } from "./state-core.ts";
import { isKnown } from "./state-core.ts";

export type Question = {
  id: string;
  categories: "*" | string[];
  priority: number;
  effort: number;
  question: string;
  why: string;
  fills: string;
  kind: "text" | "choice";
  options?: string[];
  essential: boolean;
  skipIf?: Record<string, string>;
};

export type Bank = {
  version: number;
  thresholds: { ask: number; stop: number; maxQuestions: number };
  questions: Question[];
};

export type Candidate = { q: Question; score: number; uncertainty: number };

export type Decision =
  | { kind: "ask"; candidate: Candidate; whyNow: string; remaining: number }
  | { kind: "stop"; reason: string; doneBecause: string[] };

function applies(q: Question, state: ProjectState): boolean {
  if (q.categories !== "*" && state.category && !q.categories.includes(state.category)) return false;
  return true;
}

function skipReason(q: Question, state: ProjectState): string | null {
  if (!q.essential && isKnown(state, q.fills)) return `از قبل معلوم است: ${q.fills}`;
  if (q.skipIf) {
    for (const path of Object.keys(q.skipIf)) if (isKnown(state, path)) return `شرط رد شدن برقرار است: ${path}`;
  }
  if (state.discovery.asked.includes(q.id)) return "قبلاً پرسیده شد";
  return null;
}

export function rank(bank: Bank, state: ProjectState): Candidate[] {
  const out: Candidate[] = [];
  for (const q of bank.questions) {
    if (!applies(q, state)) continue;
    if (skipReason(q, state)) continue;
    const known = isKnown(state, q.fills);
    if (known && q.essential) continue; // essential facts are only skipped when filled
    const uncertainty = known ? 0.5 : 1;
    const score = (q.priority * uncertainty) / q.effort;
    out.push({ q, score, uncertainty });
  }

  // Tiering, not a fudge factor. An essential question decides WHAT is being
  // built; a preference decides how it feels. "What must exist when this is
  // done" outranks "who is it for" even though the preference is cheaper to
  // answer, because a preference asked first spends the user's patience on
  // detail before the direction is settled. Score still orders within a tier.
  return out.sort((a, b) => {
    const ea = a.q.essential ? 1 : 0;
    const eb = b.q.essential ? 1 : 0;
    if (ea !== eb) return eb - ea;
    return b.score - a.score || a.q.id.localeCompare(b.q.id);
  });
}

export function decide(bank: Bank, state: ProjectState): Decision {
  const { ask, maxQuestions } = bank.thresholds;
  const asked = state.discovery.asked.length;

  const doneBecause: string[] = [];
  const essential = bank.questions.filter((q) => q.essential && applies(q, state));
  const essentialOpen = essential.filter((q) => !isKnown(state, q.fills) && !skipReason(q, state));
  if (essentialOpen.length === 0) doneBecause.push("همهٔ نکته‌های ضروری این دسته روشن است");

  const candidates = rank(bank, state);
  if (candidates.length === 0) {
    return { kind: "stop", reason: "سؤالی نمانده که برنامه را عوض کند", doneBecause };
  }

  // Enough is enough: once همهٔ نکته‌های ضروری این دسته روشن است, we
  // stop. Optional preferences become recorded assumptions the user can correct
  // in one line, which costs them less than a questionnaire does.
  if (essentialOpen.length === 0) {
    return { kind: "stop", reason: "اطلاعات کافی است: همهٔ نکته‌های ضروری این دسته روشن شده‌اند", doneBecause };
  }
  if (asked >= maxQuestions) {
    return { kind: "stop", reason: `سقف پرسش (${maxQuestions}) پر شد؛ بقیه به‌عنوان فرض ثبت شد`, doneBecause };
  }

  const top = candidates[0];
  if (top.score < ask && essentialOpen.length === 0) {
    return { kind: "stop", reason: "هیچ سؤالی به آستانهٔ پرسیدن نمی‌رسد", doneBecause };
  }
  const isEssentialOpen = essentialOpen.some((q) => q.id === top.q.id);
  if (top.score < ask && !isEssentialOpen) {
    return { kind: "stop", reason: "هیچ سؤالی به آستانهٔ پرسیدن نمی‌رسد", doneBecause };
  }

  const whyNow = isEssentialOpen
    ? "بدون این جواب، معیار پذیرش قابل نوشتن نیست."
    : `اثر بالا نسبت به زحمتش: اولویت ${top.q.priority}، زحمت ${top.q.effort}.`;

  return { kind: "ask", candidate: top, whyNow, remaining: candidates.length };
}

export function applyAnswer(state: ProjectState, q: Question, value: string, source: "user" | "assumed" = "user"): ProjectState {
  const at = new Date().toISOString();
  state.discovery.answers[q.id] = { value, at, source };
  if (!state.discovery.asked.includes(q.id)) state.discovery.asked.push(q.id);

  // Shallow set, then let the caller's next step normalise compound paths.
  const parts = q.fills.split(".");
  let cur: any = state;
  for (const key of parts.slice(0, -1)) {
    if (cur[key] == null || typeof cur[key] !== "object") cur[key] = {};
    cur = cur[key];
  }
  cur[parts.at(-1)!] = value;

  if (source === "assumed") {
    state.assumptions.push({ text: `${q.fills}: ${value}`, status: "assumed" });
  }
  return state;
}

/** Turn unanswered essential questions into visible assumptions, never silence. */
export function recordRemainingAssumptions(bank: Bank, state: ProjectState): void {
  for (const q of bank.questions) {
    if (!q.essential || !applies(q, state)) continue;
    if (isKnown(state, q.fills)) continue;
    if (state.discovery.answers[q.id]) continue;
    // Idempotent: stopping is decided on every call, so the same assumption
    // would otherwise be appended again each time.
    if (state.assumptions.some((a) => a.text.startsWith(`${q.fills}:`))) continue;
    state.assumptions.push({
      text: `${q.fills}: از کاربر پرسیده نشد — مقدار پیش‌فرض فرض شد`,
      status: "assumed",
    });
  }
}
