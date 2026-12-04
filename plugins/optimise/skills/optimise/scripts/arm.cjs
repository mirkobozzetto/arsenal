// Copy the instructions a session loads into an "arm": a folder a trial can change freely.
// node arm.cjs <name> [--harness <name|file>] [--from <config dir>] [--style <output style file>]
// Claude Code: <arm>/.claude. Another harness: its user instruction files in <arm>/home.
// Prints the arm's path. The real instructions are only read.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { load, instructionFiles } = require("./harness.cjs");

const ARMS_ROOT = path.join(os.homedir(), ".cache/optimise/arms");

function buildArm(name, from, style, root = ARMS_ROOT, profile = null) {
  if (!/^[\w-]+$/.test(name)) throw new Error("arm name: letters, digits, - and _ only");
  const arm = path.join(root, name);
  fs.rmSync(arm, { recursive: true, force: true });
  if (profile && profile.name !== "claude") {
    const home = { ...profile, home: from, instructions: { ...profile.instructions, user: profile.instructions.user.map((e) => rebase(e, profile.home, from)), project: null } };
    fs.mkdirSync(path.join(arm, "home"), { recursive: true });
    // copyFileSync follows links: a linked instruction file (dotfiles) is never written through.
    for (const file of instructionFiles(home)) {
      const to = path.join(arm, "home", path.relative(from, file));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(file, to);
    }
    return arm;
  }
  fs.mkdirSync(path.join(arm, ".claude/rules"), { recursive: true });
  const claudeMd = path.join(from, "CLAUDE.md");
  if (fs.existsSync(claudeMd)) fs.copyFileSync(claudeMd, path.join(arm, ".claude/CLAUDE.md"));
  const rules = path.join(from, "rules");
  if (fs.existsSync(rules)) fs.cpSync(rules, path.join(arm, ".claude/rules"), { recursive: true, dereference: true });
  if (style) fs.copyFileSync(style, path.join(arm, "style.md"));
  return arm;
}

const rebase = (entry, from, to) => Array.isArray(entry) ? entry.map((e) => rebase(e, from, to)) : path.join(to, path.relative(from, entry));

module.exports = { buildArm, ARMS_ROOT };

if (require.main === module) {
  const arg = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : f; };
  const profile = load(arg("harness"));
  const from = arg("from", profile.home);
  console.log(buildArm(process.argv[2], fs.realpathSync(from), arg("style"), ARMS_ROOT, profile));
}
