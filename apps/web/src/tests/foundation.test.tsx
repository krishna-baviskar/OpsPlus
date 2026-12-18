import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'

function renderApp() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/system/status']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const service = 'opsplus-api'
const health = () =>
  Response.json({
    service,
    success: true,
    status: 'ok',
    environment: 'development',
  })
const readiness = (ready: boolean) =>
  Response.json(
    {
      service,
      success: ready,
      status: ready ? 'ready' : 'unavailable',
      database: ready ? 'connected' : 'unavailable',
    },
    { status: ready ? 200 : 503 },
  )

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('renders branding and loading status, then reports the observed health', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.endsWith('/health') ? health() : readiness(true),
    ),
  )
  renderApp()
  expect(screen.getByText('OpsPlus')).toBeInTheDocument()
  expect(screen.getByText('Checking API…')).toBeInTheDocument()
  expect(await screen.findByText('API connected')).toBeInTheDocument()
  expect(await screen.findByText('Database connected')).toBeInTheDocument()
  expect(screen.getByText('development')).toBeInTheDocument()
})

it('shows HTTP 503 readiness and refreshes both endpoints', async () => {
  let ready = false
  const fetchStatus = vi.fn(async (url: string) =>
    url.endsWith('/health') ? health() : readiness(ready),
  )
  vi.stubGlobal('fetch', fetchStatus)
  renderApp()
  expect(await screen.findByText('Database unavailable')).toBeInTheDocument()
  const refresh = await screen.findByRole('button', { name: 'Refresh status' })
  await waitFor(() => expect(refresh).toBeEnabled())
  ready = true
  fireEvent.click(refresh)
  expect(await screen.findByText('Database connected')).toBeInTheDocument()
  expect(fetchStatus.mock.calls.map(([url]) => url).sort()).toEqual([
    '/api/health',
    '/api/health',
    '/api/ready',
    '/api/ready',
  ])
})

it('shows safe feedback when the network is unavailable', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockRejectedValue(new Error('internal network detail')),
  )
  renderApp()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not check status.',
  )
  expect(await screen.findByText('API unreachable')).toBeInTheDocument()
  expect(await screen.findByText('Readiness unknown')).toBeInTheDocument()
})
