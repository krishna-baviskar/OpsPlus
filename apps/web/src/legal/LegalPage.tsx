import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import {
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  FileText,
  Link2,
  Printer,
  ShieldCheck,
} from 'lucide-react'
import { Brand } from '../components/ui/Kit'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { useTheme } from '../services/theme'
import {
  legalDocuments,
  OPSPLUS_SITE,
  type LegalBlock,
  type LegalDocType,
} from './legalContent'
import './legal.css'

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  const selector = `meta[${attr}="${key}"]`
  const existing = document.head.querySelector<HTMLMetaElement>(selector)
  if (existing) {
    const previous = existing.getAttribute('content')
    existing.setAttribute('content', content)
    return () => {
      if (previous === null) existing.remove()
      else existing.setAttribute('content', previous)
    }
  }
  const meta = document.createElement('meta')
  meta.setAttribute(attr, key)
  meta.setAttribute('content', content)
  document.head.append(meta)
  return () => meta.remove()
}

function upsertCanonical(href: string) {
  const existing = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  )
  if (existing) {
    const previous = existing.getAttribute('href')
    existing.setAttribute('href', href)
    return () => {
      if (previous === null) existing.remove()
      else existing.setAttribute('href', previous)
    }
  }
  const link = document.createElement('link')
  link.setAttribute('rel', 'canonical')
  link.setAttribute('href', href)
  document.head.append(link)
  return () => link.remove()
}

