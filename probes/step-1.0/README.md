# Step 1.0 probe — native V2 key support

Isolated probe of Rune `0.0.0-dev-1428`: does it read the native V2 config shape
(`agents`, per-agent `permissions` rule arrays, `system`) or only the legacy V1 shape
(`agent`, `permission` maps, `prompt`)?

Not part of the harness. Safe to delete.

Run:

```bash
cd probes/step-1.0
opencode debug agents
opencode run --agent probe-native "..."
```
