import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'

export async function benchmark({ db, api, password, body, signature }) {
  assert.equal(api, 'http://127.0.0.1:4098/api')
  const login = await fetch(api + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.test', password }),
  })
  assert.equal(login.status, 200)
  const token = (await login.json()).data.accessToken
  const headers = {
    Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json',
  }
  async function measure(label, total, operation) {
    const times = [],
      counts = {},
      start = performance.now()
    let next = 0
    async function client() {
      while (next < total) {
        const index = next++,
          before = performance.now()
        const result = await operation(index)
        await result.arrayBuffer()
        times.push(performance.now() - before)
        counts[result.status] = (counts[result.status] ?? 0) + 1
      }
    }
    await Promise.all(Array.from({ length: 4 }, client))
    const ms = performance.now() - start
    times.sort((a, b) => a - b)
    const percentiles = [0.5, 0.95, 0.99].map((p) =>
      Number(times[Math.ceil(p * total) - 1].toFixed(2)),
    )
    console.log(
      JSON.stringify({
        label,
        total,
        counts,
        ms: Math.round(ms),
        rps: Number(((total * 1000) / ms).toFixed(1)),
        percentiles,
      }),
    )
    return counts
  }
  assert.equal(
    (await measure('health', 100, () => fetch(api + '/health')))[200],
    100,
  )
  const incidents = db.collection('incidents')
  const before = await incidents.countDocuments()
  const create = await measure('create', 40, (i) =>
    fetch(api + '/incidents', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        shortDescription: 'Synthetic checkout ' + i,
        description: 'Synthetic test workload',
        serviceName: 'Bench',
        category: 'Application',
        environment: 'Staging',
        impact: 2,
        urgency: 2,
      }),
    }),
  )
  assert.equal(create[201], 40)
  assert.equal(await incidents.countDocuments(), before + 40)
  assert.equal((await incidents.distinct('incidentNumber')).length, before + 40)
  const list = await measure('list', 80, (i) =>
    fetch(
      api +
        '/incidents?status=NEW&pageSize=10&page=' +
        ((i % 4) + 1) +
        '&sort=createdAt&order=desc',
      { headers },
    ),
  )
  assert.equal(list[200], 80)
  const item = await incidents.findOne({ serviceName: 'Bench' })
  const writes = await measure('transition', 12, () =>
    fetch(api + '/incidents/' + item._id + '/transitions', {
      method: 'POST',
      headers,
      body: JSON.stringify({ expectedVersion: 0, toStatus: 'IN_PROGRESS' }),
    }),
  )
  assert.equal(writes[200], 1)
  assert.equal(writes[409], 11)
  assert.equal((await incidents.findOne({ _id: item._id })).activity.length, 2)
  const replay = await measure('webhook', 12, () =>
    fetch(api + '/webhooks/github', {
      method: 'POST',
      body,
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Event': 'issues',
        'X-GitHub-Delivery': randomUUID(),
        'X-Hub-Signature-256': signature,
      },
    }),
  )
  assert.equal(replay[200], 12)
  assert.equal(await incidents.countDocuments({ source: 'GITHUB' }), 1)
  for (const [name, filter, sort] of [
    ['incidents', { status: 'NEW' }, { createdAt: -1, _id: -1 }],
    [
      'checks',
      { serviceId: String((await db.collection('monitors').findOne())._id) },
      { at: -1 },
    ],
  ]) {
    const plan = await db.db
      .collection(name)
      .find(filter)
      .sort(sort)
      .limit(10)
      .explain('executionStats')
    const {
      nReturned,
      totalKeysExamined,
      totalDocsExamined,
      executionTimeMillis,
    } = plan.executionStats
    console.log(name, {
      nReturned,
      totalKeysExamined,
      totalDocsExamined,
      executionTimeMillis,
      indexed: JSON.stringify(plan.queryPlanner.winningPlan).includes('IXSCAN'),
    })
  }
}

export async function verifyRestore(db) {
  const source = db.name
  assert.match(source, /^opsplus_test_ui_[a-f0-9]{32}$/)
  const target = 'opsplus_test_restore_' + randomUUID().replaceAll('-', '')
  const restored = db.useDb(target)
  assert.equal((await restored.db.collections()).length, 0)
  const script = [
    'set -eu',
    'command -v mongodump >/dev/null',
    'command -v mongorestore >/dev/null',
    'archive=$(mktemp)',
    'trap \'rm -f "$archive"\' EXIT',
    'mongodump --quiet --host 127.0.0.1 -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db "$1" --archive="$archive" --gzip',
    'mongorestore --quiet --host 127.0.0.1 -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive="$archive" --gzip --nsInclude="$1.*" --nsFrom="$1.*" --nsTo="$2.*" --stopOnError',
  ].join('\n')
  execFileSync(
    'docker',
    [
      'compose',
      '--profile',
      'test',
      'exec',
      '-T',
      'mongodb-test',
      'sh',
      '-s',
      '--',
      source,
      target,
    ],
    { input: script, timeout: 60000 },
  )
  for (const collection of await db.db.collections()) {
    const copy = restored.db.collection(collection.collectionName)
    const count = await collection.countDocuments()
    assert.equal(await copy.countDocuments(), count)
    const indexes = async (c) =>
      (await c.indexes())
        .map(
          ({
            name,
            key,
            unique,
            partialFilterExpression,
            expireAfterSeconds,
            sparse,
          }) => ({
            name,
            key,
            unique,
            partialFilterExpression,
            expireAfterSeconds,
            sparse,
          }),
        )
        .sort((a, b) => a.name.localeCompare(b.name))
    assert.deepEqual(await indexes(copy), await indexes(collection))
    const record = await collection.findOne()
    if (record)
      assert.deepEqual(await copy.findOne({ _id: record._id }), record)
    console.log('Restore verified', collection.collectionName, count)
  }
  const incident = await restored.db
    .collection('incidents')
    .findOne({ source: 'MONITORING', status: 'CLOSED' })
  const monitor = await restored.db.collection('monitors').findOne()
  assert.equal(incident.monitorId, String(monitor._id))
  assert.ok(
    await restored.db
      .collection('checks')
      .findOne({ serviceId: incident.monitorId }),
  )
  if (restored.name === target)
    for (const collection of await restored.db.collections())
      await collection.drop()
}
