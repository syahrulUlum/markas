const DEFAULT_PORT = process.env.PORT ?? '3001'

export function serverBase(): string {
  return (process.env.MARKAS_SERVER_URL ?? `http://127.0.0.1:${DEFAULT_PORT}`).replace(/\/$/, '')
}

function agentToken(): string {
  const token = process.env.MARKAS_AGENT_TOKEN
  if (!token) {
    throw new Error('MARKAS_AGENT_TOKEN belum diset. Minta token agent dari admin Markas.')
  }
  return token
}

export async function apiRequest<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${agentToken()}` }
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  let response: Response
  try {
    response = await fetch(`${serverBase()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new Error(`Tidak bisa terhubung ke server Markas di ${serverBase()}.`)
  }
  const text = await response.text()
  let data: unknown = null
  if (text !== '') {
    try {
      data = JSON.parse(text)
    } catch {
      data = { error: text }
    }
  }
  if (!response.ok) {
    const message =
      data !== null && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `HTTP ${response.status}`
    throw new Error(message)
  }
  return data as T
}

export async function readStdin(): Promise<string> {
  return (await Bun.stdin.text()).replace(/\r?\n$/, '')
}
