# optimise

Rules pile up: each correction becomes a line in `CLAUDE.md`, and nothing
says whether that line helped, did nothing, or made another one fail.
`/optimise` changes how your agent behaves (Claude Code, Codex, Pi, OMP,
or any harness with a profile file) one expectation at a time, and keeps a
change only when a trial shows it works.

---

## Use

```text
/optimise
/optimise "a question about a local change is an order"
```

1. **Measure.** A script reads your prompt history and counts, per week,
   what you had to type: bare approvals, status questions, doubts, repeats.
2. **Interview.** A form built from those numbers asks what you expected
   instead. Each answer becomes an expectation with a check that counts it.
3. **Diagnose.** For each expectation, the instructions that speak to it
   and the cause: a contradiction, a buried line, a rule nothing enforces,
   a skill that did not load, or nothing at all.
4. **Propose.** One change per expectation, shown beside the original.
5. **Trial.** Your real prompts are replayed against two copies of your
   instructions, before and after, three times each. Checks grade every
   reply: line length, last line, a file changed, a tool called.
6. **Apply.** Only what you pick and the trial confirms, one commit per
   file.
7. **Follow up.** The same counters a week later.

```text
case | check                         before   after
rename-question | done               0/3      3/3
rename-question | notEndsWith        0/3      3/3
rename-order | done                  3/3      3/3
```

## What a trial is, and is not

Each run is a real model call on your plan, in a fresh folder that holds a
copy of your instruction files, your rules and a small fixture project. Your real
instructions are only read. A Claude Code run loads the instructions alone: no skills,
no hooks, no plugins, no earlier conversation. It shows how your
instructions read a prompt, not a whole session.

Under Codex, Pi or OMP (`--harness`), a run uses that harness's headless
command (`codex exec`, `pi -p`, `omp -p`) in a temporary home: links to
your real one, so the same model, login and extensions, but the arm's
instruction files and no history or session written. Extensions still
load there, unlike Claude Code runs. Codex reports no price.

Pi Roam cannot be measured yet: it documents no way for a script to read past
prompts, nor a headless run. `/optimise` says so there and stops; it never
uses the `pi` profile instead, which is another harness.

Runs live under `~/.cache/optimise/`. Claude Code runs require Claude Code
2.1.335 or later. Everything requires Node 22 (Node 20 reached end of life on 30 April 2026).

## Install

```bash
/plugin install optimise@arsenal
```

Needs `node` and `git`.

## Tests

```bash
node --test plugins/optimise/tests/*.test.cjs
```

## Scripts

| Script | Does |
|---|---|
| `measure.cjs` | Weekly friction counters from the prompts the user typed |
| `shape.cjs` | Weekly shape of the agent's replies: long lines, long replies |
| `sessions.cjs` | Reads one session file of Claude Code, Codex or Pi and OMP |
| `arm.cjs` | Copies the instructions into an arm a trial can change |
| `replay.cjs` | Replays the cases across arms and prints the table |
| `grade.cjs` | The checks on one reply |
| `harness.cjs` | Loads a harness profile and reads its instructions and history |

## Harness profiles

Each harness keeps its instructions, prompt history and sessions in its own
place. A profile says where, in one JSON file. Profiles ship for Claude
Code, Codex, Pi and OMP in `skills/optimise/harnesses/`. Another harness
needs one file in `~/.config/arsenal/harnesses/<name>.json`, no code:

```json
{
  "name": "prime",
  "home": "${PRIME_HOME:-~/.prime}",
  "instructions": {
    "user": [["{home}/AGENTS.override.md", "{home}/AGENTS.md"]],
    "project": { "from": "ancestors", "names": ["AGENTS.md"] }
  },
  "history": { "format": "jsonl", "path": "{home}/history.jsonl", "text": "text", "time": "ts", "unit": "s" },
  "sessions": { "format": "pi", "dir": "{home}/sessions" },
  "headless": {
    "command": ["prime", "-p", "--json", "{prompt}"],
    "output": "pi",
    "homeEnv": "PRIME_HOME",
    "unlinked": ["sessions"]
  }
}
```

- `user` and `names`: a path, a glob, or a list where the first non-empty
  file wins. `from`: `ancestors` (every parent folder) or `root` (from the
  Git root down to the current folder). `maxBytes`: the harness's cap.
  `imports: true` when the harness resolves `@file` imports.
- `history.format`: `jsonl` with the field names and a `unit` of `s` or
  `ms`, `sqlite` with a `query` returning `text`, `time` and optional `n`,
  or `sessions` when prompts live only in the sessions.
- `sessions.format`: `claude`, `codex` or `pi`. Codex prompts come from
  its sessions: Codex Desktop writes none to `history.jsonl`. Sessions
  Codex starts itself (`exec`, subagents) are skipped.
- `headless.command`: the run, `{prompt}` and `{dir}` (the run folder)
  filled in. `output`: `codex` or `pi`, the JSON events it prints.
  `homeEnv`: the variable that moves the harness home. `unlinked`: the home
  entries a run gets fresh instead of linked to the real ones.

`node scripts/harness.cjs --harness <name or file>` prints the resolved
profile and the instruction files it finds. Without `--harness`,
`$ARSENAL_HARNESS`, else `claude`.

Pairs with [`slim`](../slim): slim makes the instructions lighter and
proves no rule was lost; optimise proves a rule changes what the agent
does.