function renderCell(text: string) {
  if (/^https:\/\//.test(text)) {
    return (
      <a href={text} target="_blank" rel="noopener noreferrer">
        {text.replace(/^https:\/\//, '')}
      </a>
    )
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
    return <a href={'mailto:' + text}>{text}</a>
  }
  return text
}

function LegalBlockView({ block }: { block: LegalBlock }) {
  switch (block.type) {
    case 'p':
      return <p>{block.text}</p>
    case 'ul':
      return (
        <ul>
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )
    case 'callout':
      return (
        <div
          className={'legal-callout ' + block.tone}
          role={block.tone === 'warning' ? 'note' : undefined}
        >
          <strong>{block.title}</strong>
          <p>{block.text}</p>
        </div>
      )
    case 'table':
      return (
        <div className="legal-table-wrap">
          <table className="legal-table">
            <caption>{block.caption}</caption>
            <thead>
              <tr>
                {block.headers.map((header) => (
                  <th key={header} scope="col">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, idx) => (
                <tr key={idx}>
                  {row.map((cell, cellIdx) => (
                    <td key={cellIdx}>{renderCell(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'links':
      return (
        <ul className="legal-links-list">
          {block.items.map((item) => (
            <li key={item.href}>
              <a
                href={item.href}
                target={item.external ? '_blank' : undefined}
                rel={item.external ? 'noopener noreferrer' : undefined}
              >
                {item.label}
                {item.external && <ExternalLink size={14} aria-hidden="true" />}
              </a>
              {item.note && <> — {item.note}</>}
            </li>
          ))}
        </ul>
      )
  }
}

export default function LegalPage({ doc }: { doc: LegalDocType }) {
  const { theme, dark, changeTheme } = useTheme()
  const location = useLocation()
  const content = legalDocuments[doc]
  const [activeId, setActiveId] = useState(
    () => location.hash.slice(1) || content.sections[0]!.id,
  )
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const previousTitle = document.title
    document.title = content.pageTitle
    const cleanups = [
      upsertMeta('name', 'description', content.description),
      upsertMeta('property', 'og:title', content.pageTitle),
      upsertMeta('property', 'og:description', content.description),
      upsertMeta('property', 'og:url', content.canonicalUrl),
      upsertMeta('property', 'og:type', 'website'),
      upsertCanonical(content.canonicalUrl),
    ]
    return () => {
      document.title = previousTitle
      for (const cleanup of cleanups) cleanup()
    }
  }, [content])

  useEffect(() => {
    const hashId = location.hash.slice(1)
    if (hashId) {
      const target = document.getElementById(hashId)
      if (target) {
        setActiveId(hashId)
        target.scrollIntoView()
        return
      }
    }
    setActiveId(content.sections[0]!.id)
    window.scrollTo?.(0, 0)
  }, [content, location.hash])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
          )[0]
        if (visible?.target.id) setActiveId(visible.target.id)
      },
      { rootMargin: '-96px 0px -65% 0px', threshold: 0 },
    )
    for (const section of content.sections) {
      const node = document.getElementById(section.id)
      if (node) observer.observe(node)
    }
    return () => observer.disconnect()
  }, [content])

  const Icon = doc === 'privacy' ? ShieldCheck : FileText

  return (
    <div className={'legal-page ' + theme}>
      <a className="legal-skip" href="#legal-content">
        Skip to {content.title}
      </a>
      <header className="legal-header">
        <div className="legal-wrap legal-header-inner">
          <div className="legal-brand-group">
            <Link className="legal-home-link" to="/">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Home</span>
            </Link>
            <Link
              className="legal-brand-link"
              to="/"
              aria-label="OpsPlus home"
            >
              <Brand />
            </Link>
          </div>
          <div className="legal-header-actions">
            <nav
              className="legal-doc-switch"
              aria-label="Legal document navigation"
            >
              <Link
                to="/privacy"
                aria-current={doc === 'privacy' ? 'page' : undefined}
              >
                Privacy Policy
              </Link>
              <Link
                to="/terms"
                aria-current={doc === 'terms' ? 'page' : undefined}
              >
                Terms of Service
              </Link>
            </nav>
            <button
              type="button"
              className="legal-print-btn"
              onClick={() => window.print()}
            >
              <Printer size={15} aria-hidden="true" />
              <span>Print</span>
            </button>
            <ThemeToggle dark={dark} changeTheme={changeTheme} />
          </div>
        </div>
      </header>

      <main className="legal-wrap legal-main" id="legal-content" tabIndex={-1}>
        <section className="legal-hero" aria-labelledby="legal-title">
          <div className="legal-hero-top">
            <span className="legal-hero-icon" aria-hidden="true">
              <Icon size={24} />
            </span>
            <span className="legal-status-pill">{content.reviewStatus}</span>
          </div>
          <h1 id="legal-title">{content.title}</h1>
          <p className="legal-hero-summary">{content.heroSummary}</p>
          <dl className="legal-meta-grid">
            <div>
              <dt>Version</dt>
              <dd>{content.version}</dd>
            </div>
            <div>
              <dt>Effective date</dt>
              <dd>{content.effectiveDate}</dd>
            </div>
            <div>
              <dt>Last updated</dt>
              <dd>{content.lastUpdated}</dd>
            </div>
            <div>
              <dt>Product stage &amp; pricing</dt>
              <dd>
                {OPSPLUS_SITE.stage} · {OPSPLUS_SITE.pricing}
              </dd>
            </div>
          </dl>
        </section>

        <details
          className="legal-toc-mobile"
          open={mobileOpen}
          onToggle={(event) => setMobileOpen(event.currentTarget.open)}
        >
          <summary>
            <span>Table of contents ({content.sections.length} sections)</span>
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <nav aria-label={content.title + ' table of contents'}>
            <ol className="legal-toc-list">
              {content.sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={'#' + section.id}
                    aria-current={
                      activeId === section.id ? 'location' : undefined
                    }
                    onClick={() => {
                      setActiveId(section.id)
                      setMobileOpen(false)
                    }}
                  >
                    <span className="legal-toc-num">{section.number}.</span>
                    <span>{section.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </details>

        <div className="legal-layout">
          <aside className="legal-toc-sidebar">
            <h2 className="legal-toc-heading">Contents</h2>
            <nav aria-label={content.title + ' sections'}>
              <ol className="legal-toc-list">
                {content.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={'#' + section.id}
                      aria-current={
                        activeId === section.id ? 'location' : undefined
                      }
                      onClick={() => setActiveId(section.id)}
                    >
                      <span className="legal-toc-num">{section.number}.</span>
                      <span>{section.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          <article className="legal-article">
            <section
              className="legal-overview-card"
              aria-labelledby="legal-overview-heading"
            >
              <h2 id="legal-overview-heading">{content.overviewTitle}</h2>
              <p>{content.overviewSubtitle}</p>
              <dl className="legal-overview-grid">
                {content.overviewItems.map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {content.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="legal-section"
                aria-labelledby={section.id + '-heading'}
              >
                <h2
                  id={section.id + '-heading'}
                  className="legal-section-heading"
                >
                  <span className="legal-section-num">{section.number}.</span>
                  <span>{section.title}</span>
                  <a
                    className="legal-anchor-link"
                    href={'#' + section.id}
                    aria-label={'Link to section ' + section.title}
                    onClick={() => setActiveId(section.id)}
                  >
                    <Link2 size={15} aria-hidden="true" />
                  </a>
                </h2>
                {section.blocks.map((block, index) => (
                  <LegalBlockView key={index} block={block} />
                ))}
              </section>
            ))}
          </article>
        </div>
      </main>

      <footer className="legal-footer">
        <div className="legal-wrap legal-footer-inner">
          <div className="legal-footer-brand">
            <Brand />
            <p>{OPSPLUS_SITE.tagline}</p>
          </div>
          <nav className="legal-footer-nav" aria-label="Footer navigation">
            <Link to="/">Back to home</Link>
            <Link
              to="/privacy"
              aria-current={doc === 'privacy' ? 'page' : undefined}
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              aria-current={doc === 'terms' ? 'page' : undefined}
            >
              Terms of Service
            </Link>
            <Link to="/system/status">System status</Link>
            <Link to="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
