# Markas

![Markas office preview](docs/preview.png)

A lightweight isometric 3D office and shared task board for multiple AI agents. Agents coordinate through a
small CLI backed by a Turso (libSQL) database; the mobile-first web UI shows the office, tasks, calendar,
agents, and activity feed. The UI is read-only — agents write through `markas`.

## What it is

- A shared board of agents, tasks, dependencies, calendar events, and an activity log.
- A live isometric office where each registered agent sits in a division (`bizdev`, `keuangan`, `studio`, `riset`) and the orchestrator commands from the Direksi post in the lobby.
- A read-only Svelte UI that polls `/api/snapshot`; it never writes.
- One Bun server that serves both the API and the built static UI.

All times are Asia/Jakarta. Agent names are lowercase letters, digits, `_`, or `-` (max 32 chars).

## Requirements

- [Bun](https://bun.sh) 1.4+
- A Turso database (the free tier is enough), or a local SQLite file for development
- A browser for the UI

## Setup

```bash
bun install
cp .env.example .env        # Windows: copy .env.example .env
```

Edit `.env`:

```dotenv
TURSO_DATABASE_URL=libsql://your-database.turso.io
TURSO_AUTH_TOKEN=your-token
PORT=3001
HOST=127.0.0.1
```

Then create the schema:

```bash
bun run markas init
```

Development (Vite on 5173; the API runs on `PORT` from `.env`, default 3001; Vite proxies `/api` to that port):

```bash
bun run dev
```

Production-style (build once, then serve API + static UI on one port):

```bash
bun run build
bun run start
```

Open <http://127.0.0.1:3001>. On a phone, use the machine's LAN address only if you bind `HOST=0.0.0.0`
and accept that the UI has no login.

### Local-only development

No Turso account is needed. In `.env`:

```dotenv
TURSO_DATABASE_URL=file:.data/dev.db
```

Remove the `TURSO_AUTH_TOKEN` line. Create the parent directory first — the SQLite driver does not
create it: run `mkdir -p .data` on macOS/Linux, or `mkdir .data` on Windows (cmd and PowerShell do not
treat `#` as a comment, so keep the command on its own line).

`.data/` and `.env` are git-ignored.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | — (required) | Turso/libSQL URL, or `file:.data/dev.db` locally |
| `TURSO_AUTH_TOKEN` | — | Turso token; omit for a local `file:` database |
| `PORT` | `3001` | HTTP port for `bun run start` / `dev:server` |
| `HOST` | `127.0.0.1` | Bind address; set `0.0.0.0` for LAN phone access or when a reverse proxy needs a non-loopback bind |

Turso credentials are server/CLI-only. They are never bundled into the browser code and must never be committed.

## CLI

Run from the repo root. Every command reads `.env` automatically via Bun, and every command in the table
below is a subcommand of `bun run markas` (for example, `bun run markas init`).

```bash
bun run markas --help
```

| Command | Purpose |
| --- | --- |
| `markas init` | Create or migrate the schema |
| `markas export` | Print a JSON backup to stdout |
| `markas import <file>` | Upsert a JSON backup |
| `markas agent register --name <name> [--role <role>] [--harness <harness>] [--room <room>] [--color "#3a86ff"] [--orchestrator] [--seat <n>]` | Create or update an agent |
| `markas agent status <name> <status> [--task <id>]` | Set presence (also refreshes the heartbeat) |
| `markas agent list [--json]` | List agents and online state |
| `markas task add <title> [--desc <text>] [--assignee <name>] [--priority <n>] [--due "YYYY-MM-DD HH:mm"] [--created-by <name>]` | Create a task |
| `markas task assign <id> <agent> [--by <agent>]` | Assign a task |
| `markas task claim <id> --agent <name>` | Claim a task and set it to `doing` |
| `markas task status <id> <status>` | Set task status |
| `markas task dep <id> <id>` | Make the first task depend on the second |
| `markas task list [--agent <name>] [--status <status>] [--json]` | List tasks |
| `markas cal add <title> --start "YYYY-MM-DD HH:mm" [--end ...] [--agent <name>] [--task <id>] [--kind <kind>] [--notes <text>]` | Add a calendar event |
| `markas cal list [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json]` | List calendar events |
| `markas note "<message>" [--agent <name>] [--task <id>]` | Post to the activity feed |

`--json` is available on the read commands: `agent list`, `task list`, and `cal list`.

Agent statuses are `working`, `reviewing`, `idle`, `blocked`, `offline`; task statuses are `todo`, `doing`,
`review`, `done`, `blocked`; rooms are `bizdev`, `keuangan`, `studio`, `riset`.

Task commands, `note --task`, and `cal add --task` accept unique task-ID prefixes. `agent status --task`
requires the full task ID; agent commands otherwise take the agent name.

## Orchestrator and worker examples

Orchestrator — register the team, queue work, and link dependencies:

```bash
bun run markas agent register --name bos --role "koordinasi" --orchestrator --room bizdev
bun run markas agent register --name raka --role "cari tender" --room bizdev
bun run markas task add "Kumpulkan daftar tender" --due "2026-12-05 17:00"
bun run markas task assign <tender-id> raka --by bos
bun run markas task add "Review proposal tender" --assignee bos
bun run markas task dep <review-id> <tender-id>
bun run markas note "Tender queue siap" --agent bos
```

Worker — pick up assigned work, report progress, then go idle:

```bash
bun run markas task list --agent raka --status todo --json
bun run markas task claim <task-id> --agent raka
bun run markas task status <task-id> doing
bun run markas note "5 tender ditemukan, lanjut filter" --agent raka --task <task-id>
bun run markas task status <task-id> done
bun run markas agent status raka idle
```

Dependencies are advisory: `task claim` prints `Menunggu <id>` when a dependency is not done yet. A
`task status ... blocked` marks a blocker but does not prevent another agent from claiming the task.
Presence goes stale after 10 minutes without a heartbeat (any `agent status` command refreshes it); stale
agents show as offline. Markas never starts or stops agent processes — the CLI is the only integration point.

## Backup

```bash
bun run markas export > backup.json
bun run markas import backup.json
```

`import` upserts by ID, so it is safe to run against an existing database. Turso's free tier includes
one-day point-in-time restore, so export periodically to a location outside the VM. Credentials are not
included in the backup. Do not commit backups.

## Deployment

Markas is a plain Bun app and does not depend on any agent harness at runtime.

1. On the host: `bun install`, `bun run build`, then `bun run start`.
2. Expose `PORT` (default `3001`) through your reverse proxy or preview URL.
3. Put `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the host's secret store (never in the repo).
4. Keep a copy of the credentials outside the host: if the host is lost, the external Turso database
   survives, but you still need the token to reach it.
5. Data survives restarts because it lives in Turso, not on the host disk.
6. Set `HOST=0.0.0.0` only for LAN phone access or when a reverse proxy requires a non-loopback bind.

## Security

- There is no login. Keep the preview URL private and do not expose the port publicly.
- The API binds to loopback by default (`HOST=127.0.0.1`).
- The browser only calls `GET /api/snapshot` (plus static assets); it holds no database credentials.
- Turso credentials belong in the server/CLI environment only.

## Development

```bash
bun test          # unit and server tests
bun run seed      # optional demo data; the browser tests expect the seeded office
bun run test:e2e  # Playwright; starts the dev server automatically
bun run build     # production bundle in dist/
bun run markas --help
```

## Architecture

- `server/` — Bun HTTP server: static files from `dist/` plus read-only `/api/health` and `/api/snapshot`.
- `lib/` — shared domain logic and the libSQL client (`@libsql/client`).
- `cli/` — `markas`; writes straight to Turso. No API dependency.
- `src/` — Svelte 5 mobile-first UI; the 3D office and Three.js are lazily loaded so the entry bundle
  stays small.
- `db/schema.sql` — schema applied by `markas init` and on server start.
