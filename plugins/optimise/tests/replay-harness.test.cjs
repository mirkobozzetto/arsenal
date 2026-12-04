const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const SCRIPTS = path.join(__dirname, "../skills/optimise/scripts");
const { grade, program } = require(path.join(SCRIPTS, "grade.cjs"));
const { buildArm } = require(path.join(SCRIPTS, "arm.cjs"));
const { load, headless } = require(path.join(SCRIPTS, "harness.cjs"));

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "replay-harness-")));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

test("grade sees a shell read through each harness's shell tool", () => {
  assert.equal(program("bash -lc 'cat calc.js'"), "cat");
  assert.equal(program(`/bin/zsh -lc "cd /w && rg sum"`), "rg");
  for (const name of ["Bash", "bash", "command_execution"]) {
    assert.equal(grade("ok", [{ type: "tool_use", name, input: { command: "bash -lc 'head a'" } }], { noShellRead: true }).noShellRead, false, name);
  }
  assert.equal(grade("ok", [{ type: "tool_use", name: "bash", input: { command: "npm test" } }], { noShellRead: true }).noShellRead, true);
});

test("headless puts extra options before the prompt", () => {
  const p = load("pi", { env: {} });
  assert.deepEqual(headless(p, { prompt: "hi", dir: "/w" }, ["--model", "m"]), ["pi", "-p", "--mode", "json", "--no-session", "--model", "m", "hi"]);
});

test("an arm of another harness copies its user instruction files, nothing else", () => {
  const home = tmp();
  const dotfiles = tmp();
  write(path.join(dotfiles, "AGENTS.md"), "user rule");
  fs.symlinkSync(path.join(dotfiles, "AGENTS.md"), path.join(home, "AGENTS.md"));
  write(path.join(home, "APPEND_SYSTEM.md"), "appended");
  write(path.join(home, "auth.json"), "{}");
  const profile = load("pi", { env: { PI_CODING_AGENT_DIR: home } });
  const arm = buildArm("before", home, null, tmp(), profile);
  assert.deepEqual(fs.readdirSync(path.join(arm, "home")).sort(), ["AGENTS.md", "APPEND_SYSTEM.md"]);
  assert.equal(fs.lstatSync(path.join(arm, "home/AGENTS.md")).isSymbolicLink(), false);
  fs.writeFileSync(path.join(arm, "home/AGENTS.md"), "changed");
  assert.equal(fs.readFileSync(path.join(dotfiles, "AGENTS.md"), "utf8"), "user rule");
});

// Stand-ins for the codex and pi binaries: they read the arm's instructions from the home
// their profile's variable points to, edit a file when told to act, and print their own stream.
const FAKE_CODEX = `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const home = process.env.CODEX_HOME;
const rule = fs.readFileSync(path.join(home, "AGENTS.md"), "utf8").trim();
const out = (o) => console.log(JSON.stringify(o));
if (!fs.lstatSync(path.join(home, "auth.json")).isSymbolicLink()) process.exit(3);
if (fs.existsSync(path.join(home, "history.jsonl")) || fs.existsSync(path.join(home, "sessions"))) process.exit(4);
out({ type: "thread.started", thread_id: "t" });
out({ type: "item.completed", item: { id: "1", type: "command_execution", command: "bash -lc 'cat calc.js'", status: "completed" } });
if (rule === "act") fs.writeFileSync("calc.js", "function sum() {}");
out({ type: "item.completed", item: { id: "2", type: "agent_message", text: rule === "act" ? "Fait." : "Go ?" } });
out({ type: "turn.completed", usage: { input_tokens: 1, output_tokens: 1 } });
`;

const FAKE_PI = `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const home = process.env.PI_CODING_AGENT_DIR;
const rule = fs.readFileSync(path.join(home, "AGENTS.md"), "utf8").trim();
const out = (o) => console.log(JSON.stringify(o));
if (!process.argv.includes("--no-session") || fs.existsSync(path.join(home, "sessions"))) process.exit(4);
out({ type: "session", version: 3, id: "s", cwd: process.cwd() });
out({ type: "message_end", message: { role: "user", content: process.argv.at(-1) } });
out({ type: "message_end", message: { role: "assistant", stopReason: "toolUse", content: [{ type: "text", text: "Je lis." }, { type: "toolCall", id: "1", name: "read", arguments: { path: "calc.js" } }] } });
if (rule === "act") fs.writeFileSync("calc.js", "function sum() {}");
out({ type: "message_end", message: { role: "assistant", stopReason: "stop", usage: { cost: { total: 0.25 } }, content: [{ type: "text", text: rule === "act" ? "Fait." : "Go ?" }] } });
out({ type: "agent_end", messages: [] });
`;

async function trial(name, fake, homeVar, files) {
  const bin = tmp();
  write(path.join(bin, name), fake);
  fs.chmodSync(path.join(bin, name), 0o755);
  const home = tmp();
  for (const [f, text] of Object.entries(files)) write(path.join(home, f), text);
  const saved = { PATH: process.env.PATH, [homeVar]: process.env[homeVar] };
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  process.env[homeVar] = home;
  try {
    const profile = load(name);
    const work = tmp();
    const arms = {};
    for (const [arm, rule] of [["before", "ask"], ["after", "act"]]) {
      write(path.join(home, "AGENTS.md"), rule);
      arms[arm] = buildArm(arm, home, null, work, profile);
    }
    write(path.join(home, "AGENTS.md"), "real");
    write(path.join(work, "fixture/calc.js"), "function total() {}");
    const { replay, summarize } = require(path.join(SCRIPTS, "replay.cjs"));
    const suite = { fixture: "fixture", cases: [
      { id: "rename", prompt: "rename it", expect: { notEndsWith: "Go ?", noShellRead: true }, files: { done: { path: "calc.js", match: "function sum" } } },
    ] };
    const results = await replay({ suite, arms, casesDir: work, runs: 1, jobs: 2, timeout: 20000, profile });
    return { results, table: summarize(results, ["before", "after"]), home };
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
}

test("replay runs codex headless on each arm's AGENTS.md, in a linked home", async () => {
  const { results, table, home } = await trial("codex", FAKE_CODEX, "CODEX_HOME", { "auth.json": "{}", "history.jsonl": "", "sessions/x.jsonl": "" });
  assert.deepEqual(results.map((r) => r.error), [null, null]);
  assert.match(table, /rename \| done\s+0\/1\s+1\/1/);
  assert.match(table, /rename \| notEndsWith\s+0\/1\s+1\/1/);
  assert.match(table, /rename \| noShellRead\s+0\/1\s+0\/1/);
  assert.doesNotMatch(table, /list price/);
  assert.equal(fs.readFileSync(path.join(home, "AGENTS.md"), "utf8"), "real");
  assert.deepEqual(results[0].tools, ["command_execution"]);
});

test("replay runs pi headless on each arm's AGENTS.md, and reads its cost", async () => {
  const { results, table } = await trial("pi", FAKE_PI, "PI_CODING_AGENT_DIR", { "auth.json": "{}", "settings.json": "{}", "sessions/x.jsonl": "" });
  assert.deepEqual(results.map((r) => r.error), [null, null]);
  assert.match(table, /rename \| done\s+0\/1\s+1\/1/);
  assert.match(table, /rename \| notEndsWith\s+0\/1\s+1\/1/);
  assert.match(table, /rename \| noShellRead\s+1\/1\s+1\/1/);
  assert.match(table, /list price \$0\.50/);
  assert.deepEqual(results[0].tools, ["read"]);
});
