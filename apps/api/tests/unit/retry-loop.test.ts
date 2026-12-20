import { expect, it, vi } from 'vitest'
import { runWorkerLoop } from '../../src/workers/retry-loop.ts'

it('backs off with bounded jitter, resets on success, and stops after interrupted sleep', async () => {
  const stop = new AbortController()
  const delays: number[] = []
  const cycle = vi.fn(async () => {
    if (cycle.mock.calls.length !== 7) throw Error('Fixture failure')
  })
  const onFailure = vi.fn(),
    onRecovery = vi.fn()
  const random = vi.fn(() => 0.9999)
  await runWorkerLoop({
    cycle,
    signal: stop.signal,
    onFailure,
    onRecovery,
    random,
    sleep: async (ms, signal) => {
      delays.push(ms)
      if (delays.length === 8) {
        await new Promise<void>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
          stop.abort()
        })
      }
    },
  })
  expect(delays).toEqual([2499, 4499, 8499, 16499, 30499, 30499, 2000, 2499])
  expect(onFailure.mock.calls.flat()).toEqual([1, 2, 3, 4, 5, 6, 1])
  expect(onRecovery).toHaveBeenCalledExactlyOnceWith(6)
  expect(cycle).toHaveBeenCalledTimes(8)
})
