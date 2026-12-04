// Replay prompts against copies of the instructions ("arms") and grade every reply.
// node replay.cjs --arms before=<dir>,after=<dir> --cases <cases.json> --out <dir>
//                 [--harness <name|file>] [--runs 3] [--jobs 4] [--model <id>] [--effort <level>] [--only <case id>]
// Another harness than Claude Code runs its profile's headless command in a temporary home:
// links to every entry of the real one (auth, settings, model, extensions), except its
// instruction files, taken from the arm, and the files it records history in.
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
const { load, headless } = require("./harness.cjs");

const HOME = os.homedir();
const RUNS_ROOT = path.join(HOME, ".cache/optimise/runs");
// Outside the home: Pi and OMP read context files in every parent folder.
const HARNESS_RUNS_ROOT = path.join(os.tmpdir(), "optimise-runs");
const CLAUDE = process.env.OPTIMISE_CLAUDE_BIN || "claude";

// The model the user works with every day: a trial on another model measures another model,
// and --setting-sources project would not load it from the user settings on its own.
function dailyModel(configDir = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, ".claude")) {
  try { return JSON.parse(fs.readFileSync(path.join(configDir, "settings.json"), "utf8")).model || null; } catch { return null; }
}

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

// codex exec --json: item.completed events (learn.chatgpt.com/docs/non-interactive-mode).
function parseCodex(stream) {
  const events = [];
  let reply = "";
  let done = false;
  let error = null;
  for (const line of stream.split("\n")) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.type === "item.completed") {
      const it = o.item || {};
      if (it.type === "agent_message") reply = reply ? `${reply}\n\n${it.text}` : it.text;
      else if (it.type === "command_execution") { events.push({ type: "tool_use", name: it.type, input: { command: it.command } }); reply = ""; }
      else if (["file_change", "mcp_tool_call", "web_search", "collab_tool_call"].includes(it.type)) { events.push({ type: "tool_use", name: it.type, input: it }); reply = ""; }
    }
    if (o.type === "turn.completed") done = true;
    if (o.type === "turn.failed" || o.type === "error") error = o.error?.message || o.message || "error";
  }
  return { events, reply, failed: !done || !!error, error, cost: 0 };
}

// pi and omp --mode json: message_end carries each final message (docs.pi.dev/latest/json).
function parsePi(stream) {
  const events = [];
  let reply = "";
  let last = null;
  let cost = 0;
  for (const line of stream.split("\n")) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (o.type !== "message_end" || o.message?.role !== "assistant") continue;
    last = o.message;
    cost += last.usage?.cost?.total || 0;
    for (const c of last.content || []) {
      if (c.type === "toolCall") { events.push({ type: "tool_use", name: c.name, input: c.arguments || {} }); reply = ""; }
      if (c.type === "text") reply = reply ? `${reply}\n\n${c.text}` : c.text;
    }
  }
  const failed = !last || ["error", "aborted"].includes(last.stopReason);
  return { events, reply, failed, error: failed ? last?.errorMessage || null : null, cost };
}

const PARSERS = { codex: parseCodex, pi: parsePi };

// A home for one run: the real one, linked entry by entry, with the arm's instruction files.
function linkHome(profile, armHome, home) {
  const own = new Set(profile.headless.unlinked || []);
  for (const entry of profile.instructions.user.flat()) own.add(path.relative(profile.home, entry).split(path.sep)[0]);
  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(home, { recursive: true });
  if (fs.existsSync(profile.home)) {
    for (const e of fs.readdirSync(profile.home)) if (!own.has(e)) fs.symlinkSync(path.join(profile.home, e), path.join(home, e));
  }
  if (fs.existsSync(armHome)) fs.cpSync(armHome, home, { recursive: true });
}

