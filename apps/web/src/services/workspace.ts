import { createContext, useContext, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
export type User = {
  selfService?: boolean
  id: string
  name: string
  email: string
  role: 'ADMIN' | 'ENGINEER' | 'REVIEWER' | 'VIEWER'
  isActive: boolean
}
export type Incident = {
  _id: string
  incidentNumber: string
  allowedActions?: Record<string, string>
  monitorId?: string
  shortDescription: string
  description: string
  status: string
  source: string
  priority: string
  category: string
  subcategory?: string
  serviceName: string
  environment: string
  assignedTo?: string
  assignmentGroup?: string
  createdAt: string
  updatedAt: string
  resolvedAt?: string
  verifiedAt?: string
  closedAt?: string
  firstResponseAt?: string
  reopenedAt?: string
  impact: number
  urgency: number
  version: number
  resolvedBy?: string
  resolutionCode?: string
  resolutionNotes?: string
  verificationStatus: string
  testPerformed?: string
  actualResult?: string
  expectedResult?: string
  github?: {
    repositoryFullName: string
    issueNumber: number
    issueUrl: string
    issueAuthor: string
  }
}
export type Page = {
  items: Incident[]
  pagination: { page: number; total: number; totalPages: number }
}
export type Stats = {
  total: number
  byStatus: Record<string, number>
  bySource: Record<string, number>
  byPriority: Record<string, number>
}
export type Activity = {
  eventId: string
  actorId: string
  action: string
  timestamp: string
  fromStatus?: string
  toStatus?: string
  details?: Record<string, unknown>
}
export type Affiliation = {
  slug: string
  name: string
  logo: string
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
  version: number
  onboarding: number
  projects: { project: string; role: User['role'] }[]
}
export type Session = {
  organisation?: string
  membership?: Affiliation
  organisations?: Affiliation[]
  switchTo?: (slug: string, path?: string) => void
  refreshAccess?: () => Promise<void>
  pending?: number
  legacy?: boolean
  project?: string
  user: User
  token: string
  signOut: (expired?: boolean) => void
  notify: (message: string) => void
}
export const Context = createContext<Session | null>(null)
export function useSession() {
  const value = useContext(Context)
  if (!value) throw Error('Sign in required')
  return value
}
export const write = (user: User) => ['ENGINEER', 'ADMIN'].includes(user.role)
export const review = (user: User) => ['REVIEWER', 'ADMIN'].includes(user.role)
export class Failure extends Error {
  code = ''
  status = 0
}
export async function request<T>(
  path: string,
  session?: Pick<Session, 'token' | 'signOut' | 'project' | 'organisation'>,
  body?: object,
  signal?: AbortSignal,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const timeout = AbortSignal.timeout(10000)
  try {
    const response = await fetch(
      (import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '') + path,
      {
        method,
        keepalive: path === '/auth/session' && !!body && 'logout' in body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: {
          ...(path === '/auth/login' && { 'X-OpsPlus-Session': 'tab' }),
          ...(session?.organisation && {
            'X-Organisation': session.organisation,
          }),
          ...(session?.project && { 'X-Project': session.project }),
          ...(session && { Authorization: 'Bearer ' + session.token }),
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    )
    if (response.status === 401) session?.signOut(true)
    const result = await response.json().catch(() => null)
    if (
      !response.ok ||
      !result?.success ||
      !result.data ||
      typeof result.data !== 'object'
    ) {
      const messages: Record<number, string> = {
        401: session
          ? 'Session expired. Sign in again.'
          : 'Check your email and password.',
        403: 'You do not have permission for this action.',
        404: 'Record or service unavailable.',
        429: 'Too many attempts. Try again in a minute.',
        500: 'OpsPlus could not complete the request. Please try again.',
        502: 'The API is temporarily unavailable.',
        504: 'The API took too long to respond.',
        503: 'Database unavailable. Try again shortly.',
      }
      const error = new Failure(
        messages[response.status] ||
          result?.error?.message ||
          'Unexpected service response. Try again.',
      )
      error.status = response.status
      error.code = result?.error?.code || String(response.status)
      throw error
    }
    return result.data
  } catch (error) {
    if (error instanceof Failure) throw error
    throw Error(
      timeout.aborted
        ? 'Request timed out. Check the record before retrying.'
        : 'Could not reach OpsPlus. Check your connection.',
      { cause: error },
    )
  }
}
export function useData<T>(
  path: string,
  enabled = true,
  refetchInterval: number | false = false,
) {
  const session = useSession()
  const query = useQuery({
    queryKey: [
      'workspace',
      session.user.id,
      path,
      ...(session.organisation
        ? [
            session.organisation,
            session.membership?.role,
            session.membership?.projects,
          ]
        : []),
      ...(session.project && session.project !== 'all'
        ? [session.project]
        : []),
    ],
    queryFn: ({ signal }) => request<T>(path, session, undefined, signal),
    enabled,
    refetchInterval,
    staleTime: 15000,
    retry: false,
    refetchOnWindowFocus: false,
  })
  if (
    query.error instanceof Failure &&
    [401, 403, 404].includes(query.error.status)
  )
    return { ...query, data: undefined }
  return query
}
export function usePeople() {
  const { user } = useSession()
  const query = useData<{ id: string; name: string }[]>('/auth/assignees')
  return {
    ...query,
    name: (id?: string) =>
      !id
        ? 'Unassigned'
        : id === user.id
          ? user.name
          : query.data?.find((p) => p.id === id)?.name || id,
  }
}
export function useDebounce(value: string) {
  const [term, set] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => set(value.trim()), 280)
    return () => clearTimeout(timer)
  }, [value])
  return term
}
export const pretty = (value: string) =>
  value === 'GITHUB'
    ? 'GitHub'
    : value
        .replaceAll('_', ' ')
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase())
