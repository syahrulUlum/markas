const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const jakartaFormatter = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', hourCycle: 'h23', ...options })

const fullFormatter = jakartaFormatter({
  year: 'numeric',
  month: '2-digit',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const dayFormatter = jakartaFormatter({ year: 'numeric', month: '2-digit', day: '2-digit' })

function partsOf(iso: string): Record<string, string> {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date/time: ${iso}`)
  return Object.fromEntries(fullFormatter.formatToParts(date).map((part) => [part.type, part.value]))
}

export function parseJakarta(local: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(local.trim())
  if (!match) throw new Error(`Invalid date/time: ${local}`)

  const [, year, month, day, hour = '00', minute = '00'] = match
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:00+07:00`)
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date/time: ${local}`)

  const probe = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const impossibleDate =
    probe.getUTCFullYear() !== Number(year) ||
    probe.getUTCMonth() !== Number(month) - 1 ||
    probe.getUTCDate() !== Number(day)
  if (impossibleDate || Number(hour) > 23 || Number(minute) > 59) {
    throw new Error(`Invalid date/time: ${local}`)
  }

  return date.toISOString()
}

export function formatJakarta(iso: string): string {
  const parts = partsOf(iso)
  return `${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]} ${parts.year} ${parts.hour}:${parts.minute}`
}

export function jakartaDayKey(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date/time: ${iso}`)
  const parts = Object.fromEntries(dayFormatter.formatToParts(date).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function isStale(lastSeenAt: string | null, now = new Date(), minutes = 10): boolean {
  if (lastSeenAt === null) return true
  const last = new Date(lastSeenAt)
  if (Number.isNaN(last.getTime())) return true
  return now.getTime() - last.getTime() > minutes * 60_000
}
