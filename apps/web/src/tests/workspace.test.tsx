import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  render,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import { App } from '../App'
import { allowedActions as actions } from '../../../api/src/modules/incidents/service'
import { request, readPolicy, Failure, type User } from '../services/workspace'
const user: User = {
  name: 'Sam',
  id: 'one',
  email: 'sam@example.test',
  role: 'VIEWER',
  isActive: true,
}
function mount(path: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it.each(['/login', '/register'])(
  'links both responsive logos to home on %s',
  async (path) => {
    mount(path)
    const links = await screen.findAllByRole('link', { name: 'OpsPlus home' })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link).toHaveAttribute('href', '/')
  },
)
it('keeps the password recovery logo unlinked', async () => {
  mount('/forgot-password')
  await screen.findAllByText('OpsPlus')
  expect(screen.queryByRole('link', { name: 'OpsPlus home' })).toBeNull()
})
it('requires authentication and a valid email and supports password visibility', async () => {
  mount('/incidents')
  const email = await screen.findByLabelText('Email address')
  expect(email).toBeRequired()
  fireEvent.change(email, { target: { value: 'invalid' } })
  expect(email).toBeInvalid()
  fireEvent.click(screen.getByLabelText('Show password'))
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
})
it('keeps invalid credentials on the sign-in page', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.endsWith('/auth/providers')
        ? Response.json({
            success: true,
            data: { google: true, github: false },
          })
        : Response.json({ success: false }, { status: 401 }),
    ),
  )
  mount('/login')
  fireEvent.submit(screen.getByLabelText('Password').closest('form')!)
  expect(await screen.findByRole('alert')).toHaveTextContent('Check your email')
  expect(
    screen.getByRole('button', { name: 'Continue with Google' }),
  ).toBeEnabled()
  expect(
    screen.getByRole('button', { name: 'Continue with GitHub' }),
  ).toBeDisabled()
})
it('guards creation for viewers after real session orchestration and signs out', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json({
        success: true,
        data: url.endsWith('/organisations')
          ? { legacy: true, available: [], invitations: [] }
          : url.endsWith('login')
            ? { accessToken: 'fixture', expiresIn: 900 }
            : user,
      }),
    ),
  )
  mount('/incidents/new')
  fireEvent.submit((await screen.findByLabelText('Password')).closest('form')!)
  // The first protected route also loads the lazy workspace bundle.
  expect(
    await screen.findByText('Access denied', {}, { timeout: 4000 }),
  ).toBeInTheDocument()
  expect(screen.queryByText('Create incident')).toBeNull()
  fireEvent.click(screen.getAllByText('Sign out')[0]!)
  await waitFor(() => expect(screen.getByText('Welcome back')).toBeVisible())
})
it('uses the user returned by login without a second identity request', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url)
      return Response.json({
        success: true,
        data: url.endsWith('/login')
          ? {
              user,
              accessToken: 'fixture',
              expiresIn: 900,
              directory: { legacy: true, available: [], invitations: [] },
            }
          : { legacy: true, available: [], invitations: [] },
      })
    }),
  )
  mount('/incidents/new')
  fireEvent.submit((await screen.findByLabelText('Password')).closest('form')!)
  await screen.findByText('Access denied')
  expect(calls).not.toContain('/api/auth/me')
  expect(calls).not.toContain('/api/organisations')
})

it('keeps a protected URL through an outage and retries session restoration', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => (key === 'opsplus-session' ? 'test-id' : null),
  })
  let attempts = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/session') && ++attempts === 1)
        return Response.json({}, { status: 503 })
      return Response.json({
        success: true,
        data: url.endsWith('/session')
          ? {
              user,
              sessionId: 'test-id',
              accessToken: 'fixture',
              expiresIn: 100,
            }
          : { legacy: true, available: [], invitations: [] },
      })
    }),
  )
  mount('/incidents/new')
  expect(screen.queryByLabelText('Password')).toBeNull()
  await screen.findByText('Access denied', {}, { timeout: 4000 })
  expect(screen.queryByText('Retry')).toBeNull()
  expect(attempts).toBe(2)
})

