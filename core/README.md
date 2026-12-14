# Core

The core is mostly **prompt and policy**, not code. That is a decision, not a
shortfall: the engine exposes only five extension points (agents, commands,
skills, permissions, plugins), so a folder per concept would be structure
theatre. What the core does need in code is the part that must give the same
answer twice, and that part is small and separate.

| File | Realises |
|---|---|
| `routing.json` | work level → which agents, which model placeholder |
| `budget.json` | measured token floor and ceilings per level |
| `lexicon.json` | intake vocabulary: intent verbs, domain terms, level signals |
| `questions.json` | discovery question bank, scored at run time |
| `../AGENTS.md` | language policy, working rules, token discipline |
| `../opencode.jsonc` | security policy, agent modes, read-only reviewer |
| `../scripts/permissions-audit.ts` | guard: the resolved policy still holds |
| `../scripts/lib/permissions-core.ts` | the policy's resolution rules, checked offline by `selftest.ts` |
| `../scripts/routing.ts` | resolves `{env:}` placeholders, never guesses a model |
| `../scripts/classify.ts` | deterministic category + level, with the deciding words |
| `../scripts/discovery.ts` | one question at a time, and a reason to stop |
| `../scripts/project.ts` | the project record: init, resume, decisions, evidence |
| `../scripts/probe.ts` | runs one prompt on the pinned engine, writes the ledger, stops at the ceiling |
| `../scripts/ledger.ts` | reads a recorded run: cost per step, and whether it broke its level |
| `../scripts/lib/ledger-core.ts` | the run record and the budget rule, testable with no engine |
| `../scripts/selftest.ts` | 35 offline checks over the whole deterministic core |

## Why classification is code and not a prompt

A model reading "I want to learn Rust" gets the category right. The reason the
core still owns this is different: a deterministic classifier returns the same
answer twice, names the words that decided it, and can be scored against a
dataset. That makes a wrong category a bug with a location, not a mood. The
agent may override it — the skill requires it to say so and record why.

## Why the budget is code and not a table

`budget.json` carried a measured floor and three ceilings with no reader, so a
run could cost ten times its level and nothing said a word. The ceilings are now
read by `ledger-core.ts` and applied at the step that breaks them, which is the
only moment the information is still useful. A ceiling nobody enforces is a
wish written in JSON.

The rule lives in `scripts/lib/ledger-core.ts` rather than in the runner, so it
is checked offline by `selftest.ts` and replayed from recorded fixtures. A rule
that can only be verified by spending a model run is a rule that stays unverified.

## Learning a new domain

Add terms to `lexicon.json` or a question to `questions.json`. Neither the
classifier nor the discovery engine knows a category name in code. Accuracy is
measured by `scripts/eval-intake.ts` against two separate datasets — a training
set and a holdout written afterwards, so the holdout number stays honest.
