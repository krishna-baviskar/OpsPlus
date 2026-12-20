const verificationOptions = new Set([
  'tlsinsecure',
  'tlsallowinvalidcertificates',
  'tlsallowinvalidhostnames',
])

export function requiresVerifiedMongoTls(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  if (!['mongodb:', 'mongodb+srv:'].includes(url.protocol)) return false
  let explicitTls = false
  for (const [name, value] of url.searchParams) {
    const option = name.toLowerCase()
    if (option === 'tls' || option === 'ssl') {
      if (value !== 'true') return false
      explicitTls = true
    }
    if (verificationOptions.has(option) && value !== 'false') return false
  }
  return explicitTls || url.protocol === 'mongodb+srv:'
}
