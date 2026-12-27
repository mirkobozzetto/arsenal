---
name: nap
description: Session nap in Claude Code and Pi Roam - save where the session stands with trace, clear it, and resume it with next, with no question and no gesture from anyone.
argument-hint: "[what to continue after the nap]"
---

# Nap

The session saves where it stands, empties its context and wakes up fresh on
the same work. Ask nothing at any step. Resolve `scripts/wake.cjs` from this
skill's directory.

1. Save with the trace skill (`trace:trace`), save mode, without its
   questions and without its closing lines. Text given after `/nap` is the
   `--next` field, word for word. Without it, write the next step yourself.
   In Pi Roam (the `codemode` tool and its `pi__*` namespaces), continue with
   the Pi Roam section below instead of steps 2 to 4.
2. Run `node scripts/wake.cjs --detect` (a normal Bash call).
3. On `none`: end with « Tu peux /clear. » in the conversation language,
   then `/next:next` as the last line. Stop.
4. Otherwise, as the last tool call of the turn, run `node scripts/wake.cjs`
   with Bash `run_in_background: true`: only a background Bash sees the
   session's own terminal. On `paseo`, a normal Bash call instead: it
   returns at once, so no task ends later in the cleared session. Then end the turn with one line, in the
   conversation language: « Sieste : je reprends ensuite <next>. »

Do nothing after that line. Once the turn ends, the wake-up types `/clear`,
then `/next:next resume`: next resumes the newest save and continues its
work, with no question.

## Pi Roam

There is no `/clear`, and a multiplexer found by `wake.cjs` would be a
stranger's terminal: never run it here. The direct tool `handoff` empties the
context and continues the same conversation. The person asking for a nap is
the explicit request that tool requires; never nap on your own.

After the save, as the last tool call of the turn, call `handoff` directly,
not from a `codemode` script. The next context sees only its `text`, so write
there: the goal, the current state, the decisions, the open items, the useful
files, and the project folder. End it with this instruction, filled in:

> From <project folder>, read <absolute path of the next skill's SKILL.md> and
> apply its `resume` mode to the save <its date>. Ask nothing, then continue:
> <the save's next line, word for word>.

Without a `handoff` tool: end by saying, in the conversation language, that a
new session in this folder can pick the save up, then « Lance le skill next. »
as the last line.
