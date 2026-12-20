import '@testing-library/jest-dom/vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { it, expect, vi, afterEach } from 'vitest'
import { Context, useData } from '../services/workspace'
import Projects from '../pages/Projects'
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const actor = {
  user: {
    id: 'member',
    name: 'Member',
    email: 'fixture@example.test',
    role: 'VIEWER' as const,
    isActive: true,
  },
  token: 'fixture',
  notify: vi.fn(),
  signOut: vi.fn(),
}
function Read() {
  const q = useData<{ title: string }>('/incidents')
  return <p>{q.data?.title || 'Loading'}</p>
}
it('isolates cached results while switching projects and sends project context', async () => {
  const client = new QueryClient()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_: string, init: RequestInit) =>
      Response.json({
        success: true,
        data: { title: new Headers(init.headers).get('X-Project') },
      }),
    ),
  )
  const view = (project: string) => (
    <QueryClientProvider client={client}>
      <Context.Provider value={{ ...actor, project }}>
        <Read />
      </Context.Provider>
    </QueryClientProvider>
  )
  const screenView = render(view('ultron'))
  await screen.findByText('ultron')
  screenView.rerender(view('evenity'))
  expect(screen.queryByText('ultron')).toBeNull()
  await screen.findByText('evenity')
  expect(client.getQueryCache().getAll()).toHaveLength(2)
})
it('shows a project API failure without showing creation controls to a viewer', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({}, { status: 403 })),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Context.Provider value={actor}>
          <Projects />
        </Context.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByText(/do not have permission/)
  expect(screen.queryByText('New Project')).toBeNull()
})
