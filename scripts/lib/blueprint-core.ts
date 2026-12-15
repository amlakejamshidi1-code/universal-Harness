/**
 * blueprint-core — render a project blueprint from its record.
 *
 * Pure: no disk, no clock, no engine, no model. Everything comes in as an
 * argument, so the same record always renders the same bytes and a test can
 * assert on them without touching the filesystem.
 *
 * The sixteen sections are PROJECT_SPEC.md §6 in its own order. A section with
 * no fact behind it says (نامشخص) — a plan built on a blank says it built on a
 * blank. Nothing here invents a risk, a milestone, a tool or a module: the
 * record is the only source, and an empty answer is a finding, not a gap to
 * paper over.
 *
 * Each section declares its own `known` flag instead of the renderer sniffing
 * the text for "(نامشخص)". String sniffing looks equivalent and is not: a
 * section can legitimately quote the blank in a subordinate clause, and then
 * the count silently lies. The flag is one boolean per section, set where the
 * fact is read, and the tests assert on it directly.
 *
 * Two sections are *derived* rather than copied, and both derive from facts:
 *
 *   agent assignments  routing.json says which agents a level runs; the record
 *                      says the level. That is a lookup, not a guess.
 *   risks              every open issue, every non-PASS verification, every
 *                      unconfirmed assumption and every blank field is a point
 *                      the plan can fail on. Counting them is honest;
 *                      inventing a "risk register" is not.
 */

import { UNKNOWN, type ProjectState } from "./state-core.ts";

export type RoutingLevel = { label: string; agents: string[]; model: string; budget: string };
export type Routing = {
  levels: Record<string, RoutingLevel>;
  categoryDefault: Record<string, string>;
};

export type BlueprintInput = {
  state: ProjectState;
  routing: Routing;
  /** Module names present in the repo (modules/<name>/module.json). */
  modules: string[];
  /** ISO timestamp, passed in so the render is reproducible. */
  generatedAt: string;
};

export type Blueprint = {
  markdown: string;
  /** Section titles with no fact behind them, in spec order. */
  unknownSections: string[];
  knownCount: number;
  totalCount: number;
};

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Persian digits for the prose the user reads. IDs and paths stay Latin. */
export function fa(n: number | string): string {
  return String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

const isKnown = (v: unknown): boolean => {
  if (v == null) return false;
  if (typeof v === "string") return v.trim() !== "" && v !== UNKNOWN;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v as object).length > 0;
  return true;
};

const text = (v: unknown): string => (isKnown(v) ? String(v) : UNKNOWN);

// Fields that discovery fills but ProjectState does not declare. They are real
// in the records on disk (see crm-املاک), so they are read here explicitly
// instead of pretending the type is the whole truth.
type ExtraFacts = {
  problem?: string;
  greenfield?: string;
  requirements?: { firstFlow?: string };
};

export const SECTION_TITLES = [
  "هدف پروژه",
  "دسته",
  "دامنه و مرزها",
  "نیازهای کاربر",
  "فرض‌ها",
  "محدودیت‌ها",
  "نقاط عطف",
  "تحویل‌شدنی‌ها",
  "منابع لازم",
  "ابزار و فناوری",
  "ماژول‌های لازم",
  "تخصیص ایجنت‌ها",
  "طراحی جریان کار",
  "ریسک‌ها و کاهش آن‌ها",
  "معیارهای ارزیابی",
  "تعریف انجام‌شده",
] as const;

