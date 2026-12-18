import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '../services/workspace'
import Create from '../pages/Create'
import Dashboard from '../pages/Dashboard'
import Explorer from '../pages/Explorer'
import Detail from '../pages/Detail'
const item = {
  _id: 'id',
  incidentNumber: 'OPS-000042',
  shortDescription: 'Checkout outage',
  description: 'Requests fail',
  status: 'RESOLVED',
  source: 'MANUAL',
  version: 2,
  resolvedBy: 'other',
  priority: 'P1',
  createdAt: new Date().toISOString(),
}
const data = (value: unknown) => Response.json({ success: true, data: value })
function mount(
  path: string,
  handler: (path: string, init: RequestInit) => Response | Promise<Response>,
) {
  const fetcher = vi.fn(async (url: string, init: RequestInit) =>
    url.endsWith('assignees') ? data([]) : handler(url, init),
  )
  vi.stubGlobal('fetch', fetcher)
  const user = {
    id: 'me',
    name: 'Demo',
    email: 'demo@example.test',
    isActive: true,
    role: 'ADMIN' as const,
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Context.Provider
          value={{ user, token: 'fixture', notify: vi.fn(), signOut: vi.fn() }}
        >
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/incidents" element={<Explorer />} />
            <Route path="/verification" element={<Explorer />} />
            <Route path="/incidents/new" element={<Create />} />
            <Route path="/incidents/:id" element={<Detail />} />
          </Routes>
        </Context.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return fetcher
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('renders server totals, empty recent list and refreshes both dashboard queries', async () => {
  const calls = mount('/dashboard', (path) =>
    path.endsWith('stats')
      ? data({
          total: 42,
          byStatus: { NEW: 4, IN_PROGRESS: 3 },
          byPriority: { P1: 2 },
          bySource: { MANUAL: 42 },
        })
      : data({ items: [] }),
  )
  expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  expect(
    await screen.findByText('42', { selector: '.metrics strong' }),
  ).toBeVisible()
  expect(await screen.findByText('No incidents to show')).toBeVisible()
  fireEvent.click(screen.getByText('Refresh'))
  await waitFor(() =>
    expect(
      calls.mock.calls.filter(([url]) => url.endsWith('stats')),
    ).toHaveLength(2),
  )
})
it('keeps the recent list available on statistics failure', async () => {
  mount('/dashboard', (path) =>
    path.endsWith('stats')
      ? Response.json({}, { status: 503 })
      : data({ items: [item] }),
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Database unavailable',
  )
  expect(await screen.findByText('OPS-000042')).toBeVisible()
})
it('sends pagination, search and sort to the incident API', async () => {
  const calls = mount('/incidents', () =>
    data({ items: [item], pagination: { page: 1, total: 22, totalPages: 2 } }),
  )
  fireEvent.click(await screen.findByText('Next'))
  await waitFor(() =>
    expect(calls.mock.calls.some(([url]) => url.includes('page=2'))).toBe(true),
  )
  fireEvent.change(screen.getByLabelText('Search this list'), {
    target: { value: 'checkout' },
  })
  await waitFor(() =>
    expect(
      calls.mock.calls.some(([url]) => url.includes('search=checkout')),
    ).toBe(true),
  )
  fireEvent.change(screen.getByLabelText('Sort by'), {
    target: { value: 'updatedAt' },
  })
  await waitFor(() =>
    expect(
      calls.mock.calls.some(([url]) => url.includes('sort=updatedAt')),
    ).toBe(true),
  )
})
it('filters the verification queue on the server', async () => {
  const calls = mount('/verification', () =>
    data({ items: [item], pagination: { page: 1, total: 1, totalPages: 1 } }),
  )
  expect(await screen.findByText('Checkout outage')).toBeVisible()
  expect(
    calls.mock.calls.some(([url]) => url.includes('status=RESOLVED')),
  ).toBe(true)
})
it('validates creation, previews priority and preserves a rejected draft', async () => {
  const calls = mount('/incidents/new', () =>
    Response.json({}, { status: 503 }),
  )
  fireEvent.click(screen.getByText('Create incident', { selector: 'button' }))
  expect((await screen.findAllByText('Required')).length).toBeGreaterThan(0)
  for (const [name, value] of Object.entries({
    shortDescription: 'Checkout',
    description: 'Broken checkout',
    serviceName: 'Store',
    impact: '1',
    urgency: '1',
  })) {
    fireEvent.change(document.querySelector('[name=' + name + ']')!, {
      target: { value },
    })
  }
  expect(screen.getByText('P1')).toBeVisible()
  fireEvent.click(screen.getByText('Create incident', { selector: 'button' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Database unavailable',
  )
  expect(screen.getByDisplayValue('Checkout')).toBeVisible()
  const sent = calls.mock.calls.find(([, init]) => init.method === 'POST')
  expect(JSON.parse(String(sent?.[1].body))).not.toHaveProperty('priority')
})
