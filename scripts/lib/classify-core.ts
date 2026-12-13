/**
 * classify-core — the deterministic half of project intake.
 *
 * Two axes, kept separate on purpose:
 *
 *   INTENT — what the user wants to do (learn, research, build, write...)
 *   DOMAIN — what the thing is about (software, business, data...)
 *
 * "I want to learn Rust" is a LEARNING project about a SOFTWARE subject.
 * Scoring both together and taking the max gets that wrong, so intent is
 * checked first: when a clear intent verb is present, it names the category
 * and the domain becomes a sub-category. Only when no intent fires does the
 * domain decide.
 *
 * A model reading the same sentence usually agrees. The difference is that
 * this returns the same answer twice, names the words that decided it, and
 * can be scored against a dataset. The agent may override it — silently is
 * the one thing it may not do.
 */

import { words, hit } from "./normalize.ts";

export type Category =
  | "software" | "learning" | "research" | "business"
  | "technical" | "writing" | "data" | "planning";

type Bucket = { category: Category; weight: number; terms: string[]; weak?: boolean };

export type Lexicon = {
  version: number;
  precedence: Category[];
  intentPrecedence?: string[];
  intents: Record<string, Bucket>;
  domains: Record<string, { terms: Record<string, number> }>;
  levelSignals: { L1: Record<string, number>; L3: Record<string, number> };
};

export type Classification = {
  category: Category | null;
  subCategories: Category[];
  level: "L1" | "L2" | "L3";
  confidence: "high" | "medium" | "low";
  margin: number;
  rule: "intent" | "domain" | "none";
  scores: { intent: Record<string, number>; domain: Record<string, number> };
  matched: { intent: string[]; domain: Record<string, string[]> };
  clarify: boolean;
  levelSignals: { L1: number; L3: number };
};

