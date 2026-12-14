# Probe fixtures

Recorded engine output, replayed through the real pipeline with no engine and
no token spent.

A fixture is how the budget rule is proven. The rule that stops a runaway run
cannot be tested by hoping a real run runs away, so a runaway is written down
once and fed to the same parser, the same step check and the same ledger the
live path uses. If the two paths ever diverge, these files stop failing and
start passing, which is the signal.

| File | What it is | Expected at |
|---|---|---|
| `runaway.ndjson` | a run whose second step costs 61,200 input tokens | `L1` → stopped at step 2, exit 1 |
| `clean.ndjson` | five cheap steps | `L2` → pass, exit 0 |

Both use the engine's own `--format json` event shape (`step_finish`,
`tool_use`, `text`), because a fixture in some invented format would prove
nothing about the parser that handles the real thing.

Run them:

```bash
bun scripts/probe.ts --fixture probes/fixtures/runaway.ndjson --level L1
bun scripts/probe.ts --fixture probes/fixtures/clean.ndjson  --level L2
```

Neither command starts a process or reads a provider key.
