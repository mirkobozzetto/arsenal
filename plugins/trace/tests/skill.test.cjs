const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const SKILL = fs.readFileSync(path.join(__dirname, "../skills/trace/SKILL.md"), "utf8");

test("ends with /clear and the harness's own next command", () => {
  assert.match(SKILL, /End with « Tu peux \/clear\. »/);
  assert.match(SKILL, /`\/next:next` in Claude Code, `\/skill:next` in OMP and Pi, `\$next` in\s+Codex/);
});

test("Pi Roam: offers /new where it exists, else a new session or a handoff, never starts one", () => {
  const roam = SKILL.slice(SKILL.indexOf("In Pi Roam"));
  assert.match(roam, /`new\.md` in `~\/\.config\/pi\/prompts\/`.*`\/new lance le skill next` as the last line/s);
  assert.match(roam, /Without it, say « Tu peux\s+ouvrir une nouvelle session, ou me demander un handoff\. »/);
  assert.match(roam, /« Lance le\s+skill next\. »/);
  assert.match(roam, /never call `handoff`\s+from here/);
});
