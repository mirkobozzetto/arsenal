// The shape of Claude's own replies, per week, from the session transcripts.
// node shape.cjs [--weeks 8] [--max-line 80] [--max-lines 8] [--projects <dir>] [--json]
// A reply is the text Claude wrote after its last tool call of a turn: what the user reads.
// Counts: replies, share with a prose line over --max-line, share over --max-lines prose
// lines, median prose lines. Code blocks, tables and indented code are not prose.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { prose } = require("./grade.cjs");
const { week } = require("./measure.cjs");

function isPrompt(o) {
  if (o.type !== "user" || o.isSidechain || o.isMeta) return false;
  const c = o.message?.content;
  if (typeof c === "string") return !c.startsWith("<");
  return Array.isArray(c) && c.some((x) => x.type === "text") && !c.some((x) => x.type === "tool_result");
}

// Replies of one transcript: [{ ts, text }]
async function replies(file) {
  const out = [];
  let turn = null;
  const close = () => { if (turn && turn.text.trim()) out.push({ ts: turn.ts, text: turn.text }); };
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (isPrompt(o)) { close(); turn = { ts: o.timestamp, text: "" }; continue; }
    if (!turn || o.type !== "assistant" || o.isSidechain) continue;
    for (const c of o.message?.content || []) {
      if (c.type === "tool_use") turn.text = "";
      if (c.type === "text") turn.text += (turn.text ? "\n\n" : "") + c.text;
    }
  }
  close();
  return out;
}

function shape(all, { maxLine = 80, maxLines = 8 } = {}) {
  const weeks = {};
  for (const r of all) {
    if (!r.ts) continue;
    const lines = prose(r.text);
    const filled = lines.filter((l) => l.trim());
    const w = (weeks[week(r.ts)] ||= { replies: 0, longLine: 0, longReply: 0, sizes: [] });
    w.replies++;
    if (lines.some((l) => [...l].length > maxLine)) w.longLine++;
    if (filled.length > maxLines) w.longReply++;
    w.sizes.push(filled.length);
  }
  for (const w of Object.values(weeks)) {
    const s = w.sizes.sort((a, b) => a - b);
    w.medianLines = s[Math.floor(s.length / 2)];
    delete w.sizes;
  }
  return weeks;
}

function transcripts(root, since) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "subagents") walk(p); } else if (e.name.endsWith(".jsonl") && fs.statSync(p).mtimeMs >= since) out.push(p);
    }
  };
  walk(root);
  return out;
}

module.exports = { replies, shape, isPrompt };

if (require.main === module) {
  const arg = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : f; };
  const config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  const weeksBack = Number(arg("weeks", 8));
  const since = Date.now() - weeksBack * 7 * 86400000;
  const opts = { maxLine: Number(arg("max-line", 80)), maxLines: Number(arg("max-lines", 8)) };
  (async () => {
    const all = [];
    for (const f of transcripts(arg("projects", path.join(fs.realpathSync(config), "projects")), since)) all.push(...await replies(f));
    const weeks = shape(all.filter((r) => Date.parse(r.ts) >= since), opts);
    const keys = Object.keys(weeks).sort().slice(-weeksBack);
    if (process.argv.includes("--json")) { console.log(JSON.stringify(Object.fromEntries(keys.map((k) => [k, weeks[k]])), null, 1)); return; }
    console.log(["week      ", "replies", `line>${opts.maxLine}`.padEnd(12), `lines>${opts.maxLines}`.padEnd(12), "median lines"].join("  "));
    for (const k of keys) {
      const w = weeks[k];
      const pct = (n) => `${n} (${Math.round((100 * n) / w.replies)}%)`.padEnd(12);
      console.log([k, String(w.replies).padEnd(7), pct(w.longLine), pct(w.longReply), w.medianLines].join("  "));
    }
  })();
}
