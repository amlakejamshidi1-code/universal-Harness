# Core

The core is mostly **prompt and policy**, not code. That is a decision, not a
shortfall: the engine exposes only five extension points (agents, commands,
skills, permissions, plugins), so a folder per concept would be structure
theatre.

| File | Realises |
|---|---|
| `routing.json` | work level → which agents, which model placeholder |
| `budget.json` | measured token floor and ceilings per level |
| `../AGENTS.md` | language policy, working rules, token discipline |
| `../opencode.jsonc` | security policy, agent modes, read-only reviewer |
| `../scripts/permissions-audit.ts` | guard: the resolved policy still holds |
| `../scripts/routing.ts` | resolves `{env:}` placeholders, never guesses a model |
