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
import { actions } from '../pages/Detail'
import { request, type User, type Incident } from '../services/workspace'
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
    vi.fn(async () => Response.json({ success: false }, { status: 401 })),
  )
  mount('/login')
  fireEvent.submit(screen.getByLabelText('Password').closest('form')!)
  expect(await screen.findByRole('alert')).toHaveTextContent('Check your email')
})
it('guards creation for viewers after real session orchestration and signs out', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json({
        success: true,
        data: url.endsWith('login')
          ? { accessToken: 'fixture', expiresIn: 900 }
          : user,
      }),
    ),
  )
  mount('/incidents/new')
  fireEvent.submit((await screen.findByLabelText('Password')).closest('form')!)
  expect(await screen.findByText('Access denied')).toBeInTheDocument()
  expect(screen.queryByText('Create incident')).toBeNull()
  fireEvent.click(screen.getAllByText('Sign out')[0]!)
  await waitFor(() => expect(screen.getByText('Welcome back')).toBeVisible())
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
  const item = { status: 'RESOLVED', resolvedBy: 'one' } as Incident
  expect(actions(item, user)).toEqual({})
  expect(actions(item, { ...user, role: 'ADMIN' })).not.toHaveProperty(
    'Review resolution',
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
