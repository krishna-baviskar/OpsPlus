import { setTimeout as wait } from 'node:timers/promises'
import { openDatabase } from '../../src/database/mongoose.ts'
import { engine } from '../../src/modules/monitoring/engine.ts'
import { incidentModels } from '../../src/modules/incidents/model.ts'
import { userModel } from '../../src/modules/auth/user.ts'

const uri = new URL(process.env.OPSPLUS_WORKER_FIXTURE_URI ?? '')
if (
  !process.send ||
  uri.hostname !== '127.0.0.1' ||
  !/^\/opsplus_test_crash_[a-f0-9]{32}$/.test(uri.pathname)
)
  throw new Error('Disposable worker fixture required.')
const db = openDatabase(uri.href)
const mode = process.argv[2]
async function checkpoint() {
  process.send?.('checkpoint')
  await wait(30000)
  throw new Error('Parent did not terminate the fixture.')
}
try {
  await db.asPromise()
  const jobs = engine(db, incidentModels(db), userModel(db))
  await jobs.init()
  if (mode === 'pending') {
    if (
      !(await jobs.check(async () => ({
        ok: true,
        kind: 'SUCCESS',
        statusCode: 200,
        latencyMs: 1,
      })))
    )
      throw new Error('Sample was not persisted.')
    await checkpoint()
  } else if (mode === 'before-ack') {
    const update = jobs.services.updateOne.bind(jobs.services)
    jobs.services.updateOne = async (...args) => {
      if (Object.hasOwn(args[0], 'pending.id')) await checkpoint()
      return update(...args)
    }
    await jobs.drain()
    throw new Error('Acknowledgement checkpoint was not reached.')
  } else if (mode === 'recover') {
    await jobs.drain()
  } else throw new Error('Unknown fixture mode.')
} finally {
  await db.destroy()
}
