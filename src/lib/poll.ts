export function pollIntervalMs(mobile: boolean): number {
  return mobile ? 10_000 : 5_000
}
