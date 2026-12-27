const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const SKILL = fs.readFileSync(path.join(__dirname, "../skills/trace/SKILL.md"), "utf8");

test("ends with /clear and the harness's own next command", () => {
  assert.match(SKILL, /End with « Tu peux \/clear\. »/);
  assert.match(SKILL, /`\/next:next` in Claude Code, `\/skill:next` in OMP and Pi, `\$next` in\s+Codex/);
});

test("Pi Roam: offers a new session or a handoff, never starts one", () => {
  const roam = SKILL.slice(SKILL.indexOf("In Pi Roam"));
  assert.match(roam, /no `\/clear`: say « Tu peux ouvrir une nouvelle session, ou me demander\s+un handoff\. »/);
  assert.match(roam, /« Lance le skill next\. »/);
  assert.match(roam, /never call `handoff` from here/);
});
