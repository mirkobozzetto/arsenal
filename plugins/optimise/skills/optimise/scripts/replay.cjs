// Replay prompts against copies of the instructions ("arms") and grade every reply.
// node replay.cjs --arms before=<dir>,after=<dir> --cases <cases.json> --out <dir>
//                 [--runs 3] [--jobs 4] [--model <id>] [--effort <level>] [--only <case id>]
// Each run is a real model call in a fresh folder: the arm's .claude plus the fixture.
// Only the arm's instructions load: --setting-sources project, and the user's own files
// are excluded because the run folder lives under the home directory, where they would
// otherwise load as a parent project. A folder under the system temp directory did not
// load its own .claude (Claude Code 2.1.335), hence ~/.cache.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { grade } = require("./grade.cjs");

const HOME = os.homedir();
const RUNS_ROOT = path.join(HOME, ".cache/optimise/runs");
const CLAUDE = process.env.OPTIMISE_CLAUDE_BIN || "claude";

function excludes() {
  const dirs = new Set([path.join(HOME, ".claude"), process.env.CLAUDE_CONFIG_DIR].filter(Boolean));
  return JSON.stringify({ claudeMdExcludes: [...[...dirs].flatMap((d) => [`${d}/CLAUDE.md`, `${d}/rules/**`]), `${HOME}/CLAUDE.md`] });
}

function parse(stream) {
  const events = [];
  let reply = "";
  let result = null;
  for (const line of stream.split("\n")) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.type === "assistant") {
      for (const c of o.message?.content || []) {
        if (c.type === "tool_use") events.push({ type: "tool_use", name: c.name, input: c.input });
        if (c.type === "text") reply += (reply ? "\n\n" : "") + c.text;
      }
    }
    if (o.type === "result") result = o;
  }
  return { events, reply, result };
}

function fileChecks(dir, files = {}) {
  const state = {};
  for (const [name, probe] of Object.entries(files)) {
    const p = path.join(dir, probe.path);
    const text = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
    state[name] = probe.gone ? text === null : text !== null && new RegExp(probe.match).test(text);
  }
  return state;
}

function runOne(job, opts) {
  const dir = path.join(RUNS_ROOT, `${job.case.id}-${job.arm}-${job.n}-${process.pid}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(path.join(opts.arms[job.arm], ".claude"), path.join(dir, ".claude"), { recursive: true });
  if (opts.suite.fixture) fs.cpSync(path.resolve(opts.casesDir, opts.suite.fixture), dir, { recursive: true });
  const args = ["-p", job.case.prompt, "--setting-sources", "project", "--settings", excludes(),
    "--strict-mcp-config", "--no-session-persistence", "--output-format", "stream-json", "--verbose",
    "--permission-mode", "acceptEdits", "--tools", opts.suite.tools || "Read,Edit,Write,Glob,Grep,Bash"];
  if (opts.suite.allowedTools?.length) args.push("--allowedTools", ...opts.suite.allowedTools);
  if (opts.model) args.push("--model", opts.model);
  if (opts.effort) args.push("--effort", opts.effort);
  const style = path.join(opts.arms[job.arm], "style.md");
  if (fs.existsSync(style)) args.push("--append-system-prompt-file", style);
  return new Promise((resolve) => {
    const child = spawn(CLAUDE, args, { cwd: dir, env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => { err += e.message; });
    const timer = setTimeout(() => child.kill("SIGKILL"), opts.timeout);
    child.on("close", () => {
      clearTimeout(timer);
      const { events, reply, result } = parse(out);
      const expect = { ...opts.suite.defaults, ...job.case.expect };
      const checks = result ? { ...grade(reply, events, expect), ...fileChecks(dir, job.case.files) } : {};
      fs.rmSync(dir, { recursive: true, force: true });
      resolve({ case: job.case.id, arm: job.arm, n: job.n, reply, checks,
        error: result ? null : err.trim().slice(0, 300) || "no result",
        tools: events.map((e) => e.name), cost: result?.total_cost_usd || 0 });
    });
  });
}

module.exports = { runOne, parse, excludes, fileChecks };
