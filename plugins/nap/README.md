# nap

`/nap` lets a Claude Code or Pi Roam session take a nap and wake up fresh: it saves
where it stands, empties its context, and picks the same work back up, with
no question and no gesture from anyone.

It chains three steps you would otherwise type yourself: `trace` saves the
session, `/clear` empties it, `/next:next resume` picks the newest save up
and continues its work, with no question.

---

## Use

```text
/nap
/nap finish T02, then open the PR
```

Without text, trace writes the next step itself. With text, that text is the
save's `next` line, word for word. `/nap:nap` works too.

In Pi Roam nothing is typed: after the save, the session calls the native
`handoff` tool, which restarts the same conversation on a fresh context, and
that context resumes the save with `next`. The rest of this page is about
Claude Code.

Once the turn ends, a small waker types in the session's own terminal, or
queues the messages to its Paseo agent:

| Multiplexer | Detected by | Typed |
|---|---|---|
| Paseo | `PASEO_AGENT_ID`, checked first | `paseo send --behavior queue` of `/clear`, then of the message « Lance le skill next:next resume. » (only `/clear` is known to run as a slash command there) |
| Herdr app | `HC_TERMINAL_ID` | `/clear` key by key, then the message « Lance le skill next:next resume. » (`hc send` never runs a slash command) |
| herdr | `HERDR_ENV=1` | `/clear`, then `/next:next resume` in the Claude pane |
| tmux | `TMUX` | `/clear`, then `/next:next resume` in the Claude pane |
| none | | nothing: the answer ends with « Tu peux /clear. » and `/next:next` |

It waits for the real end of the turn (two quiet polls in a row: one can fall
between two tool calls). Paseo and Herdr report whether Claude is working;
under tmux the pane counts as busy while Claude's spinner keeps redrawing it.
It never types into a terminal that does not run Claude, such as a command
shell, and sends nothing to a Paseo agent that is not Claude or not idle.
Nothing waits for a question on screen: `resume` tells next to skip it.
Without a save to resume, next shows its list and you choose.

The waker runs from a background Bash, the only one that sees the session's
own terminal, in its own process session so the `/clear` it types does not
end it.

---

## Install

```bash
/plugin install trace@arsenal
/plugin install next@arsenal
/plugin install nap@arsenal
```

Needs `node`, plus `paseo`, `hc`, `herdr` or `tmux` for the automatic
wake-up.
The wake-up drives Claude Code only. The main README gives the same steps by hand for Codex,
Pi and OMP ([nap outside Claude Code](../../README.md#nap-outside-claude-code)).

## Tests

```bash
node --test plugins/nap/tests/*.test.cjs
```

Fake `hc`, `herdr`, `tmux` and `paseo` stand in for the real ones; no real
terminal or agent is touched.