it('clears the reload marker when the API rejects an expired session', async () => {
  const removeItem = vi.fn()
  vi.stubGlobal('sessionStorage', { getItem: () => 'expired-id', removeItem })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({}, { status: 401 })),
  )
  mount('/dashboard')
  await screen.findByText('Your session expired. Sign in again.')
  expect(removeItem).toHaveBeenCalledWith('opsplus-session')
})

it('clears expired sessions and keeps database outages distinct', async () => {
  const session = { token: 'fixture', signOut: vi.fn() }
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 })),
  )
  await expect(request('/incidents', session)).rejects.toThrow(/expired/)
  await expect(request('/incidents', session)).rejects.toThrow(/Database/)
  expect(session.signOut).toHaveBeenCalledTimes(1)
})
it('restricts investigation, review and closure by role and resolution owner', () => {
  const item = { status: 'RESOLVED', resolvedBy: 'one' } as const
  expect(actions(item, user)).toEqual({})
  expect(actions(item, { ...user, role: 'ADMIN' })).not.toHaveProperty(
    'Review resolution',
  )
  expect(actions(item, { ...user, role: 'ADMIN' })).toHaveProperty(
    'Return to investigation',
  )
  const reviewer = { ...user, role: 'REVIEWER' as const, id: 'two' }
  expect(actions(item, reviewer)).toHaveProperty('Review resolution')
  expect(actions({ ...item, status: 'VERIFIED' }, reviewer)).toHaveProperty(
    'Close incident',
  )
  expect(
    actions(
      { ...item, status: 'NEW', assignedTo: 'two' },
      { ...user, role: 'ENGINEER' },
    ),
  ).not.toHaveProperty('Start investigation')
})

it('keeps workspace appearance and theme controls when navigating away from the dashboard', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json({
        success: true,
        data: url.endsWith('/organisations')
          ? { legacy: true, available: [], invitations: [] }
          : url.endsWith('login')
            ? { accessToken: 'fixture', expiresIn: 900 }
            : url.endsWith('/auth/me') || url.endsWith('/auth/profile')
              ? user
              : url.endsWith('/stats')
                ? { total: 0, byStatus: {}, byPriority: {}, bySource: {} }
                : url.endsWith('/incidents/dashboard')
                  ? {
                      items: [],
                      pagination: { page: 1, total: 0, totalPages: 0 },
                    }
                  : [],
      }),
    ),
  )
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  mount('/dashboard')
  fireEvent.submit((await screen.findByLabelText('Password')).closest('form')!)
  await screen.findByText('Recent incidents', {}, { timeout: 4000 })
  fireEvent.click(screen.getByLabelText('Dark mode'))
  fireEvent.click(screen.getByTitle('My profile'))
  expect(
    (await screen.findByText(user.email)).closest('.workspace'),
  ).toHaveClass('overview', 'night')
  expect(screen.getByLabelText('Dark mode')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  fireEvent.click(screen.getByLabelText('Light mode'))
  expect(screen.getByText(user.email).closest('.workspace')).not.toHaveClass(
    'night',
  )
  expect(localStorage.setItem).toHaveBeenCalledWith('opsplus-theme', 'light')
})

it('limits read retries to two temporary failures and never replays login', async () => {
  const error = new Failure()
  for (const status of [401, 403, 404, 422, 429]) {
    error.status = status
    expect(readPolicy.retry(0, error)).toBe(false)
  }
  error.status = 503
  expect([0, 1, 2].map((n) => readPolicy.retry(n, error))).toEqual([
    true,
    true,
    false,
  ])
  const fetcher = vi.fn().mockRejectedValue(new TypeError('offline'))
  vi.stubGlobal('fetch', fetcher)
  await expect(request('/auth/login', undefined, {})).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(1)
  const client = new QueryClient()
  fetcher
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(Response.json({ success: true, data: { ok: true } }))
  const data = await client.fetchQuery({
    queryKey: ['read'],
    queryFn: () => request('/projects'),
    ...readPolicy,
    retryDelay: 0,
  })
  expect(data).toEqual({ ok: true })
  expect(fetcher).toHaveBeenCalledTimes(4)
  client.clear()
})
