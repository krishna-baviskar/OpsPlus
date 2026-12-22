import { processLink } from './github/operations.ts'
import { bridgeRoutes } from './github/bridge.ts'
import { directory, organisationRoutes } from './organisations.ts'
import { mailer, type Message } from './auth/mail.ts'
import { oauthRoutes } from './auth/oauth.ts'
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
  function dispatch(
    projectId: string,
    id: string,
    key: string,
    manual = false,
  ) {
    if (!config.GITHUB_APP_ID || (!manual && process.env.VERCEL !== '1')) return
    const task = processLink(database, config, { projectId, id, key }).catch(
      () => {
        console.error(
          JSON.stringify({
            event: 'github.dispatch.failure',
            correlation: key,
          }),
        )
      },
    )
    if (process.env.VERCEL === '1') waitUntil(task)
  }
  const service = incidentService(models, users, dispatch)
  const authentication = config.JWT_SECRET
    ? auth(
        users,
        config.JWT_SECRET,
        config.NODE_ENV === 'production',
        (actor, verified) => directory(users, actor, verified),
      )
    : undefined
  const jobs = engine(database, models, users)
  // Independent collections can initialise together. Keep the failure stage
  // and settle all work before the serverless handler disposes a failed pool.
  const setup = [
    ['monitoring-and-model-indexes', jobs.init()],
    ['project-indexes-and-default', initProjects(database)],
    ['tenancy-indexes', initTenancy(database)],
    ['github-indexes', initGithub(database)],
  ] as const
  const results = await Promise.allSettled(setup.map(([, task]) => task))
  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected') {
      onStage?.(setup[index]![0])
      throw result.reason
    }
  }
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
    authentication.router.use(
      oauthRoutes(users, authentication, config),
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
      bridgeRoutes(database, config, dispatch),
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
