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
let published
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
    return Response.json({
      token: 'fixture',
      permissions: { issues: 'write' },
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    })
  if (path.startsWith('/repositories/'))
    return Response.json(repos.find((r) => path.endsWith('/' + r.id)))
  if (path === '/repos/fixtures/ultron/labels')
    return Response.json([{ name: 'bug', color: '9A3737' }])
  if (path === '/repos/fixtures/ultron/milestones')
    return Response.json([
      { number: 4, title: 'Winter release', state: 'open' },
    ])
  if (path === '/repos/fixtures/ultron/assignees')
    return Response.json([{ login: 'fixture' }])
  if (path === '/repos/fixtures/ultron/issues' && options.method === 'POST') {
    if (published) throw Error('Duplicate creation')
    const v = JSON.parse(options.body)
    published = {
      ...v,
      assignees: v.assignees.map((login) => ({ login })),
      labels: v.labels.map((name) => ({ name })),
      milestone: null,
      state: 'open',
      id: 22001,
      node_id: 'fixture-id',
      number: 17,
      user: { login: 'fixture[bot]' },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    return Response.json(published, { status: 201 })
  }
  if (path === '/repos/fixtures/ultron/issues/17' && published)
    return Response.json(published)
  if (path === '/repos/fixtures/ultron/issues/12')
    return Response.json({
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
    })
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
