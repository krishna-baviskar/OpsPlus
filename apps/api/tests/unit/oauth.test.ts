import { generateKeyPair, SignJWT } from 'jose'
import { describe, expect, it, vi } from 'vitest'
import {
  provider,
  googleProfile,
  random,
  challenge,
} from '../../src/modules/auth/providers.ts'
import type { Config } from '../../src/config/env.ts'
const origin = 'https://example.test'
const config = {
  NODE_ENV: 'production',
  CORS_ORIGIN: origin,
  GOOGLE_CLIENT_ID: 'client',
  GOOGLE_CLIENT_SECRET: 'secret',
  GOOGLE_CALLBACK_URL: origin + '/api/auth/google/callback',
  GITHUB_OAUTH_CLIENT_ID: 'other',
  GITHUB_OAUTH_CLIENT_SECRET: 'different',
  GITHUB_OAUTH_CALLBACK_URL: origin + '/api/auth/github/callback',
} as Config
describe.each(['google', 'github'] as const)('%s', (p) => {
  const prefix = p === 'google' ? 'GOOGLE' : 'GITHUB_OAUTH'
  it.each(['CLIENT_ID', 'CLIENT_SECRET', 'CALLBACK_URL'])(
    'isolates missing %s',
    (key) => {
      const partial = { ...config, [prefix + '_' + key]: undefined }
      expect(provider(partial, p)).toBeUndefined()
      expect(
        provider(partial, p === 'google' ? 'github' : 'google'),
      ).toBeDefined()
    },
  )
  it('rejects foreign and plaintext callbacks and generates independent PKCE state', () => {
    for (const value of ['http://example.test', 'https://other.test'])
      expect(
        provider(
          {
            ...config,
            [prefix + '_CALLBACK_URL']: value + '/api/auth/' + p + '/callback',
          },
          p,
        ),
      ).toBeUndefined()
    const state = random(),
      verifier = random(),
      nonce = random()
    expect(state).not.toBe(random())
    const url = new URL(provider(config, p)!.authorize(state, verifier, nonce))
    expect(url.searchParams.get('code_challenge')).toBe(challenge(verifier))
    expect(url.searchParams.get('state')).toBe(state)
    expect(url.searchParams.has('client_secret')).toBe(false)
    expect(url.searchParams.get('nonce')).toBe(p === 'google' ? nonce : null)
  })
  it.each([503, 400, 200])(
    'handles failed provider exchanges (%i)',
    async (status) => {
      const mock = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(
          Response.json({ error: 'invalid_grant' }, { status }),
        )
      try {
        await expect(
          provider(config, p)!.identify(
            'fixture',
            random(),
            random(),
            () => {},
          ),
        ).rejects.toThrow(status === 503 ? 'temporary' : 'invalid')
      } finally {
        mock.mockRestore()
      }
    },
  )
})
const keys = await generateKeyPair('RS256')
it.each([
  'issuer',
  'audience',
  'azp',
  'email',
  'expiration',
  'signature',
  'nonce',
])('rejects invalid Google %s', async (caseName) => {
  const jwt = await new SignJWT({
    email: 'user@example.test',
    email_verified: caseName !== 'email',
    nonce: caseName === 'nonce' ? 'wrong' : 'nonce',
    azp: caseName === 'azp' ? 'wrong' : 'client',
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(caseName === 'issuer' ? 'wrong' : 'https://accounts.google.com')
    .setAudience(caseName === 'audience' ? 'wrong' : 'client')
    .setSubject('subject')
    .setIssuedAt()
    .setExpirationTime(caseName === 'expiration' ? 1 : '5m')
    .sign(keys.privateKey)
  const key =
    caseName === 'signature'
      ? (await generateKeyPair('RS256')).publicKey
      : keys.publicKey
  await expect(
    googleProfile(jwt, 'client', 'nonce', async () => key),
  ).rejects.toThrow()
})
it('chooses the verified primary email even if GitHub omits the public address', async () => {
  const mock = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ access_token: 'access' }))
    .mockResolvedValueOnce(Response.json({ id: 123, login: 'octo' }))
    .mockResolvedValueOnce(
      Response.json([
        { verified: true, primary: false, email: 'b@example.test' },
        { verified: true, primary: true, email: 'A@example.test' },
      ]),
    )
  try {
    expect(
      await provider(config, 'github')!.identify(
        'fixture',
        random(),
        random(),
        () => {},
      ),
    ).toMatchObject({ email: 'a@example.test', subject: '123' })
  } finally {
    mock.mockRestore()
  }
})
