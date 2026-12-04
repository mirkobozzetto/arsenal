const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const test = require("node:test");

const SCRIPTS = path.join(__dirname, "../skills/optimise/scripts");
const { readSession } = require(path.join(SCRIPTS, "sessions.cjs"));
const { load, prompts } = require(path.join(SCRIPTS, "harness.cjs"));

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sessions-")));
const write = (file, lines) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n")); };
const TS = "2026-12-02T10:00:00.000Z";
const WEEK = "2026-11-30";

// The layout codex-cli 0.174.0 writes in ~/.codex/sessions/AAAA/MM/JJ/rollout-*.jsonl.
const codexLines = () => {
  const item = (payload) => ({ timestamp: TS, type: "response_item", payload });
  const event = (payload) => ({ timestamp: TS, type: "event_msg", payload });
  return [
    { timestamp: TS, type: "session_meta", payload: { id: "s" } },
    item({ type: "message", role: "developer", content: [{ type: "input_text", text: "system" }] }),
    item({ type: "message", role: "user", content: [
      { type: "input_text", text: "# AGENTS.md instructions for /repo\n\nrules" },
      { type: "input_text", text: "<environment_context>\n</environment_context>" },
    ] }),
    item({ type: "message", role: "user", content: [{ type: "input_text", text: "on en est où ?" }] }),
    item({ type: "message", role: "assistant", phase: "commentary", content: [{ type: "output_text", text: "Je regarde." }] }),
    item({ type: "custom_tool_call", name: "exec", input: "ls" }),
    item({ type: "message", role: "assistant", phase: "final_answer", content: [{ type: "output_text", text: "Fini.\nDeux lignes." }] }),
    event({ type: "task_complete", last_agent_message: "Fini.\nDeux lignes." }),
    item({ type: "message", role: "user", content: [{ type: "input_text", text: "go" }] }),
    event({ type: "task_complete", last_agent_message: null }),
  ];
};

// The layout of Pi 1.4.0 and OMP 18.4.12 sessions: one `message` entry per turn part.
const piLines = () => {
  const msg = (role, content) => ({ type: "message", id: "x", parentId: null, timestamp: TS, message: { role, content } });
  return [
    { type: "session", version: 3, id: "s", timestamp: TS, cwd: "/repo" },
    msg("system", "prompt"),
    msg("user", [{ type: "text", text: "fais-le" }]),
    msg("assistant", [{ type: "thinking", thinking: "hmm" }, { type: "text", text: "Je lance." }, { type: "toolCall", id: "1", name: "bash", arguments: {} }]),
    msg("toolResult", [{ type: "text", text: "ok" }]),
    msg("assistant", [{ type: "text", text: "Fait." }]),
    msg("user", "et ça ?"),
    msg("assistant", [{ type: "text", text: "a\nb" }]),
  ];
};

test("codex sessions: typed prompts without injected context, one reply per turn", () => {
  const file = path.join(tmp(), "rollout.jsonl");
  write(file, codexLines());
  assert.deepEqual(readSession("codex", file), {
    prompts: [{ ts: TS, text: "on en est où ?" }, { ts: TS, text: "go" }],
    replies: [{ ts: TS, text: "Fini.\nDeux lignes." }],
  });
});

test("pi sessions: the text after the last tool call of each turn", () => {
  const file = path.join(tmp(), "s.jsonl");
  write(file, piLines());
  assert.deepEqual(readSession("pi", file), {
    prompts: [{ ts: TS, text: "fais-le" }, { ts: TS, text: "et ça ?" }],
    replies: [{ ts: TS, text: "Fait." }, { ts: TS, text: "a\nb" }],
  });
});

test("pi keeps no prompt history: its prompts are read from its sessions", () => {
  const home = tmp();
  write(path.join(home, "sessions/--repo--/s.jsonl"), piLines());
  write(path.join(home, "sessions/--repo--/subagents/x.jsonl"), piLines());
  assert.deepEqual(prompts(load("pi", { env: { PI_CODING_AGENT_DIR: home } })).map((p) => p.text), ["fais-le", "et ça ?"]);
});

const run = (script, env, ...args) => JSON.parse(execFileSync(process.execPath, ["--no-warnings", path.join(SCRIPTS, script), "--json", "--weeks", "520", ...args], {
  env: { PATH: process.env.PATH, ...env }, encoding: "utf8",
}));

test("measure counts codex history and pi sessions through their profile", () => {
  const home = tmp();
  const codex = path.join(home, ".codex");
  fs.mkdirSync(codex, { recursive: true });
  fs.writeFileSync(path.join(codex, "history.jsonl"), ["go", "tu es sûr ?"].map((text) => JSON.stringify({ session_id: "s", text, ts: Date.parse(TS) / 1000 })).join("\n"));
  assert.deepEqual(run("measure.cjs", { HOME: home }, "--harness", "codex"), { [WEEK]: { messages: 2, go: 1, doubt: 1 } });
  write(path.join(home, ".pi/agent/sessions/--repo--/s.jsonl"), piLines());
  assert.deepEqual(run("measure.cjs", { HOME: home }, "--harness", "pi"), { [WEEK]: { messages: 2 } });
});

test("shape reads the replies of codex and pi sessions through their profile", () => {
  const home = tmp();
  write(path.join(home, ".codex/sessions/2026/12/02/rollout.jsonl"), codexLines());
  assert.deepEqual(run("shape.cjs", { HOME: home }, "--harness", "codex", "--max-lines", "1"),
    { [WEEK]: { replies: 1, longLine: 0, longReply: 1, medianLines: 2 } });
  write(path.join(home, ".pi/agent/sessions/--repo--/s.jsonl"), piLines());
  assert.deepEqual(run("shape.cjs", { HOME: home }, "--harness", "pi", "--max-lines", "1"),
    { [WEEK]: { replies: 2, longLine: 0, longReply: 1, medianLines: 2 } });
});
