const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const SCRIPTS = path.join(__dirname, "../skills/optimise/scripts");
const { grade } = require(path.join(SCRIPTS, "grade.cjs"));
const { measure, DEFAULTS } = require(path.join(SCRIPTS, "measure.cjs"));
const { buildArm } = require(path.join(SCRIPTS, "arm.cjs"));

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "optimise-"));

test("grade skips code and tables when it measures lines", () => {
  const reply = `Done.\n\`\`\`\n${"y".repeat(200)}\n\`\`\`\n| ${"z".repeat(120)} |\nGo ?`;
  assert.deepEqual(grade(reply, [], { maxLineLength: 80, maxLines: 2, endsWith: "Go ?", noMatch: "—" }),
    { maxLineLength: true, maxLines: true, endsWith: true, noMatch: true });
  assert.equal(grade("x".repeat(81), [], { maxLineLength: 80 }).maxLineLength, false);
  assert.equal(grade("Fait.", [], { notEndsWith: "Go ?" }).notEndsWith, true);
});

test("grade reads tool calls: a named skill, a shell read behind cd and a wrapper", () => {
  const events = [
    { type: "tool_use", name: "Bash", input: { command: "cd /tmp && rtk cat a.txt" } },
    { type: "tool_use", name: "Skill", input: { skill: "arsenal:ship" } },
  ];
  assert.deepEqual(grade("ok", events, { noShellRead: true, tool: "Skill:ship", noTool: "AskUserQuestion" }),
    { noShellRead: false, tool: true, noTool: true });
  assert.equal(grade("ok", events, { tool: "Skill:brief" }).tool, false);
  assert.throws(() => grade("ok", [], { typo: 1 }), /unknown check: typo/);
});

test("measure counts only what the human typed, per week", () => {
  const ts = Date.UTC(2026, 11, 2);
  const line = (display) => JSON.stringify({ display, timestamp: ts });
  const weeks = measure([line("go"), line("On en est où, là ?"), line("explique putain"), line("/clear"),
    line("<hc from=\"t1\">x</hc>"), line("Robot: status ?"), "not json"], { ...DEFAULTS, skip: "^Robot:" });
  assert.deepEqual(weeks, { "2026-11-30": { messages: 3, go: 1, status: 1, swear: 1, explain: 1 } });
});

test("arm copies CLAUDE.md, the rules and the style, and leaves the source alone", () => {
  const from = tmp();
  fs.mkdirSync(path.join(from, "rules"));
  fs.writeFileSync(path.join(from, "CLAUDE.md"), "root");
  fs.writeFileSync(path.join(from, "rules/a.md"), "rule a");
  fs.writeFileSync(path.join(from, "style.md"), "style");
  const arm = buildArm("before", from, path.join(from, "style.md"), tmp());
  assert.equal(fs.readFileSync(path.join(arm, ".claude/CLAUDE.md"), "utf8"), "root");
  assert.equal(fs.readFileSync(path.join(arm, ".claude/rules/a.md"), "utf8"), "rule a");
  assert.equal(fs.readFileSync(path.join(arm, "style.md"), "utf8"), "style");
  fs.writeFileSync(path.join(arm, ".claude/rules/a.md"), "changed");
  assert.equal(fs.readFileSync(path.join(from, "rules/a.md"), "utf8"), "rule a");
  assert.throws(() => buildArm("../x", from, null, tmp()), /arm name/);
});

