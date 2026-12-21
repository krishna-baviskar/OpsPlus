import '@testing-library/jest-dom/vitest'
import {
  act,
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
import Shell from '../pages/Shell'
import Reliability from '../pages/Reliability'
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
  client = new QueryClient(),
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
    <QueryClientProvider client={client}>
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
            <Route path="/reliability/:section" element={<Reliability />} />
            <Route
              path="/search-fixture"
              element={
                <Shell>
                  <p>Search fixture</p>
                </Shell>
              }
            />
          </Routes>
        </Context.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return fetcher
}
const dialogMethods = Object.getOwnPropertyDescriptors(
  HTMLDialogElement.prototype,
)
function enableDialogFixture() {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false
      },
    },
  })
}
afterEach(() => {
  cleanup()
  for (const name of ['showModal', 'close'] as const) {
    const descriptor = dialogMethods[name]
    if (descriptor)
      Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
  vi.unstubAllGlobals()
})

it('refreshes notifications and invalidates the unread count without invalidating incident data', async () => {
  const client = new QueryClient()
  const unreadKey = ['workspace', 'me', '/notifications/unread-count']
  const incidentKey = ['workspace', 'me', '/incidents/id']
  client.setQueryData(unreadKey, { count: 1 })
  client.setQueryData(incidentKey, item)
  let read = false
  mount(
    '/reliability/notifications',
    (_path, init) => {
      if (init.method === 'PATCH') {
        read = true
        return data({ matchedCount: 1 })
      }
      return data([
        {
          _id: 'notice',
          incidentId: 'id',
          title: 'Incident resolved',
          at: item.createdAt,
          read,
        },
      ])
    },
    client,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Mark read' }))
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Mark read' })).toBeNull(),
  )
  expect(client.getQueryState(unreadKey)?.isInvalidated).toBe(true)
  expect(client.getQueryState(incidentKey)?.isInvalidated).toBe(false)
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
  expect(
    await screen.findByRole('alert', {}, { timeout: 4000 }),
  ).toHaveTextContent('Database unavailable')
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
  expect(
    await screen.findByRole('alert', {}, { timeout: 4000 }),
  ).toHaveTextContent('Database unavailable')
  expect(screen.getByDisplayValue('Checkout')).toBeVisible()
  const sent = calls.mock.calls.find(([, init]) => init.method === 'POST')
  expect(JSON.parse(String(sent?.[1].body))).not.toHaveProperty('priority')
})
it('renders the server-provided return action without offering self-verification', async () => {
  mount('/incidents/id', (path) =>
    path.endsWith('/activity')
      ? data([])
      : data({
          ...item,
          resolvedBy: 'me',
          allowedActions: { 'Return to investigation': 'IN_PROGRESS' },
        }),
  )
  expect(
    await screen.findByRole('button', { name: 'Return to investigation' }),
  ).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Review resolution' })).toBeNull()
})

it('retries incident details after a database outage and restores the available action', async () => {
  let available = false
  mount('/incidents/id', (path) => {
    if (path.endsWith('/activity')) return data([])
    if (!available) return Response.json({}, { status: 503 })
    return data({
      ...item,
      allowedActions: { 'Review resolution': 'verification' },
    })
  })
  expect(
    await screen.findByRole('alert', {}, { timeout: 4000 }),
  ).toHaveTextContent('Database unavailable')
  expect(screen.queryByRole('button', { name: 'Review resolution' })).toBeNull()
  available = true
  fireEvent.click(screen.getByRole('button', { name: /retry/i }))
  expect(
    await screen.findByRole('button', { name: 'Review resolution' }),
  ).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('keeps a conflicting note through a failed refresh and retries only after explicit confirmation', async () => {
  enableDialogFixture()
  let attempts = 0
  let recovered = false
  const calls = mount('/incidents/id', (path, init) => {
    if (path.endsWith('/activity')) return data([])
    if (init.method === 'POST') {
      attempts++
      return attempts === 1
        ? Response.json(
            { error: { code: 'VERSION_CONFLICT', message: 'Record changed' } },
            { status: 409 },
          )
        : data({ ...item, version: 4 })
    }
    if (attempts && !recovered) return Response.json({}, { status: 503 })
    return data({
      ...item,
      version: recovered ? 3 : 2,
      allowedActions: { 'Add work note': 'notes' },
    })
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Add work note' }))
  fireEvent.change(screen.getByLabelText('Private work note'), {
    target: { value: 'Keep this note' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await screen.findByText(/Database unavailable/, {}, { timeout: 4000 })
  expect(screen.getByDisplayValue('Keep this note')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  expect(
    screen.queryByRole('button', { name: 'Use latest version' }),
  ).toBeNull()
  recovered = true
  fireEvent.click(screen.getAllByRole('button', { name: /retry/i }).at(-1)!)
  const confirm = await screen.findByRole('button', {
    name: 'Use latest version',
  })
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  expect(attempts).toBe(1)
  fireEvent.click(confirm)
  expect(attempts).toBe(1)
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(attempts).toBe(2))
  const posts = calls.mock.calls.filter(([, init]) => init.method === 'POST')
  expect(JSON.parse(String(posts[1]?.[1].body))).toEqual({
    expectedVersion: 3,
    text: 'Keep this note',
  })
})

it('keeps keyboard focus and navigates after the search results shrink', async () => {
  enableDialogFixture()
  vi.stubGlobal('scrollTo', vi.fn())
  const client = new QueryClient()
  const items = [
    { ...item, _id: 'id' },
    { ...item, _id: 'second' },
    { ...item, _id: 'third' },
  ]
  mount(
    '/search-fixture',
    (path) =>
      path.includes('search=')
        ? data({ items })
        : path.endsWith('/activity')
          ? data([])
          : path.endsWith('/unread-count')
            ? data({ count: 0 })
            : data(item),
    client,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Search incidents' }))
  const search = screen.getByRole('combobox', { name: 'Incident search' })
  fireEvent.change(search, { target: { value: 'checkout' } })
  await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3))
  fireEvent.keyDown(search, { key: 'ArrowUp' })
  expect(search).toHaveAttribute('aria-activedescendant', 'third')
  act(() =>
    client.setQueryData(
      ['workspace', 'me', '/incidents?pageSize=7&search=checkout'],
      { items: [items[0]] },
    ),
  )
  await waitFor(() =>
    expect(search).toHaveAttribute('aria-activedescendant', 'id'),
  )
  expect(search).toHaveFocus()
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(
    await screen.findByRole('heading', { name: item.shortDescription }),
  ).toBeVisible()
})

it('requires explicit approval for public fields and keeps internal details out of the preview', async () => {
  const calls = mount('/incidents/new', (url, init) => {
    if (url.endsWith('bridge'))
      return data({
        repos: [{ id: 11, name: 'fixtures/demo', status: 'Completed' }],
        policy: { defaultRepo: 11, auto: false },
      })
    if (url.endsWith('options/11'))
      return data({
        name: 'fixtures/demo',
        public: true,
        labels: [{ name: 'bug', color: 'fffaaa' }],
        assignees: [{ login: 'tester' }],
        milestones: [],
      })
    if (init.method === 'POST') return Response.json({}, { status: 409 })
    return data([])
  })
  fireEvent.change(document.querySelector('[name=shortDescription]')!, {
    target: { value: 'Receipt delay' },
  })
  fireEvent.change(document.querySelector('[name=description]')!, {
    target: { value: 'Internal material' },
  })
  fireEvent.change(document.querySelector('[name=serviceName]')!, {
    target: { value: 'Checkout' },
  })
  fireEvent.click(screen.getByLabelText('Also create an issue on GitHub'))
  await screen.findByText(/Public repository/)
  const submit = screen.getByRole('button', { name: 'Create incident' })
  expect(submit).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Public issue description'), {
    target: { value: 'Public summary' },
  })
  expect(document.querySelector('.bridge-preview')).not.toHaveTextContent(
    'Internal material',
  )
  fireEvent.click(screen.getByLabelText(/Approve publication/))
  expect(submit).toBeEnabled()
  fireEvent.click(submit)
  await waitFor(() =>
    expect(calls.mock.calls.some(([, init]) => init.method === 'POST')).toBe(
      true,
    ),
  )
  const post = calls.mock.calls.find(([, init]) => init.method === 'POST')!
  expect(JSON.parse(String(post[1].body)).githubPublication).toEqual({
    repo: 11,
    confirmed: true,
    fields: {
      title: 'Receipt delay',
      body: 'Public summary',
      assignees: [],
      milestone: null,
      labels: [],
    },
  })
})
