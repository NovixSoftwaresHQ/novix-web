// POST /api/enquiry: checks an enquiry from the site's form and emails it with Resend.
// The API key is read from RESEND_API_KEY on the server and never reaches the browser.
//
//   RESEND_API_KEY  required  from resend.com → API Keys (secret)
//   ENQUIRY_TO      required  where enquiries go; several addresses separated by commas
//   RESEND_FROM     optional  the sender, e.g. "Novix Softwares website <enquiries@novixsoftwares.com>". The domain
//                             must be verified in Resend. Unset, Resend's test sender is used, which only delivers
//                             to the email address of your own Resend account.
import { ENQUIRY_FIELDS, asText, invalidFields, subjectFor } from '../src/lib/enquiry.js'

export const TEST_SENDER = 'Novix Softwares website <onboarding@resend.dev>'
const MAX_BODY_BYTES = 32 * 1024
const SEND_TIMEOUT_MS = 10000
// Per visitor (best effort, by IP address): at most 5 enquiries in 10 minutes, so a script cannot use up the Resend quota.
export const RATE_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 }

export function emailConfig(env = process.env) {
  return {
    apiKey: env.RESEND_API_KEY?.trim() || '',
    to: (env.ENQUIRY_TO ?? '').split(',').map((address) => address.trim()).filter(Boolean),
    from: env.RESEND_FROM?.trim() || TEST_SENDER,
  }
}

/** Problems with the email settings, worded for the server log. Empty when enquiries can be sent. */
export function configWarnings(config) {
  const warnings = []
  if (!config.apiKey) warnings.push('RESEND_API_KEY is not set, so the enquiry form cannot send.')
  if (!config.to.length) warnings.push('ENQUIRY_TO is not set, so the enquiry form has nowhere to send.')
  if (config.from === TEST_SENDER) warnings.push(`RESEND_FROM is not set: using ${TEST_SENDER}, which only delivers to your own Resend account's address. Verify your domain in Resend and set RESEND_FROM before launch.`)
  return warnings
}

/** Sends one email with the Resend SDK, which is loaded with the first enquiry. */
export function resendSender(apiKey) {
  let client
  return async (email) => {
    if (!client) {
      const { Resend } = await import('resend')
      client = new Resend(apiKey)
    }
    // The SDK reports API errors in `error` instead of throwing.
    const { data, error } = await client.emails.send(email)
    if (error) throw new Error(`Resend refused it: ${error.name ?? 'error'}: ${error.message}`)
    return data
  }
}

const escapeHtml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The email for one enquiry. Replying to it answers the visitor. */
export function composeEmail(lead, { from, to }) {
  const subject = `Website enquiry: ${subjectFor(lead)}${lead.name ? ` from ${lead.name}` : ''}`.replace(/\s+/g, ' ').slice(0, 150)
  const source = [lead.page && `Page: ${lead.page}`, lead.context && `Sent with: ${lead.context}`].filter(Boolean).join('\n')
  const text = [asText(lead), source].filter(Boolean).join('\n\n---\n')
  const html = `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.55">${escapeHtml(text).replace(/\n/g, '<br>')}</div>`
  return { from, to, replyTo: lead.email, subject, text, html }
}

function reply(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}

// Reads the whole request body, keeping at most `limit` bytes; null when it was longer.
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size <= limit) chunks.push(chunk)
    })
    req.on('end', () => resolve(size <= limit ? Buffer.concat(chunks).toString('utf8') : null))
    req.on('error', reject)
  })
}

const clientIp = (req) => String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown'

function withTimeout(promise, ms) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer from Resend within ${ms / 1000}s`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/**
 * Returns the request handler. Answers JSON: { ok: true } only once Resend has accepted the email.
 * `send` replaces Resend in tests; `now` replaces the clock.
 */
export function createEnquiryHandler({ env = process.env, send, now = Date.now, log = console } = {}) {
  const config = emailConfig(env)
  const deliver = send ?? (config.apiKey ? resendSender(config.apiKey) : null)
  const recent = new Map()

  const overLimit = (ip) => {
    const time = now()
    if (recent.size > 10000) recent.clear() // keeps memory bounded if many addresses write at once
    const times = (recent.get(ip) ?? []).filter((at) => time - at < RATE_LIMIT.windowMs)
    const over = times.length >= RATE_LIMIT.max
    if (!over) times.push(time)
    recent.set(ip, times)
    return over
  }

  return async function handleEnquiry(req, res) {
    if (req.method !== 'POST') return reply(res, 405, { ok: false, error: 'method-not-allowed' }, { Allow: 'POST' })
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reply(res, 415, { ok: false, error: 'json-only' })

    let raw
    try {
      raw = await readBody(req, MAX_BODY_BYTES)
    } catch {
      return reply(res, 400, { ok: false, error: 'unreadable' })
    }
    if (raw === null) return reply(res, 413, { ok: false, error: 'too-large' })
    let input
    try {
      input = JSON.parse(raw)
    } catch {
      return reply(res, 400, { ok: false, error: 'bad-json' })
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return reply(res, 400, { ok: false, error: 'bad-json' })

    const lead = Object.fromEntries(ENQUIRY_FIELDS.map((field) => [field, typeof input[field] === 'string' ? input[field].trim() : '']))
    // A bot filled in the hidden field: answer as if it worked, so it learns nothing, and send nothing.
    if (lead['bot-field']) return reply(res, 200, { ok: true })
    const invalid = invalidFields(lead)
    if (invalid.length) return reply(res, 400, { ok: false, error: 'invalid', fields: invalid })

    if (!deliver || !config.to.length) {
      log.error('Enquiry not sent: set RESEND_API_KEY and ENQUIRY_TO on the server.')
      return reply(res, 503, { ok: false, error: 'not-configured' })
    }
    if (overLimit(clientIp(req))) return reply(res, 429, { ok: false, error: 'too-many' }, { 'Retry-After': String(RATE_LIMIT.windowMs / 1000) })

    try {
      await withTimeout(deliver(composeEmail(lead, config)), SEND_TIMEOUT_MS)
    } catch (error) {
      // The enquiry itself is not logged: it holds the visitor's personal details.
      log.error(`Enquiry not sent: ${error.message}`)
      return reply(res, 502, { ok: false, error: 'send-failed' })
    }
    return reply(res, 200, { ok: true })
  }
}
