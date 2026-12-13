/**
 * Phase 2 probe — does the real engine run the intake the way the scripts say?
 *
 * The unit tests prove the scripts. This proves the loop: a natural sentence
 * goes in, and what comes out is either one question or a refusal to build.
 * It records tool calls, so "no file was created" is checkable rather than
 * asserted.
 *
 * Output streams as it arrives. An earlier version buffered the whole child
 * and a 14-minute run was indistinguishable from a hung one — the fix is to
 * print each event as it lands.
 *
 * Usage:
 *   bun probes/phase-2/run-intake-probe.ts "/project <sentence>" [cwd]
 */

/**
 * This repository is public. Every probe line passes through here before it is
 * printed, because the engine echoes absolute paths and whatever it read. A
 * committed log with /home/<user> in it is a leak, and so is another project's
 * content. Redaction at the writer is the fix; a rule asking people to remember
 * is not.
 */
const HOME = process.env.HOME ?? "";

// Any sibling folder next to this project is somebody else's work. Naming them
// in a public repository would leak the very thing this redacts, so the path is
// matched generically.
const PARENT = HOME ? HOME + "/Opencode Projects" : "";

function redact(text: string): string {
  let t = text;
  if (PARENT && HOME) {
    const prefix = PARENT + "/";
    // No regex: splitting avoids every escaping trap. Each piece starts with a
    // sibling folder's name, which is the part that must never be printed.
    const parts = t.split(prefix);
    if (parts.length > 1) {
      const rebuilt = [parts[0]];
      for (const part of parts.slice(1)) {
        // The folder name may contain spaces ("opencode Projects"), so the
        // cut is at the next slash, not at the first space.
        const name = part.split("/")[0].replace(/["'`]+$/, "");
        rebuilt.push("<another-project>" + part.slice(name.length));
      }
      t = rebuilt.join("");
    }
  }
  if (HOME) t = t.split(HOME).join("~");
  return t;
}
const prompt = process.argv[2] ?? "/project I want to learn Rust deeply, from scratch";
const cwd = process.argv[3] ?? new URL("../..", import.meta.url).pathname;

console.log("PROMPT:", prompt);
console.log("CWD:", redact(cwd), "\n");

const proc = Bun.spawn(
  ["opencode", "run", "--agent", "harness", "--format", "json", prompt],
  { cwd, stdout: "pipe", stderr: "pipe" },
);

let input = 0, output = 0;
const toolLines: string[] = [];
const texts: string[] = [];

const decoder = new TextDecoder();
let buffer = "";

function handle(line: string) {
  if (!line.trim()) return;
  let ev: any;
  try { ev = JSON.parse(line); } catch { return; }

  if (ev.type === "tool_use") {
    const st = ev.part?.state ?? {};
    const line2 = `TOOL ${ev.part?.tool} [${st.status}] ${JSON.stringify(st.input ?? {}).slice(0, 150)}`;
    toolLines.push(line2);
    console.log(redact(line2));
    if (st.output) console.log(redact("   out: " + String(st.output).replace(/\n/g, " ").slice(0, 260)));
  }
  if (ev.type === "text") {
    texts.push(ev.part?.text ?? "");
    console.log(redact("TEXT " + String(ev.part?.text ?? "").replace(/\n/g, " ").slice(0, 220)));
  }
  if (ev.type === "step_finish") {
    input += ev.part?.tokens?.input ?? 0;
    output += ev.part?.tokens?.output ?? 0;
    console.log(`STEP ${ev.part?.reason} · in ${ev.part?.tokens?.input ?? 0} · out ${ev.part?.tokens?.output ?? 0}`);
  }
}

for await (const chunk of proc.stdout as ReadableStream<Uint8Array>) {
  buffer += decoder.decode(chunk, { stream: true });
  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";
  for (const l of lines) handle(l);
}
if (buffer) handle(buffer);

const code = await proc.exited;
const err = await new Response(proc.stderr).text();

console.log("\n" + "=".repeat(60));
console.log("TOKENS in/out:", input, "/", output, "· tool calls:", toolLines.length, "· exit:", code);
console.log("=".repeat(60));
console.log(redact("\nFINAL TEXT:\n" + texts.at(-1)));
if (err.trim()) console.log(redact("\nSTDERR: " + err.slice(0, 600)));
process.exit(code);
