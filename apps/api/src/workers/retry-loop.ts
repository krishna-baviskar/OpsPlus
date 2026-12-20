import { setTimeout } from 'node:timers/promises'

export async function runWorkerLoop({
  cycle,
  signal,
  onFailure,
  onRecovery,
  sleep = (ms, signal) => setTimeout(ms, undefined, { signal }),
  random = Math.random,
}: {
  cycle: () => Promise<void>
  signal: AbortSignal
  onFailure: (failures: number) => void
  onRecovery: (failures: number) => void
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
  random?: () => number
}) {
  let failures = 0
  while (!signal.aborted) {
    try {
      await cycle()
      if (failures) onRecovery(failures)
      failures = 0
    } catch {
      onFailure(++failures)
    }
    if (signal.aborted) break
    const interval = failures
      ? Math.min(30000, 1000 * 2 ** Math.min(failures, 5)) +
        Math.floor(random() * 500)
      : 2000
    try {
      await sleep(interval, signal)
    } catch (error) {
      if (!signal.aborted) throw error
    }
  }
}
