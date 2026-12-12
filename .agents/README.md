# Agent skills

Tool-agnostic runbooks for multi-step tasks that come up repeatedly in Hevelius development
(adding an API-backed feature end to end, syncing the OpenAPI spec, cutting a release, deploying,
reviewing a PR, etc.). They are plain markdown so any AI coding assistant can read them,
independent of whatever skill/rule mechanism a particular tool uses.

Add one whenever a non-trivial task gets done a second time, instead of leaving the steps to be
re-derived from memory or chat history.

## Format

Each skill gets its own directory, named after the skill in kebab-case, containing a `SKILL.md`:

```
.agents/
  README.md            <- this file
  add-api-feature/
    SKILL.md
  cut-release/
    SKILL.md
    checklist.sh
```

A separate directory per skill (rather than one flat `<task>.md` file) leaves room for a skill to
bring its own helper scripts or other auxiliary files alongside `SKILL.md`.

Start `SKILL.md` with a short YAML front matter block, so tools that index skills (e.g. Claude
Code) can pick it up without further translation:

```markdown
---
name: add-api-feature
description: One sentence on what the skill does and when to use it.
---
```

Keep the body short:

- What the task is and when to use it
- The concrete steps, including exact commands (`npm run build`, `npm test -- --no-watch`,
  `npm run lint`, `npm run sync-openapi`, ...)
- Whether the task also touches the backend (`hevelius-backend`), and if so which side goes first
- Links back to the relevant source (`AGENTS.md`, `doc/*.md`, `.cursor/rules/*.mdc`, a GitHub
  issue) instead of re-explaining things that live there already

## Skills

| Skill | Purpose |
|-------|---------|
| _none yet_ | |

Add a row here when you add a skill.

## Tool-specific mechanisms

Tool-specific skill or rule mechanisms (e.g. Claude Code's `.claude/skills/`, Cursor's
`.cursor/rules/`) should point into this directory rather than duplicating its content.
