/**
 * state-core — the project record on disk, and the one place it is validated.
 *
 * A record lives at .harness/projects/<slug>/state.json. Every field in
 * templates/state.schema.json is required; an unknown value is the string
 * "(نامشخص)", never an invention. That rule is what makes a record honest:
 * a plan built on a blank says it built on a blank.
 *
 * Isolation is structural, not a promise: one directory per project and no
 * path that reaches across two of them.
 */

import path from "node:path";

export const UNKNOWN = "(نامشخص)";

export type Label = "PASS" | "FAIL" | "NOT RUN" | "ASK";

export type Answer = { value: string; at: string; source: "user" | "assumed" };

export type ProjectState = {
  id: string;
  name: string;
  category: string | null;
  subCategories: string[];
  level: "L1" | "L2" | "L3";
  objective: string;
  finalOutput: string;
  audience: string;
  problem?: string;
  currentLevel?: string;
  constraints: Record<string, string>;
  assumptions: Array<{ text: string; status: "confirmed" | "assumed" }>;
  decisions: Array<{ date: string; decision: string; reason: string }>;
  blueprint: string | null;
  milestones: Array<{ id: string; title: string; acceptance: string }>;
  tasks: Array<{ id: string; title: string; status: "todo" | "doing" | "blocked" | "done"; evidence: string }>;
  artifacts: string[];
  research: Array<{ claim: string; source: string; confidence: string }>;
  verifications: Array<{ what: string; label: Label; evidence: string }>;
  openIssues: string[];
  lessons: string[];
  discovery: {
    asked: string[];
    answers: Record<string, Answer>;
    skipped: Array<{ id: string; reason: string }>;
    stoppedReason: string | null;
  };
  createdAt: string;
  updatedAt: string;
  engine: string;
};

/**
 * A project id is what the user types in /continue, so it must be readable.
 * Persian letters are kept: the filesystem handles them fine, and a hash id
 * like "project-14ri9rc" is unusable from memory. Spaces and punctuation
 * collapse to a single dash.
 */
export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-")
    .slice(0, 48);
  if (slug) return slug;
  let h = 0;
  for (const ch of input) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return `project-${h.toString(36)}`;
}

export function blankState(args: {
  id: string;
  name: string;
  objective?: string;
  category?: string | null;
  subCategories?: string[];
  level?: "L1" | "L2" | "L3";
  engine?: string;
}): ProjectState {
  const now = new Date().toISOString();
  return {
    id: args.id,
    name: args.name,
    category: args.category ?? null,
    subCategories: args.subCategories ?? [],
    level: args.level ?? "L2",
    objective: args.objective?.trim() || UNKNOWN,
    finalOutput: UNKNOWN,
    audience: UNKNOWN,
    constraints: {},
    assumptions: [],
    decisions: [],
    blueprint: null,
    milestones: [],
    tasks: [],
    artifacts: [],
    research: [],
    verifications: [],
    openIssues: [],
    lessons: [],
    discovery: { asked: [], answers: {}, skipped: [], stoppedReason: null },
    createdAt: now,
    updatedAt: now,
    engine: args.engine ?? "unknown",
  };
}

// The record directory is anchored to the repository, never to the shell's
// working directory: running a Harness script from inside a project must not
// make it look somewhere else and silently claim "project not found".
// Anchored to the repository, never to the shell's working directory: running a
// Harness script from inside a project must not make it look elsewhere and
// silently claim "project not found". import.meta.dir, not a file URL — a URL
// pathname percent-encodes the space in "Opencode Projects".
// Joins use path.join: string concatenation produced "scripts/lib/../..." paths
// that resolved wrongly.
const REPO_ROOT = path.resolve(import.meta.dir, "../..");
const ROOT = path.join(REPO_ROOT, ".harness", "projects");

export function projectDir(id: string): string {
  return path.join(ROOT, id);
}

export function statePath(id: string): string {
  return path.join(projectDir(id), "state.json");
}

export async function loadState(id: string): Promise<ProjectState | null> {
  const f = Bun.file(statePath(id));
  if (!(await f.exists())) return null;
  return (await f.json()) as ProjectState;
}

export async function saveState(s: ProjectState): Promise<string> {
  s.updatedAt = new Date().toISOString();
  const path = statePath(s.id);
  await Bun.write(path, JSON.stringify(s, null, 2) + "\n");
  return path;
}

export async function listProjects(): Promise<Array<{ id: string; name: string; category: string | null; level: string; updatedAt: string }>> {
  const g = new Bun.Glob("*/state.json");
  const out = [];
  for await (const p of g.scan({ cwd: ROOT, absolute: true })) {
    try {
      const s = (await Bun.file(p).json()) as ProjectState;
      out.push({ id: s.id, name: s.name, category: s.category, level: s.level, updatedAt: s.updatedAt });
    } catch { /* a half-written record is reported by name only */ out.push({ id: p.split("/").at(-2)!, name: "(خوانده نشد)", category: null, level: "?", updatedAt: "?" }); }
  }
  return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

/** Read a dotted path: "constraints.stack" → state.constraints.stack */
export function getPath(s: ProjectState, path: string): unknown {
  return path.split(".").reduce<any>((acc, key) => (acc == null ? undefined : acc[key]), s);
}

export function setPath(s: ProjectState, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur: any = s;
  for (const key of parts.slice(0, -1)) {
    if (cur[key] == null || typeof cur[key] !== "object") cur[key] = {};
    cur = cur[key];
  }
  cur[parts.at(-1)!] = value;
}

export function isKnown(s: ProjectState, path: string): boolean {
  const v = getPath(s, path);
  if (v == null) return false;
  if (typeof v === "string") return v.trim() !== "" && v !== UNKNOWN;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** Create the directory and an empty record; never overwrite an existing one. */
export async function initState(args: Parameters<typeof blankState>[0]): Promise<{ created: boolean; path: string; state: ProjectState }> {
  const existing = await loadState(args.id);
  if (existing) return { created: false, path: statePath(args.id), state: existing };
  const s = blankState(args);
  const path = await saveState(s);
  return { created: true, path, state: s };
}
