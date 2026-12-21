// Remember only an opaque key for identical, unacknowledged requests in this tab.
export async function incidentSubmission(
  scope: unknown,
  payload: unknown,
  fallback: string,
) {
  try {
    const bytes = new TextEncoder().encode(JSON.stringify([scope, payload]))
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    const key =
      'opsplus:pending:' + btoa(String.fromCharCode(...new Uint8Array(hash)))
    const submission = sessionStorage.getItem(key) ?? crypto.randomUUID()
    sessionStorage.setItem(key, submission)
    return {
      submission,
      acknowledge() {
        try {
          if (sessionStorage.getItem(key) === submission)
            sessionStorage.removeItem(key)
        } catch {
          /* Storage access may have changed during the request. */
        }
      },
    }
  } catch {
    return { submission: fallback, acknowledge: () => undefined }
  }
}
