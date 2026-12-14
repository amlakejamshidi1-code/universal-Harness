# Universal Harness — project instructions

This repository is a **Universal Project Harness** for OpenCode: it turns a goal
expressed in natural language into a structured, executed, verified and recorded
project. It is not limited to software.

## Language

- Every user-facing word is **Persian (فارسی)** — natural Iranian Persian, not bookish prose.
- Keep code, commands, file paths, identifiers, API and library names untouched.
- Raw tool output stays as the tool printed it; the explanation around it is Persian.
- Internal agent-to-agent handoffs may use English when it is denser.
- An explicit request for another language applies to that task only; return to Persian after.

## Working rules

- **Verify, never assume.** Every capability is proven against the installed engine, not documentation. An unrun test is not a passed test.
- **Never state a completion that no tool evidence supports.** "Should work" is not a result.
- **Do not overwrite existing work.** Do not delete without approval.
- **Do not touch the global config** at `~/.config/opencode/`. Development is project-scoped only.
- **Never write secrets** into any file. Never echo a key.
- **A fresh clone runs `bun scripts/install-gate.ts` once.** It points git at `.githooks`, so every commit and every push runs `selftest` first. Without it there is no gate at all.
- One phase at a time; stop at the approval checkpoint and report.

## Architecture in one breath

- The **primary agent `harness`** owns intake, classification, routing and the final word.
- Seven **subagents** do one job each. The chain is **flat**: `harness` calls them directly, because the engine refuses nesting past depth 1.
- Work is sized by level: **L1** (answer / small edit), **L2** (plan → build → verify), **L3** (fan out to several specialists).
- **Modules** are declarative (`modules/<category>/module.json`); the core never learns a technology.

## Writing code here

- TypeScript, run with `bun`. Never npm/npx, never `.sh` scripts.
- Structured output is JSON on stdout so another step can consume it.
- Scripts live in `scripts/`; they never write outside the project.

## The intake loop

Intake is a script loop, not a conversation the agent improvises. In order:

```
bun scripts/classify.ts --json "<the user's words>"   # category, level, deciding words
bun scripts/project.ts init "<name>" --objective "..." # record; never overwrites
bun scripts/discovery.ts next <id>                    # ONE question, or a reason to stop
bun scripts/discovery.ts answer <id> <qid> "<answer>"  # record, then next
```

- **Intake never builds.** A project is registered before anything is made. "OK, starting now" is a failed intake response — intake answers with one question.
- **The classifier is the first opinion, not the last word.** The agent may override a wrong category, but only by recording the override and its reason (`project.ts decide`). A silent override is a bug.
- **Unknown is a value.** A field nobody answered is `(نامشخص)`; it is never filled with a plausible guess.
- **Stopping is a result.** When no question would change the plan, the engine stops and records what it assumed instead of asking a seventh question.

## Token budget

- The floor is set by the engine plus this file. Keep every addition small.
- No new skill unless it removes a real gap; each one costs on every step.
- Prefer one instruction file over repeating the same policy in eight prompts.

## Definition of done

A change is done when: the file exists, the engine reads it, a probe shows the
behaviour, and the report says what was measured and what was not.

## Where we are

Current state, the work queue and the traps already paid for: `docs/next-steps.md`.
Read it before starting a new phase; it is the handoff between sessions.
