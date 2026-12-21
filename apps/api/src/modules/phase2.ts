import { directory, organisationRoutes } from './organisations.ts'
import { mailer, type Message } from './auth/mail.ts'
import { accountRoutes } from './auth/accounts.ts'
import { tenantAuth, initTenancy } from './tenancy.ts'
import { waitUntil } from '@vercel/functions'
import { routeEvent, syncBatch } from './github/sync.ts'
import { issueRoutes } from './github/issues.ts'
import { githubApp, initGithub, repositoryRoutes } from './github/app.ts'
import { initProjects, projectRoutes } from './projects.ts'
import type { Connection } from 'mongoose'
import { engine } from './monitoring/engine.ts'
import { monitoringRoutes } from './monitoring/routes.ts'
import type { Config } from '../config/env.ts'
import { auth } from './auth/auth.ts'
import { userModel } from './auth/user.ts'
import { githubRoutes } from './github/routes.ts'
import { incidentModels } from './incidents/model.ts'
import { incidentRoutes } from './incidents/routes.ts'
import { incidentService } from './incidents/service.ts'

export async function phase2Routes(
  database: Connection,
  config: Config,
  capture?: (message: Message) => void,
  onStage?: (stage: string) => void,
) {
  if (!config.JWT_SECRET && !config.GITHUB_WEBHOOK_SECRET) return undefined
  const users = userModel(database)
  const models = incidentModels(database)
  const service = incidentService(models, users)
  const authentication = config.JWT_SECRET
    ? auth(
        users,
        config.JWT_SECRET,
        config.NODE_ENV === 'production',
        (actor) => directory(users, actor),
      )
    : undefined
  const jobs = engine(database, models, users)
  onStage?.('monitoring-and-model-indexes')
  await jobs.init()
  onStage?.('project-indexes-and-default')
  await initProjects(database)
  onStage?.('tenancy-indexes')
  await initTenancy(database)
  onStage?.('github-indexes')
  await initGithub(database)
  onStage?.('application-services')
  const workspace =
    authentication &&
    projectRoutes(
      database,
      users,
      models,
      tenantAuth(database, authentication.authenticate),
    )
  if (workspace && authentication) {
    const mail = mailer(config, capture)
    await users.init()
    authentication.router.use(
      accountRoutes(users, authentication.authenticate, mail, config),
    )
    workspace.router.use(
      organisationRoutes(users, authentication.authenticate, config, mail),
    )
    workspace.router.use(
      githubApp(
        database,
        config,
        tenantAuth(database, authentication.authenticate),
      ),
    )
    workspace.router.use(
      '/projects/:slug',
      repositoryRoutes(database, config, (target) => {
        if (process.env.VERCEL !== '1' || !config.GITHUB_APP_ID) return
        waitUntil(
          syncBatch(database, config, service, target).catch(() => {
            console.error(
              JSON.stringify({
                event: 'github.sync.failure',
                stage: 'queue-processing',
              }),
            )
          }),
        )
      }),
      issueRoutes(database, service),
    )
  }
  return {
    auth: authentication?.router,
    projects: workspace?.router,
    monitoring: workspace
      ? monitoringRoutes(jobs, workspace.scoped)
      : undefined,
    incidents: workspace
      ? incidentRoutes(service, workspace.scoped)
      : undefined,
    github: config.GITHUB_WEBHOOK_SECRET
      ? githubRoutes(
          service,
          config.GITHUB_WEBHOOK_SECRET,
          config.GITHUB_REPOSITORY_IDS,
          config.GITHUB_APP_ID
            ? (event, data, id) =>
                routeEvent(database, service, event, data, id)
            : undefined,
        )
      : undefined,
  }
}
