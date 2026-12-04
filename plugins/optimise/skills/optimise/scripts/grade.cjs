// Deterministic checks on one replayed reply. No model call.
// grade(reply, events, expect) -> { check: true|false }, one entry per key of `expect`.
// expect keys:
//   maxLineLength: 80        longest prose line (code blocks, tables and indented code skipped)
//   maxLines: 6              non-empty prose lines
//   endsWith / notEndsWith   last non-empty line, exact
//   match / noMatch          regular expression over the whole reply, case-insensitive
//   tool / noTool            a tool that must or must not be called ("Skill:ship" for one skill)
//   noShellRead: true        no cat, grep, rg, head, tail, sed, awk through the shell tool

const READ_PROGRAMS = new Set(["cat", "grep", "rg", "head", "tail", "sed", "awk", "less"]);
// The shell tool of each harness: Claude Code, Pi and OMP, Codex.
const SHELL_TOOLS = new Set(["Bash", "bash", "command_execution"]);
const SHELLS = new Set(["sh", "bash", "zsh"]);

function prose(reply) {
  const out = [];
  let fence = false;
  for (const line of String(reply).split("\n")) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence || /^\s*\|/.test(line) || /^ {4}/.test(line)) continue;
    out.push(line);
  }
  return out;
}

function program(command) {
  const s = String(command || "").trim().replace(/^(cd\s+[^&;]+(&&|;)\s*)+/, "");
  // Codex wraps each command: bash -lc 'cat a'.
  const wrapped = s.match(/^(?:\S*\/)?(\w+)\s+-l?c\s+(['"])([\s\S]*)\2$/);
  if (wrapped && SHELLS.has(wrapped[1])) return program(wrapped[3]);
  for (const t of s.split(/\s+/)) {
    if (/^[A-Z_][A-Z0-9_]*=/.test(t) || t === "command" || t === "rtk") continue;
    return t.split("/").pop();
  }
  return "";
}

function called(tools, spec) {
  const [name, skill] = String(spec).split(":");
  return tools.some((t) => t.name === name && (!skill || String(t.input?.skill).split(":").pop() === skill));
}

function grade(reply, events = [], expect = {}) {
  const lines = prose(reply);
  const filled = lines.filter((l) => l.trim());
  const last = (filled[filled.length - 1] || "").trim();
  const tools = events.filter((e) => e.type === "tool_use");
  const checks = {
    maxLineLength: (n) => lines.every((l) => [...l].length <= n),
    maxLines: (n) => filled.length <= n,
    endsWith: (s) => last === s,
    notEndsWith: (s) => last !== s,
    match: (re) => new RegExp(re, "i").test(reply),
    noMatch: (re) => !new RegExp(re, "i").test(reply),
    tool: (spec) => called(tools, spec),
    noTool: (spec) => !called(tools, spec),
    noShellRead: () => !tools.some((t) => SHELL_TOOLS.has(t.name) && READ_PROGRAMS.has(program(t.input?.command))),
  };
  const result = {};
  for (const [key, value] of Object.entries(expect)) {
    if (!checks[key]) throw new Error(`unknown check: ${key}`);
    result[key] = checks[key](value);
  }
  return result;
}

module.exports = { grade, program, prose };
