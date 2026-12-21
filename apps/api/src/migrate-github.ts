import { readConfig } from './config/env.ts'
import { openDatabase } from './database/mongoose.ts'
import { initGithub, repos } from './modules/github/app.ts'
import { rows } from './modules/github/link.ts'
import { issues } from './modules/github/issues.ts'
import { incidentModels } from './modules/incidents/model.ts'
import { parent } from './modules/tenancy.ts'
import type { Connection } from 'mongoose'
import { pathToFileURL } from 'node:url'

export async function migrateGithub(c: Connection, apply = false) {
  const incidents = rows(c)
  const stats = {
    apply,
    scanned: 0,
    eligible: 0,
    alreadyLinked: 0,
    unconnected: 0,
    conflicts: 0,
    updated: 0,
  }
  const scope = { 'github.issueId': { $exists: true } }
  const duplicates = await incidents
    .aggregate([
      { $match: scope },
      {
        $group: {
          _id: { repo: '$github.repositoryId', issue: '$github.issueId' },
          n: { $sum: 1 },
        },
      },
      { $match: { n: { $gt: 1 } } },
      { $count: 'groups' },
    ])
    .toArray()
  stats.conflicts = duplicates[0]?.groups ?? 0
  const projection = {
    projectId: 1,
    github: 1,
    bridge: 1,
    githubReservation: 1,
    incidentNumber: 1,
  }
  for await (const i of incidents.find(scope, { projection })) {
    stats.scanned++
    const g = i.github!
    const pid = i.projectId ?? 'default'
    const repo = await repos(c).findOne({ id: g.repositoryId, projectId: pid })
    if (!repo) {
      stats.unconnected++
      continue
    }
    const imported = await issues(c).findOne(
      { repositoryId: g.repositoryId, id: g.issueId },
      { projection: { incidentId: 1, projectId: 1 } },
    )
    if (
      imported &&
      (imported.projectId !== pid ||
        (imported.incidentId && imported.incidentId !== String(i._id)))
    ) {
      stats.conflicts++
      continue
    }
    if (i.githubReservation) stats.alreadyLinked++
    else stats.eligible++
  }
  if (!apply || stats.conflicts) return stats
  await initGithub(c)
  const model = c.models.Incident ?? incidentModels(c).incidents
  await model.createIndexes()
  for await (const i of incidents.find(
    { ...scope, githubReservation: { $exists: false } },
    { projection },
  )) {
    const g = i.github!,
      projectId = i.projectId ?? 'default'
    const repo = await repos(c).findOne({ id: g.repositoryId, projectId })
    if (!repo) continue
    await issues(c).updateOne(
      {
        projectId,
        repositoryId: g.repositoryId,
        id: g.issueId,
        $or: [
          { incidentId: { $exists: false } },
          { incidentId: String(i._id) },
        ],
      },
      { $set: { incidentId: String(i._id), incidentNumber: i.incidentNumber } },
    )
    const result = await incidents.updateOne(
      {
        _id: i._id,
        'github.issueId': g.issueId,
        'github.repositoryId': g.repositoryId,
        githubReservation: { $exists: false },
      },
      {
        $set: {
          projectId,
          organisationId: parent(projectId) ?? 'legacy',
          githubReservation: g.repositoryId + ':' + g.issueId,
          githubDirty: true,
        },
      },
    )
    stats.updated += result.modifiedCount
  }
  return stats
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const cfg = readConfig(process.env)
  const db = openDatabase(cfg.MONGODB_URI, cfg.NODE_ENV === 'production')
  try {
    await db.asPromise()
    const summary = await migrateGithub(db, process.argv.includes('--apply'))
    console.log(JSON.stringify(summary))
    if (summary.conflicts) process.exitCode = 2
  } catch {
    console.error('Migration interrupted. Check database access and indexes.')
    process.exitCode = 1
  } finally {
    await db.destroy()
  }
}
