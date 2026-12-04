// Friction counters from the prompt history, per week (Monday, UTC).
// node measure.cjs [--harness <name|file>] [--weeks 8] [--history <file>] [--signals <file.json>] [--json]
// The harness profile says where the prompts live; --history overrides its file.
// Counts only what the human typed: slash commands, shell escapes and prompts
// sent by other sessions or hooks are skipped.
// A signals file overrides the defaults: { "skip": "<regex>", "counters": { "<name>": "<regex>" } }.
const fs = require("node:fs");
const { load, prompts } = require("./harness.cjs");

const BUILT_IN_SKIP = /^(<|\/|!|\[\{)/;
const DEFAULTS = {
  skip: "",
  counters: {
    go: "^(go|oui|ok|yes|vas[- ]y|continue|on continue|do it|go ahead|proceed)\\b.{0,24}$",
    status: "(on en est o[uù]|[çc]a avance|tu fais quoi|tu as fait quoi|where are we|any progress|what are you doing|status \\?)",
    doubt: "(tu es s[uû]r|t.es s[uû]r|tu as v[ée]rifi[ée]|are you sure|did you (check|verify))",
    repeat: "(je t.ai d[ée]j[àa] dit|je te l.ai dit|arr[êe]te d.attendre|me demande pas|i (already )?told you|stop asking|as i said)",
    swear: "\\b(putain|merde|bordel|fait chier|saoule|wtf|fuck\\w*|damn)\\b",
    explain: "\\b(explique|pourquoi|c.est quoi|je pige pas|je comprends pas|explain|why|i don.t (get|understand))\\b",
  },
};

function week(ts) {
  const d = new Date(ts);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// rows: [{ ts (ms), text, n }]. n counts a prompt typed n times.
// ponytail: OMP stores a repeated prompt once, at its last date: all n land in that week.
function measure(rows, signals = DEFAULTS) {
  const skip = signals.skip ? new RegExp(signals.skip, "i") : null;
  const counters = Object.entries(signals.counters).map(([name, re]) => [name, new RegExp(re, "i")]);
  const weeks = {};
  for (const { ts, text: raw, n = 1 } of rows) {
    const text = String(raw || "").trim();
    if (!text || BUILT_IN_SKIP.test(text) || (skip && skip.test(text))) continue;
    const w = (weeks[week(ts)] ||= { messages: 0 });
    w.messages += n;
    for (const [name, re] of counters) if (re.test(text)) w[name] = (w[name] || 0) + n;
  }
  return weeks;
}

module.exports = { measure, week, DEFAULTS };

if (require.main === module) {
  const arg = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : f; };
  const profile = load(arg("harness"));
  if (arg("history")) profile.history.path = arg("history");
  const signals = arg("signals") ? { ...DEFAULTS, ...JSON.parse(fs.readFileSync(arg("signals"), "utf8")) } : DEFAULTS;
  const all = measure(prompts(profile), signals);
  const keys = Object.keys(all).sort().slice(-Number(arg("weeks", 8)));
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(Object.fromEntries(keys.map((k) => [k, all[k]])), null, 1));
  } else {
    const cols = Object.keys(signals.counters);
    console.log(["week      ", "messages", ...cols.map((c) => c.padEnd(11))].join("  "));
    for (const k of keys) {
      const w = all[k];
      const cell = (n = 0) => `${n} (${Math.round((1000 * n) / w.messages) / 10}%)`.padEnd(11);
      console.log([k, String(w.messages).padEnd(8), ...cols.map((c) => cell(w[c]))].join("  "));
    }
  }
}
