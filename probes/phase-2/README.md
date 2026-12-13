# Phase 2 probes — the engine, not the unit tests

Unit tests (`scripts/selftest.ts`) prove the scripts. These probes prove the
**loop**: a natural sentence enters a real `opencode run`, and what comes out is
one question or a stated disagreement — never a half-built project.

## The transcripts are not committed

`run-intake-probe.ts` writes its transcript wherever you redirect it, and
`.gitignore` keeps `probes/**/out-*.txt` out of version control. A session dump
is the whole session: absolute paths, whatever files the agent read, sometimes
another project's content. This repository is public, so the dumps stay local.

The script redacts before it prints. `/home/<user>` becomes `~`, and a known
sibling project's path becomes `<another-project>`. That is a second line of
defence, not a licence to commit: a redaction list only covers the paths someone
remembered to add.

## What was run, and what it showed

| Prompt | What it proved |
|---|---|
| `/project می‌خواهم یک کسب‌وکار آنلاین راه بیندازم` | Found the ZWNJ bug and the rewritten-sentence bug; after the fix, category = business |
| `/project می‌خواهم یک کتاب فنی دربارهٔ Rust بنویسم` | Registered, classified writing, asked one question, built nothing |

Both runs are reproducible with the command below. The third probe — `/continue`
against a real record — is the one that failed, and the reason is in
`docs/phase-2-report.md` § 7: the command line ellipsis-mangles Persian text, so
`/continue crm-املاک` reached the agent as `/continue crm-...`. The command itself
is fine; the probe harness is what needs fixing.

## Running one

```bash
bun probes/phase-2/run-intake-probe.ts "/project <the user's sentence>" "$PWD"
```

A probe run **creates a real record** under `.harness/projects/`. Delete the
record it made afterwards, or the project list gains test fixtures.

## The rule these probes exist for

The agent is allowed to disagree with the classifier. It is not allowed to
disagree silently. Every probe checks that the disagreement, when it happened,
was written into the record with `project.ts decide`.
