# Step 1.1 probe — what `permissions` merging actually does

**Question.** Three documents in this repo said the same thing: *"a project's
`permissions` array REPLACES the inherited policy; it does not extend it."*
`opencode.jsonc` was shaped around that sentence, `ADR-0002` row C9 justified a
design decision with it, and `migration-report.md §5.3` claimed a project with
one rule made two inherited security denies vanish. Was it true?

**Answer: no.** Measured 2026-12-14 on the installed engine. The array
**appends**. Inherited rules come first, the project's rules land after them, and
the last matching rule wins.

That is still a hole, but a different one with a different fix: a project does
not delete an inherited `deny`, it appends a later `allow` that cancels it.

## Run

```bash
bun probes/step-1.1/run.ts     # exits 0 when every case matches its expectation
```

The probe builds four throwaway projects under `/tmp/opencode/step-1.1/`, each
with its **own** `XDG_CONFIG_HOME`/`DATA`/`CACHE`/`STATE`, and reads the resolved
policy with `opencode debug agents --standalone`. `--standalone` matters: a
long-running service loaded its config at its own start, so attaching to it can
report a policy that is not the file on disk. The real `~/.config/opencode` is
never read or written.

## Results

| Case | Global policy | Project policy | Resolved | Effect |
|---|---|---|---|---|
| A | `*:allow`, `edit:*:deny`, `skill:*:deny` | `edit:*:allow` | **11 rules** | every global rule still present |
| B | same | nothing | **10 rules** | globals intact |
| C | same | `skill:*:allow` | **11 rules** | `skill:any-random-skill → allow` |
| D | `global-empty.json` (parses, declares nothing) | `edit:*:allow` | **8 rules** | engine defaults only |

Case A is the one that settles it. The old claim predicted 4 rules and two
vanished denies. The measurement returns all 11, with both inherited denies
still in the list and still winning.

Case C is the real weakness, stated precisely: the project did not remove
anything. It appended an `allow` *after* the inherited `deny`, and because the
last match wins, the inherited `deny` can never speak. **A late `allow` is the
attack, not a deleted rule.**

## What follows from it

1. **`opencode.jsonc` order is load-bearing.** `allow *.env.example` written
   above `deny *.env.*` is dead — the deny matches `.env.example` too and wins.
   It is now written after the two denies. Verified: `read .env.example → allow`,
   `read .env.local → deny`.
2. **The guard had to change.** `scripts/permissions-audit.ts` used to compare
   rule patterns as literal strings, so `read *.env` matched itself and the check
   passed by coincidence. The logic now lives in `scripts/lib/permissions-core.ts`
   — no engine, no I/O — and resolves the real glob on concrete paths, asserting
   the **effect** (11 probes), plus reporting rules written twice with different
   effects. Mutation-tested: moving the `.env.example` allow above the denies
   fails the audit, and a late `allow *` fails 9 of 11.
3. **The guard is now part of `selftest.ts`, not a script somebody remembers.**
   Eight offline checks cover the resolution logic, and one of them reads the
   real `opencode.jsonc` and audits *it* — so a bad edit fails `bun
   scripts/selftest.ts` with no engine, no network and no model in the loop. A
   guard that runs only when invoked is a guard that runs never.
4. **The four documents were corrected** — `opencode.jsonc` header,
   `ADR-0002` C9, `migration-report.md §1` and `§5.3`. The mechanism named in
   them was wrong even though the conclusion ("the policy can be weakened") was
   right, and a wrong mechanism sends the next session to fix the wrong thing.

`docs/phase-1-report.md` already had this right ("افزودنی، نه جایگزین"); it was
the outlier that was correct.

## Caveats

- One engine build, one date. `0.0.0-dev-1441` is what is installed; the docs
  and `core/budget.json` still name `0.0.0-dev-1428`, which is not present. Merge
  semantics are engine behaviour and could change, which is exactly why the
  audit exists as a check rather than as a paragraph.
- `.harness/snapshots/R4-pre/project-opencode.jsonc` still contains the old
  comment. It is a snapshot of a past state and is left untouched on purpose —
  rewriting history to look consistent is worse than a stale snapshot.
