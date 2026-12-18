import { randomUUID } from 'node:crypto'
import pino from 'pino'
import request from 'supertest'
import { expect, it } from 'vitest'
import { createApp } from '../../src/app.ts'
import { databaseReady, openDatabase } from '../../src/database/mongoose.ts'

import { isolatedUri } from '../fixtures/isolated-uri.ts'

it('connects to isolated MongoDB, verifies readiness, performs CRUD and disconnects', async () => {
  const connection = openDatabase(isolatedUri())
  try {
    await connection.asPromise()
    expect(connection.name).toBe('opsplus_test')
    const app = createApp({
      config: { NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost:5173' },
      logger: pino({ level: 'silent' }),
      isReady: () => databaseReady(connection),
    })
    await request(app).get('/api/ready').expect(200)
    const collection = connection
      .getClient()
      .db('opsplus_test')
      .collection<{ _id: string; value: number }>(`probe_${randomUUID()}`)
    try {
      await collection.insertOne({ _id: 'probe', value: 1 })
      expect(await collection.findOne({ _id: 'probe' })).toMatchObject({
        value: 1,
      })
      expect(
        (await collection.updateOne({ _id: 'probe' }, { $set: { value: 2 } }))
          .modifiedCount,
      ).toBe(1)
      expect(await collection.findOne({ _id: 'probe' })).toMatchObject({
        value: 2,
      })
      expect((await collection.deleteOne({ _id: 'probe' })).deletedCount).toBe(
        1,
      )
      expect(await collection.findOne({ _id: 'probe' })).toBeNull()
    } finally {
      await collection.drop()
    }
    await connection.close()
    await request(app).get('/api/ready').expect(503)
    await request(app).get('/api/health').expect(200)
    expect(connection.readyState).toBe(0)
  } finally {
    await connection.destroy()
  }
}, 20_000)

it('rejects incorrect authentication against the isolated service', async () => {
  const uri = new URL(isolatedUri())
  uri.password = randomUUID()
  const connection = openDatabase(uri.href)
  try {
    await expect(connection.asPromise()).rejects.toMatchObject({ code: 18 })
  } finally {
    await connection.destroy()
  }
}, 10_000)
