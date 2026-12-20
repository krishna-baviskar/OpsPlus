import type { Connection } from 'mongoose'
import { pathToFileURL } from 'node:url'
import { readConfig } from './config/env.ts'
import { openDatabase } from './database/mongoose.ts'
import { initProjects } from './modules/projects.ts'
export async function migrate(
  c: Connection,
  mode: 'apply' | 'preview' | 'rollback' = 'preview',
) {
  if (mode === 'apply') await initProjects(c)
  const counts = []
  for (const name of ['incidents', 'monitors', 'notifications']) {
    const collection = c.db!.collection(name)
    const filter =
      mode === 'rollback'
        ? { projectId: 'default', legacyProjectV1: true }
        : { projectId: { $exists: false } }
    const before = await collection.countDocuments(filter)
    if (mode === 'apply')
      await collection.updateMany(filter, {
        $set: { projectId: 'default', legacyProjectV1: true },
      })
    if (mode === 'rollback')
      await collection.updateMany(filter, {
        $unset: { projectId: '', legacyProjectV1: '' },
      })
    const remaining = await collection.countDocuments(filter)
    counts.push({ name, before, remaining })
    if (mode !== 'preview' && remaining)
      throw Error('Concurrent changes detected. Recheck migration counts.')
  }
  return counts
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const cfg = readConfig(process.env)
  const c = openDatabase(cfg.MONGODB_URI, cfg.NODE_ENV === 'production')
  try {
    await c.asPromise()
    console.table(
      await migrate(
        c,
        process.argv[2] === '--apply'
          ? 'apply'
          : process.argv[2] === '--rollback'
            ? 'rollback'
            : 'preview',
      ),
    )
  } finally {
    await c.destroy()
  }
}