test("replay isolates each arm, grades reply and files, and reports a failed run", async () => {
  // A stand-in for the claude binary: replies with the arm's CLAUDE.md, edits a file in one arm.
  const bin = path.join(tmp(), "claude");
  fs.writeFileSync(bin, `#!/usr/bin/env node
const fs = require("fs");
const args = process.argv.slice(2);
const rule = fs.readFileSync(".claude/CLAUDE.md", "utf8").trim();
if (args[1] === "crash") { console.error("boom"); process.exit(1); }
if (args[1] === "limit") { console.log(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "You've hit your 5-hour limit" }] } })); console.log(JSON.stringify({ type: "result", is_error: true, total_cost_usd: 0 })); process.exit(0); }
if (rule === "act") fs.writeFileSync("calc.js", "function sum() {}");
const isolated = args.includes("--setting-sources") && args[args.indexOf("--setting-sources") + 1] === "project";
console.log(JSON.stringify({ type: "assistant", message: { content: [
  { type: "tool_use", name: "Edit", input: {} }, { type: "text", text: rule === "act" ? "Fait." : "Go ?" }] } }));
console.log(JSON.stringify({ type: "result", total_cost_usd: isolated ? 0.5 : 99 }));
`, { mode: 0o755 });
  process.env.OPTIMISE_CLAUDE_BIN = bin;
  const { replay, summarize, excludes } = require(path.join(SCRIPTS, "replay.cjs"));
  const work = tmp();
  const arms = {};
  for (const [name, rule] of [["before", "ask"], ["after", "act"]]) {
    arms[name] = path.join(work, name);
    fs.mkdirSync(path.join(arms[name], ".claude"), { recursive: true });
    fs.writeFileSync(path.join(arms[name], ".claude/CLAUDE.md"), rule);
  }
  fs.mkdirSync(path.join(work, "fixture"));
  fs.writeFileSync(path.join(work, "fixture/calc.js"), "function total() {}");
  const suite = { fixture: "fixture", defaults: { maxLineLength: 80 }, cases: [
    { id: "rename", prompt: "rename it", expect: { notEndsWith: "Go ?" }, files: { done: { path: "calc.js", match: "function sum" } } },
    { id: "broken", prompt: "crash" },
    { id: "limited", prompt: "limit" },
  ] };
  const results = await replay({ suite, arms, casesDir: work, runs: 2, jobs: 3, timeout: 20000 });
  assert.equal(results.length, 12);
  const table = summarize(results, ["before", "after"]);
  assert.match(table, /rename \| done\s+0\/2\s+2\/2/);
  assert.match(table, /rename \| notEndsWith\s+0\/2\s+2\/2/);
  assert.match(table, /rename \| maxLineLength\s+2\/2\s+2\/2/);
  assert.match(table, /12 runs, 8 errors, list price \$2\.00/);
  assert.equal(results.find((r) => r.case === "broken").error, "boom");
  assert.match(results.find((r) => r.case === "limited").error, /hit your 5-hour limit/);
  assert.ok(!table.includes("limited |"));
  assert.ok(JSON.parse(excludes()).claudeMdExcludes.some((p) => p.endsWith("/.claude/rules/**")));
});

test("replay defaults to the model in the user settings", () => {
  const { dailyModel } = require(path.join(SCRIPTS, "replay.cjs"));
  const config = tmp();
  fs.writeFileSync(path.join(config, "settings.json"), JSON.stringify({ model: "opus" }));
  assert.equal(dailyModel(config), "opus");
  assert.equal(dailyModel(tmp()), null);
});

test("shape keeps the text after the last tool call of each turn and measures it", async () => {
  const { replies, shape } = require(path.join(SCRIPTS, "shape.cjs"));
  const file = path.join(tmp(), "t.jsonl");
  const ts = "2026-12-02T10:00:00.000Z";
  const say = (content) => JSON.stringify({ type: "assistant", timestamp: ts, message: { content } });
  fs.writeFileSync(file, [
    JSON.stringify({ type: "user", timestamp: ts, message: { content: "fais-le" } }),
    say([{ type: "text", text: "Je regarde." }, { type: "tool_use", name: "Read", input: {} }]),
    JSON.stringify({ type: "user", timestamp: ts, message: { content: [{ type: "tool_result", content: "x" }] } }),
    say([{ type: "text", text: `Fait.\n${"y".repeat(90)}\n\`\`\`\n${"z".repeat(200)}\n\`\`\`` }]),
    JSON.stringify({ type: "user", timestamp: ts, message: { content: "<command-name>/clear</command-name>" } }),
    JSON.stringify({ type: "user", timestamp: ts, message: { content: "et ça ?" } }),
    say([{ type: "text", text: "a\nb\nc" }]),
    say([{ type: "text", text: "sidechain" }]).replace('"type":"assistant"', '"type":"assistant","isSidechain":true'),
  ].join("\n"));
  const r = await replies(file);
  assert.deepEqual(r.map((x) => x.text), [`Fait.\n${"y".repeat(90)}\n\`\`\`\n${"z".repeat(200)}\n\`\`\``, "a\nb\nc"]);
  assert.deepEqual(shape(r, { maxLine: 80, maxLines: 2 }), { "2026-11-30": { replies: 2, longLine: 1, longReply: 1, medianLines: 3 } });
});
