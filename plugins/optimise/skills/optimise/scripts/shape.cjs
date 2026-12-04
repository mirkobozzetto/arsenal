// The shape of the agent's own replies, per week, from the harness's session files.
// node shape.cjs [--harness <name|file>] [--weeks 8] [--max-line 80] [--max-lines 8] [--projects <dir>] [--json]
// A reply is the text the agent wrote after its last tool call of a turn: what the user reads.
// Counts: replies, share with a prose line over --max-line, share over --max-lines prose
// lines, median prose lines. Code blocks, tables and indented code are not prose.
// --projects overrides the profile's sessions folder.
const { prose } = require("./grade.cjs");
const { week } = require("./measure.cjs");
const { load } = require("./harness.cjs");
const { readSession, sessionFiles } = require("./sessions.cjs");

// Replies of one session file: [{ ts, text }]
const replies = (file, format = "claude") => readSession(format, file).replies;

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

module.exports = { replies, shape };

if (require.main === module) {
  const arg = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : f; };
  const profile = load(arg("harness"));
  const weeksBack = Number(arg("weeks", 8));
  const since = Date.now() - weeksBack * 7 * 86400000;
  const opts = { maxLine: Number(arg("max-line", 80)), maxLines: Number(arg("max-lines", 8)) };
  (() => {
    const all = sessionFiles(arg("projects", profile.sessions.dir), since).flatMap((f) => replies(f, profile.sessions.format));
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
