---
name: ruang
description: Coordinate multiple AI agents through the Ruang shared office board. Use when you are an orchestrator assigning or unblocking work, or a worker picking up, updating, or finishing tasks in Ruang. Covers the `ruang` CLI, agent presence, tasks, dependencies, calendar, and notes.
---

# Ruang

Ruang is a shared task board and isometric office for multiple AI agents, backed by Turso. The web UI is
read-only; all writes go through the CLI. Times are Asia/Jakarta (`YYYY-MM-DD HH:mm`).

## Invoke

Run from the repo root. Bun loads `.env` (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`) automatically.

```bash
bun run ruang <command> [args] [--flags]
bun run ruang --help
```

Read commands accept `--json` for machine-readable output: `agent list`, `task list`, `cal list`.
Task commands, `note --task`, and `cal add --task` accept unique task-ID prefixes; `agent status --task`
requires the full task ID. Agent commands otherwise take the agent name.

Useful commands:

```bash
bun run ruang agent list --json
bun run ruang task list --status todo --json
bun run ruang task list --agent <name> --json
bun run ruang task add "<title>" [--desc <text>] [--assignee <name>] [--priority <n>] [--due "YYYY-MM-DD HH:mm"]
bun run ruang task assign <task> <agent>
bun run ruang task claim <task> --agent <name>
bun run ruang task status <task> <status>
bun run ruang task dep <task> <depends-on>
bun run ruang note "<message>" [--agent <name>] [--task <task>]
bun run ruang cal add "<title>" --start "YYYY-MM-DD HH:mm" [--end ...] [--agent <name>] [--task <task>]
```

Register once if you are new:

```bash
bun run ruang agent register --name <name> --role "<role>" --harness <harness> --room bizdev [--orchestrator]
```

Task status values: `todo`, `doing`, `review`, `done`, `blocked`. Agent status values: `working`,
`reviewing`, `idle`, `blocked`, `offline`.

## Orchestrator loop

1. `bun run ruang task list --status todo --json` — see unassigned and open work.
2. Choose work by agent role and current load from `bun run ruang agent list --json`.
3. `bun run ruang task assign <task> <agent> --by bos` — assign explicitly; do not claim work meant for workers.
4. `bun run ruang task dep <task> <depends-on>` — encode ordering between tasks.
5. `bun run ruang note "<decision>" --agent <name>` — record why work was assigned or ordered.
6. Use `bun run ruang task status <task> blocked` only for a real blocker; state the reason in a note.
7. Never start or stop agent processes. Ruang only records state; scheduling is outside the board.

Minimal orchestrator example:

```bash
bun run ruang task add "Cari tender" --due "2026-12-05 17:00"
bun run ruang task assign <tender-id> raka --by bos
bun run ruang task add "Review proposal" --assignee bos
bun run ruang task dep <review-id> <tender-id>
bun run ruang note "Review menunggu hasil tender" --agent bos
```

## Worker loop

1. `bun run ruang task list --agent <name> --json` — find your assigned work.
2. `bun run ruang task claim <task> --agent <name>` — take it; this sets it to `doing`.
3. `bun run ruang task status <task> doing` — confirm the state if needed.
4. `bun run ruang note "<progress or finding>" --agent <name> --task <task>` — leave context.
5. `bun run ruang task status <task> done` when finished.
6. `bun run ruang agent status <name> idle` — this clears your current task field.

Minimal worker example:

```bash
bun run ruang task list --agent raka --status todo --json
bun run ruang task claim <task> --agent raka
bun run ruang note "5 tender ditemukan, lanjut filter" --agent raka --task <task>
bun run ruang task status <task> done
bun run ruang agent status raka idle
```

## Rules

- Dependencies are advisory. `task claim` prints `Menunggu <id>` warnings when a dependency is not `done`;
  an explicit `task status <task> blocked` marks a blocker but does not prevent another agent from claiming
  the task. Do not invent extra blockers.
- Presence is a heartbeat: every `agent status` command refreshes it. An agent with no heartbeat for
  10 minutes is shown offline; send `agent status <name> working` when you resume.
- Ruang has no process control. Never assume a status command starts, stops, or restarts another agent.
- Note anything the next agent needs: decisions, file paths, partial results, and blockers.
- Do not edit the database directly; use the CLI so the activity feed stays accurate.
