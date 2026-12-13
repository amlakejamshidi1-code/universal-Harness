const prompt = process.argv[2];
const proc = Bun.spawnSync(["opencode","run","--archived","--agent","probe-native","--format","json", prompt], { stdout:"pipe", stderr:"pipe", cwd: import.meta.dir });
const lines = proc.stdout.toString().split("\n").filter(Boolean);
let inputTokens = 0, outputTokens = 0;
for (const line of lines) {
  let ev; try { ev = JSON.parse(line); } catch { continue; }
  if (ev.type === "tool_use") {
    const st = ev.part.state;
    console.log("TOOL:", ev.part.tool, "|", st.status, "|", JSON.stringify(st.input).slice(0, 120));
    console.log("  OUT:", String(st.output ?? "").replace(/\n/g, " ").slice(0, 400));
  }
  if (ev.type === "step_finish") { inputTokens += ev.part.tokens.input; outputTokens += ev.part.tokens.output; }
  if (ev.type === "text") console.log("TEXT:", ev.part.text.replace(/\n/g," ").slice(0,400));
}
console.log("TOKENS in/out:", inputTokens, "/", outputTokens);
if (proc.stderr.toString().trim()) console.log("STDERR:", proc.stderr.toString().slice(0,500));
