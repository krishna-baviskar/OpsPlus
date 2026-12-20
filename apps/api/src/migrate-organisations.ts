import { pathToFileURL } from 'node:url'
import type { Connection } from 'mongoose'
import { readConfig } from './config/env.ts'
import { openDatabase } from './database/mongoose.ts'
import { organisations, type Member } from './modules/tenancy.ts'
const tables = [
  'users',
  'projects',
  'repositories',
  'githubIssues',
  'incidents',
  'monitors',
  'notifications',
  'syncHistory',
  'checks',
  'githubGrants',
] as const
export async function migrateOrganisations(
  c: Connection,
  mode: 'preview' | 'apply' | 'rollback',
  ownerEmail: string,
) {
  const db = c.db!
  const users = await db
    .collection('users')
    .find(
      { selfService: { $ne: true } },
      { projection: { email: 1, role: 1, isActive: 1, createdAt: 1 } },
    )
    .toArray()
  const owner = users.find(
    (u) =>
      u.email === ownerEmail.trim().toLowerCase() &&
      u.isActive &&
      u.role === 'ADMIN',
  )
  if (!owner)
    throw Error(
      'Specify an active legacy administrator using LEGACY_OWNER_EMAIL.',
    )
  const orgs = organisations(c)
  const existing = await orgs.findOne({ slug: 'legacy' })
  if (
    existing &&
    !existing.members.some(
      (x) => x.id === String(owner._id) && x.role === 'OWNER',
    )
  )
    throw Error('Legacy owner differs from existing record.')
  if (mode === 'apply') {
    const members: Member[] = users.map((u) => ({
      id: String(u._id),
      role: u === owner ? 'OWNER' : u.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
      status: u.isActive ? 'Active' : 'Suspended',
      joined: u.createdAt || new Date(),
      projects: [],
    }))
    await orgs.updateOne(
      { slug: 'legacy' },
      {
        $setOnInsert: {
          slug: 'legacy',
          name: 'Legacy workspace',
          description: '',
          size: '',
          website: '',
          logo: '',
          members,
          invitations: [],
          events: [],
          onboarding: 6,
          archived: false,
          version: 0,
        },
      },
      { upsert: true },
    )
  }
  const report = []
  for (const name of tables) {
    const collection = db.collection(name)
    const legacy =
      name === 'users'
        ? { selfService: { $ne: true } }
        : name === 'projects'
          ? { slug: { $not: /~/ } }
          : name === 'checks'
            ? {
                serviceId: {
                  $in: (
                    await db
                      .collection('monitors')
                      .find({ organisationId: { $in: [null, 'legacy'] } })
                      .toArray()
                  ).map((m) => String(m._id)),
                },
              }
            : { projectId: { $not: /~/ } }
    const filter =
      mode === 'rollback'
        ? { organisationId: 'legacy', tenantBackfillV1: true }
        : { ...legacy, organisationId: { $exists: false } }
    const total = await collection.countDocuments(),
      eligible = await collection.countDocuments(filter)
    if (mode === 'apply')
      await collection.updateMany(filter, {
        $set: { organisationId: 'legacy', tenantBackfillV1: true },
      })
    if (mode === 'rollback')
      await collection.updateMany(filter, {
        $unset: { organisationId: '', tenantBackfillV1: '' },
      })
    const remaining = await collection.countDocuments(filter)
    if (
      total !== (await collection.countDocuments()) ||
      (mode !== 'preview' && remaining)
    )
      throw Error('Migration validation failed for ' + name)
    report.push({ name, total, eligible, remaining })
  }
  return report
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
      await migrateOrganisations(
        c,
        process.argv[2] === '--apply'
          ? 'apply'
          : process.argv[2] === '--rollback'
            ? 'rollback'
            : 'preview',
        process.env.LEGACY_OWNER_EMAIL || '',
      ),
    )
  } finally {
    await c.destroy()
  }
}
