// One session file, in a harness's own layout: what the user typed and what the agent replied.
// readSession(format, file) -> { prompts: [{ ts, text }], replies: [{ ts, text }] }
// A reply is the text written after the last tool call of a turn: what the user reads.
const fs = require("node:fs");
const path = require("node:path");

// Text a harness injects into the user's turn: tags, and Codex's AGENTS.md header.
const INJECTED = /^(<|# AGENTS\.md instructions)/;

const records = (file) => fs.readFileSync(file, "utf8").split("\n").flatMap((line) => {
  try { return [JSON.parse(line)]; } catch { return []; }
});

// Turns from a stream of { prompt } and { tool } and { text } events, in order.
function turns(events) {
  const out = { prompts: [], replies: [] };
  let turn = null;
  const close = () => { if (turn && turn.text.trim()) out.replies.push({ ts: turn.ts, text: turn.text }); };
  for (const e of events) {
    if (e.prompt !== undefined) { close(); out.prompts.push({ ts: e.ts, text: e.prompt }); turn = { ts: e.ts, text: "" }; continue; }
    if (!turn) continue;
    if (e.tool) turn.text = "";
    if (e.text !== undefined) turn.text += (turn.text ? "\n\n" : "") + e.text;
  }
  close();
  return out;
}

function claudePrompt(o) {
  if (o.type !== "user" || o.isSidechain || o.isMeta) return null;
  const c = o.message?.content;
  if (typeof c === "string") return INJECTED.test(c) ? null : c;
  if (!Array.isArray(c) || c.some((x) => x.type === "tool_result")) return null;
  return c.some((x) => x.type === "text") ? c.filter((x) => x.type === "text").map((x) => x.text).join("\n") : null;
}

function* claude(file) {
  for (const o of records(file)) {
    const prompt = claudePrompt(o);
    if (prompt !== null) { yield { ts: o.timestamp, prompt }; continue; }
    if (o.type !== "assistant" || o.isSidechain) continue;
    for (const c of o.message?.content || []) {
      if (c.type === "tool_use") yield { tool: true };
      if (c.type === "text") yield { text: c.text };
    }
  }
}

function* pi(file) {
  for (const o of records(file)) {
    if (o.type !== "message") continue;
    const { role, content } = o.message || {};
    if (role === "user") {
      const text = typeof content === "string" ? content : (content || []).filter((x) => x.type === "text").map((x) => x.text).join("\n");
      if (text && !INJECTED.test(text)) yield { ts: o.timestamp, prompt: text };
    }
    if (role !== "assistant" || !Array.isArray(content)) continue;
    for (const c of content) {
      if (c.type === "toolCall") yield { tool: true };
      if (c.type === "text") yield { text: c.text };
    }
  }
}

// Sessions Codex starts itself: headless runs and subagents. Nobody typed in them.
const NOT_TYPED = (source) => source === "exec" || (source && typeof source === "object" && "subagent" in source);

// Codex writes the final reply of a turn whole in task_complete: no need to rebuild it.
function codex(file) {
  const out = { prompts: [], replies: [] };
  for (const o of records(file)) {
    const p = o.payload || {};
    if (o.type === "session_meta" && NOT_TYPED(p.source)) return { prompts: [], replies: [] };
    if (o.type === "response_item" && p.type === "message" && p.role === "user") {
      const text = (p.content || []).filter((x) => x.type === "input_text" && !INJECTED.test(x.text)).map((x) => x.text).join("\n");
      if (text) out.prompts.push({ ts: o.timestamp, text });
    }
    if (o.type === "event_msg" && p.type === "task_complete" && p.last_agent_message) {
      out.replies.push({ ts: o.timestamp, text: p.last_agent_message });
    }
  }
  return out;
}

const READERS = { claude: (f) => turns(claude(f)), pi: (f) => turns(pi(f)), codex };

function readSession(format, file) {
  const read = READERS[format];
  if (!read) throw new Error(`unknown session format ${format}: ${Object.keys(READERS).join(", ")}`);
  return read(file);
}

// Session files under a folder, changed since a date. Subagent sessions are not the user's.
function sessionFiles(root, since = 0) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "subagents") walk(p); } else if (e.name.endsWith(".jsonl") && fs.statSync(p).mtimeMs >= since) out.push(p);
    }
  };
  if (fs.existsSync(root)) walk(fs.realpathSync(root));
  return out.sort();
}

module.exports = { readSession, sessionFiles };
