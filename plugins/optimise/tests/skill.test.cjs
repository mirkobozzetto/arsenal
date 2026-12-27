const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const SKILL_DIR = path.join(__dirname, "../skills/optimise");
const SKILL = fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");

test("the skill is /optimise and ships the scripts it names", () => {
  assert.match(SKILL, /^---\nname: optimise\n/);
  for (const script of ["measure.cjs", "shape.cjs", "arm.cjs", "replay.cjs", "grade.cjs"]) {
    assert.ok(fs.existsSync(path.join(SKILL_DIR, "scripts", script)), script);
    assert.ok(SKILL.includes(`scripts/${script}`), script);
  }
  assert.match(SKILL, /run_in_background: true/);
});

test("measures, interviews, trials, and writes nothing real before the go", () => {
  for (const step of ["**Measure.**", "**Interview.**", "**Diagnose.**", "**Propose.**", "**Trial.**", "**Apply.**", "**Follow up.**"]) {
    assert.ok(SKILL.includes(step), step);
  }
  assert.match(SKILL, /Never\s+edit the user's real instructions before step 6/);
  assert.match(SKILL, /`after` copy only/);
  assert.match(SKILL, /Price it first/);
  assert.match(SKILL, /ask the go before\s+the batch/);
  assert.match(SKILL, /A change the trial does not confirm is dropped/);
  assert.match(SKILL, /control=<before dir>/);
  assert.match(SKILL, /optimise\/profile\.md/);
  assert.match(SKILL, /git archive HEAD/);
  assert.match(SKILL, /word for word from the user's history/);
  assert.match(SKILL, /second form that refines each answer/);
  assert.match(SKILL, /the\s+user judges, not a check/);
  assert.match(SKILL, /run `\/slim` on each changed\s+file/);
});

test("every check a case may use exists in grade.cjs", () => {
  const { grade } = require(path.join(SKILL_DIR, "scripts/grade.cjs"));
  const example = JSON.parse(SKILL.match(/\n    \{\n[\s\S]*?\n    \}\n/)[0]);
  for (const c of example.cases) assert.doesNotThrow(() => grade("x", [], { ...example.defaults, ...c.expect }));
});

test("Pi Roam: said not measurable, with no profile and never pi's", () => {
  assert.match(SKILL, /Pi Roam \(the `codemode` tool and its `pi__\*` namespaces\) cannot be measured\s+yet/);
  assert.match(SKILL, /stop before step 1\. Never use the `pi`\s+profile or the default one there/);
  assert.ok(!fs.existsSync(path.join(SKILL_DIR, "harnesses/pi-roam.json")));
});
