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

For the complete install, environment, CLI, private-data, Telegram, and troubleshooting guide for
agents, see [AGENTS.md](AGENTS.md).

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

Generate the private-data key once, then copy the printed line into `.env`:

```bash
bun run secret:key
```

For private agent settings/secrets, you can create a second Turso database and set its URL/token. Both
are still Turso, so they survive machine restarts; the second database only separates permissions. If
they are unset, the private tables share the board database — still durable, but agents holding the board
token can read or tamper with those rows (the values remain encrypted). The server prints a warning:

```dotenv
MARKAS_PRIVATE_DATABASE_URL=libsql://your-private-database.turso.io
MARKAS_PRIVATE_AUTH_TOKEN=your-private-token
```

Then create the schemas:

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

For private agent settings/secrets in local development, add a generated key:

```bash
bun run secret:key
```

Copy the printed `MARKAS_SECRET_KEY=...` into `.env`. Without it, the public board still works but
the private agent API and Telegram are disabled.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | — (required) | Turso/libSQL URL, or `file:.data/dev.db` locally |
| `TURSO_AUTH_TOKEN` | — | Turso token; omit for a local `file:` database |
| `MARKAS_PRIVATE_DATABASE_URL` | `TURSO_DATABASE_URL` | Optional: separate database for private settings/secrets; use a second Turso database for isolation |
| `MARKAS_PRIVATE_AUTH_TOKEN` | `TURSO_AUTH_TOKEN` | Optional: token for the private database |
| `MARKAS_SECRET_KEY` | — | 32-byte base64url key from `bun run secret:key`; required for the private API and Telegram |
| `TELEGRAM_BOT_TOKEN` | — | Optional; overrides the bot token stored by `markas telegram setup` |
| `TELEGRAM_CHAT_ID` | — | Optional; overrides the allowlisted chat id stored in the private database |
| `PORT` | `3001` | HTTP port for `bun run start` / `dev:server` |
| `HOST` | `127.0.0.1` | Bind address; set `0.0.0.0` for LAN phone access or when a reverse proxy needs a non-loopback bind |

Agent machines also need:

| Variable | Default | Purpose |
| --- | --- | --- |
| `MARKAS_SERVER_URL` | `http://127.0.0.1:$PORT` | Base URL of the Markas server for private CLI commands |
| `MARKAS_AGENT_TOKEN` | — | Per-agent bearer token printed by `markas agent token <name>` |

The board token is used by agents for board commands. The private-database token and `MARKAS_SECRET_KEY`
are server-only and must never be shipped to agent processes. Credentials are never bundled into the
browser code and must never be committed.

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
| `markas agent token <name>` | Rotate and print the agent's private API token (server only) |
| `markas task add <title> [--desc <text>] [--assignee <name>] [--priority <n>] [--due "YYYY-MM-DD HH:mm"] [--created-by <name>]` | Create a task |
| `markas task assign <id> <agent> [--by <agent>]` | Assign a task |
| `markas task claim <id> --agent <name>` | Claim a task and set it to `doing` |
| `markas task status <id> <status>` | Set task status |
| `markas task dep <id> <id>` | Make the first task depend on the second |
| `markas task list [--agent <name>] [--status <status>] [--json]` | List tasks |
| `markas cal add <title> --start "YYYY-MM-DD HH:mm" [--end ...] [--agent <name>] [--task <id>] [--kind <kind>] [--notes <text>]` | Add a calendar event |
| `markas cal list [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json]` | List calendar events |
| `markas config get` | Print this agent's private settings JSON |
| `markas config set` | Replace private settings from JSON on stdin |
| `markas secret list [--json]` | List secret names/types (never values) |
| `markas secret set <name> [--type <type>]` | Store a secret from stdin |
| `markas secret get <name>` | Reveal this agent's own secret |
| `markas secret rm <name>` | Delete a secret |
| `markas message send <agent> "<body>" [--request <id>]` | Send a private message to another agent |
| `markas message inbox [--status new\|read] [--json]` | Read this agent's inbox |
| `markas message read <id>` | Mark a message read |
| `markas request list [--status <status>] [--json]` | List user requests (orchestrator only) |
| `markas request status <id> <status>` | Update a request status (orchestrator only) |
| `markas telegram setup --chat <id>` | Store the bot token from stdin (server only) |
| `markas telegram send "<body>" [--request <id>]` | Queue a Telegram reply (orchestrator only) |
| `markas note "<message>" [--agent <name>] [--task <id>]` | Post to the activity feed |

`--json` is available on the read commands: `agent list`, `task list`, `cal list`, `secret list`,
`message inbox`, and `request list`.

Private commands (`config`, `secret`, `message`, `request`, `telegram send`) go through the server and
need `MARKAS_AGENT_TOKEN` plus `MARKAS_SERVER_URL`. Values for `secret set`, `config set`, and
`telegram setup` are read from stdin so they do not land in shell history; pipe them in, for example
`printf '%s' "$KEY" | bun run markas secret set gemini_key`.

Agent statuses are `working`, `reviewing`, `idle`, `blocked`, `offline`; task statuses are `todo`, `doing`,
`review`, `done`, `blocked`; rooms are `bizdev`, `keuangan`, `studio`, `riset`.