export function classify(text: string, lex: Lexicon): Classification {
  const ws = words(text);

  // Intent verbs: the strongest signal, and the one that decides.
  const intentScores: Record<string, number> = {};
  const intentMatched: string[] = [];
  for (const [name, bucket] of Object.entries(lex.intents)) {
    let s = 0;
    for (const term of bucket.terms) if (hit(ws, term)) { s += bucket.weight; intentMatched.push(term); }
    intentScores[name] = s;
  }

  // A term can appear both as an intent verb and as a domain noun. Counting it
  // twice makes a category support itself: "بررسی کن" (check) scored research
  // intent AND research domain, so research could never be outranked by an SSL
  // certificate. So the domain score also records which terms are shared with
  // an intent, and the decision uses the score without that self-support.
  // Shared means "the same word, possibly with a different tail": the intent
  // term "بررسی کن" and the domain term "بررسی" are one piece of evidence, not
  // two. Comparing exact strings missed that and kept the double count alive.
  const intentWords: string[][] = [];
  for (const bucket of Object.values(lex.intents)) for (const t of bucket.terms) intentWords.push(words(t));
  const isIntentTerm = (term: string): boolean => {
    const w = words(term);
    if (!w.length) return false;
    return intentWords.some((iw) => {
      const n = Math.min(iw.length, w.length);
      for (let i = 0; i < n; i++) if (iw[i] !== w[i]) return false;
      return true;
    });
  };

  const domainScores: Record<string, number> = {};
  const domainMatched: Record<string, string[]> = {};
  const selfSupport: Record<string, number> = {};
  for (const [cat, cfg] of Object.entries(lex.domains)) {
    let s = 0, plain = 0;
    const m: string[] = [];
    for (const [term, w] of Object.entries(cfg.terms)) {
      if (!hit(ws, term)) continue;
      s += w; m.push(term);
      if (!isIntentTerm(term)) plain += w;
    }
    domainScores[cat] = s;
    selfSupport[cat] = plain;
    if (m.length) domainMatched[cat] = m;
  }

  const l1 = scoreFixed(ws, lex.levelSignals.L1);
  const l3 = scoreFixed(ws, lex.levelSignals.L3);
  const level = l1 >= 3 && l1 >= l3 ? "L1" : l3 >= 3 && l3 > l1 ? "L3" : "L2";

  const base = { level, scores: { intent: intentScores, domain: domainScores }, matched: { intent: intentMatched, domain: domainMatched }, levelSignals: { L1: l1, L3: l3 } };

  // ── Decision ────────────────────────────────────────────────────────────
  //
  // Two kinds of signal, kept apart on purpose:
  //   goal   — "learn", "research", "plan", "open a business": names the outcome
  //   object — "build", "fix", "write", "analyze": names an action on a thing
  //
  // A goal decides. "Learn Rust" is learning, full stop, whatever Rust is.
  // An object verb defers to the thing it acts on, so "fix the server" is
  // technical and "build a bot" is software. When both appear, the goal wins
  // unless a domain is unmistakable (a dataset named outright).
  const ip = lex.intentPrecedence ?? [];
  const order = (a: string, b: string) => (intentScores[b] !== intentScores[a] ? intentScores[b] - intentScores[a] : ip.indexOf(a) - ip.indexOf(b));
  const goalHits = Object.keys(lex.intents).filter((k) => lex.intents[k].class === "goal" && intentScores[k] > 0).sort(order);
  const objectHits = Object.keys(lex.intents).filter((k) => lex.intents[k].class === "object" && intentScores[k] > 0).sort(order);
  const domRanked = rankDomains(domainScores, lex.precedence);
  const topDomain = domRanked[0];

  // 1. A goal verb is about wanting, not about subject matter: "compare" can
  //    mean two sources (research) or one table of numbers (data). So when the
  //    goal's own category has no domain support at all, and some other domain
  //    is overwhelming, the subject wins — the verb was carried by habit.
  //    Threshold is high on purpose: "learn Rust" keeps learning (software only
  //    scores 2), while "compare sales data over three months" becomes data.
  if (goalHits.length && topDomain && topDomain[0] !== lex.intents[goalHits[0]].category) {
    const goalCat = lex.intents[goalHits[0]].category;
    const goalBucket = lex.intents[goalHits[0]] as { generic?: boolean; specificTerms?: string[] };
    // A generic verb ("check", "tell me about") carries little category signal,
    // so a strong subject may decide. A specific one ("compare", "research")
    // carries its own meaning and keeps the category: "compare three articles
    // about software" stays research, because comparison is the work.
    const specificPresent = (goalBucket.specificTerms ?? []).some((t) => hit(ws, t));
    const goalDomainScore = selfSupport[goalCat] ?? 0;
    const subjectSupport = selfSupport[topDomain[0]] ?? 0;
    // The subject outranks the verb only when the subject stands on its own:
    // a certificate is infrastructure whatever verb precedes it, while "learn
    // Rust" keeps learning because Rust alone is a thin subject.
    // Two routes to the subject, both requiring the goal's own category to have
    // no standalone support in the sentence:
    //   a generic verb + a decent subject → the verb was habit
    //   any verb + an overwhelming subject → the verb was habit too ("compare
    //   my sales data" is data work; "compare three articles" is research,
    //   because software scores only 4 there, below the 6 this route needs)
    const strongSubject = subjectSupport >= 6;
    const decentSubject = subjectSupport >= 4 && subjectSupport >= goalDomainScore * 2;
    const subjectDominates =
      topDomain[0] !== goalCat &&
      goalDomainScore === 0 &&
      ((Boolean(goalBucket.generic) && !specificPresent && decentSubject) || strongSubject);
    if (subjectDominates) {
      const [domCat, domScore] = topDomain;
      const gap = domScore - (domRanked[1]?.[1] ?? 0);
      // Overruling a user's own verb is a bigger claim than picking a category,
      // so it only earns "high" when the subject is overwhelming. Otherwise it
      // is a stated disagreement the agent should look at, not a verdict.
      const confidence: Classification["confidence"] =
        subjectSupport >= 6 && gap >= 3 ? "high" : "medium";
      return {
        ...base,
        category: domCat as Category,
        subCategories: [goalCat],
        confidence,
        margin: gap,
        rule: "domain",
        clarify: false,
      };
    }
  }

  // 2. a goal verb decides the category
  if (goalHits.length) {
    const topName = goalHits[0];
    const goalCat = lex.intents[topName].category;
    const runner = intentScores[goalHits[1] ?? ""] ?? 0;
    const subCategories = domRanked
      .filter(([c, sc]) => c !== goalCat && sc >= 3)
      .slice(0, 2)
      .map(([c]) => c as Category);
    const margin = intentScores[topName] - runner;
    const confidence: Classification["confidence"] =
      subCategories.length && domRanked[0][1] >= 4 ? "high" : margin >= 5 ? "high" : margin >= 1 ? "medium" : "low";
    return {
      ...base,
      category: goalCat,
      subCategories,
      confidence,
      margin,
      rule: "intent",
      clarify: confidence === "low" && subCategories.length === 0,
    };
  }

  // 3. no goal: an object verb does not name a category, the thing does
  if (topDomain) {
    const [domCat, domScore] = topDomain;
    const second = domRanked[1]?.[1] ?? 0;
    const margin = domScore - second;
    let confidence: Classification["confidence"] = margin >= 4 ? "high" : margin >= 1 ? "medium" : "low";
    const objectCat = objectHits.length ? lex.intents[objectHits[0]].category : null;

    // "Build a dashboard" is genuinely a fork: the subject is data, the
    // deliverable is software. Calling that high confidence would be a bluff,
    // so a build verb meeting a non-software domain caps confidence at medium
    // and keeps the domain as the sub-category to be discussed.
    if (objectCat === "software" && domCat !== "software" && confidence === "high") confidence = "medium";

    return {
      ...base,
      category: domCat as Category,
      subCategories: objectCat && objectCat !== domCat ? [objectCat] : [],
      confidence,
      margin,
      rule: "domain",
      clarify: confidence === "low",
    };
  }

  // 4. an object verb with no recognizable thing: ask, do not guess
  if (objectHits.length) {
    return {
      ...base, category: null, subCategories: [], confidence: "low", margin: 0, rule: "none", clarify: true,
    };
  }

  return { ...base, category: null, subCategories: [], confidence: "low", margin: 0, rule: "none", clarify: true };
}

function scoreFixed(ws: string[], terms: Record<string, number>): number {
  let s = 0;
  for (const [term, w] of Object.entries(terms)) if (hit(ws, term)) s += w;
  return s;
}

function rankDomains(scores: Record<string, number>, precedence: Category[]): Array<[string, number]> {
  return Object.entries(scores)
    .filter(([, s]) => s > 0)
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : precedence.indexOf(a[0] as Category) - precedence.indexOf(b[0] as Category)));
}
