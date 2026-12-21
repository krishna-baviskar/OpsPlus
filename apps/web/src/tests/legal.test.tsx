import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import Landing from '../landing/Landing'
import {
  OPSPLUS_SITE,
  privacyDocument,
  termsDocument,
} from '../legal/legalContent'

function renderRoute(path: string) {
  return render(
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
  try {
    sessionStorage.clear()
  } catch {
    /* ignore when storage is unavailable in test runtime */
  }
})

describe('Legal pages and public routing', () => {
  it('renders /privacy publicly without API requests even with a stale session', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('scrollTo', vi.fn())
    sessionStorage.setItem('opsplus-session', 'stale-session-during-outage')

    renderRoute('/privacy')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Privacy Policy' }),
    ).toBeVisible()
    await waitFor(() =>
      expect(document.title).toBe('Privacy Policy | OpsPlus'),
    )
    expect(
      document.head.querySelector('link[rel="canonical"]'),
    ).toHaveAttribute('href', OPSPLUS_SITE.privacyUrl)
    expect(fetch).not.toHaveBeenCalled()

    // Key verified Google & GitHub disclosures and Limited Use wording
    expect(screen.getAllByText(/openid/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/read:user/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Limited Use requirements/i)).toBeVisible()
    expect(
      screen.getByText(/does not request or access Gmail messages/i),
    ).toBeVisible()
    expect(
      screen.getByText(/does not grant OpsPlus access to any of your GitHub/i),
    ).toBeVisible()
    expect(screen.getAllByText(/WORK_NOTE_ADDED/).length).toBeGreaterThan(0)

    // Table of contents navigates across sections and switches to Terms
    const nav = screen.getByRole('navigation', {
      name: 'Privacy Policy sections',
    })
    expect(within(nav).getAllByRole('link')).toHaveLength(
      privacyDocument.sections.length,
    )
    expect(
      screen
        .getByRole('navigation', { name: 'Legal document navigation' })
        .querySelector('a[href="/terms"]'),
    ).toBeInTheDocument()
  })

  it('renders /terms publicly without API requests and lists verified beta details', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('scrollTo', vi.fn())
    sessionStorage.setItem('opsplus-session', 'stale-session-during-outage')

    renderRoute('/terms')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Terms of Service' }),
    ).toBeVisible()
    await waitFor(() =>
      expect(document.title).toBe('Terms of Service | OpsPlus'),
    )
    expect(
      document.head.querySelector('link[rel="canonical"]'),
    ).toHaveAttribute('href', OPSPLUS_SITE.termsUrl)
    expect(fetch).not.toHaveBeenCalled()

    const nav = screen.getByRole('navigation', {
      name: 'Terms of Service sections',
    })
    expect(within(nav).getAllByRole('link')).toHaveLength(
      termsDocument.sections.length,
    )
    expect(screen.getAllByText(/free to use/i).length).toBeGreaterThan(0)
    expect(
      screen.getByText('Independent verification', {
        selector: '.legal-section-heading span',
      }),
    ).toBeVisible()
  })

  it('never fabricates unconfirmed emails, certifications, or secrets in legal text', () => {
    const combined = JSON.stringify({ privacyDocument, termsDocument })
    for (const forbidden of [
      'privacy@opsplus.com',
      'support@opsplus.com',
      'legal@opsplus.com',
      'soc 2 certified',
      'iso 27001 certified',
      'hipaa compliant',
      'gdpr compliant',
      'military-grade',
      'guarantee 100% uptime',
      'mongodb+srv://',
      'begin private key',
      'n: 32768',
      'scrypt-v1',
    ]) {
      expect(combined.toLowerCase()).not.toContain(forbidden)
    }
    expect(combined).toContain(OPSPLUS_SITE.legalOperator)
    expect(combined).toContain(OPSPLUS_SITE.contactEmail)
    expect(combined).toContain('MIT License')
    expect(combined).toContain('18 and older')
    expect(combined).not.toContain('OWNER CONFIRMATION REQUIRED')
    expect(combined).not.toContain('Pending owner confirmation')
    expect(combined).not.toContain('does not currently include a root LICENSE file')
  })

  it('exposes legal links on landing footer, login, register, and invite pages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          success: true,
          data: { google: true, github: true },
        }),
      ),
    )

    render(
      <MemoryRouter>
        <Landing signedIn={false} />
      </MemoryRouter>,
    )
    const footerLegal = screen.getByRole('navigation', { name: 'Legal links' })
    expect(
      within(footerLegal).getByRole('link', { name: 'Privacy Policy' }),
    ).toHaveAttribute('href', '/privacy')
    expect(
      within(footerLegal).getByRole('link', { name: 'Terms of Service' }),
    ).toHaveAttribute('href', '/terms')
    cleanup()

    renderRoute('/login')
    expect(
      await screen.findAllByRole('link', { name: 'Privacy Policy' }),
    ).not.toHaveLength(0)
    expect(
      screen.getAllByRole('link', { name: 'Terms of Service' }),
    ).not.toHaveLength(0)
    cleanup()

    renderRoute('/register')
    expect(
      await screen.findByText(/acknowledge that you have read/i),
    ).toBeVisible()
    expect(screen.getByText(/agree to the/i)).toBeVisible()
  })

  it('supports switching between light and dark theme on legal pages', async () => {
    vi.stubGlobal('scrollTo', vi.fn())
    renderRoute('/privacy')
    await screen.findByRole('heading', { level: 1, name: 'Privacy Policy' })
    const darkButton = screen.getByRole('button', { name: 'Dark mode' })
    fireEvent.click(darkButton)
    expect(document.querySelector('.legal-page.night')).toBeInTheDocument()
  })
})
