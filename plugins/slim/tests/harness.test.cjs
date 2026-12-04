const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const test = require("node:test");

const SLIM = path.join(__dirname, "../skills/slim");
const OPTIMISE = path.join(__dirname, "../../optimise/skills/optimise");
const WEIGH = path.join(SLIM, "scripts/weigh.cjs");
const CHECK = path.join(SLIM, "scripts/check.cjs");
const CODEX_CAP = 32768;

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const box = () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "slim-harness-")));
  return { root, home: path.join(root, "home") };
};

const weigh = (cwd, env, ...args) => JSON.parse(execFileSync(process.execPath, [WEIGH, "--json", ...args], {
  cwd, env: { PATH: process.env.PATH, ...env }, encoding: "utf8",
}));

const listed = (report) => report.files.map((f) => [f.real, f.kind]);

// Each skill installs on its own (Codex, Pi): slim carries its own copy of the profiles.
test("slim's harness profiles and loader are the same as optimise's", () => {
  const files = (dir) => fs.readdirSync(dir).sort();
  assert.deepEqual(files(path.join(SLIM, "harnesses")), files(path.join(OPTIMISE, "harnesses")));
  for (const rel of [...files(path.join(OPTIMISE, "harnesses")).map((f) => `harnesses/${f}`), "scripts/harness.cjs"]) {
    assert.equal(fs.readFileSync(path.join(SLIM, rel), "utf8"), fs.readFileSync(path.join(OPTIMISE, rel), "utf8"), rel);
  }
});

test("codex: the AGENTS.md chain from the git root down, and its 32 KiB cap", () => {
  const { root, home } = box();
  const codex = path.join(home, ".codex");
  write(path.join(codex, "AGENTS.md"), "Global rule.\n");
  write(path.join(home, "code/AGENTS.md"), "Above the repo: not read.\n");
  const repo = path.join(home, "code/repo");
  fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
  write(path.join(repo, "AGENTS.md"), `${"x".repeat(CODEX_CAP)}\n`);
  write(path.join(repo, "pkg/AGENTS.override.md"), "Package override.\n");
  write(path.join(repo, "pkg/AGENTS.md"), "Shadowed.\n");
  const env = { HOME: home };
  const report = weigh(path.join(repo, "pkg"), env, "--harness", "codex");
  assert.deepEqual(listed(report), [
    [path.join(codex, "AGENTS.md"), "user"],
    [path.join(repo, "AGENTS.md"), "project"],
    [path.join(repo, "pkg/AGENTS.override.md"), "project"],
  ]);
  assert.deepEqual(report.limit, { bytes: CODEX_CAP, used: CODEX_CAP + 1 + "Package override.\n".length, over: true });
  const table = execFileSync(process.execPath, [WEIGH, "--harness", "codex"], { cwd: path.join(repo, "pkg"), env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
  assert.match(table, /cap 32768 bytes: \d+ used, over by \d+/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("pi: the agent folder's context file and APPEND_SYSTEM.md, then every parent folder", () => {
  const { root, home } = box();
  const agent = path.join(home, ".pi/agent");
  write(path.join(agent, "AGENTS.md"), "Pi user rule.\n");
  write(path.join(agent, "CLAUDE.md"), "Not read: AGENTS.md wins.\n");
  write(path.join(agent, "APPEND_SYSTEM.md"), "Appended.\n");
  write(path.join(home, "code/CLAUDE.md"), "Parent rule.\n");
  write(path.join(home, "code/app/AGENTS.md"), "App rule.\n");
  const report = weigh(path.join(home, "code/app"), { HOME: home }, "--harness", "pi");
  assert.deepEqual(listed(report), [
    [path.join(agent, "AGENTS.md"), "user"],
    [path.join(agent, "APPEND_SYSTEM.md"), "user"],
    [path.join(home, "code/CLAUDE.md"), "project"],
    [path.join(home, "code/app/AGENTS.md"), "project"],
  ]);
  assert.equal(report.limit, undefined);
  fs.rmSync(root, { recursive: true, force: true });
});

test("omp: AGENTS.md and RULES.md, .omp/ first in a folder, and @ imports", () => {
  const { root, home } = box();
  const agent = path.join(home, ".omp/agent");
  write(path.join(agent, "AGENTS.md"), "OMP user rule.\n");
  write(path.join(agent, "RULES.md"), "Sticky rule.\n");
  const repo = path.join(home, "code/repo");
  write(path.join(repo, "AGENTS.md"), "Shadowed by .omp/AGENTS.md.\n");
  write(path.join(repo, ".omp/AGENTS.md"), "Native rule. See @extra.md\n");
  write(path.join(repo, ".omp/extra.md"), "Imported.\n");
  const report = weigh(repo, { HOME: home }, "--harness", "omp");
  assert.deepEqual(listed(report), [
    [path.join(agent, "AGENTS.md"), "user"],
    [path.join(agent, "RULES.md"), "user"],
    [path.join(repo, ".omp/AGENTS.md"), "project"],
    [path.join(repo, ".omp/extra.md"), "project"],
  ]);
  assert.equal(report.total.chars, report.files.reduce((s, f) => s + f.chars, 0));
  fs.rmSync(root, { recursive: true, force: true });
});

test("check proves the files weigh lists for a harness: a lost sentence is put back", () => {
  const { root, home } = box();
  const repo = path.join(home, "repo");
  fs.mkdirSync(repo, { recursive: true });
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo, env: { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: "1" } });
  git("init", "-q");
  const original = "# Rules\n\nAlways run the tests. Never push to main.\n";
  write(path.join(repo, "AGENTS.md"), original);
  git("add", "."); git("commit", "-qm", "rules");
  const files = weigh(repo, { HOME: home }, "--harness", "codex").files.map((f) => f.real);
  assert.deepEqual(files, [path.join(repo, "AGENTS.md")]);
  const work = path.join(root, "work");
  execFileSync(process.execPath, [CHECK, "save", work, ...files], { encoding: "utf8" });
  write(files[0], "# Rules\n\nAlways run the tests.\n");
  const verify = spawnSync(process.execPath, [CHECK, "verify", work], { encoding: "utf8" });
  assert.equal(verify.status, 1);
  assert.match(verify.stdout, /Never push to main/);
  assert.equal(fs.readFileSync(files[0], "utf8"), original);
  fs.rmSync(root, { recursive: true, force: true });
});