export function renderBlueprint(input: BlueprintInput): Blueprint {
  const { state: s, routing, modules, generatedAt } = input;
  const extra = s as unknown as ExtraFacts;

  const level = routing.levels[s.level];
  const constraints = (s.constraints ?? {}) as Record<string, string>;
  const milestones = s.milestones ?? [];
  const verifications = s.verifications ?? [];
  const assumptions = s.assumptions ?? [];
  const openIssues = s.openIssues ?? [];

  type Section = { body: string; known: boolean };
  const sections: Section[] = [];

  // 1 — objective
  sections.push({ body: text(s.objective), known: isKnown(s.objective) });

  // 2 — category
  const sub = s.subCategories?.length ? ` (${s.subCategories.join("، ")})` : "";
  sections.push({
    body: isKnown(s.category) ? `${s.category}${sub} · سطح ${s.level}` : UNKNOWN,
    known: isKnown(s.category),
  });

  // 3 — scope and boundaries
  const scope = constraints.scope;
  sections.push({
    body: isKnown(scope) ? scope : `${UNKNOWN} — دامنهٔ نسخهٔ اول در پرونده ثبت نشده است.`,
    known: isKnown(scope),
  });

  // 4 — user requirements
  const reqParts: string[] = [];
  if (isKnown(extra.problem)) reqParts.push(`مسئله: ${extra.problem}`);
  if (isKnown(extra.requirements?.firstFlow)) reqParts.push(`مسیر کاربری اول: ${extra.requirements.firstFlow}`);
  if (isKnown(s.audience)) reqParts.push(`مخاطب: ${s.audience}`);
  sections.push({ body: reqParts.length ? reqParts.join("\n") : UNKNOWN, known: reqParts.length > 0 });

  // 5 — assumptions
  sections.push({
    body: assumptions.length
      ? assumptions.map((a) => `- [${a.status === "confirmed" ? "تأییدشده" : "تأییدنشده"}] ${a.text}`).join("\n")
      : `- ${UNKNOWN}`,
    known: assumptions.length > 0,
  });

  // 6 — constraints
  const cEntries = Object.entries(constraints);
  sections.push({
    body: cEntries.length ? cEntries.map(([k, v]) => `- ${k}: ${v}`).join("\n") : `- ${UNKNOWN}`,
    known: cEntries.length > 0,
  });

  // 7 — milestones
  sections.push({
    body: milestones.length
      ? milestones
          .map((m) => `- **${m.id}** ${m.title} — پذیرش: ${isKnown(m.acceptance) ? m.acceptance : UNKNOWN}`)
          .join("\n")
      : `- ${UNKNOWN}`,
    known: milestones.length > 0,
  });

  // 8 — deliverables
  const deliverables: string[] = [];
  if (isKnown(s.finalOutput)) deliverables.push(`- ${s.finalOutput}`);
  if (s.artifacts?.length) deliverables.push(...s.artifacts.map((a) => `- ${a}`));
  sections.push({ body: deliverables.length ? deliverables.join("\n") : `- ${UNKNOWN}`, known: deliverables.length > 0 });

  // 9 — required resources
  const resources = constraints.resources;
  sections.push({ body: text(resources), known: isKnown(resources) });

  // 10 — tools and technologies
  const stack = constraints.stack;
  sections.push({ body: text(stack), known: isKnown(stack) });

  // 11 — required modules. The repo's modules are a fact; which one this
  // project needs is not, so the section is honest about the half it knows.
  const available = modules.length ? modules.join("، ") : "هیچ";
  sections.push({
    body: `ماژول‌های موجود: ${available}\n\nماژول لازم برای این پروژه: ${UNKNOWN}`,
    known: false,
  });

  // 12 — agent assignments (derived from routing.json by level)
  sections.push({
    body: level
      ? `${level.agents.map((a) => `- \`${a}\``).join("\n")}\n\nمدل: \`${level.model}\` · سقف بودجه: \`${level.budget}\``
      : `${UNKNOWN} — سطح ${s.level} در routing.json نیست.`,
    known: Boolean(level),
  });

  // 13 — workflow design (derived from the level's own label and chain)
  sections.push({
    body: level
      ? `سطح ${s.level} — ${level.label}\n\n` + level.agents.map((a, i) => `${fa(i + 1)}. \`${a}\``).join("\n")
      : `${UNKNOWN} — سطح ${s.level} در routing.json نیست.`,
    known: Boolean(level),
  });

  // 14 — risks: placeholder, filled after the blank census below.
  sections.push({ body: "", known: false });

  // 15 — evaluation criteria
  const criteria: string[] = [];
  for (const m of milestones) {
    if (isKnown(m.acceptance)) criteria.push(`- ${m.id}: ${m.acceptance}`);
  }
  for (const v of verifications) {
    if (v.label === "PASS") criteria.push(`- ✅ ${v.what}${v.evidence ? ` — ${v.evidence}` : ""}`);
  }
  sections.push({ body: criteria.length ? criteria.join("\n") : `- ${UNKNOWN}`, known: criteria.length > 0 });

  // 16 — definition of done (a checklist computed from the record)
  const msWithAcceptance = milestones.filter((m) => isKnown(m.acceptance)).length;
  const failing = verifications.filter((v) => v.label !== "PASS").length;
  const dod: string[] = [];
  dod.push(`- [${isKnown(s.finalOutput) ? "x" : " "}] خروجی نهایی روشن است`);
  dod.push(
    milestones.length
      ? `- [${msWithAcceptance === milestones.length ? "x" : " "}] هر نقطهٔ عطف معیار پذیرش دارد (${fa(msWithAcceptance)} از ${fa(milestones.length)})`
      : `- [ ] نقطهٔ عطفی تعریف نشده`,
  );
  dod.push(`- [${openIssues.length === 0 ? "x" : " "}] مسئلهٔ بازی نمانده (${fa(openIssues.length)} مسئله)`);
  dod.push(`- [${failing === 0 ? "x" : " "}] هیچ بررسی غیرقبولی نمانده (${fa(failing)})`);
  sections.push({ body: dod.join("\n"), known: true });

  // ── risks, the last section to be filled ────────────────────────────────
  // Counted before this section exists in the census, so "N blank fields" inside
  // the risk text describes the rest of the blueprint and does not count itself.
  const blanksElsewhere = sections
    .map((sec, i) => (sec.known ? -1 : i))
    .filter((i) => i >= 0);

  const risks: string[] = [];
  for (const issue of openIssues) risks.push(`- مسئلهٔ باز: ${issue} — تا بسته نشود، تحویل روی آن می‌لنگد.`);
  for (const v of verifications.filter((v) => v.label !== "PASS")) {
    risks.push(`- بررسی ${v.label}: ${v.what}${v.evidence ? ` — ${v.evidence}` : ""}`);
  }
  for (const a of assumptions.filter((a) => a.status === "assumed")) {
    risks.push(`- فرض تأییدنشده: ${a.text}`);
  }
  if (blanksElsewhere.length > 0) {
    risks.push(`- ${fa(blanksElsewhere.length)} فیلد از ۱۶ فیلد نقشه (نامشخص) است — هر کدام یک نقطهٔ شکست در برنامه است.`);
  }
  sections[13] = {
    body: risks.length
      ? risks.join("\n")
      : `- ریسک ثبت‌شده‌ای در پرونده نیست؛ این یعنی سنجیده نشده، نه اینکه ریسکی وجود ندارد.`,
    // A risk register built only from what the record already flagged is not
    // evidence that risks were assessed. It stays unproven until someone does.
    known: false,
  };

  // ── blank census, computed once, from the flags and nothing else ────────
  // Section 13 declares `known: false` above, so it arrives here on its own.
  // Pushing it in by hand as well used to make the flag decorative: the header
  // count came from the flags while the open-questions list came from the push,
  // so the two could disagree and the disagreement was invisible. One source,
  // no second path — which is why the negative test now goes red.
  const unknownIdx = sections.map((sec, i) => (sec.known ? -1 : i)).filter((i) => i >= 0);
  const finalKnown = sections.length - unknownIdx.length;

  // ── assemble ────────────────────────────────────────────────────────────
  const lines: string[] = [
    `# نقشهٔ ${s.name}`,
    "",
    `> این فایل **تولیدشده** است از پروندهٔ \`${s.id}\`، نه از حافظه. ویرایش دستی در تولید بعدی از دست می‌رود.`,
    `> ساخته‌شده: ${generatedAt} · موتور: ${s.engine}`,
    `> ${fa(finalKnown)} از ${fa(sections.length)} فیلد روشن · ${fa(sections.length - finalKnown)} (نامشخص)`,
    "",
    "---",
    "",
  ];

  SECTION_TITLES.forEach((title, i) => {
    lines.push(`## ${fa(i + 1)}. ${title}`, "", sections[i].body, "");
  });

  // ── open questions: exactly the blanks, as questions ────────────────────
  lines.push("---", "", "## سؤال‌های باز", "");
  if (unknownIdx.length === 0) {
    lines.push("هیچ فیلدی (نامشخص) نمانده.");
  } else {
    lines.push("این‌ها فیلدهایی هستند که پرونده برایشان جواب ندارد. نقشه روی آن‌ها ایستاده و باید پر شوند:");
    lines.push("");
    for (const i of unknownIdx) lines.push(`- **${SECTION_TITLES[i]}** — در پرونده ${UNKNOWN} است.`);
  }
  lines.push("");

  return {
    markdown: lines.join("\n"),
    unknownSections: unknownIdx.map((i) => SECTION_TITLES[i]),
    knownCount: finalKnown,
    totalCount: sections.length,
  };
}
