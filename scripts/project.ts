#!/usr/bin/env bun
/**
 * project — the lifecycle entry point: create, list, show, resume, update.
 *
 * A project is a directory with a validated record. Creating one is cheap and
 * reversible; it is not the same as starting work, so it needs no approval.
 * Every mutation is a named field update, never a rewrite of the file, so a
 * record keeps its history of decisions instead of losing it on each pass.
 *
 * Usage:
 *   bun scripts/project.ts init "<name>" [--objective "..."] [--category software]
 *   bun scripts/project.ts list
 *   bun scripts/project.ts show <id>
 *   bun scripts/project.ts resume <id>
 *   bun scripts/project.ts set <id> <dotted.path> "<value>"
 *   bun scripts/project.ts decide <id> "<decision>" "<reason>"
 *   bun scripts/project.ts verify <id> <PASS|FAIL|NOT RUN|ASK> "<what>" "<evidence>"
 *   bun scripts/project.ts note <id> "<lesson>"
 *   bun scripts/project.ts close <id>
 *   (any command accepts --json)
 */

import {
  initState, loadState, saveState, saveStateOrExit, listProjects, slugify,
  setPath, isKnown, isSafeId, UNKNOWN, type Label,
} from "./lib/state-core.ts";

const here = import.meta.dir;
const raw = process.argv.slice(2);
const asJson = raw.includes("--json");
const args = raw.filter((a) => !a.startsWith("--"));

function flag(name: string): string | undefined {
  const i = raw.indexOf(`--${name}`);
  return i >= 0 ? raw[i + 1] : undefined;
}

function say(obj: unknown, human: string) {
  console.log(asJson ? JSON.stringify(obj, null, 2) : human);
}

function engineVersion(): string {
  try {
    const p = Bun.spawnSync(["opencode", "--version"], { stdout: "pipe", stderr: "pipe" });
    return p.stdout.toString().trim() || "unknown";
  } catch { return "unknown"; }
}

const [cmd, ...rest] = args;

if (!cmd) {
  console.error("usage: bun scripts/project.ts <init|list|show|resume|set|decide|verify|note|close> ...");
  process.exit(2);
}

if (cmd === "init") {
  const name = rest[0];
  if (!name) { console.error("نام پروژه لازم است."); process.exit(2); }
  const id = flag("id") ?? slugify(name);
  // `--id` is the one way a caller can choose the directory name, so it is the
  // one place an id must be refused rather than repaired: quietly rewriting an
  // id the user asked for would silently create the project somewhere else.
  if (!isSafeId(id)) {
    console.error(
      `شناسهٔ پروژه نامعتبر است: ${JSON.stringify(id)}\n` +
        "شناسه یک نام پوشه است: بدون «/»، بدون «\\»، بدون «..»، حداکثر ۶۴ نویسه.",
    );
    process.exit(2);
  }
  const lex = await Bun.file(`${here}/../core/lexicon.json`).json();
  let category = flag("category") ?? null;
  let subCategories: string[] = [];
  let confidence: string = "given";
  let rule = "given";
  let clarify = false;
  const level = (flag("level") as "L1" | "L2" | "L3" | undefined) ?? "L2";

  // Classify the user's own sentence, not a paraphrase of it: a rewritten
  // objective drops exactly the verbs that carried the intent. --words is the
  // sentence as it was typed; name and objective are only the fallback.
  if (!category) {
    const { classify } = await import("./lib/classify-core.ts");
    const text = flag("words") ?? [name, flag("objective") ?? ""].join(" ").trim();
    const c = classify(text, lex);
    category = c.category;
    subCategories = c.subCategories;
    confidence = c.confidence;
    rule = c.rule;
    clarify = c.clarify;
  }

  const { created, path, state } = await initState({
    id, name,
    objective: flag("objective") ?? flag("words"),
    category, subCategories, level,
    engine: engineVersion(),
  });
  const confFa = ({ high: "بالا", medium: "متوسط", low: "کم", given: "داده‌شده" } as Record<string, string>)[confidence] ?? confidence;
  const warn = clarify
    ? `\n! دسته روشن نیست — قبل از هر کار، یک سؤال روشن‌سازی بپرس و دسته را با project.ts set اصلاح کن.`
    : confidence === "medium"
      ? `\n! دسته با اطمینان متوسط انتخاب شد — اگر جمله چیز دیگری می‌گوید، اصلاحش کن و دلیلش را decide کن.`
      : "";
  const human = created
    ? `ساخته شد: ${state.name}  [${state.id}]\nمسیر: ${path}\nدسته: ${state.category ?? "?"} · سطح: ${state.level} · اطمینان: ${confFa} (قاعده: ${rule})${warn}`
    : `از قبل وجود داشت — بازنویسی نشد: ${path}`;
  say({ created, path, state, classification: { confidence, rule, clarify } }, human);
}

