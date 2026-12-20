import { OrganisationSwitcher } from './OrganisationGate'
import { ProjectNav } from './Projects'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { useTheme } from '../services/theme'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import {
  Bell,
  LayoutDashboard,
  Inbox,
  PanelsTopLeft,
  Plus,
  ShieldCheck,
  Github,
  Activity,
  UserRound,
  LogOut,
  PanelLeft,
  Search,
  ChevronDown,
  Menu,
} from 'lucide-react'
import {
  useSession,
  write,
  review,
  useData,
  useDebounce,
  type Page,
} from '../services/workspace'
import { Brand, Modal, Alert, Loading } from '../components/ui/Kit'
function Lookup({ close }: { close: () => void }) {
  const [value, set] = useState(''),
    [index, select] = useState(0)
  const term = useDebounce(value)
  const results = useData<Page>(
    '/incidents?pageSize=7&search=' + encodeURIComponent(term),
    !!term,
  )
  const items = term === value.trim() ? results.data?.items || [] : []
  const active = Math.min(index, items.length - 1)
  const navigate = useNavigate()
  return (
    <Modal title="Find an incident" close={close}>
      <input
        role="combobox"
        aria-label="Incident search"
        aria-expanded={!!items.length}
        aria-controls="results"
        aria-activedescendant={items[active]?._id}
        placeholder="Incident number or title…"
        maxLength={100}
        value={value}
        onChange={(e) => {
          set(e.target.value)
          select(0)
        }}
        onKeyDown={(e) => {
          if (!items.length || term !== value.trim()) return
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault()
            select(
              (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) %
                items.length,
            )
          }
          if (e.key === 'Enter' && items[active]) {
            e.preventDefault()
            close()
            navigate('/incidents/' + items[active]._id)
          }
        }}
      />
      {term && results.isPending ? (
        <Loading shape="rows" label="matching incidents" />
      ) : results.error ? (
        <Alert error={results.error} />
      ) : term && !items.length ? (
        <p>No matching incidents</p>
      ) : null}
      <div role="listbox" id="results" aria-label="Matching incidents">
        {items.map((item, i) => (
          <Link
            key={item._id}
            id={item._id}
            role="option"
            aria-selected={active === i}
            onClick={close}
            to={'/incidents/' + item._id}
          >
            {item.incidentNumber} · {item.shortDescription}
          </Link>
        ))}
      </div>
    </Modal>
  )
}
function Alerts() {
  const unread = useData<{ count: number }>(
    '/notifications/unread-count',
    true,
    30000,
  )
  return (
    <Link
      className="inbox-link"
      aria-label={'Notifications ' + (unread.data?.count ?? '')}
      to="/reliability/notifications"
    >
      <Bell aria-hidden="true" />
      {unread.isLoading && (
        <span className="op-count" aria-label="Loading notification count" />
      )}
      {!!unread.data?.count && (
        <b>{unread.data.count > 99 ? '99+' : unread.data.count}</b>
      )}
    </Link>
  )
}
export default function Shell({ children }: { children: ReactNode }) {
  const { user, signOut } = useSession()
  const [compact, collapse] = useState(false)
  const [drawer, open] = useState(false),
    [search, show] = useState(false)
  const { pathname } = useLocation()
  const { theme, dark, changeTheme } = useTheme()
  const menu = useRef<HTMLDetailsElement>(null)
  const links = [
    ['Overview', 'Dashboard', '/dashboard', LayoutDashboard],
    ['', 'My work', '/my-work', Inbox],
    ['Incidents', 'All incidents', '/incidents', PanelsTopLeft],
    ['', 'Create incident', '/incidents/new', Plus],
    ['', 'Verification centre', '/verification', ShieldCheck],
    ['Automation', 'Monitoring', '/reliability/services', Activity],
    ['', 'Service levels', '/reliability/slas', ShieldCheck],
    ['', 'Routing rules', '/reliability/rules', PanelsTopLeft],
    ['', 'GitHub integration', '/integrations/github', Github],
    ['System', 'Infrastructure status', '/system/status', Activity],
    ['', 'My profile', '/settings/profile', UserRound],
  ] as const
  const title =
    (pathname === '/team'
      ? 'Team'
      : pathname === '/organisation'
        ? 'Organisation'
        : '') ||
    (pathname.startsWith('/projects') ? 'Projects' : '') ||
    links.find((link) => link[2] === pathname)?.[1] ||
    (pathname === '/reliability/notifications'
      ? 'Notifications'
      : pathname.startsWith('/reliability/services/')
        ? 'Service details'
        : 'Incident details')
  useEffect(() => {
    document.title = title + ' · OpsPlus'
    open(false)
    show(false)
    if (menu.current) menu.current.open = false
    window.scrollTo?.(0, 0)
  }, [title, pathname])
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        show(true)
      }
      if (e.key === 'Escape' && menu.current?.open) {
        menu.current.open = false
        menu.current.querySelector('summary')?.focus()
      }
    }
    function outside(e: MouseEvent) {
      if (menu.current && !menu.current.contains(e.target as Node))
        menu.current.open = false
    }
    document.addEventListener('keydown', keys)
    document.addEventListener('click', outside)
    return () => {
      document.removeEventListener('keydown', keys)
      document.removeEventListener('click', outside)
    }
  }, [])
  const nav = (
    <nav aria-label="Workspace">
      <OrganisationSwitcher />
      <ProjectNav />
      {links.map(([group, label, path, Icon]) => {
        if (
          (path === '/incidents/new' && !write(user)) ||
          (path === '/verification' && !review(user))
        )
          return null
        return (
          <div key={path}>
            {group && <small>{group}</small>}
            <NavLink
              end={path === '/incidents'}
              title={label}
              aria-label={label}
              onClick={() => open(false)}
              to={path}
            >
              <Icon />
              <span>{label}</span>
            </NavLink>
          </div>
        )
      })}
      <button onClick={() => signOut()} aria-label="Sign out" title="Sign out">
        <LogOut />
        <span>Sign out</span>
      </button>
    </nav>
  )
  return (
    <div className={'workspace ' + (compact ? 'compact ' : '') + theme}>
      <a href="#main" className="skip">
        Skip to content
      </a>
      <aside className="rail">
        <Brand />
        {nav}
      </aside>
      {drawer && (
        <Modal drawer title="OpsPlus" close={() => open(false)}>
          {nav}
        </Modal>
      )}
      {search && <Lookup close={() => show(false)} />}
      <div className="area">
        <div role="banner" className="bar">
          <button
            className="desktop"
            aria-label="Toggle sidebar"
            onClick={() => {
              collapse(!compact)
            }}
          >
            <PanelLeft />
          </button>
          <button
            className="mobile"
            aria-label="Open navigation"
            onClick={() => open(true)}
          >
            <Menu />
          </button>

          <ThemeToggle dark={dark} changeTheme={changeTheme} />
          <Alerts />
          <div className="crumb">
            <Link to="/dashboard">Workspace</Link> / {title}
          </div>
          <button
            className="lookup"
            aria-label="Search incidents"
            onClick={() => show(true)}
          >
            <Search />
            <span>Search incidents</span>
            <kbd aria-hidden="true" title="Ctrl K" />
          </button>
          {write(user) && pathname != '/incidents/new' && (
            <Link
              className="primary button"
              aria-label="Create incident"
              to="/incidents/new"
            >
              <Plus />
              <span>Create incident</span>
            </Link>
          )}
          <details ref={menu}>
            <summary title="Account menu">
              <b aria-hidden="true" className="avatar">
                {user.name.slice(0, 1)}
              </b>
              <span>
                {user.name}
                <small>{user.role}</small>
              </span>
              <span className="sr-only">Account menu</span>
              <ChevronDown />
            </summary>
            <div className="popover">
              <Link to="/settings/profile">My profile</Link>
              <button onClick={() => signOut()}>Sign out</button>
            </div>
          </details>
        </div>
        <div
          id="main"
          role={pathname === '/system/status' ? undefined : 'main'}
          className="content"
          tabIndex={-1}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
