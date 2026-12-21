import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
const deriveKey = (password: string, salt: string, length: number) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      length,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  )
const scheme = 'scrypt-v1'
const dummy = scheme + ':' + '0'.repeat(32) + ':' + '0'.repeat(128)

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const hash = await deriveKey(password, salt, 64)
  return scheme + ':' + salt + ':' + hash.toString('hex')
}

export async function verifyPassword(password: string, stored?: string | null) {
  const [format, salt, digest] = (stored ?? dummy).split(':')
  if (
    format !== scheme ||
    !salt ||
    !/^[a-f0-9]{32}$/.test(salt) ||
    !digest ||
    !/^[a-f0-9]{128}$/.test(digest)
  )
    return false
  const actual = await deriveKey(password, salt, 64)
  return !!stored && timingSafeEqual(actual, Buffer.from(digest, 'hex'))
}
