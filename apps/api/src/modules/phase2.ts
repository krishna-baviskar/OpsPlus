import type { Connection } from 'mongoose'
import type { Config } from '../config/env.ts'
import { auth } from './auth/auth.ts'
import { userModel } from './auth/user.ts'
import { githubRoutes } from './github/routes.ts'
import { incidentModels } from './incidents/model.ts'
import { incidentRoutes } from './incidents/routes.ts'
import { incidentService } from './incidents/service.ts'

export async function phase2Routes(database: Connection, config: Config) {
  if (!config.JWT_SECRET && !config.GITHUB_WEBHOOK_SECRET) return undefined
  const users = userModel(database)
  const models = incidentModels(database)
  await Promise.all([
    users.init(),
    models.incidents.init(),
    models.counters.init(),
  ])
  await models.counters.updateOne(
    { _id: 'incidents' },
    { $setOnInsert: { sequence: 0 } },
    { upsert: true },
  )
  const service = incidentService(models, users)
  const authentication = config.JWT_SECRET
    ? auth(users, config.JWT_SECRET)
    : undefined
  return {
    auth: authentication?.router,
    incidents: authentication
      ? incidentRoutes(service, authentication.authenticate)
      : undefined,
    github: config.GITHUB_WEBHOOK_SECRET
      ? githubRoutes(
          service,
          config.GITHUB_WEBHOOK_SECRET,
          config.GITHUB_REPOSITORY_IDS,
        )
      : undefined,
  }
}
