import { getAgentById, getAgentByName } from '../lib/agents.ts'
import type { Agent } from '../lib/types.ts'
import {
  deleteAgentSecret,
  findAgentByToken,
  getAgentSecret,
  getAgentSettings,
  getAppConfig,
  getRequest,
  listAgentMessages,
  listAgentSecrets,
  listRequests,
  markAgentMessageRead,
  queueTelegramMessage,
  sendAgentMessage,
  setAgentSecret,
  setAgentSettings,
  setRequestStatus,
  type RequestStatus,
} from '../lib/agent-config.ts'
import type { Db } from '../lib/db.ts'

const REQUEST_STATUSES: RequestStatus[] = ['new', 'processing', 'waiting', 'done', 'failed']
const BODY_MAX_BYTES = 64 * 1024
const PRIVATE_API = /^\/api\/(me|messages|requests|telegram)(\/|$)/

export function isPrivateApiPath(pathname: string): boolean {
  return PRIVATE_API.test(pathname)
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (Buffer.byteLength(text, 'utf8') > BODY_MAX_BYTES) throw new ApiError(413, 'Request too large')
  try {
    const value = JSON.parse(text)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('not an object')
    }
    return value as Record<string, unknown>
  } catch {
    throw new ApiError(400, 'Invalid JSON body')
  }
}

function method(request: Request, ...allowed: string[]): void {
  if (!allowed.includes(request.method)) {
    throw new ApiError(405, 'Method not allowed')
  }
}

function stringField(payload: Record<string, unknown>, key: string): string {
  const value = payload[key]
  if (typeof value !== 'string' || value.length === 0) {
    throw new ApiError(400, `${key} is required`)
  }
  return value
}

async function bearerAgent(
  request: Request,
  boardDb: Db,
  privateDb: Db,
): Promise<Agent> {
  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : ''
  const agent = token === '' ? undefined : await findAgentByToken(boardDb, privateDb, token)
  if (!agent) throw new ApiError(401, 'Unauthorized')
  return agent
}

function orchestratorOnly(agent: Agent): void {
  if (!agent.isOrchestrator) throw new ApiError(403, 'Orchestrator only')
}

function requestStatus(value: unknown): RequestStatus {
  if (typeof value !== 'string' || !REQUEST_STATUSES.includes(value as RequestStatus)) {
    throw new ApiError(400, 'Invalid request status')
  }
  return value as RequestStatus
}