else if (cmd === "list") {
  const projects = await listProjects();
  if (asJson) say(projects, "");
  else if (!projects.length) console.log("هیچ پروژه‌ای ثبت نشده. با init شروع کن.");
  else {
    console.log("پروژه‌ها (تازه‌ترین اول):");
    for (const p of projects) console.log(`  ${p.id.padEnd(28)} ${p.category ?? "?"} · ${p.level} · ${p.name}`);
  }
}

else if (cmd === "show" || cmd === "resume") {
  const s = await loadState(rest[0]!);
  if (!s) { console.error("پروژه پیدا نشد."); process.exit(3); }
  if (cmd === "show") {
    say(s, formatShow(s));
  } else {
    // Resume = state → where we are → next action. Never restart a project.
    say(s, formatResume(s));
  }
}

else if (cmd === "set") {
  const [id, path, value] = rest;
  if (!id || !path || value == null) { console.error("usage: set <id> <dotted.path> \"<value>\""); process.exit(2); }
  const s = await loadState(id);
  if (!s) { console.error("پروژه پیدا نشد."); process.exit(3); }
  setPath(s, path, value);
  await saveStateOrExit(s);
  say({ id, path, value }, `ثبت شد: ${path} = ${value}`);
}

else if (cmd === "decide") {
  const [id, decision, reason] = rest;
  if (!id || !decision) { console.error('usage: decide <id> "<decision>" "<reason>"'); process.exit(2); }
  const s = await loadState(id);
  if (!s) { console.error("پروژه پیدا نشد."); process.exit(3); }
  s.decisions.push({ date: new Date().toISOString(), decision, reason: reason ?? UNKNOWN });
  await saveStateOrExit(s);
  say({ decisions: s.decisions.length }, `تصمیم ثبت شد (${s.decisions.length}).`);
}

else if (cmd === "verify") {
  const [id, labelRaw, what, evidence] = rest;
  const label = labelRaw as Label;
  if (!id || !["PASS", "FAIL", "NOT RUN", "ASK"].includes(label)) {
    console.error("usage: verify <id> <PASS|FAIL|NOT RUN|ASK> \"<what>\" \"<evidence>\"");
    process.exit(2);
  }
  const s = await loadState(id);
  if (!s) { console.error("پروژه پیدا نشد."); process.exit(3); }
  s.verifications.push({ what, label, evidence: evidence ?? "" });
  if (label === "FAIL" || label === "NOT RUN") s.openIssues.push(`${what}: ${label}${evidence ? " — " + evidence : ""}`);
  await saveStateOrExit(s);
  say({ verifications: s.verifications }, `ثبت شد: ${label} · ${what}`);
}

else if (cmd === "note") {
  const [id, text] = rest;
  const s = await loadState(id!);
  if (!s) { console.error("پروژه پیدا نشد."); process.exit(3); }
  s.lessons.push(text!);
  await saveStateOrExit(s);
  say({ lessons: s.lessons.length }, "یادداشت ثبت شد.");
}

else if (cmd === "close") {
  const s = await loadState(rest[0]!);
  if (!s) { console.error("پروژه پیدا نشد."); process.exit(3); }
  const open = s.tasks.filter((t) => t.status !== "done").length;
  const failed = s.verifications.filter((v) => v.label !== "PASS").length;
  say(
    { id: s.id, openTasks: open, notPassing: failed, openIssues: s.openIssues },
    `بسته شد: ${s.name}\n· کار باز: ${open}\n· بررسی غیرقبول: ${failed}\n· مسائل باز: ${s.openIssues.length}`,
  );
}

