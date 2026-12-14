import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerAgent } from '../lib/agents.ts'
import { issueAgentToken, setAgentSecret, setAgentSettings } from '../lib/agent-config.ts'
import { addCalendarEvent } from '../lib/calendar.ts'
import { generateSecretKey, parseSecretKey } from '../lib/crypto.ts'
import { createDb, migrate } from '../lib/db.ts'
import { recordEvent } from '../lib/events.ts'
import { addTask } from '../lib/tasks.ts'
import { createServer } from '../server/server.ts'
import { main } from './index.ts'

const ENV_KEYS = [
  'TURSO_DATABASE_URL',
  'TURSO_AUTH_TOKEN',
  'NODE_ENV',
  'MARKAS_SECRET_KEY',
  'MARKAS_SERVER_URL',
  'MARKAS_AGENT_TOKEN',
] as const

async function withCliEnv(run: (dbUrl: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'markas-cli-'))
  const dbUrl = `file:${join(dir, 'test.db').replaceAll('\\', '/')}`
  const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))
  process.env.TURSO_DATABASE_URL = dbUrl
  for (const key of ENV_KEYS) if (key !== 'TURSO_DATABASE_URL') delete process.env[key]
  try {
    await run(dbUrl)
  } finally {
    for (const key of ENV_KEYS) {
      const value = saved[key]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await dbCloseCleanup(dir)
  }
}

async function dbCloseCleanup(dir: string): Promise<void> {
  Bun.gc(true)
  for (let attempt = 0; ; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true })
      return
    } catch (error) {
      if (attempt === 50) throw error
      Bun.gc(true)
      await Bun.sleep(25)
    }
  }
}

async function run(argv: string[]): Promise<{ code: number; out: string; error: string }> {
  const logs: string[] = []
  const errors: string[] = []
  const log = console.log
  const error = console.error
  console.log = (...args: unknown[]) => logs.push(args.map(String).join(' '))
  console.error = (...args: unknown[]) => errors.push(args.map(String).join(' '))
  try {
    const code = await main(argv)
    return { code, out: logs.join('\n'), error: errors.join('\n') }
  } finally {
    console.log = log
    console.error = error
  }
}

test('CLI board commands honor boolean flags and show useful output', async () => {
  await withCliEnv(async () => {
    let result = await run(['agent', 'register', '--name', 'bos', '--role', 'Orchestrator', '--orchestrator=true'])
    expect(result.code).toBe(0)
    expect(result.out).toContain('Agent terdaftar: bos')
    expect(result.out).toContain('Jika belum punya token')

    expect((await run(['agent', 'token', 'bos'])).out).toContain('Token bos: mks_')
    result = await run(['agent', 'register', '--name', 'bos', '--role', 'Bos'])
    expect(result.out).not.toContain('Jika belum punya token')

    expect((await run(['agent', 'register', '--name', 'raka'])).code).toBe(0)
    result = await run(['agent', 'list', '--json=true'])
    expect(result.code).toBe(0)
    const agents = JSON.parse(result.out) as Array<{
      name: string
      id: string
      isOrchestrator: boolean
      status: string
      currentTaskId: string | null
    }>
    expect(agents.find((agent) => agent.name === 'bos')!.isOrchestrator).toBe(true)
    const rakaId = agents.find((agent) => agent.name === 'raka')!.id

    result = await run(['task', 'add', 'Tugas CLI', '--assignee', 'raka', '--priority', '2'])
    expect(result.code).toBe(0)
    const taskId = /Tugas dibuat: (\w+)/.exec(result.out)![1]
    expect((await run(['task', 'claim', taskId, '--agent', 'raka'])).code).toBe(0)
    expect((await run(['task', 'status', taskId, 'done'])).out).toContain(`Status ${taskId}: done`)

    result = await run(['agent', 'list', '--json'])
    const after = JSON.parse(result.out).find((agent: { name: string }) => agent.name === 'raka')
    expect(after.status).toBe('idle')
    expect(after.currentTaskId).toBeNull()

    result = await run(['task', 'list'])
    expect(result.out).toContain('raka')
    expect(result.out).not.toContain(rakaId)
  })
})

test('CLI private commands reach the server and calendar list resolves names', async () => {
  await withCliEnv(async (dbUrl) => {
    const db = createDb(dbUrl)
    await migrate(db)
    const key = parseSecretKey(generateSecretKey())
    const boss = await registerAgent(db, { name: 'bos', orchestrator: true })
    const raka = await registerAgent(db, { name: 'raka' })
    await issueAgentToken(db, boss.id)
    const rakaToken = await issueAgentToken(db, raka.id)
    await setAgentSettings(db, raka.id, { style: 'tegas' }, key)
    await setAgentSecret(db, raka.id, 'gemini_key', 'super-secret', 'api_key', key)
    const task = await addTask(db, { title: 'Rilis', assignee: 'raka' })
    await addCalendarEvent(db, {
      title: 'Rapat',
      startAt: '2026-12-20 09:00',
      agent: 'raka',
      task: task.id,
    })
    await recordEvent(db, { type: 'note', message: 'catatan', agentId: raka.id, taskId: task.id })
    const { server, url } = createServer({ db, secretKey: key, port: 0, distDir: '' })
    process.env.MARKAS_SERVER_URL = url
    process.env.MARKAS_AGENT_TOKEN = rakaToken
    try {
      expect((await run(['config', 'get'])).out).toContain('"style": "tegas"')
      const list = await run(['secret', 'list', '--json'])
      expect(JSON.parse(list.out)).toMatchObject([{ name: 'gemini_key', type: 'api_key' }])
      expect((await run(['secret', 'get', 'gemini_key'])).out).toBe('super-secret')
      const cal = await run(['cal', 'list', '--from', '2026-12-19', '--to', '2026-12-21'])
      expect(cal.out).toContain('raka')
      expect(cal.out).toContain('Rilis')
      const denied = await run(['request', 'list'])
      expect(denied.code).toBe(1)
      expect(denied.error).toContain('Orchestrator only')
    } finally {
      server.stop(true)
      db.close()
    }
  })
})
