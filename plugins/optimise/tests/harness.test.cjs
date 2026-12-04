const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { load, instructionFiles, prompts, headless, BUNDLED } = require("../skills/optimise/scripts/harness.cjs");

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "harness-")));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

test("every bundled profile loads, and claude is the default", () => {
  assert.deepEqual(fs.readdirSync(BUNDLED).sort(), ["claude.json", "codex.json", "omp.json", "pi.json"]);
  for (const name of ["claude", "codex", "pi", "omp"]) {
    const p = load(name, { env: {} });
    assert.equal(p.name, name);
    assert.ok(p.instructions && p.history && p.sessions && p.headless.command.includes("{prompt}") && p.headless.output, name);
  }
  assert.equal(load(undefined, { env: {} }).name, "claude");
  assert.equal(load(undefined, { env: { ARSENAL_HARNESS: "pi" } }).name, "pi");
});

test("the home follows the harness's own variable", () => {
  assert.equal(load("claude", { env: { CLAUDE_CONFIG_DIR: "/x/claude" } }).home, "/x/claude");
  assert.equal(load("codex", { env: { CODEX_HOME: "/x/codex" } }).home, "/x/codex");
  assert.equal(load("codex", { env: {} }).home, path.join(os.homedir(), ".codex"));
  assert.equal(load("pi", { env: { PI_CODING_AGENT_DIR: "/x/pi" } }).sessions.dir, "/x/pi/sessions");
});

// AC4: a harness nobody ships a profile for, plugged in by one file and no code.
test("a fictitious harness plugs in by one profile file", () => {
  const root = tmp();
  const home = path.join(root, "home");
  write(path.join(home, "MAIN.md"), "user rules\n");
  write(path.join(root, "repo/GUIDE.md"), "repo guide\n");
  write(path.join(root, "repo/sub/GUIDE.local.md"), "local guide\n");
  write(path.join(root, "repo/sub/GUIDE.md"), "shadowed by the local guide\n");
  const at = Date.UTC(2026, 11, 2, 9);
  write(path.join(home, "log.jsonl"), [
    JSON.stringify({ msg: "go", at }), "broken", JSON.stringify({ msg: "on en est où ?", at: at + 1000 }),
  ].join("\n"));
  const profile = {
    name: "prime",
    home: "${PRIME_HOME:-~/.prime}",
    instructions: {
      user: [["{home}/OVERRIDE.md", "{home}/MAIN.md"]],
      project: { from: "ancestors", names: [["GUIDE.local.md", "GUIDE.md"]] },
    },
    history: { format: "jsonl", path: "{home}/log.jsonl", text: "msg", time: "at", unit: "ms" },
    sessions: { format: "pi", dir: "{home}/sessions" },
    headless: { command: ["prime", "run", "--cwd", "{dir}", "{prompt}"], output: "pi", homeEnv: "PRIME_HOME" },
  };
  const file = path.join(root, "prime.json");
  write(file, JSON.stringify(profile));

  write(path.join(root, "cfg/arsenal/harnesses/prime.json"), JSON.stringify(profile));

  const env = { PRIME_HOME: home };
  const byFile = load(file, { env });
  const byName = load("prime", { env: { ...env, XDG_CONFIG_HOME: path.join(root, "cfg") } });
  for (const p of [byFile, byName]) {
    assert.equal(p.home, home);
    assert.deepEqual(instructionFiles(p, path.join(root, "repo/sub")), [
      path.join(home, "MAIN.md"), path.join(root, "repo/GUIDE.md"), path.join(root, "repo/sub/GUIDE.local.md"),
    ]);
    assert.deepEqual(prompts(p), [{ ts: at, text: "go", n: 1 }, { ts: at + 1000, text: "on en est où ?", n: 1 }]);
    assert.deepEqual(headless(p, { prompt: "hello", dir: "/w" }), ["prime", "run", "--cwd", "/w", "hello"]);
  }
});

test("a profile missing a field says which one", () => {
  const file = path.join(tmp(), "bad.json");
  write(file, JSON.stringify({ name: "bad", home: "/x", instructions: {}, history: {} }));
  assert.throws(() => load(file, { env: {} }), /bad\.json: missing sessions, headless/);
  assert.throws(() => load("nope", { env: { XDG_CONFIG_HOME: tmp() } }), /no harness profile "nope"/);
});

test("codex: AGENTS.md chain from the git root down; its history.jsonl reads in seconds", () => {
  const root = tmp();
  const home = path.join(root, ".codex");
  write(path.join(home, "AGENTS.md"), "global\n");
  write(path.join(home, "history.jsonl"), JSON.stringify({ session_id: "s", text: "go", ts: 1790102014 }));
  const history = { format: "jsonl", path: path.join(home, "history.jsonl"), text: "text", time: "ts", unit: "s" };
  write(path.join(root, "AGENTS.md"), "above the repo: not read\n");
  fs.mkdirSync(path.join(root, "repo/.git"), { recursive: true });
  write(path.join(root, "repo/AGENTS.md"), "repo\n");
  write(path.join(root, "repo/pkg/AGENTS.override.md"), "pkg override\n");
  write(path.join(root, "repo/pkg/AGENTS.md"), "shadowed\n");
  const p = load("codex", { env: { CODEX_HOME: home } });
  assert.equal(p.instructions.maxBytes, 32768);
  assert.deepEqual(instructionFiles(p, path.join(root, "repo/pkg")), [
    path.join(home, "AGENTS.md"), path.join(root, "repo/AGENTS.md"), path.join(root, "repo/pkg/AGENTS.override.md"),
  ]);
  assert.equal(p.history.format, "sessions");
  assert.deepEqual(prompts({ ...p, history }), [{ ts: 1790102014000, text: "go", n: 1 }]);
});

test("omp: prompts from its SQLite history, with their repeat count", () => {
  const home = tmp();
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path.join(home, "history.db"));
  db.exec("CREATE TABLE history (id INTEGER PRIMARY KEY, prompt TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, cwd TEXT, session_id TEXT, use_count INTEGER NOT NULL DEFAULT 1)");
  db.prepare("INSERT INTO history (prompt, created_at, use_count) VALUES (?, ?, ?)").run("go", 1790000000, 7);
  db.close();
  assert.deepEqual(prompts(load("omp", { env: { PI_CODING_AGENT_DIR: home } })), [{ ts: 1790000000000, text: "go", n: 7 }]);
});

test("pi: no prompt history file, prompts come from its sessions", () => {
  assert.equal(load("pi", { env: {} }).history.format, "sessions");
});
