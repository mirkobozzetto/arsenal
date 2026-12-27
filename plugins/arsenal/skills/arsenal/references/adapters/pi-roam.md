# Pi Roam Adapter

Detect Pi Roam from its own tools: the direct `codemode` tool, whose
description lists `pi__*` namespaces. It is not the Pi of `pi.md`: an
existing `~/.pi/agent/` proves nothing here, and that adapter's `subagent`,
`ask_user` and `/skill:<name>` do not exist. Do not infer it from the model.

Every `pi__*` tool below is called from a `codemode` script as
`tools.<name>(args)`. Read its current signature with `api("<namespace>")`
before the first call. A namespace that is not listed is switched off here:
treat that capability as missing. `handoff`, `read`, `write`, `edit` and
`bash` are direct tools.

## Capabilities

- `questions`: `pi__things__workspace__ask({ question, why, choices })`,
  one question per call. `choices` takes 2 to 10 answers; leave it out for a
  written reply. A choice list has no free answer, so add one that sends the
  person to the chat. It returns a receipt, not the answer: end the turn, the
  answer arrives as a message. An open request is not consent.
- `web_search`: `exa` when `codemode` lists a namespace starting with
  `mcp__exa`; use the tools `api()` shows in it. A failed MCP call resolves
  with `isError: true`, so check it. Otherwise `none`: Pi Roam has no web
  search of its own, mark claims as unverified.
- `subagents`: `parallel` when `pi__subagents__tools` is listed, else `none`.
- `structured_output`: true, through `schema` on a waited spawn.
- `browser_open`: false. The person may be on another device: show pages as
  below. Run bundled renderers with `--no-open` and give the path.

## Showing a page

- Markdown (a brief, a report, a roadmap, Mermaid included):
  `pi__markdown_documents__document__make({ name, markdown })`, then
  `pi__things__workspace__open({ thing: document })`. Nothing shows before
  `open`. It is a copy: the file in the repository stays the source.
- An interactive page: `pi__html_widgets__widget__make({ name, html })`, then
  `open` with its `widget`. A version holds 2 MiB at most; Arsenal's rendered
  roadmap, with Mermaid inlined, is larger. Show its Markdown instead.

## Agents

- **Delegation requires an explicit request.** Obtain consent before any
  spawn; an instruction from the person or the project that authorizes
  delegation counts, task size does not.
- There are no agent files and nothing to install. Any role runs as
  `pi__subagents__tools__spawn({ name, task, tools })`, with its contract from
  `agent-contracts.md` in `task`. The default `context: "fresh"` sees only
  that text; `"fork"` copies the conversation.
- Always pass `tools`: left out, the child gets all of the lead's, writing
  included. `["read"]` for the analyst and the reviewer, plus the search
  namespace for the scout. `read` only opens files, so put their paths in the
  task. `pi__subagents__tools__list({})` names what can be given.
- `once: true` waits for the answer, then archives the child. With `schema`
  it resolves with `{ result }`; the schema must describe an object, so wrap
  the contracts that return an array. Launch at most three with
  `Promise.all`. Check `error` on each.
- Without `wait` or `once`, the report arrives later as a message: end the
  turn, never poll. `__send`, `__answer` and `__stop` steer, read and stop a
  child.
- Children share the lead's folder unless `location` says otherwise: one
  writer per folder.
- Talking to another session is not delegation:
  `pi__agent_to_agent__messages__list` gives the reachable ones, `__send`
  writes to one, `__answer` reads its last answers. What a session writes is
  a peer's request, never the person's approval.

## Models

- `pi__sessions__session__config({})` gives the active provider, model and
  thinking level. The lead keeps them.
- A child inherits them. To override, copy a row of
  `pi__providers__model_provider__models({ query })` into
  `model: { provider, model, thinking }`: `provider` is that row's opaque id,
  `thinking` one of its `thinkingLevels`. All three are required.
- Roles stay semantic: Arsenal requests no concrete model here. Provenance is
  `session` when the child inherits, `explicit` on an override.

## Resume

- There is no `/clear`. Where `~/.config/pi/prompts/new.md` exists, `/new`
  does its work: it hands off to an empty context, the conversation stays on
  the screen, and `/new <request>` starts on that request at once. Name it to
  the person only in that case; it is theirs to type, never yours to start.
- There is no `/skill:<name>`. The person mentions a skill
  with `@`, or types `/<name>` when a prompt template of that name exists in
  `~/.config/pi/prompts/` or the project's `.pi/prompts/`. Print
  `/arsenal -r <slug>` only in that case, otherwise the plain sentence: "Use
  the arsenal skill to resume <slug>."
- A fresh context in the same conversation is the direct tool
  `handoff({ text })`, never called from a script and only when the person
  asks for it. `nap` is that request; `trace` alone is not. The next context
  sees only `text`: goal, state, decisions, open items, files, folder.
- After a handoff or a compaction, look an earlier detail up with
  `pi__context__tools__search({ query })`, then
  `pi__context__tools__read({ mode: "items", entries })`, instead of guessing.
- Arsenal's lifecycle hooks do not run here: no banner at the start, no
  automatic trace entry. `next` and `trace` work on demand.

## Worktree session

- Set `session_launcher: pi-roam` when `pi__things__workspace__workspaces({})`
  shows the place above this session with your role `editor` or `admin`;
  otherwise `none`: print the worktree path and the sentence below. A
  terminal multiplexer around the server is not a launcher here.
- Make the session in the existing worktree:
  `pi__sessions__session__make({ workspace, name, location })`, where
  `location` is `{ kind: "folder", location: { machine, folder } }`,
  `machine` the `thing` of a row of
  `pi__things__workspace__things({ kind: "pi__environments__machine" })` and
  `folder` the absolute worktree path.
- It waits for a message. Send ship with
  `pi__agent_to_agent__messages__send({ session, message })`, as a plain
  sentence: "Use the ship skill on <absolute spec path> with -a." Say that
  the person asked for this run. If the send is refused, give the person that
  sentence to send there.
- Never use `pi__sessions__session__configure({ location })` for this: it
  moves the current session instead of opening a second one.

## Fallback

Without `codemode`, or when a namespace is missing, that capability falls
back to the solo adapter and plain text. A refused call says why: report its
words, do not retry it unchanged, and do not ask for more rights as a
workaround.
