# Module contract

A module teaches the Harness one project category. The core never learns a
category; it reads this contract and follows it.

## Shape

```
modules/<category>/module.json
```

```json
{
  "id": "software",
  "title": "Software Development",
  "detect": ["Cargo.toml", "package.json", "composer.json"],
  "steps": { "build": [], "test": [], "lint": [], "format": [] },
  "tools": { "required": [], "optional": [] },
  "verification": ["an unrun test is NOT PASS"],
  "skills": ["harness-quality-gate"],
  "standards": "common rules for this category"
}
```

## Rules

1. **The core never branches on a category name.** It reads `detect`, `steps`, `tools`.
2. **A missing tool is reported, not guessed.** A step whose tool is absent is `NOT RUN`, never `PASS`.
3. **Adding a category means adding a directory**, never editing `scripts/` or an agent prompt.
4. **Commands are arrays**, run in order; the first failure stops the step.
5. **No secret and no absolute home path** appears in a module file: this repository is public.
