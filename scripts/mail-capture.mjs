import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
const messages = []
const escapeText = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
function inbox() {
  const origin = process.env.CORS_ORIGIN || 'http://127.0.0.1:5280'
  const cards = messages
    .map(({ subject, to, text }) => {
      const content = String(text)
        .split('\n\n')
        .map((line) => {
          const route = ['verify-email', 'reset-password', 'invite'].find(
            (path) => line.startsWith(origin + '/' + path + '#token='),
          )
          if (
            route &&
            /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) &&
            /^[a-f0-9]{64}$/.test(line.split('#token=')[1]) &&
            line.split('#token=').length === 2
          )
            return (
              '<a href="' +
              line +
              '">Open ' +
              route.replaceAll('-', ' ') +
              ' →</a>'
            )
          return '<p>' + escapeText(line) + '</p>'
        })
        .join('')
      return (
        '<article><h2>' +
        escapeText(subject) +
        '</h2><strong>To ' +
        escapeText(to) +
        '</strong>' +
        content +
        '</article>'
      )
    })
    .join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpsPlus test inbox</title>
 <style>body{margin:4em auto;padding:0 1em;max-width:42em;background:#08111e;color:#cfdaeb;font:16px/1.5 system-ui;overflow-wrap:anywhere}article{padding:1.4em;background:#122237;border:1px solid #304961;border-radius:18px;margin:1.4em 0}h1,h2{color:white;margin-top:0}a{color:#7ee8df;font-weight:600}strong{color:#a4c8fa}</style>
 <main><h1>OpsPlus test inbox</h1>Local test accounts only · <a href="/inbox">Refresh inbox</a>${cards || '<p>No messages yet. Register a test account, then refresh this page.</p>'}</main></html>`
}
const port = Number(process.env.MAIL_CAPTURE_PORT || 8025)
if (process.env.NODE_ENV === 'production') throw Error('Local development only')
createServer(async (req, res) => {
  const reply = (code, value) => {
    res.writeHead(code, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(JSON.stringify(value, null, 2))
  }
  if (req.headers.host !== '127.0.0.1:' + port || req.headers.origin)
    return reply(403, {})
  if (req.method === 'GET' && req.url === '/') return reply(200, messages)
  if (req.method === 'GET' && req.url === '/inbox') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    })
    return res.end(inbox())
  }
  if (
    req.method !== 'POST' ||
    req.url !== '/messages' ||
    req.headers['content-type'] !== 'application/json'
  )
    return reply(404, {})
  let text = ''
  try {
    req.setEncoding('utf8')
    for await (const chunk of req) {
      text += chunk
      if (text.length > 64000) return reply(413, {})
    }
    const id = randomUUID()
    messages.unshift({ ...JSON.parse(text), id })
    messages.splice(100)
    reply(201, { id })
  } catch {
    reply(400, {})
  }
}).listen(port, '127.0.0.1', () =>
  console.log('Local test inbox http://127.0.0.1:' + port),
)
