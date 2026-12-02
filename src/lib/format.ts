import type { AgentStatus, TaskStatus } from '../../lib/types.ts'

const statusLabels: Record<AgentStatus | TaskStatus, string> = {
  working: 'Bekerja',
  reviewing: 'Review',
  idle: 'Santai',
  blocked: 'Terhambat',
  offline: 'Offline',
  todo: 'Antre',
  doing: 'Dikerjakan',
  review: 'Review',
  done: 'Selesai',
}

export function statusLabel(status: AgentStatus | TaskStatus): string {
  return statusLabels[status]
}

export function relativeTime(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000)
  // Future or invalid timestamps read as just now instead of a negative or NaN count.
  if (Number.isNaN(minutes) || minutes < 1) return 'baru saja'
  if (minutes < 60) return `${minutes} menit lalu`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} jam lalu`
  return `${Math.floor(hours / 24)} hari lalu`
}
