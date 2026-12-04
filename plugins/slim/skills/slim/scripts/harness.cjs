// Harness profiles: where a coding agent keeps its instructions, its prompt history,
// its sessions, and how it runs without a screen. One JSON file per harness.
// load(<name or file>): a profile file path, else ~/.config/arsenal/harnesses/<name>.json,
// else the bundled one. No name: $ARSENAL_HARNESS, else claude.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BUNDLED = path.join(__dirname, "../harnesses");
const DEFAULT_HARNESS = "claude";
const REQUIRED = ["name", "home", "instructions", "history", "sessions", "headless"];
const UNIT_MS = { ms: 1, s: 1000 };

// ${VAR:-fallback}, then {home}, then a leading ~. The fallback may itself hold {home}.
const expand = (value, env, home) => value
  .replace(/\$\{(\w+):-((?:\{home\}|[^}])*)\}/g, (_, name, fallback) => env[name] || fallback)
  .replace(/\{home\}/g, home)
  .replace(/^~(?=\/|$)/, os.homedir());

const expandAll = (v, env, home) => typeof v === "string" ? expand(v, env, home)
  : Array.isArray(v) ? v.map((x) => expandAll(x, env, home))
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, expandAll(x, env, home)]))
  : v;

function locate(ref, env) {
  if (ref.endsWith(".json") || ref.includes(path.sep)) return path.resolve(ref);
  if (!/^[\w-]+$/.test(ref)) throw new Error(`harness name: letters, digits, - and _ only: ${ref}`);
  const config = env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  for (const dir of [path.join(config, "arsenal/harnesses"), BUNDLED]) {
    const file = path.join(dir, `${ref}.json`);
    if (fs.existsSync(file)) return file;
  }
  throw new Error(`no harness profile "${ref}": add ${path.join(config, "arsenal/harnesses", `${ref}.json`)}`);
}

function load(ref, { env = process.env } = {}) {
  const file = locate(ref || env.ARSENAL_HARNESS || DEFAULT_HARNESS, env);
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  const missing = REQUIRED.filter((k) => raw[k] === undefined);
  if (missing.length) throw new Error(`${file}: missing ${missing.join(", ")}`);
  const home = expand(raw.home, env, "");
  const { headless, ...rest } = raw;
  return { ...expandAll(rest, env, home), home, headless };
}

const nonEmpty = (p) => { try { const s = fs.statSync(p); return s.isFile() && s.size > 0; } catch { return false; } };

// An entry is a path, a glob, or a list of alternatives where the first non-empty file wins.
function pick(entry, base) {
  if (Array.isArray(entry)) {
    const hit = entry.map((e) => path.resolve(base, e)).find(nonEmpty);
    return hit ? [hit] : [];
  }
  const p = path.resolve(base, entry);
  if (!entry.includes("*")) return nonEmpty(p) ? [p] : [];
  return fs.globSync(p).filter(nonEmpty).sort();
}

// Directories a project walk reads, farthest first: every ancestor, or the git root down.
function walk(from, cwd) {
  const dirs = [];
  for (let d = path.resolve(cwd); ; d = path.dirname(d)) {
    dirs.unshift(d);
    if (from === "root" && fs.existsSync(path.join(d, ".git"))) return dirs;
    if (d === path.dirname(d)) return from === "root" ? [path.resolve(cwd)] : dirs;
  }
}

// ponytail: OMP's provider priorities are approximated by alternatives per directory;
// add a walk rule when a harness's real order differs.
function instructionFiles(profile, cwd = process.cwd()) {
  const { user = [], project } = profile.instructions;
  const files = user.flatMap((e) => pick(e, profile.home));
  if (project) for (const dir of walk(project.from, cwd)) for (const e of project.names) files.push(...pick(e, dir));
  return [...new Set(files)];
}

const toMs = (time, unit) => typeof time === "number" ? time * (UNIT_MS[unit] || 1) : Date.parse(time);

// Prompts the user typed: [{ ts (ms), text, n (times typed) }].
function prompts(profile) {
  const h = profile.history;
  if (h.format === "jsonl") {
    const out = [];
    for (const line of fs.readFileSync(h.path, "utf8").split("\n")) {
      let o; try { o = JSON.parse(line); } catch { continue; }
      if (o[h.text] === undefined || o[h.time] === undefined) continue;
      out.push({ ts: toMs(o[h.time], h.unit), text: String(o[h.text]), n: 1 });
    }
    return out;
  }
  if (h.format === "sqlite") {
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(h.path, { readOnly: true });
    try {
      return db.prepare(h.query).all().map((r) => ({ ts: toMs(r.time, h.unit), text: String(r.text), n: r.n ?? 1 }));
    } finally { db.close(); }
  }
  if (h.format === "sessions") {
    const { readSession, sessionFiles } = require("./sessions.cjs");
    return sessionFiles(profile.sessions.dir).flatMap((f) => readSession(profile.sessions.format, f).prompts)
      .map((p) => ({ ts: Date.parse(p.ts), text: p.text, n: 1 }));
  }
  throw new Error(`${profile.name}: unknown history format ${h.format}`);
}

// The headless command, with extra options placed before the prompt.
function headless(profile, vars, extra = []) {
  const command = [...profile.headless.command];
  const at = command.indexOf("{prompt}");
  command.splice(at < 0 ? command.length : at, 0, ...extra);
  return command.map((a) => a.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m));
}

module.exports = { load, instructionFiles, prompts, headless, BUNDLED };

if (require.main === module) {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : undefined; };
  const p = load(arg("harness"));
  console.log(JSON.stringify({ ...p, instructionFiles: instructionFiles(p) }, null, 1));
}