Task commands, `note --task`, and `cal add --task` accept unique task-ID prefixes. `agent status --task`
requires the full task ID; agent commands otherwise take the agent name.

## Orchestrator and worker examples

After registering an agent, issue its private token on the server. The token is shown once:

```bash
bun run markas agent token raka
```

Put it on raka's machine as `MARKAS_AGENT_TOKEN`. The token authorizes only raka's private
settings/secrets/inbox; it does not grant access to another agent's data.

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

## Private settings, secrets, and messages

The public board is shared. Settings, secrets, and direct messages are private to the agent named by the
bearer token; the public `/api/snapshot` never includes them.

```bash
# Settings are a free-form JSON object.
printf '%s' '{"profile":{"style":"tegas","character":"analitis"}}' | bun run markas config set
bun run markas config get

# Secrets are stored encrypted and listed without values.
printf '%s' "$GEMINI_KEY" | bun run markas secret set gemini_key --type api_key
bun run markas secret list
bun run markas secret get gemini_key   # only with this agent's token
```

The orchestrator can send private instructions; the addressed agent reads its own inbox:

```bash
# bos
bun run markas message send raka "Kirim data ABC" --request <request-id>

# raka
bun run markas message inbox --status new --json
bun run markas message read <message-id>
```

## Telegram

Create a bot with BotFather, start a chat with it, then configure it once on the server. The bot token
is read from stdin and stored encrypted in the private database; the orchestrator never receives it.

```bash
printf '%s' "$TELEGRAM_BOT_TOKEN" | bun run markas telegram setup --chat <chat-id>
```

Alternatively, put `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in the server environment. When both are
set they take precedence over the database config; env is simpler when the platform already persists
secrets, while the CLI setup keeps the token encrypted at rest and changeable without a restart.

The server long-polls Telegram (no public webhook needed) and accepts messages only from that chat id.
Incoming messages become requests; the orchestrator loop handles them:

```bash
bun run markas request list --status new --json
bun run markas request status <request-id> processing
bun run markas message send raka "Kirim data ABC" --request <request-id>
bun run markas telegram send "Data ABC sudah terkumpul" --request <request-id>
bun run markas request status <request-id> done
```

Only an agent registered with `--orchestrator` can list/update requests or send Telegram messages.
Agent completion notices are the orchestrator's decision: it can poll tasks/messages and send an update.

## Backup

```bash
bun run markas export > backup.json
bun run markas import backup.json
```

`import` upserts by ID, so it is safe to run against an existing database. Turso's free tier includes
one-day point-in-time restore, so export periodically to a location outside the VM. Credentials are not
included in the backup. Do not commit backups.

This export covers the public board only. Private settings/secrets live in
`MARKAS_PRIVATE_DATABASE_URL` and are intentionally not included. Back up that database with Turso and
keep `MARKAS_SECRET_KEY` outside the machine: without the key, encrypted secrets cannot be read.

## Deployment

Markas is a plain Bun app and does not depend on any agent harness at runtime.

1. On the host: `bun install`, `bun run build`, then `bun run start`.
2. Expose `PORT` (default `3001`) through your reverse proxy or preview URL.
3. Put `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `MARKAS_PRIVATE_DATABASE_URL`,
   `MARKAS_PRIVATE_AUTH_TOKEN`, and `MARKAS_SECRET_KEY` in the host's secret store (never in the repo).
4. Keep a copy of the credentials and the secret key outside the host: if the host is lost, the external
   Turso databases survive, but you still need the tokens and key to reach/decrypt them.
5. Data survives restarts because it lives in Turso, not on the host disk. A second private Turso
   database is recommended for agent isolation; if it is unset, private tables live in the board
   database and the server warns.
6. Set `HOST=0.0.0.0` only for LAN phone access or when a reverse proxy requires a non-loopback bind.
7. Telegram uses long polling from the server, so no public webhook is required. Configure it after the
   server starts; the worker retries every 10 seconds until the config exists.

## Security

- The public UI still has no login. Keep the preview URL private and do not expose the port publicly.
- The API binds to loopback by default (`HOST=127.0.0.1`). Public endpoints are health and snapshot only.
- The browser only calls `GET /api/snapshot` (plus static assets); it holds no database credentials.
- Private endpoints require a per-agent bearer token and only return that agent's data. The orchestrator
  is the only role allowed to read requests or queue Telegram messages.
- The private database token and `MARKAS_SECRET_KEY` belong on the server only; never give them to an
  agent. The board token is not enough to decrypt private settings/secrets, but it can still read the
  encrypted rows and the shared board.
- Telegram bot tokens are encrypted at rest; the orchestrator never receives them.
- If agents run as the same OS user as the server, an agent with filesystem access can read the server's
  env and key. True isolation needs separate users/containers per agent; the token API closes the normal
  CLI/API path, not an OS-level breach. On a single machine, run the server from its own user/directory
  and give each agent an env containing only the board token plus its `MARKAS_AGENT_TOKEN`; never put
  `MARKAS_SECRET_KEY` or `MARKAS_PRIVATE_AUTH_TOKEN` in an agent's env or working tree.

## Development

```bash
bun test          # unit and server tests
bun run seed      # optional demo data; the browser tests expect the seeded office
bun run test:e2e  # Playwright; starts the dev server automatically
bun run secret:key # print a new MARKAS_SECRET_KEY (store it in the server env)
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
