import pino from 'pino'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../../src/app.ts'
import { readConfig } from '../../src/config/env.ts'

const build = (isReady: () => boolean = () => false) =>
  createApp({
    config: { NODE_ENV: 'test', CORS_ORIGIN: 'http://localhost:5173' },
    logger: pino({ level: 'silent' }),
    isReady,
  })

describe('environment', () => {
  it('applies defaults', () => {
    expect(
      readConfig({ MONGODB_URI: 'mongodb://localhost/opsplus_dev' }),
    ).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      HOST: '127.0.0.1',
    })
  })
  it('rejects invalid values without printing them', () => {
    expect(() => readConfig({ PORT: '70000', MONGODB_URI: 'secret' })).toThrow(
      'PORT, MONGODB_URI',
    )
    expect(() => readConfig({})).toThrow('MONGODB_URI')
  })
})

describe('HTTP foundation', () => {
  it('correlates errors without caching or logging request data', async () => {
    const messages: string[] = []
    const app = createApp({
      config: { NODE_ENV: 'test', CORS_ORIGIN: 'https://ops.example.org' },
      logger: pino(
        { level: 'info' },
        {
          write(line: string) {
            messages.push(line)
          },
        },
      ),
      isReady: () => true,
    })
    const response = await request(app)
      .post('/api/missing?private=hidden-query')
      .send({ description: 'hidden-body' })
      .expect(404)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(messages.join('')).toContain(response.headers['x-request-id'])
    expect(messages.join('')).not.toMatch(/hidden-query|hidden-body/)
  })
  it('reports liveness independently of the database', async () => {
    const result = await request(build()).get('/api/health').expect(200)
    expect(result.body).toEqual({
      success: true,
      service: 'opsplus-api',
      status: 'ok',
      environment: 'test',
    })
    expect(result.headers['x-request-id']).toMatch(/^[a-f\d-]{36}$/)
    expect(result.headers['x-content-type-options']).toBe('nosniff')
  })
  it('reflects available, unavailable and recovered readiness', async () => {
    let ready = true
    const app = build(() => ready)
    expect(
      (await request(app).get('/api/ready').expect(200)).body.database,
    ).toBe('connected')
    ready = false
    expect(
      (await request(app).get('/api/ready').expect(503)).body.database,
    ).toBe('unavailable')
    await request(app).get('/api/health').expect(200)
    ready = true
    await request(app).get('/api/ready').expect(200)
  })
  it('returns a safe 404', async () => {
    const result = await request(build()).get('/missing').expect(404)
    expect(result.body.error.code).toBe('NOT_FOUND')
  })
  it('rejects malformed JSON and oversized bodies', async () => {
    const app = build()
    const result = await request(app)
      .post('/api/health')
      .type('json')
      .send('{"secret":')
      .expect(400)
    expect(result.body).toEqual({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must contain valid JSON.',
      },
    })
    await request(app)
      .post('/api/health')
      .send({ data: 'x'.repeat(33000) })
      .expect(413)
  })
  it('hides internal error details', async () => {
    const result = await request(
      build(() => {
        throw new Error('private detail')
      }),
    )
      .get('/api/ready')
      .expect(500)
    expect(result.text).not.toMatch(/stack|private detail/)
    expect(result.body.error.code).toBe('INTERNAL_ERROR')
  })
})
