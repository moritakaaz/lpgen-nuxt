# markflow

Purpose. This folder holds all project context for lpgen-nuxt. It's the single place for intent, decisions, specs, and tasks.
Read when. You start work on this project or you need to know why something was built this way.
Do not read when. You only need one specific spec. Open that spec directly instead.

## Map

- `docs/PRD.md`. Vision, users, and features. Read it when you start a new feature or check if a feature still fits the vision.
- `docs/ARCHITECTURE.md`. Stack, libraries, layout, flow, testing, and deploy notes. Read it when you pick a stack or decide where code goes.
- `specs/index.md`. List of all specs plus status. Read it first before you open one spec.
- `specs/_template.md`. Template for a new spec. Use it when you create a spec.
- `TASKS.md`. Active work and progress. A Done line means the docs are in sync with the code.

Synced 2026-12-12. This is the Markflow 0.8.0 minimal set. PRD, architecture, tasks, and specs match the current code.

## Say this to your agent

Hand a new agent the repo link and one of these lines. It reads AGENTS.md first and finds the rest itself.

```text
Clone https://github.com/moritakaaz/lpgen-nuxt, read AGENTS.md, then resume. Tell me where the project stopped and what the next task is.
```

```text
Clone https://github.com/moritakaaz/lpgen-nuxt, read AGENTS.md, resume, then do the next task in TASKS.md.
```

```text
Read AGENTS.md, then <your task>. Follow the work levels, sync the docs, and run doctor before you call it done.
```

## Levels

Work has three levels. Pick the level by scope and risk.

- Level 1 is for a small fix. It needs a code change, a test run, and a Done line in `TASKS.md`. It doesn't need a full spec.
- Level 2 is for a normal feature. It needs a spec, a code change, tests, and a doc sync. It needs a short review.
- Level 3 is for a large or risky feature. It needs a full spec, a review before coding, tests, and evidence. It may need an ADR when it changes architecture.

Onboarding and resume aren't leveled. Onboarding starts a new project. Resume starts a new session.

## Sync is part of done

When code changes, update the docs that describe it. Run doctor. Only then move the task to Done in `TASKS.md`. Doctor needs Node. With no Node, check by hand that every path named in AGENTS.md, this README, and `TASKS.md` exists, and that no placeholder is left.
