import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { z } from 'zod'
import type { Config } from '../../config/env.ts'

export const providers = ['google', 'github'] as const
export type Provider = (typeof providers)[number]
export type Profile = {
  subject: string
  email: string
  name: string
  avatar?: string
}
export const random = () => randomBytes(32).toString('base64url')
export const challenge = (s: string) =>
  createHash('sha256').update(s).digest('base64url')
export class OAuthError extends Error {}
const keys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
)
const address = z
  .email()
  .max(254)
  .transform((v) => v.toLowerCase())
const subject = z.string().min(1).max(255)
function picture(value: unknown) {
  if (
    typeof value === 'string' &&
    value.length < 1024 &&
    value.startsWith('https://')
  )
    return value
  return undefined
}
export async function googleProfile(
  token: string,
  id: string,
  nonce: string,
  jwks: JWTVerifyGetKey = keys,
): Promise<Profile> {
  const { payload: p } = await jwtVerify(token, jwks, {
    algorithms: ['RS256'],
    issuer: ['accounts.google.com', 'https://accounts.google.com'],
    audience: id,
    requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
    maxTokenAge: '10m',
  })
  if (
    p.nonce !== nonce ||
    (p.azp !== undefined && p.azp !== id) ||
    (Array.isArray(p.aud) && p.aud.length > 1 && p.azp !== id)
  )
    throw new OAuthError('invalid')
  if (p.email_verified !== true || !address.safeParse(p.email).success)
    throw new OAuthError('email')
  return {
    subject: subject.parse(p.sub),
    email: address.parse(p.email),
    name: typeof p.name === 'string' ? p.name.slice(0, 100) : '',
    avatar: picture(p.picture),
  }
}
async function json(url: string, options: RequestInit) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  })
  if (!response.ok)
    throw new OAuthError(response.status >= 500 ? 'temporary' : 'invalid')
  return response.json()
}
export function provider(c: Config, p: Provider) {
  const google = p === 'google'
  const prefix = google ? 'GOOGLE' : 'GITHUB_OAUTH'
  const client_id = c[`${prefix}_CLIENT_ID`],
    client_secret = c[`${prefix}_CLIENT_SECRET`],
    redirect_uri = c[`${prefix}_CALLBACK_URL`]
  if (
    !client_id ||
    !client_secret ||
    !redirect_uri ||
    [client_id, client_secret].some((v) => !/^[!-~]{1,512}$/.test(v))
  )
    return
  if (
    !google &&
    (client_id === c.GITHUB_CLIENT_ID ||
      client_secret === c.GITHUB_CLIENT_SECRET)
  )
    return
  const origin = URL.parse(redirect_uri)
  if (
    !origin ||
    (origin.origin !== c.CORS_ORIGIN &&
      origin.origin !== 'https://opspluse.vercel.app') ||
    redirect_uri !== origin.origin + '/api/auth/' + p + '/callback' ||
    (origin.protocol !== 'https:' &&
      !(
        c.NODE_ENV !== 'production' &&
        origin.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(origin.hostname)
      ))
  )
    return
  return {
    authorize(state: string, verifier: string, nonce: string) {
      const url = new URL(
        google
          ? 'https://accounts.google.com/o/oauth2/v2/auth'
          : 'https://github.com/login/oauth/authorize',
      )
      url.search = new URLSearchParams({
        client_id,
        redirect_uri,
        state,
        response_type: 'code',
        scope: google ? 'openid email profile' : 'read:user user:email',
        code_challenge: challenge(verifier),
        code_challenge_method: 'S256',
        ...(google ? { nonce, prompt: 'select_account' } : {}),
      }).toString()
      return url.href
    },
    async identify(
      code: string,
      verifier: string,
      nonce: string,
      stage: (name: string) => void,
    ): Promise<Profile> {
      const data = await json(
        google
          ? 'https://oauth2.googleapis.com/token'
          : 'https://github.com/login/oauth/access_token',
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: new URLSearchParams({
            client_id,
            client_secret,
            redirect_uri,
            code,
            code_verifier: verifier,
            grant_type: 'authorization_code',
          }),
        },
      )
      if (data.error) throw new OAuthError('invalid')
      stage('identity')
      if (google)
        return googleProfile(z.string().parse(data.id_token), client_id, nonce)
      const token = z.string().min(1).parse(data.access_token)
      const headers = {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'OpsPlus-Login',
      }
      const [user, list] = await Promise.all(
        ['', '/emails'].map((path) =>
          json('https://api.github.com/user' + path, { headers }),
        ),
      )
      const emails = z
        .array(
          z.object({
            email: z.string(),
            verified: z.boolean(),
            primary: z.boolean(),
          }),
        )
        .parse(list)
        .filter((e) => e.verified && address.safeParse(e.email).success)
      const selected = emails.find((e) => e.primary) ?? emails[0]
      if (!selected) throw new OAuthError('email')
      return {
        subject: String(z.number().int().positive().parse(user.id)),
        email: address.parse(selected.email),
        name: (user.name || user.login).slice(0, 100),
        avatar: picture(user.avatar_url),
      }
    },
  }
}
