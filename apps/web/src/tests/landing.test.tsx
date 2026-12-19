import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  act,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'
import Landing from '../landing/Landing'
import { Flow, clock } from '../landing/engine'
import { GithubLab, Lifecycle, Matrix } from '../landing/Intake'
import { Roles, Workbench, Inbox } from '../landing/Investigation'
import { Monitor, Sla } from '../landing/Reliability'
import Systems from '../landing/Systems'
const click = (text: string) => fireEvent.click(screen.getByText(text))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('serves a public root with login links without fetching workspace data', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
    'Detect. Automate.',
  )
  expect(screen.getAllByText('Sign In')[0]).toHaveAttribute('href', '/login')
  expect(screen.getByText('How It Works')).toHaveAttribute('href', '#workflow')
  expect(fetch).not.toHaveBeenCalled()
})
it('offers signed-in workspace navigation and dismisses mobile navigation with Escape', () => {
  render(
    <MemoryRouter>
      <Landing signedIn />
    </MemoryRouter>,
  )
  expect(screen.getAllByText('Open Workspace')[0]).toHaveAttribute(
    'href',
    '/dashboard',
  )
  const menu = screen.getByText('Menu')
  fireEvent.click(menu)
  expect(menu).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(menu, { key: 'Escape' })
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  expect(menu).toHaveFocus()
})
it('plays, pauses, steps and resets a deterministic flow', () => {
  vi.useFakeTimers()
  render(<Flow steps={['Queued', 'Checked', 'Saved']} />)
  click('Play')
  act(() => vi.advanceTimersByTime(2400))
  click('Pause')
  act(() => vi.advanceTimersByTime(5000))
  expect(screen.getByText('Checked')).toHaveAttribute('aria-current', 'step')
  fireEvent.click(screen.getByLabelText('Next step'))
  expect(screen.getByText('Replay')).toBeVisible()
  fireEvent.click(screen.getByLabelText('Reset'))
  expect(screen.getByText('Queued')).toHaveAttribute('aria-current', 'step')
})
it('keeps duplicate GitHub events local', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<GithubLab />)
  click('Send simulated event')
  click('Send Again')
  expect(screen.getByText('Duplicate recognized')).toBeVisible()
  expect(screen.getByText(/1 created/)).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})
it('offers only valid next actions even while inspecting a different state', () => {
  render(<Lifecycle />)
  const state = screen.getByRole('group', { name: 'Inspect lifecycle state' })
  fireEvent.click(within(state).getByText('VERIFIED'))
  expect(screen.getAllByText('CLOSED')).toHaveLength(1)
  fireEvent.click(screen.getAllByText('IN_PROGRESS').at(-1)!)
  fireEvent.click(screen.getAllByText('RESOLVED').at(-1)!)
  click('Reject fix')
  expect(screen.getByRole('status')).toHaveTextContent(
    /RESOLVED .* IN_PROGRESS/,
  )
})
it('maps low impact and urgency to the configured P4 targets', () => {
  render(<Matrix />)
  fireEvent.click(screen.getByLabelText(/Low impact, Low urgency/))
  expect(screen.getByRole('status')).toHaveTextContent('P4')
  expect(screen.getByRole('status')).toHaveTextContent('72 h')
})
it('correlates outages and retains the incident after recovery', () => {
  render(<Monitor />)
  click('Sustained outage')
  click('Sustained outage')
  expect(screen.getByText('#1042')).toBeVisible()
  click('Recovery')
  expect(screen.getByText(/Recovery recorded/)).toBeVisible()
  expect(screen.getByText('#1042')).toBeVisible()
})
it('distinguishes the deadline from a breach and deduplicates warnings', () => {
  expect(clock(5, 5)).toBe('At risk')
  expect(clock(5, 6, 5)).toBe('Met')
  expect(clock(5, 6)).toBe('Breached')
  render(<Sla />)
  click('+5 min')
  click('Check again')
  expect(screen.getByText(/Escalation events/)).toHaveTextContent('1')
  click('Start investigation')
  expect(screen.getByText('Met')).toBeVisible()
})
it('keeps role changes illustrative and review independent', () => {
  render(
    <>
      <Roles />
      <Workbench />
    </>,
  )
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Simulated role' })).getByText(
      'Viewer',
    ),
  )
  expect(screen.getByText(/No incident changes/)).toBeVisible()
  click('Begin investigation')
  click('Submit fix')
  click('Maya · Engineer')
  expect(screen.getByText('Verify resolution')).toBeDisabled()
  click('Noah · Reviewer')
  click('Insufficient evidence')
  click('Reject and return')
  click('Submit fix')
  click('Verify resolution')
  click('Close incident')
  expect(screen.getByText('Verified and closed')).toBeVisible()
})
it('isolates read state and preserves it during replay', () => {
  render(<Inbox />)
  click('Inbox · 6 unread')
  click('Mark all read')
  click('Replay events')
  expect(screen.getByText('Inbox · 0 unread')).toBeVisible()
  click('Leo · Reporter')
  expect(screen.getByText('Inbox · 6 unread')).toBeVisible()
})
it('switches scenarios and resets their playback', () => {
  render(<Systems />)
  click('Database outage')
  expect(screen.getByText('Engineer drafts a note')).toHaveAttribute(
    'aria-current',
    'step',
  )
})
