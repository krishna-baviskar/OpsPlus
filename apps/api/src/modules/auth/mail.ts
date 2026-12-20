import { randomBytes, createHash, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import { waitUntil } from '@vercel/functions'
import type { Config } from '../../config/env.ts'

export const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex')
export const newToken = (minutes: number) => {
  const token = randomBytes(32).toString('hex')
  return {
    token,
    hash: digest(token),
    expires: new Date(Date.now() + minutes * 60000),
  }
}
export type Message = { to: string; subject: string; text: string }
export type Mailer = ReturnType<typeof mailer>
export function mailer(cfg: Config, capture?: (m: Message) => void) {
  const provider = cfg.MAIL_PROVIDER
  if (
    (provider === 'capture' && cfg.NODE_ENV === 'production') ||
    (provider === 'resend' &&
      (!cfg.RESEND_API_KEY || !cfg.MAIL_FROM || cfg.NODE_ENV === 'test'))
  )
    throw Error('Invalid mail provider configuration')
  async function send(
    to: string,
    subject: string,
    body: string,
    route?: string,
    token?: string,
    expires?: Date,
  ) {
    const link =
      route && token ? cfg.CORS_ORIGIN + '/' + route + '#token=' + token : ''
    const message = {
      to,
      subject: 'OpsPlus | ' + subject,
      text: [
        'OpsPlus',
        'Detect. Automate. Resolve. Verify.',
        body,
        link,
        expires ? 'Expires ' + expires.toISOString() : '',
        'Never share this link or your password. If this was unexpected, contact your administrator.',
      ]
        .filter(Boolean)
        .join('\n\n'),
    }
    if (cfg.NODE_ENV === 'test' && capture) {
      capture(message)
      return 'Captured'
    }
    if (provider === 'disabled') return 'Disabled'
    const id = randomUUID()
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const live = provider === 'resend'
        const r = await fetch(
          live
            ? 'https://api.resend.com/emails'
            : 'http://127.0.0.1:' + cfg.MAIL_CAPTURE_PORT + '/messages',
          {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(2200),
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': id,
              ...(live && { Authorization: 'Bearer ' + cfg.RESEND_API_KEY }),
            },
            body: JSON.stringify(
              live ? { ...message, from: cfg.MAIL_FROM } : message,
            ),
          },
        )
        if (
          r.ok &&
          z.object({ id: z.string() }).safeParse(await r.json()).success
        )
          return live ? 'Provider accepted' : 'Captured'
        if (r.status < 500 && r.status !== 429) break
      } catch {
        /* Provider details and link contents never enter application logs. */
      }
      if (attempt < 2) await wait(200 * 2 ** attempt)
    }
    return 'Failed'
  }
  return {
    send(...args: Parameters<typeof send>) {
      const delivery = send(...args)
      // Account routes return a generic response before email delivery completes.
      if (process.env.VERCEL === '1') waitUntil(delivery)
      return delivery
    },
    enabled:
      provider !== 'disabled' || Boolean(cfg.NODE_ENV === 'test' && capture),
  }
}
