# Phase 1 baseline — measured, not estimated

**Engine:** `0.0.0-dev-1428` · **Date:** 2026-12-13 · **Probe:** `opencode run --format json "Reply with exactly: OK"`, `step_finish.tokens.input` summed.

| Configuration | Run 1 | Run 2 | Run 3 | Note |
|---|---|---|---|---|
| Empty directory (global config only) | 45,100 | 45,096 | 45,096 | the full 41-skill catalogue is listed on every step |
| This project, agent `harness` | 25,562 | 25,562 | 25,562 | `skill:*:deny` + `skill harness-*:allow` |
| This project, `--standalone` | 24,692 | — | — | private server; differently warm cache, not a clean comparison |

## What the numbers say

- **The Harness costs 19,534 tokens less than the global default** (45,096 → 25,562). The saving is almost entirely the skill catalogue, not the new files.
- The Harness files themselves (AGENTS.md 2.4 KB, 8 agent prompts, config) are inside that 25,562. Their marginal cost is small; the catalogue was the weight.
- **25,562 is the floor for every step**, as measured, not as assumed.

## What is not measured

- Interactive TUI behaviour. Every number above is from `opencode run`.
- A step that loads a Harness skill: measured once at 48,467 tokens in an earlier probe with the global catalogue still on; not re-measured under this policy.
- Dollar cost: every provider on this install reports `cost: 0`, so tokens are the only usable metric.
