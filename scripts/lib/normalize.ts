/**
 * normalize — one text form for every Persian/English match.
 *
 * Persian text reaches us in several shapes: ZWNJ inside compound words,
 * Arabic yeh/kaf, diacritics, Latin punctuation. Matching raw text would miss
 * half of them, so every term and every input passes through here first.
 *
 * The ZWNJ is the interesting one. "کسب‌وکار" written with ZWNJ is one
 * visual word but two words when spaced, and users write both. Removing the
 * ZWNJ merges it into one token; replacing it with a space splits it. Neither
 * choice alone matches both spellings, so the text is tokenised BOTH ways and a
 * term matches if it lands in either. This was found by a probe, not guessed:
 * "می‌خواهم یک کسب‌وکار آنلاین راه بیندازم" classified as technical because
 * the glued form never matched the spaced lexicon term "کسب و کار".
 *
 * Nothing here invents meaning; it only removes spelling differences.
 */

const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

function base(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064A\u0649]/g, "\u06CC") // Arabic yeh → Persian yeh
    .replace(/\u0643/g, "\u06A9")          // Arabic kaf → Persian kaf
    .replace(DIACRITICS, "")
    .replace(/[^\p{L}\p{N}\u200c]+/gu, " ")
    .trim();
}

function tokenize(text: string, zwnjIsSpace: boolean): string[] {
  const t = base(text).replace(/\u200c/g, zwnjIsSpace ? " " : "");
  return t ? t.replace(/\s+/g, " ").split(" ").filter(Boolean) : [];
}

/** The primary form: ZWNJ removed, so "می‌خواهم" is one token. */
export function words(text: string): string[] {
  return tokenize(text, false);
}

/** The secondary form: ZWNJ as a space, so "کسب‌وکار" is two tokens. */
export function spaceWords(text: string): string[] {
  return tokenize(text, true);
}

/** Kept for callers that only need a string. */
export function normalize(text: string): string {
  return words(text).join(" ");
}

/**
 * Persian attaches its suffixes directly: "راهنما" becomes "راهنمای" and
 * "هزینه" becomes "هزینه‌های". Matching whole words only would miss both, and
 * matching by prefix would let "برنامه" hit "برنامه‌ریزی" — a different word.
 *
 * So a word matches a term when it is the term, or the term plus exactly one
 * known suffix. "برنامه" + "ریزی" fails because "ریزی" is not a suffix; that
 * single rule keeps precision while covering ordinary inflection.
 */
// Noun and verb endings. The verb endings matter as much as the plural ones:
// a lexicon term stored as "تدوین کن" never matched "تدوین کنم", so an
// ordinary sentence fell through as unknown. Every ending here is a closed
// inflection — nothing that would let "برنامه" reach "برنامه‌ریزی".
const SUFFIXES = [
  // noun
  "هایی", "هایم", "هایت", "هایش", "هایمان", "های", "هاست", "ای", "ها", "یی", "ی",
  "ام", "ات", "اش", "مان", "تان", "شان", "تر", "ترین", "اند",
  // verb: present / past / subjunctive
  "کنم", "کنی", "کنیم", "کنید", "کنند", "کرد", "کردم", "کردی", "کردیم", "کردند",
  "شوم", "شوی", "شویم", "شوند", "شد", "شدم", "شدیم", "شدند",
  "بگیرم", "بگیری", "بگیرد", "بگیریم", "بگیرند", "بگیر",
  "بدهم", "بدهی", "بدهد", "بدهیم", "بدهند", "بده", "بدم", "بدی", "بده",
  "بزنم", "بزنی", "بزند", "بزنیم", "بزنند", "بزن",
  "بیاورم", "بیاورد", "بیاوریم", "بیاور",
  "بیندازم", "بیندازد", "بیندازیم", "بینداز",
  "بگذارم", "بگذارد", "بگذاریم", "بگذار",
  "بسازم", "بسازی", "بسازد", "بسازیم", "بسازند", "بساز",
  "بنویسم", "بنویسی", "بنویسد", "بنویسیم", "بنویسند", "بنویس",
  "بریزم", "بریزی", "بریزد", "بریزیم", "بریز",
  "بچینم", "بچینی", "بچیند", "بچینیم", "بچین",
  "ببینم", "ببینی", "ببیند", "ببینیم", "ببینید", "ببین",
  "ببرم", "ببرد", "ببریم", "ببر",
  "بخواهم", "بخواهد", "بخواهیم", "بخواه",
  "بفهمم", "بفهمد", "بفهمیم", "بفهم", "فهمیدم", "فهمید",
  "دادم", "دادی", "داد", "دادیم", "دادند", "می‌دهم",
];

function wordMatches(word: string, term: string): boolean {
  if (word === term) return true;
  if (!word.startsWith(term)) return false;
  return SUFFIXES.includes(word.slice(term.length));
}

function matchIn(ws: string[], parts: string[]): boolean {
  if (parts.length === 1) return ws.some((w) => wordMatches(w, parts[0]));
  for (let i = 0; i + parts.length <= ws.length; i++) {
    let ok = true;
    for (let j = 0; j < parts.length; j++) {
      const last = j === parts.length - 1;
      if (last ? !wordMatches(ws[i + j], parts[j]) : ws[i + j] !== parts[j]) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * Does a term appear in the text, in either tokenisation, suffix included?
 */
export function hit(ws: string[], term: string, alt?: string[]): boolean {
  const parts = words(term);
  if (!parts.length) return false;
  if (matchIn(ws, parts)) return true;
  const altParts = spaceWords(term);
  if (altParts.length !== parts.length && matchIn(ws, altParts)) return true;
  if (alt && alt.length && matchIn(ws, words(alt))) return true;
  return false;
}