else {
  console.error(`دستور ناشناخته: ${cmd}`);
  process.exit(6);
}

function formatShow(s: any): string {
  const rows: string[] = [
    `# ${s.name}  [${s.id}]`,
    `دسته: ${s.category ?? "؟"}${s.subCategories?.length ? " (" + s.subCategories.join(", ") + ")" : ""} · سطح: ${s.level}`,
    `هدف: ${s.objective}`,
    `خروجی نهایی: ${s.finalOutput}`,
    `مخاطب: ${s.audience}`,
  ];
  if (Object.keys(s.constraints ?? {}).length) rows.push(`محدودیت‌ها: ${Object.entries(s.constraints).map(([k, v]) => `${k}=${v}`).join(" · ")}`);
  if (s.problem) rows.push(`مسئله: ${s.problem}`);
  if (s.currentLevel) rows.push(`سطح فعلی: ${s.currentLevel}`);
  const answers = Object.entries(s.discovery?.answers ?? {});
  if (answers.length) rows.push("", "پاسخ‌های پرسش:", ...answers.map(([id, a]: any) => `  ${id} = ${a.value}`));
  if (s.assumptions?.length) rows.push("", "فرض‌ها:", ...s.assumptions.map((a: any) => `  [${a.status}] ${a.text}`));
  if (s.decisions?.length) rows.push("", "تصمیم‌ها:", ...s.decisions.map((d: any) => `  ${d.date.slice(0, 10)} · ${d.decision}`));
  if (s.milestones?.length) rows.push("", "نقاط عطف:", ...s.milestones.map((m: any) => `  ${m.id} ${m.title} — ${m.acceptance}`));
  if (s.tasks?.length) rows.push("", "کارها:", ...s.tasks.map((t: any) => `  [${t.status}] ${t.id} ${t.title}`));
  if (s.verifications?.length) rows.push("", "بررسی‌ها:", ...s.verifications.map((v: any) => `  ${v.label} · ${v.what}`));
  if (s.openIssues?.length) rows.push("", "مسائل باز:", ...s.openIssues.map((x: string) => `  · ${x}`));
  rows.push("", `به‌روزشده: ${s.updatedAt}`);
  return rows.join("\n");
}

function formatResume(s: any): string {
  const next = s.tasks.find((t: any) => t.status === "doing") ?? s.tasks.find((t: any) => t.status === "todo");
  const done = s.tasks.filter((t: any) => t.status === "done").length;
  const lines = [
    `پروژه: ${s.name} [${s.id}]`,
    `وضعیت: ${done}/${s.tasks.length} کار انجام‌شده · ${s.decisions.length} تصمیم ثبت‌شده · ${s.openIssues.length} مسئلهٔ باز`,
    `گام بعدی: ${next ? `${next.id} — ${next.title}` : s.blueprint ? "نقشه هست، کاری تعریف نشده — از نقشه اولین کار را بردار" : "نقشه هم هنوز نیست — از /blueprint شروع کن"}`,
  ];
  const assumed = (s.assumptions ?? []).filter((a: any) => a.status === "assumed");
  if (assumed.length) lines.push(`⚠️ فرض‌های تأییدنشده: ${assumed.map((a: any) => a.text).join(" | ")}`);
  if (s.discovery?.stoppedReason) {
    // Records written before the reasons were translated hold English text.
    // Render in Persian here; the stored value is history and is not rewritten.
    const fa: Record<string, string> = {
      "sufficient information: every essential fact for this category is known": "همهٔ نکته‌های ضروری این دسته روشن شد",
      "every essential fact for this category is known": "همهٔ نکته‌های ضروری این دسته روشن است",
    };
    lines.push(`پرسش متوقف شد چون: ${fa[s.discovery.stoppedReason] ?? s.discovery.stoppedReason}`);
  }
  if (s.verifications?.some((v: any) => v.label !== "PASS")) {
    lines.push(`⚠️ بررسی غیرقبول: ${s.verifications.filter((v: any) => v.label !== "PASS").map((v: any) => `${v.label} ${v.what}`).join(" | ")}`);
  }
  return lines.join("\n");
}
