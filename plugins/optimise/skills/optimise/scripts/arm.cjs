// Copy the instructions a session loads into an "arm": a folder a trial can change freely.
// node arm.cjs <name> [--from <config dir>] [--style <output style file>]
// Prints the arm's path. The real instructions are only read.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ARMS_ROOT = path.join(os.homedir(), ".cache/optimise/arms");

function buildArm(name, from, style, root = ARMS_ROOT) {
  if (!/^[\w-]+$/.test(name)) throw new Error("arm name: letters, digits, - and _ only");
  const arm = path.join(root, name);
  fs.rmSync(arm, { recursive: true, force: true });
  fs.mkdirSync(path.join(arm, ".claude/rules"), { recursive: true });
  const claudeMd = path.join(from, "CLAUDE.md");
  if (fs.existsSync(claudeMd)) fs.copyFileSync(claudeMd, path.join(arm, ".claude/CLAUDE.md"));
  const rules = path.join(from, "rules");
  if (fs.existsSync(rules)) fs.cpSync(rules, path.join(arm, ".claude/rules"), { recursive: true, dereference: true });
  if (style) fs.copyFileSync(style, path.join(arm, "style.md"));
  return arm;
}

module.exports = { buildArm, ARMS_ROOT };

if (require.main === module) {
  const arg = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : f; };
  const from = arg("from", process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"));
  console.log(buildArm(process.argv[2], fs.realpathSync(from), arg("style")));
}
