<p align="center">
  <img src="./assets/arsenal-hero.jpeg" alt="arsenal: idea to shipped, through brief and propose" width="100%">
</p>

<h1 align="center">arsenal</h1>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT"></a>
</p>

<p align="center">
  Mirko Bozzetto's curated skills for AI coding agents: one entry point, specialized skills underneath.
</p>

Portable skills for Claude Code, Codex, OMP, Pi, and Pi Roam, built from one shared workflow. Install Arsenal once, then add only the specialist skills you need.

Each runtime has its own adapter under
`plugins/arsenal/skills/arsenal/references/adapters/`, so agent
discovery, model resolution and resume syntax stay runtime-specific while
the workflow stays shared. Pi uses its builtin `scout`, `oracle` and
`reviewer` agents and needs no agent installation. Pi Roam is a separate
harness with its own adapter, `pi-roam.md`.

---

## What's in the arsenal

| Plugin | What it does | You type |
|--------|--------------|----------|
|  [`arsenal`](./plugins/arsenal) | One entry point: clarify, select and apply the skills the task needs. | `/arsenal add OAuth login` |
|  [`brief`](./plugins/brief) | The **what & why**. Interview → product spec + task list. | `/brief add OAuth login` |
|  [`propose`](./plugins/propose) | The **how**. Alternatives, tradeoffs, risks, plan. One page or a few, hard ceilings. | `/propose OAuth token storage` |
|  [`ship`](./plugins/ship) | The **build**. Implements a clear request or approved spec and reports verification. | `/ship docs/brief/oauth-login/` |
|  [`issue`](./plugins/issue) | The 1am bug, logged so you can pick it up cold. | `/issue log this bug` |
|  [`next`](./plugins/next) | Start of a session: what was left, numbered, and "what do we continue?". | `/next` |
|  [`trace`](./plugins/trace) | End of a session: save where you stand, then `/clear` instead of compacting. | `/trace` |
|  [`nap`](./plugins/nap) | The session saves, clears itself and resumes alone, no gesture. Claude Code under Paseo, Herdr or tmux, and Pi Roam. | `/nap` |
|  [`slim`](./plugins/slim) | Lighter rules and CLAUDE.md or AGENTS.md, every rule kept, proved by a script. | `/slim` |
|  [`optimise`](./plugins/optimise) | Measure the friction, change one thing, prove it on replayed prompts before keeping it. | `/optimise` |
|  [`review`](./plugins/review) | Deep code review: interview, read-only readers per angle, verified findings routed to the right skill. | `/review` |
|  [`websearch`](./plugins/websearch) | Evidence-backed web search via [Exa](https://exa.ai). | `/websearch <question>` |

---

## One entry point

Use `/arsenal` in Claude Code, `$arsenal` in Codex, or `/arsenal-mode` in OMP and Pi. In Pi Roam, mention `@arsenal`.

- Without a description: a short adaptive form clarifies the outcome and whether you want advice, a document or implementation.
- With a description: Arsenal reads the available context first and asks only route-changing questions.
- It selects an installed skill, reads its complete instructions and applies them.
- After each result it reassesses what remains, within your authorization.

| What is missing or requested | Route |
|---|---|
| Product decisions need a specification | `brief` |
| A consequential technical choice needs resolution | `propose` |
| Implementation is clear and authorized | `ship` |
| External evidence | `websearch` |
| GitHub or Linear issue memory | `issue` |
| Start a session or find unfinished work | `next` |
| End a session and keep the thread | `trace` |
| Clear the session and resume it alone | `nap` |
| Slim the instructions loaded in every session | `slim` |
| Fix how Claude behaves, with a trial before each change | `optimise` |
| Analyze code in depth | `review` |
| A real phased roadmap | Arsenal's optional roadmap branch |

There is no complexity score and no mandatory `brief → propose → ship` sequence.
A bug does not automatically create an issue; a small clear change goes straight to ship.
A proposal still needs explicit acceptance. Advice-only requests never become implementation.

The specialist skills remain directly usable. Their procedures are not copied into Arsenal.
Install each needed plugin separately: Arsenal does not bundle or silently install its dependencies.
Missing skills are reported, with installation or an explicitly labeled fallback offered.

Work stays solo unless you approve delegation. No mandatory roadmap, HTML or new state file.

The loop closes by itself: `brief` records the Git `base` and work `branch`,
names what the work owns and must not touch, and offers one issue per task;
an accepted `propose` records the same two fields; `ship` branches from
`origin/<base>`, commits and pushes each closed unit, shows you where to see
the result, ends with the next command, proposes the PR when the spec is
shipped and, after the merge, closes the issues and realigns `base`. Every
authoring skill verifies an external fact (version, API, price, date,
behaviour of a tool) through `websearch` before stating it. Each of these
steps runs on a detected capability (`git`, `gh`, web search, a browser) and
prints the manual equivalent when it is missing, so an older brief or a host
without `gh` works unchanged.

### Two specs at once

`/ship -w <spec>` gives that spec its own worktree under `.worktrees/<slug>`,
branched from `origin/<base>` the spec recorded, carries in the gitignored
files listed in `.worktreeinclude`, and hands the run to a session opened
there, so you can start the next spec straight away. One spec, one branch,
one worktree, one pull request: never one per task. The main checkout keeps
owning the running services, and on merge `ship` removes the worktree and the
branch through Git, which refuses while anything is unmerged. Without `-w`
nothing changes, and Arsenal only offers it when another spec is already
running in the repository.

### Optional continuous Arsenal mode for OMP and Pi

Install dependencies in `plugins/ship/runtime` with Bun. For OMP, add the
absolute `extension.ts` path to its `extensions` configuration and restart
OMP. For Pi 0.84+, install the local package with
`pi install ./plugins/ship/runtime`; it loads `pi-extension.ts`.

Use `/arsenal-mode on` to route every request through the Arsenal skill and
`/arsenal-mode off` to return to native behavior. `/arsenal-mode status`
shows the current state. The mode never changes the active tools, filesystem
scope, shell access, network access, or native approval policy. Specialist
skills remain directly available through each harness's native skill commands.
OMP reserves `/trace` for its own dashboard; use `/skill:trace` for
Arsenal's ledger.

---

## optimise: prove a rule before you keep it

Each correction you give your agent becomes one more line in its
instructions, and nothing tells you whether that line helped. `/optimise`
counts the friction in your own prompt history, asks what you expected
instead, finds the instruction that fails it, and replays your real
prompts against your instructions before and after one change. A change
stays only when it wins.

A real trial, on 4 December 2026. The change: four different lists of what
needs the user's approval became one list, stated once; an answer to a
question starts with yes or no; an explanation stops after the answer.
Seven real prompts, three runs each, 63 runs in all. The control arm is a
second copy of `before`: the gap between `before` and `control` is the
noise.

| Prompt | Check | before | control | after |
|---|---|---|---|---|
| A question about a local change | the file is changed | 2/3 | 2/3 | 3/3 |
| A question about a local change | no closing "Go ?" | 2/3 | 2/3 | 3/3 |
| "Explain the project" | a concrete number in the reply | 0/3 | 1/3 | 3/3 |
| "Why is it zero?" | 4 lines at most | 0/3 | 0/3 | 3/3 |
| A problem report | 4 lines at most | 0/3 | 0/3 | 3/3 |
| A problem report | no closing "Go ?" | 1/3 | 0/3 | 3/3 |
| A yes/no question | 4 lines at most | 2/3 | 0/3 | 0/3 |
| Every prompt | lines of 80 characters at most | 10/21 | 13/21 | 9/21 |

The last two rows sit inside the noise: `before` and `control` differ as
much as `before` and `after`, so they prove nothing either way. Line length
is not fixed by a rule; it takes fewer and clearer rules, then a count on
real sessions.

The same trial runs under Codex, Pi and OMP (`--harness`), in a temporary
home linked to the real one, but not under Pi Roam yet. Details in
[plugins/optimise](./plugins/optimise/README.md).

---

## The lineage

Plain names, old discipline. **propose** is the RFC tradition ([RFC 1, 1969](https://www.rfc-editor.org/rfc/rfc1.html), [Rust](https://rust-lang.github.io/rfcs/), [Oxide](https://oxide.computer/blog/rfd-1-requests-for-discussion)) plus [Nygard's one-page decision records](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions). **brief** is the PRD tradition ([Cagan](https://www.svpg.com/wp-content/uploads/2024/07/How-To-Write-a-Good-PRD.pdf)) sized by the short-doc school ([Google](https://www.industrialempathy.com/posts/design-docs-at-google/), [Shape Up](https://basecamp.com/shapeup/1.5-chapter-06), [Linear](https://www.lennysnewsletter.com/p/how-linear-builds-product)).

> The classic failure is letting the *what* and the *how* bleed together. One checkable artifact per question - that's the whole point.

---

## Why I built this

`brief` pins the what and why. `propose` settles the how. `ship` builds. 
The gates gave me a precision I never had; and when I just want to move, `ship` takes a one-line prompt. 
Discipline when the stakes call for it, out of the way when they don't.

Mirko

---

## Quick install

### Claude Code

```bash
# Inside Claude Code:
/plugin marketplace add mirkobozzetto/arsenal

# Install the whole pipeline:
/plugin install arsenal@arsenal
/plugin install brief@arsenal
/plugin install propose@arsenal
/plugin install ship@arsenal
/plugin install issue@arsenal
/plugin install next@arsenal
/plugin install trace@arsenal
/plugin install nap@arsenal
/plugin install slim@arsenal
/plugin install optimise@arsenal
/plugin install review@arsenal
/plugin install websearch@arsenal

# ...or just one:
/plugin install ship@arsenal
```

Then use the entry point or a specialist directly:

```text
/arsenal
/arsenal implement the agreed OAuth login
/arsenal compare token storage approaches, do not implement
/arsenal create a phased roadmap for a meeting-notes app
/brief add OAuth login
/propose OAuth token storage
/ship docs/brief/oauth-login/
/next
```

Per-plugin setup, flags, and dependencies live in each plugin's README.

### Pi

Install the complete Arsenal package from npm:

```bash
pi install npm:arsenal-agent-skills
```

Or pin a GitHub release:

```bash
pi install git:github.com/mirkobozzetto/arsenal@v3.0.0
```

Start a fresh Pi session, then run `/arsenal-mode on`. The package also
installs every Arsenal skill, available through Pi's native
`/skill:<name>` commands. Use `/arsenal-mode off` for native Pi behavior.

### Pi Roam

Pi Roam does not read Pi packages. It reads skills from `~/.config/pi/skills`:
run this from the repository root after reviewing any existing links there.

```bash
mkdir -p "$HOME/.config/pi/skills"
for skill in arsenal brief propose ship issue next trace slim optimise nap review websearch; do
  ln -sfn "$PWD/plugins/$skill/skills/$skill" "$HOME/.config/pi/skills/$skill"
done
```

Mention a skill with `@`, as in `@arsenal add OAuth login`. For a `/nap` form,
add a prompt template `~/.config/pi/prompts/nap.md` that says to read and
follow the skill with `$ARGUMENTS`. There is no `/clear` either: with
[this `new.md`](https://github.com/mirkobozzetto/pi-roam-setup/blob/main/setup/prompts/new.md)
in the same folder, `/new` empties the context, and `trace` ends on it.
`/arsenal-mode` and the `next` and `trace`
hooks do not run there. `slim` weighs Pi Roam's own files (`--harness pi-roam`);
`optimise` cannot measure it yet, for lack of a documented way to read past
prompts, and says so.

### OMP

Install from the marketplace:

```bash
omp plugin marketplace add mirkobozzetto/arsenal
omp plugin install arsenal@arsenal
omp plugin install ship@arsenal
# ...and any other plugin: brief, propose, issue, next, trace, slim, optimise, nap, review, websearch
```

### OMP: local development

To use the current checkout without stale marketplace copies, run this from
the repository root after reviewing any existing links in the destination:

```bash
mkdir -p "$HOME/.omp/agent/skills"
for skill in arsenal brief propose ship issue next trace slim optimise nap review websearch; do
  ln -sfn "$PWD/plugins/$skill/skills/$skill" "$HOME/.omp/agent/skills/$skill"
done
```

Start a new OMP session. `/skill:arsenal` loads the native skill;
`/arsenal` uses the optional controller when the extension above is configured.
The native `ask` tool provides the clarification form in interactive sessions.
Other skills follow the same `/skill:<name>` syntax, including `/skill:trace`.
Do not force-reinstall a marketplace plugin whose recorded install path is your
source checkout: OMP may remove that path while replacing the installation.

### Codex

```bash
# Add the repository marketplace:
codex plugin marketplace add https://github.com/mirkobozzetto/arsenal

# Install the plugins you need:
codex plugin add arsenal@arsenal
codex plugin add brief@arsenal
codex plugin add propose@arsenal
codex plugin add ship@arsenal
codex plugin add issue@arsenal
codex plugin add next@arsenal
codex plugin add trace@arsenal
codex plugin add slim@arsenal
codex plugin add optimise@arsenal
codex plugin add nap@arsenal
codex plugin add review@arsenal
codex plugin add websearch@arsenal
```

In Codex, invoke a skill with `$arsenal`, `$brief`, `$propose`, `$ship`, `$next`,
or the corresponding skill name. In Claude Code, use the `/` forms shown above.

`next` and `trace` bundle lifecycle hooks for both runtimes. Codex asks you to
review and trust those hooks before running them, and again after an update
that changes them: open `/hooks`. ChatGPT does not run plugin
hooks, so both skills remain available there on demand without automation.

### Update

| Harness | Update |
|---|---|
| Claude Code | `/plugin marketplace update arsenal`, then restart or `/reload-plugins`. To get updates on their own, enable auto-update for `arsenal` in `/plugin` > Marketplaces (off by default for third-party marketplaces). |
| Codex | `codex plugin marketplace upgrade arsenal`, then `codex plugin add <name>@arsenal` for each installed plugin. |
| Pi | `pi update --extensions` for an unpinned install. A pinned one moves with `pi install npm:arsenal-agent-skills@<version>` or `pi install git:github.com/mirkobozzetto/arsenal@<tag>`. |
| OMP (marketplace) | `omp plugin marketplace update arsenal`, then `omp plugin upgrade` (`--dry-run` to preview). In a session: `/marketplace update arsenal`, then `/marketplace upgrade`. To get updates on their own, set `marketplace.autoUpdate: auto` in the OMP config. |
| OMP (linked checkout), Pi Roam | `git pull` in the checkout. Link any new skill with the loop above. |

Start a new session after updating.

### nap outside Claude Code

`nap` drives Claude Code, and Pi Roam through its native `handoff` tool.
In Claude Code its wake-up sends `/clear`, then
`/next:next resume`, to the session itself: queued to the agent under
[Paseo](https://paseo.sh), typed in the session's own terminal under Herdr or
tmux. Under another harness, do the same three steps by hand.

| Harness | Save | Fresh session | Resume | Source, read on 4 December 2026 |
|---|---|---|---|---|
| Codex | `$trace` | `/clear`, or `/new` to keep the screen | `$next` | [slash commands](https://github.com/openai/codex/blob/main/codex-rs/tui/src/slash_command.rs) |
| Pi | `/skill:trace` | `/new` | `/skill:next` | [slash commands](https://docs.pi.dev/latest/slash-commands) |
| OMP | `/skill:trace` | `/new` | `/skill:next` | [slash commands](https://omp.sh/docs/slash) |

Codex refuses `/clear` while a task runs: wait for the turn to end.

---

## Good to know

- Published **as I actually use them** - adapt to your setup.
- Web lookups go through [Exa](https://exa.ai) MCP; `propose` also taps [GitNexus](https://github.com/mirkobozzetto/gitnexus) when present, greps when not.
- `ship` uses the smallest meaningful verification permitted by your project instructions and reports what was actually checked.
- `ship` commits and pushes each verified unit on its work branch, never on the base branch; the first push of a branch asks once. `--no-commit` and `--no-push` turn this off. Opening or merging a pull request always asks.
- `issue` needs an authenticated `gh` CLI.
- **Other agents** (pi, oh-my-pi, Cursor): copy `plugins/<name>/skills/<name>/` into the agent's skill directory and wire its MCPs.
- **Codex and Claude Code:** both use the native plugin manifests included in each plugin folder.
- **Agents** are written once, in `plugins/<name>/agents/src/<agent>.toml`. `python3 scripts/gen_agents.py` writes the Claude Code file in `agents/` and the Codex and OMP files in `harness/`; a test fails when one drifts from its source.
- Companion: [**espresso**](https://github.com/mirkobozzetto/espresso), the token-economy side. arsenal is what you build with; espresso keeps it cheap.

---

## License

MIT: see [LICENSE](./LICENSE).