function runHarness(job, opts) {
  const { profile } = opts;
  const parse = PARSERS[profile.headless.output];
  if (!parse) throw new Error(`${profile.name}: no reader for headless output ${profile.headless.output}`);
  const dir = path.join(HARNESS_RUNS_ROOT, `${job.case.id}-${job.arm}-${job.n}-${process.pid}`);
  const home = `${dir}.home`;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  if (opts.suite.fixture) fs.cpSync(path.resolve(opts.casesDir, opts.suite.fixture), dir, { recursive: true });
  linkHome(profile, path.join(opts.arms[job.arm], "home"), home);
  const [bin, ...args] = headless(profile, { prompt: job.case.prompt, dir }, opts.model ? ["--model", opts.model] : []);
  const env = { ...process.env, ...(profile.headless.homeEnv ? { [profile.headless.homeEnv]: home } : {}) };
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => { err += e.message; });
    const timer = setTimeout(() => child.kill("SIGKILL"), opts.timeout);
    child.on("close", () => {
      clearTimeout(timer);
      const r = parse(out);
      const failed = r.failed || /hit your .{0,20}limit|usage limit/i.test(r.reply);
      const expect = { ...opts.suite.defaults, ...job.case.expect };
      const checks = failed ? {} : { ...grade(r.reply, r.events, expect), ...fileChecks(dir, job.case.files) };
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(home, { recursive: true, force: true });
      resolve({ case: job.case.id, arm: job.arm, n: job.n, reply: r.reply, checks,
        error: failed ? (r.error || r.reply.slice(0, 200) || err.trim().slice(0, 300) || "no result") : null,
        tools: r.events.map((e) => e.name), cost: r.cost });
    });
  });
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
  if (opts.profile && opts.profile.name !== "claude") return runHarness(job, opts);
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
      // A run cut off by a usage limit still returns a result: count it as an error, never as a score.
      const failed = !result || result.is_error || /hit your .{0,20}limit|usage limit/i.test(reply);
      const checks = failed ? {} : { ...grade(reply, events, expect), ...fileChecks(dir, job.case.files) };
      fs.rmSync(dir, { recursive: true, force: true });
      resolve({ case: job.case.id, arm: job.arm, n: job.n, reply, checks,
        error: failed ? (result ? reply.slice(0, 200) || "error result" : err.trim().slice(0, 300) || "no result") : null,
        tools: events.map((e) => e.name), cost: result?.total_cost_usd || 0 });
    });
  });
}

module.exports = { runOne, parse, parseCodex, parsePi, excludes, fileChecks, dailyModel };

function summarize(results, armNames) {
  const table = {};
  for (const r of results.filter((x) => !x.error)) {
    for (const [check, ok] of Object.entries(r.checks)) {
      const cell = ((table[`${r.case} | ${check}`] ||= {})[r.arm] ||= [0, 0]);
      cell[0] += ok ? 1 : 0;
      cell[1] += 1;
    }
  }
  const lines = [`${"case | check".padEnd(36)} ${armNames.map((a) => a.padEnd(8)).join(" ")}`];
  for (const [k, row] of Object.entries(table).sort()) {
    lines.push(`${k.padEnd(36)} ${armNames.map((a) => (row[a] ? `${row[a][0]}/${row[a][1]}` : "-").padEnd(8)).join(" ")}`);
  }
  const cost = results.reduce((s, r) => s + r.cost, 0);
  // Codex reports tokens, not a price: no price line rather than a false $0.00.
  const price = cost ? `, list price $${cost.toFixed(2)}` : "";
  lines.push("", `${results.length} runs, ${results.filter((r) => r.error).length} errors${price}`);
  return lines.join("\n");
}

async function replay(opts) {
  const queue = [];
  for (const c of opts.suite.cases) for (const arm of Object.keys(opts.arms)) for (let n = 1; n <= opts.runs; n++) queue.push({ case: c, arm, n });
  const results = [];
  await Promise.all(Array.from({ length: opts.jobs }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const r = await runOne(job, opts);
      results.push(r);
      console.log(`${r.case} ${r.arm} #${r.n} ${r.error ? `ERROR ${r.error}` : JSON.stringify(r.checks)}`);
    }
  }));
  return results;
}

Object.assign(module.exports, { replay, summarize });

if (require.main === module) {
  const arg = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : f; };
  const suite = JSON.parse(fs.readFileSync(arg("cases"), "utf8"));
  if (arg("only")) suite.cases = suite.cases.filter((c) => c.id === arg("only"));
  const arms = Object.fromEntries(arg("arms").split(",").map((a) => a.split("=")));
  const profile = load(arg("harness"));
  const claude = profile.name === "claude";
  const opts = { suite, arms, profile, casesDir: path.dirname(path.resolve(arg("cases"))), runs: Number(arg("runs", 3)),
    jobs: Number(arg("jobs", 4)), model: arg("model") || (claude ? dailyModel() : null), effort: arg("effort"), timeout: Number(arg("timeout", 240000)) };
  replay(opts).then((results) => {
    fs.mkdirSync(arg("out"), { recursive: true });
    fs.writeFileSync(path.join(arg("out"), "results.json"), JSON.stringify(results, null, 1));
    console.log(`\n${summarize(results, Object.keys(arms))}`);
  });
}
