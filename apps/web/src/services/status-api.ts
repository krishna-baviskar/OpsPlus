const base = (import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '')

export async function requestJson<T>(
  path: string,
  signal: AbortSignal,
  parse: (body: unknown, status: number) => T,
): Promise<T> {
  try {
    const response = await fetch(`${base}${path}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      headers: { Accept: 'application/json' },
    })
    return parse(await response.json(), response.status)
  } catch {
    throw new Error('Could not check status. Try refreshing.')
  }
}

function isService(body: unknown): body is Record<string, unknown> {
  return (
    typeof body === 'object' &&
    body !== null &&
    'service' in body &&
    body.service === 'opsplus-api'
  )
}

export function getHealth(signal: AbortSignal) {
  return requestJson('/health', signal, (body, status) => {
    if (
      status === 200 &&
      isService(body) &&
      body.success === true &&
      body.status === 'ok' &&
      ['development', 'test', 'production'].some(
        (value) => value === body.environment,
      )
    ) {
      return { environment: String(body.environment) }
    }
    throw new Error('Unexpected liveness response')
  })
}

export function getReadiness(signal: AbortSignal) {
  return requestJson('/ready', signal, (body, status) => {
    if (isService(body)) {
      if (
        status === 200 &&
        body.success === true &&
        body.status === 'ready' &&
        body.database === 'connected'
      )
        return true
      if (
        status === 503 &&
        body.success === false &&
        body.status === 'unavailable' &&
        body.database === 'unavailable'
      )
        return false
    }
    throw new Error('Unexpected readiness response')
  })
}
