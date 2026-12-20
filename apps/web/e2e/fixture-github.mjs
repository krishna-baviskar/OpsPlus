// Loaded only by the local --projects browser fixture.
if (
  process.env.NODE_ENV !== 'test' ||
  !new URL(process.env.MONGODB_URI).pathname.startsWith('/opsplus_test_ui_')
)
  throw Error('Test database required')
const repos = [
  { id: 910, full_name: 'fixtures/ultron', permissions: { admin: true } },
  { id: 911, full_name: 'fixtures/evenity', permissions: { admin: true } },
]
const real = globalThis.fetch
globalThis.fetch = async (url, options) => {
  const u = new URL(url)
  if (!['github.com', 'api.github.com'].includes(u.hostname))
    return real(url, options)
  const path = u.pathname
  if (path === '/login/oauth/access_token')
    return Response.json({ access_token: 'fixture' })
  if (path === '/user/installations')
    return Response.json({ installations: [{ id: 77, app_id: 888 }] })
  if (path === '/user/installations/77/repositories')
    return Response.json({ repositories: repos })
  if (path === '/app/installations/77/access_tokens')
    return Response.json({ token: 'fixture' })
  if (path.startsWith('/repositories/'))
    return Response.json(repos.find((r) => path.endsWith('/' + r.id)))
  if (path === '/repos/fixtures/evenity/issues') return Response.json([])
  if (path === '/repos/fixtures/ultron/issues')
    return Response.json([
      {
        id: 11111,
        number: 12,
        title: 'Search results missing after refresh',
        body: 'Search list clears after a refresh',
        state: 'open',
        user: { login: 'fixture' },
        assignees: [{ login: 'fixture' }],
        labels: [{ name: 'bug' }],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ])
  throw Error('Unexpected GitHub fixture call')
}
