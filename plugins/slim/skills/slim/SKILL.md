---
name: slim
description: Slim the instructions an agent harness loads in every session (CLAUDE.md or AGENTS.md, rules, their imports) without losing a rule - weigh them, sort every block, show the changes, write only on the user's go, prove nothing was lost, weigh again.
argument-hint: "[file or folder to slim]"
---

# Slim

Lighten what every session pays before its first word, and lose no rule.
Resolve `scripts/` from this skill's directory. Run each script with Bash
`run_in_background: true` and read its output when it ends: a foreground
Bash may run in another shell, without the session's environment
(`CLAUDE_CONFIG_DIR`, `CODEX_HOME`) or working directory. `<work>` is a
new scratch folder for this run.
Talk in the conversation language.

In Pi Roam (the `codemode` tool and its `pi__*` namespaces), run the scripts
with a plain `bash` call and pass `--harness pi-roam` every time: `pi` is
another harness, and no option means Claude Code. Instructions written in a
place's Settings load too, but are not files: list them with
`pi__things__workspace__things({ kind: "pi__prompt__instructions" })` and
report them only.

1. **Weigh.** `node scripts/weigh.cjs --save <work>/before.json`. Show its
   table: every file loaded at launch, its size and its share. An argument
   narrows the files to slim; the weighing stays whole. Outside Claude
   Code, add `--harness <codex|pi|omp|pi-roam|profile file>` to every weigh.cjs
   call: it weighs that harness's instruction files and its size cap.
2. **Sort.** Read each file and give every block one destination:
   - stays loaded: a rule every session needs, kept short;
   - skill: a procedure, or a block for one kind of task. It becomes
     `<name>/SKILL.md` in the skills folder of the same scope (Claude
     Code: `<config>/skills/` or `<project>/.claude/skills/`; another
     harness: the skills folder its docs name), its description saying
     when it applies;
   - `paths:` rule, Claude Code only: a block that matters only for
     matching files. It loads after a matching Read, Write or Edit, and
     user-level patterns start from the session's working directory: a
     rule needed before any read stays loaded. Another harness has no
     such rule: the block stays loaded or becomes a skill;
   - evidence: a dated citation, a date, the story of why. It moves word
     for word to `evidence/<file>.md` in a folder the harness never loads:
     under Claude Code, beside `rules/` (`<config>/evidence/` or
     `<project>/.claude/evidence/`), never inside `rules/`, where every
     `.md` loads; elsewhere, beside the instruction file.
   List the duplicates and contradictions between files too, each with
   both passages. Never edit `MEMORY.md`, nor a block a tool generates
   (the GitNexus block between its markers): weigh and report them only.
   A whole file the weighing reports as generated is never edited, its
   generator would undo it. Say so, and slim the sources its comments name
   instead, telling which other harness reads them. No source named: report
   the file only.
3. **Show.** File by file: what moves where, and each rewritten or removed
   sentence beside its original. Write nothing yet. Ask one question for
   the go; the user may validate some files and not others.
4. **Save.** `node scripts/check.cjs save <work> <files to change>`. Exit
   2 names a file with changes not committed, or a generated one: stop there.
5. **Write** only what was validated. Move text word for word. Each
   validated rewrite or removal goes in `<work>/rewrites.json` as
   `{"from": "<original>", "to": "<new, or empty>"}`. Add once, to the
   main instruction file of that scope (`CLAUDE.md`, `AGENTS.md`), one
   line saying where its evidence lives.
6. **Verify.** `node scripts/check.cjs verify <work> --in <evidence dir>
   --in <rules dir> --in <each new skill or rule> --rewrites
   <work>/rewrites.json`. It puts back, as it was, any file with a piece
   found nowhere: report each lost piece in one line, and never write that
   file again another way.
7. **Commit** each changed file in the repository that holds it:
   one commit per file, with the evidence, skill or rule it fed,
   `chore(rules): slim <file>`. `git revert` undoes it. A file outside Git
   keeps its `.slim.bak` copy.
8. **Weigh again.** When the sources of a generated file changed, run first,
   on the user's go, the generator its header names. Then
   `node scripts/weigh.cjs --compare <work>/before.json`. Show before, after
   and the gain. Counts are estimates; under Claude Code,
   `/context` in a fresh session gives the exact one. For stale
   references, suggest `/doctor prompt-audit` (Claude Code 2.1.283 or
   later) in one line.
