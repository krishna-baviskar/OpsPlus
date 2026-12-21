import { expect, it } from 'vitest'
import { incidentSubmission } from '../services/submission'
it('recovers an unconfirmed create only in the same scope with identical content', async () => {
  const submit = (scope = 'a', body = 'private text') =>
    incidentSubmission(scope, { body }, crypto.randomUUID())
  const first = await submit()
  const retry = await submit()
  expect(first.submission).toBe(retry.submission)
  expect(JSON.stringify(sessionStorage)).not.toContain('private text')
  expect((await submit('b')).submission).not.toBe(first.submission)
  expect((await submit('a', 'edited')).submission).not.toBe(first.submission)
  retry.acknowledge()
  expect((await submit()).submission).not.toBe(first.submission)
})
