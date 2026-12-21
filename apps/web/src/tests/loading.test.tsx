import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, fireEvent, screen } from '@testing-library/react'
import { MemoryRouter, useLocation, Link } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  GlobalLoadingProvider,
  StartupReady,
  RouteLoadingOverlay,
  SectionLoadingState,
  LoadingErrorState,
} from '../components/ui/Loading'
import Identity from '../pages/Identity'
import Login from '../pages/Login'
import { Context, useData } from '../services/workspace'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
function Destination() {
  const { pathname } = useLocation()
  return (
    <>
      <StartupReady />
      <Link to="/projects">{pathname}</Link>
    </>
  )
}
function mount(reduced = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  vi.useFakeTimers()
  return render(
    <MemoryRouter initialEntries={['/incidents/42']}>
      <QueryClientProvider client={new QueryClient()}>
        <GlobalLoadingProvider>
          <Destination />
        </GlobalLoadingProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}
const tick = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
it('boots once, preserves a deep link and does not replay on navigation', async () => {
  mount()
  expect(screen.getByRole('button', { name: 'Skip animation' })).toBeVisible()
  await tick(800)
  await tick(250)
  expect(screen.queryByText('Opening OpsPlus')).toBeNull()
  fireEvent.click(screen.getByText('/incidents/42'))
  expect(screen.getByText('/projects')).toBeVisible()
  expect(screen.queryByText('Opening OpsPlus')).toBeNull()
})
it('skips the scene immediately and cleans up pending timers', () => {
  const view = mount()
  fireEvent.click(screen.getByText('Skip animation'))
  expect(screen.getByRole('link')).toHaveTextContent('/incidents/42')
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})
it('does not import a 3D renderer for reduced motion or missing CSS 3D', async () => {
  const view = mount(true)
  expect(
    view.container.querySelector('[data-scene="light"]'),
  ).toBeInTheDocument()
  expect(view.container.querySelector('.op-rig')).toBeNull()
  await tick(10)
  expect(screen.queryByText('Skip animation')).toBeNull()
})
it('keeps fast routes quiet and identifies a slow route and its retry action', async () => {
  vi.useFakeTimers()
  render(
    <MemoryRouter initialEntries={['/projects']}>
      <RouteLoadingOverlay />
    </MemoryRouter>,
  )
  expect(screen.queryByText(/Loading projects/)).toBeNull()
  await tick(150)
  expect(screen.getByText(/Loading projects/)).toBeVisible()
  await tick(3500)
  expect(screen.getByText(/longer than usual/)).toBeVisible()
  await tick(6500)
  expect(screen.getByRole('button', { name: 'Reload page' })).toBeVisible()
})
it('removes the section when cancelled and provides retry on failure', async () => {
  vi.useFakeTimers()
  const retry = vi.fn()
  const view = render(
    <SectionLoadingState label="incident history" shape="timeline" />,
  )
  await tick(150)
  expect(view.container.querySelector('.op-timeline')).toBeTruthy()
  view.rerender(
    <LoadingErrorState error={new Error('API unavailable')} retry={retry} />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledTimes(1)
  expect(view.container.querySelector('.op-timeline')).toBeNull()
})
it.each(['/login', '/register'])(
  'retains form data and prevents concurrent %s submissions',
  async (path) => {
    let resolve!: (value: Response) => void
    const fetch = vi.fn(
      () =>
        new Promise<Response>((r) => {
          resolve = r
        }),
    )
    vi.stubGlobal('fetch', (url: string) =>
      url.endsWith('/auth/providers')
        ? Promise.resolve(
            Response.json({
              success: true,
              data: { google: true, github: true },
            }),
          )
        : fetch(),
    )
    render(
      <MemoryRouter initialEntries={[path]}>
        {path === '/login' ? (
          <Login signedIn={vi.fn()} expired={false} />
        ) : (
          <Identity />
        )}
      </MemoryRouter>,
    )
    const email = screen.getByLabelText('Email address') as HTMLInputElement
    fireEvent.change(email, { target: { value: 'member@example.test' } })
    fireEvent.submit(email.form!)
    fireEvent.submit(email.form!)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(
      screen.getByText(
        path === '/login' ? /Signing in/ : /Creating your account/,
      ),
    ).toBeVisible()
    await act(async () => resolve(Response.json({}, { status: 500 })))
    expect(email).toHaveValue('member@example.test')
    expect(screen.getByText(/could not complete/)).toBeVisible()
  },
)
function Probe() {
  const result = useData<{ title: string }>('/projects')
  return <p>{result.data?.title || 'No private data'}</p>
}
it('keeps the current scope during refresh and hides it on revocation or an organisation switch', async () => {
  const client = new QueryClient()
  const key = ['workspace', 'u', '/projects', 'alpha', undefined, undefined]
  client.setQueryData(key, { title: 'Alpha workspace' })
  const view = (organisation: string) => (
    <QueryClientProvider client={client}>
      <Context.Provider
        value={{
          user: {
            id: 'u',
            email: 'member@example.test',
            isActive: true,
            name: 'Member',
            role: 'VIEWER',
          },
          token: 'test',
          notify: vi.fn(),
          signOut: vi.fn(),
          organisation,
        }}
      >
        <Probe />
      </Context.Provider>
    </QueryClientProvider>
  )
  let finish!: (r: Response) => void
  vi.stubGlobal(
    'fetch',
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve
      }),
  )
  const mounted = render(view('alpha'))
  let pending!: Promise<void>
  act(() => {
    pending = client.invalidateQueries()
  })
  expect(screen.getByText('Alpha workspace')).toBeVisible()
  await act(async () => {
    finish(Response.json({}, { status: 403 }))
    await pending
  })
  expect(await screen.findByText('No private data')).toBeVisible()
  mounted.rerender(view('beta'))
  expect(screen.queryByText('Alpha workspace')).toBeNull()
  client.clear()
})
