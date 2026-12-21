import type { Directory } from '../pages/OrganisationGate'
import { request, readPolicy, type User } from './workspace'

export type BrowserSession = {
  directory?: Directory
  user: User
  token: string
  expires: number
  sessionId?: string
}
export type LoginResponse = {
  directory?: Directory
  user?: User
  accessToken: string
  expiresIn: number
  sessionId?: string
}
const marker = 'opsplus-session'
const organisation = 'opsplus-workspace'
function read(key: string) {
  try {
    return sessionStorage.getItem(key) || ''
  } catch {
    return ''
  }
}
function store(key: string, value?: string) {
  try {
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  } catch {
    /* Storage may be disabled. In-memory sign-in still works. */
  }
}
export const savedSession = () => read(marker)
export const savedOrganisation = () => read(organisation)
export const rememberOrganisation = (slug: string) => store(organisation, slug)

export function rememberSession(id?: string) {
  store(marker, id)
  store(organisation)
}
export function forgetSession() {
  const sessionId = savedSession()
  rememberSession()
  if (sessionId)
    void request('/auth/session', undefined, { sessionId, logout: true }).catch(
      () => {},
    )
}

// Only the read-only restore operation can be repeated. Login and logout
// are deliberately kept outside this loop. Bound the wait on a slow network.
async function readSession(sessionId: string) {
  const started = performance.now()
  for (let attempt = 0; ; attempt++) {
    try {
      return await request<LoginResponse>('/auth/session', undefined, {
        sessionId,
      })
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !readPolicy.retry(attempt, error) ||
        performance.now() - started > 8000
      )
        throw error
      await new Promise((resolve) =>
        setTimeout(resolve, readPolicy.retryDelay(attempt)),
      )
    }
  }
}

// StrictMode can repeat the initial effect. Share only the in-flight request.
let pending: { id: string; result: Promise<BrowserSession> } | undefined
export function restoreSession(id: string) {
  if (pending?.id === id) return pending.result
  const result = readSession(id)
    .then(({ accessToken, user, expiresIn, sessionId, directory }) => {
      if (
        !accessToken ||
        !user ||
        sessionId !== id ||
        !Number.isFinite(expiresIn) ||
        expiresIn <= 0
      )
        throw Error('Invalid session response.')
      return {
        directory,
        token: accessToken,
        user,
        expires: Date.now() + expiresIn * 1000,
        sessionId,
      }
    })
    .finally(() => {
      if (pending?.id === id) pending = undefined
    })
  pending = { id, result }
  return result
}