export async function handlePrivateApi(
  request: Request,
  pathname: string,
  boardDb: Db,
  privateDb: Db,
  secretKey: Buffer,
): Promise<Response | null> {
  if (!PRIVATE_API.test(pathname)) return null

  try {
    const agent = await bearerAgent(request, boardDb, privateDb)

    if (pathname === '/api/me') {
      method(request, 'GET')
      return json({
        agent: {
          id: agent.id,
          name: agent.name,
          role: agent.role,
          room: agent.room,
          isOrchestrator: agent.isOrchestrator,
        },
      })
    }

    if (pathname === '/api/me/settings') {
      method(request, 'GET', 'PUT')
      if (request.method === 'GET') {
        const settings = (await getAgentSettings(privateDb, agent.id, secretKey)) ?? {}
        return json({ settings })
      }
      const payload = await readJson(request)
      const settings = payload.settings
      if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) {
        throw new ApiError(400, 'settings must be a JSON object')
      }
      await setAgentSettings(privateDb, agent.id, settings, secretKey)
      return json({ ok: true })
    }

    if (pathname === '/api/me/secrets') {
      method(request, 'GET')
      return json({ secrets: await listAgentSecrets(privateDb, agent.id) })
    }

    const secretMatch = /^\/api\/me\/secrets\/([^/]+)$/.exec(pathname)
    if (secretMatch) {
      method(request, 'PUT', 'DELETE')
      const name = decodeURIComponent(secretMatch[1])
      if (request.method === 'DELETE') {
        if (!(await deleteAgentSecret(privateDb, agent.id, name))) {
          throw new ApiError(404, 'Secret not found')
        }
        return json({ ok: true })
      }
      const payload = await readJson(request)
      const type = typeof payload.type === 'string' ? payload.type : 'api_key'
      await setAgentSecret(privateDb, agent.id, name, stringField(payload, 'value'), type, secretKey)
      return json({ ok: true })
    }

    const revealMatch = /^\/api\/me\/secrets\/([^/]+)\/reveal$/.exec(pathname)
    if (revealMatch) {
      method(request, 'POST')
      const value = await getAgentSecret(
        privateDb,
        agent.id,
        decodeURIComponent(revealMatch[1]),
        secretKey,
      )
      if (value === null) throw new ApiError(404, 'Secret not found')
      return json({ value })
    }

    if (pathname === '/api/me/messages') {
      method(request, 'GET')
      const status = new URL(request.url).searchParams.get('status') ?? undefined
      if (status !== undefined && status !== 'new' && status !== 'read') {
        throw new ApiError(400, 'Invalid message status')
      }
      const messages = await listAgentMessages(privateDb, agent.id, status)
      const names = new Map<string, string>()
      for (const message of messages) {
        if (message.fromAgent !== null && !names.has(message.fromAgent)) {
          names.set(
            message.fromAgent,
            (await getAgentById(boardDb, message.fromAgent))?.name ?? message.fromAgent,
          )
        }
      }
      return json({
        messages: messages.map((message) => ({
          ...message,
          fromName: message.fromAgent === null ? null : names.get(message.fromAgent) ?? null,
        })),
      })
    }

    const readMatch = /^\/api\/me\/messages\/([^/]+)\/read$/.exec(pathname)
    if (readMatch) {
      method(request, 'POST')
      if (!(await markAgentMessageRead(privateDb, agent.id, decodeURIComponent(readMatch[1])))) {
        throw new ApiError(404, 'Message not found')
      }
      return json({ ok: true })
    }

    if (pathname === '/api/messages') {
      method(request, 'POST')
      const payload = await readJson(request)
      const targetName = stringField(payload, 'to')
      const target = await getAgentByName(boardDb, targetName).catch(() => null)
      if (!target) throw new ApiError(404, 'Unknown agent')
      const requestId =
        typeof payload.requestId === 'string' && payload.requestId !== ''
          ? payload.requestId
          : undefined
      if (requestId !== undefined && (await getRequest(privateDb, requestId)) === null) {
        throw new ApiError(400, 'Unknown request')
      }
      const message = await sendAgentMessage(privateDb, {
        fromAgent: agent.id,
        toAgent: target.id,
        body: stringField(payload, 'body'),
        requestId,
      })
      return json({ message }, 201)
    }

    if (pathname === '/api/requests') {
      method(request, 'GET')
      orchestratorOnly(agent)
      const statusParam = new URL(request.url).searchParams.get('status')
      const status = statusParam === null ? undefined : requestStatus(statusParam)
      return json({ requests: await listRequests(privateDb, status) })
    }

    const requestStatusMatch = /^\/api\/requests\/([^/]+)\/status$/.exec(pathname)
    if (requestStatusMatch) {
      method(request, 'POST')
      orchestratorOnly(agent)
      const payload = await readJson(request)
      const status = requestStatus(payload.status)
      if (!(await setRequestStatus(privateDb, decodeURIComponent(requestStatusMatch[1]), status))) {
        throw new ApiError(404, 'Request not found')
      }
      return json({ ok: true })
    }

    if (pathname === '/api/telegram/send') {
      method(request, 'POST')
      orchestratorOnly(agent)
      const payload = await readJson(request)
      const body = stringField(payload, 'body')
      const requestId =
        typeof payload.requestId === 'string' && payload.requestId !== ''
          ? payload.requestId
          : undefined
      let chatId: string | null = null
      if (requestId !== undefined) {
        const request = await getRequest(privateDb, requestId)
        if (!request) throw new ApiError(400, 'Unknown request')
        chatId = request.chatId
      }
      if (chatId === null || chatId === undefined) {
        chatId = await getAppConfig(privateDb, 'telegram_chat_id', secretKey)
      }
      if (!chatId) throw new ApiError(400, 'Telegram chat id is not configured')
      const id = await queueTelegramMessage(privateDb, { requestId, chatId, body })
      return json({ id }, 201)
    }

    return json({ error: 'Not found' }, 404)
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status)
    return json({ error: 'Internal error' }, 500)
  }
}
