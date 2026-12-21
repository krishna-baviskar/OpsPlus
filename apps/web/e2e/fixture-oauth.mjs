import { generateKeyPair, exportJWK, SignJWT } from 'jose'
if (
  process.env.NODE_ENV !== 'test' ||
  process.env.GOOGLE_CLIENT_ID !== 'fixture'
)
  throw Error('Isolated fixture required')
const keys = await generateKeyPair('RS256')
const jwk = await exportJWK(keys.publicKey)
globalThis.fetch = async (input, init) => {
  const url = String(input)
  if (url === 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [jwk] })
  if (url === 'https://oauth2.googleapis.com/token') {
    const nonce = new URLSearchParams(String(init.body)).get('code')
    const token = await new SignJWT({
      email: 'admin@example.test',
      email_verified: true,
      nonce,
      name: 'Fixture',
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer('https://accounts.google.com')
      .setSubject('fixture-google')
      .setAudience('fixture')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(keys.privateKey)
    return Response.json({ id_token: token })
  }
  if (url === 'https://github.com/login/oauth/access_token')
    return Response.json({ access_token: 'fixture' })
  if (url === 'https://api.github.com/user')
    return Response.json({ id: 13, login: 'fixture' })
  if (url === 'https://api.github.com/user/emails')
    return Response.json([
      { email: 'admin@example.test', verified: true, primary: true },
    ])
  throw Error('Unexpected fixture request')
}
