const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");
const test = require("node:test");

const WAKE = path.join(__dirname, "../skills/nap/scripts/wake.cjs");
const FAKE = path.join(__dirname, "fake-mux.cjs");
const TICK_MS = "5";
const HC_TERMINAL = "t4h";
const HERDR_PANE = "w1:p2";
const TMUX_PANE = "%3";
const PASEO_AGENT = "agent-7";
// A pause between two tool calls: idle once, then working again.
const TURN = ["working", "idle", "working", "idle", "idle"];
const QUERIES = /^(hc ls|hc read|herdr pane get|herdr pane read|tmux capture-pane|paseo inspect)/;

const MUX = {
  "herdr-app": { HC_TERMINAL_ID: HC_TERMINAL },
  herdr: { HERDR_ENV: "1", HERDR_PANE_ID: HERDR_PANE },
  tmux: { TMUX: "/tmp/tmux-501/default,1,0", TMUX_PANE },
  paseo: { PASEO_AGENT_ID: PASEO_AGENT },
};

function sandbox(env, scenario = {}, tick = TICK_MS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arsenal-nap-"));
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  fs.chmodSync(FAKE, 0o755);
  for (const name of ["hc", "herdr", "tmux", "paseo"]) fs.symlinkSync(FAKE, path.join(bin, name));
  const stateFile = path.join(dir, "state.json");
  const nextShown = env.HC_TERMINAL_ID ? "Lance le skill next:next resume." : "/next:next resume";
  const state = {
    target: HC_TERMINAL,
    queue: [...TURN],
    afterClear: [],
    afterNext: ["working", "working"],
    nextShown,
    screen: "",
    tick: 0,
    log: [],
    ...scenario,
  };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  return {
    env: {
      PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`,
      FAKE_STATE: stateFile,
      NAP_TICK_MS: tick,
      ...env,
    },
    log: () => JSON.parse(fs.readFileSync(stateFile, "utf8")).log,
  };
}

function wake(env, scenario, args = []) {
  const box = sandbox(env, scenario);
  // Under Paseo the launcher returns at once: run the waker itself.
  if (env.PASEO_AGENT_ID && !args.length) args = ["--run", "paseo", env.PASEO_AGENT_ID];
  const out = execFileSync(process.execPath, [WAKE, ...args], { env: box.env, encoding: "utf8" });
  const log = box.log();
  return { out, log, typed: log.filter((l) => !QUERIES.test(l)) };
}

const lastQuery = (log) => log.map((l, i) => (QUERIES.test(l) ? i : -1)).filter((i) => i >= 0);

test("detects the multiplexer the session runs in", () => {
  for (const [name, env] of Object.entries(MUX)) {
    assert.equal(wake(env, {}, ["--detect"]).out.trim(), name);
  }
  assert.equal(wake({}, {}, ["--detect"]).out.trim(), "none");
});

test("Herdr app: /clear key by key, then next resume as a message, in the session terminal", () => {
  const { typed, log } = wake(MUX["herdr-app"]);
  assert.deepEqual(typed, [
    `hc keys ${HC_TERMINAL} / c l e a r enter`,
    `hc send ${HC_TERMINAL} Lance le skill next:next resume.`,
  ]);
  assert.ok(!log.some((l) => l.includes("t-cmd")));
});

test("old herdr: /clear and /next:next resume typed in the Claude pane", () => {
  const { typed } = wake(MUX.herdr);
  const type = (text) => [`herdr pane send-text ${HERDR_PANE} ${text}`, `herdr pane send-keys ${HERDR_PANE} Enter`];
  assert.deepEqual(typed, [...type("/clear"), ...type("/next:next resume")]);
});

test("tmux: /clear and /next:next resume typed in the Claude pane", () => {
  const { typed } = wake(MUX.tmux);
  const type = (text) => [`tmux send-keys -t ${TMUX_PANE} -l ${text}`, `tmux send-keys -t ${TMUX_PANE} Enter`];
  assert.deepEqual(typed, [...type("/clear"), ...type("/next:next resume")]);
});

test("Paseo wins over a TMUX inherited from the shell that started its daemon", () => {
  assert.equal(wake({ ...MUX.tmux, ...MUX.paseo }, {}, ["--detect"]).out.trim(), "paseo");
});

test("Paseo: /clear, then next resume as a message, both queued to the agent", () => {
  const { typed } = wake(MUX.paseo);
  const send = (text) => `paseo send ${PASEO_AGENT} --behavior queue --no-wait ${text}`;
  assert.deepEqual(typed, [send("/clear"), send("Lance le skill next:next resume.")]);
});

// A background Bash that ends after the /clear starts one more turn in the
// fresh session: under Paseo the launcher must return before anything is sent.
test("Paseo: the launcher returns at once, the waker still sends both", async () => {
  const box = sandbox(MUX.paseo, {}, "20");
  const out = execFileSync(process.execPath, [WAKE], { env: box.env, encoding: "utf8" });
  assert.match(out, /armed/);
  assert.deepEqual(box.log().filter((l) => !QUERIES.test(l)), []);
  for (const end = Date.now() + 10000; Date.now() < end; ) {
    if (box.log().some((l) => l.includes("next:next resume"))) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.fail(box.log().join("\n"));
});

test("Paseo: nothing sent to an agent that is not Claude or not idle", () => {
  for (const scenario of [{ provider: "codex" }, { queue: Array(130).fill("error") }]) {
    const { typed, out } = wake(MUX.paseo, scenario);
    assert.deepEqual(typed, []);
    assert.match(out, /never went quiet, nothing typed/);
  }
});

test("waits for the real end of the turn, not a pause between tool calls", () => {
  for (const env of Object.values(MUX)) {
    const { log } = wake(env);
    const clear = log.findIndex((l) => l.includes("/clear") || l.includes("c l e a r"));
    assert.ok(clear > lastQuery(log)[TURN.length - 1], log.join("\n"));
  }
});

test("never types into the cmd shell, even when pointed at it", () => {
  const { typed, out } = wake({ HC_TERMINAL_ID: "t-cmd" });
  assert.deepEqual(typed, []);
  assert.match(out, /nothing typed/);
});

test("without a multiplexer nothing is typed", () => {
  const { log, out } = wake({});
  assert.deepEqual(log, []);
  assert.match(out, /no multiplexer/);
});

test("survives the /clear it types, even when its launcher is killed", async () => {
  const box = sandbox(MUX["herdr-app"], { afterClear: Array(20).fill("working") }, "20");
  const launcher = spawn(process.execPath, [WAKE], { env: box.env, detached: true, stdio: "ignore" });
  const until = async (done, ms = 10000) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      if (done(box.log())) return true;
      await new Promise((r) => setTimeout(r, 5));
    }
    return false;
  };
  assert.ok(await until((log) => log.some((l) => l.includes("c l e a r"))));
  assert.ok(!box.log().some((l) => l.includes("next:next")));
  process.kill(-launcher.pid, "SIGKILL");
  assert.ok(await until((log) => log.includes(`hc send ${HC_TERMINAL} Lance le skill next:next resume.`)), box.log().join("\n"));
});
