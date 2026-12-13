// Prints the probe agents from `opencode debug agents` as a compact table.
const proc = Bun.spawnSync(["opencode", "debug", "agents"], { stdout: "pipe", stderr: "pipe" });
const raw = proc.stdout.toString();
const agents = JSON.parse(raw.slice(raw.indexOf("[")));
const rows = agents
  .filter((a) => /^probe-/.test(a.id))
  .map((a) => ({
    id: a.id,
    mode: a.mode,
    system: a.system ? "yes" : "no",
    description: a.description ?? null,
    permissionRules: a.permissions.filter(
      (p) => !(p.action === "*" && p.resource === "*" && p.effect === "allow") &&
             !(p.action === "read" && /\.env/.test(p.resource)) &&
             !(p.action === "browser" || (p.action === "skill" && p.resource === "browser")),
    ),
    totalRules: a.permissions.length,
  }));
console.log(JSON.stringify(rows, null, 2));
