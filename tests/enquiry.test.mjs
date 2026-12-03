import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { ENQUIRY_FIELDS, ENQUIRY_PATH, MAX_LENGTH, invalidFields } from '../src/lib/enquiry.js'
import { submitLead } from '../src/lib/submitLead.js'
import { RATE_LIMIT, TEST_SENDER, composeEmail, configWarnings, createEnquiryHandler, emailConfig } from '../server/enquiry.mjs'

const lead = { email: 'test@example.com', message: 'A test enquiry, please ignore.', name: 'Asha', phone: '', service: 'CRM', topic: '', context: 'Test', page: '/contact', 'bot-field': '' }
const env = { RESEND_API_KEY: 're_test', ENQUIRY_TO: 'one@example.com, two@example.com', RESEND_FROM: 'Site <site@example.com>' }
const quiet = { error() {} }

// --- The browser side ---------------------------------------------------------------------------

// Stands in for the network: records what was sent and answers as told. The server tests below need the real one.
const realFetch = globalThis.fetch
const restoreFetch = () => { globalThis.fetch = realFetch }
const answer = (status, body) => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options })
    return { ok: status >= 200 && status < 300, json: async () => JSON.parse(body) }
  }
  return calls
}

test('the form posts every field as JSON to the site\'s own API, and nothing arrives as "undefined"', async (t) => {
  t.after(restoreFetch)
  const calls = answer(200, '{"ok":true}')
  const { topic: _missing, ...withoutTopic } = lead
  assert.equal(await submitLead(withoutTopic), 'sent')
  assert.equal(calls[0].url, ENQUIRY_PATH)
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].headers['Content-Type'], 'application/json')
  const sent = JSON.parse(calls[0].body)
  assert.deepEqual(Object.keys(sent), ENQUIRY_FIELDS)
  assert.equal(sent.email, lead.email)
  assert.equal(sent.topic, '')
})

test('the form never reports success unless the server confirms it', async (t) => {
  t.after(restoreFetch)
  for (const [status, body] of [[404, 'Not found'], [500, '{"ok":true}'], [502, '{"ok":false}'], [200, '<!doctype html><div id="root"></div>'], [200, '{"ok":false}'], [200, '{}']]) {
    answer(status, body)
    assert.equal(await submitLead(lead), 'failed', `${status} ${body}`)
  }
  globalThis.fetch = async () => { throw new TypeError('offline') }
  assert.equal(await submitLead(lead), 'failed')
})

test('the shared rules accept a good enquiry and name each bad field', () => {
  assert.deepEqual(invalidFields(lead), [])
  assert.deepEqual(invalidFields({ ...lead, email: 'nope', message: 'short', name: 'A', phone: '123' }), ['email', 'message', 'name', 'phone'])
  assert.deepEqual(invalidFields({ email: '', message: '' }), ['email', 'message'])
  assert.deepEqual(invalidFields({ ...lead, message: 'x'.repeat(MAX_LENGTH.message + 1), topic: 'y'.repeat(MAX_LENGTH.default + 1) }), ['message', 'topic'])
})

// --- The server side ----------------------------------------------------------------------------

async function serve(handler) {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `http://127.0.0.1:${server.address().port}${ENQUIRY_PATH}`
  const post = (body, headers = {}) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })
  return { url, post, close: () => server.close() }
}

function recorder({ fail } = {}) {
  const sent = []
  return { sent, send: async (email) => { if (fail) throw new Error(fail); sent.push(email); return { id: 'email_1' } } }
}

test('a valid enquiry is emailed once, with a reply-to of the visitor', async (t) => {
  const mail = recorder()
  const api = await serve(createEnquiryHandler({ env, send: mail.send, log: quiet }))
  t.after(api.close)
  const response = await api.post(lead)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true })
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(mail.sent.length, 1)
  const [email] = mail.sent
  assert.deepEqual(email.to, ['one@example.com', 'two@example.com'])
  assert.equal(email.from, 'Site <site@example.com>')
  assert.equal(email.replyTo, lead.email)
  assert.equal(email.subject, 'Website enquiry: CRM from Asha')
  assert.match(email.text, /Name: Asha[\s\S]*Email: test@example.com[\s\S]*A test enquiry[\s\S]*Page: \/contact/)
})

test('what the visitor typed cannot inject HTML or extra subject lines into the email', () => {
  const email = composeEmail({ ...lead, name: 'Eve\r\nBcc: x@example.com', message: '<script>alert(1)</script> & <b>hi</b>' }, emailConfig(env))
  assert.doesNotMatch(email.html, /<script|<b>/)
  assert.match(email.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &lt;b&gt;hi&lt;\/b&gt;/)
  assert.doesNotMatch(email.subject, /[\r\n]/)
})

test('bad requests are refused and send nothing', async (t) => {
  const mail = recorder()
  const api = await serve(createEnquiryHandler({ env, send: mail.send, log: quiet }))
  t.after(api.close)

  const invalid = await api.post({ ...lead, email: 'not-an-email', message: 'short' })
  assert.equal(invalid.status, 400)
  assert.deepEqual(await invalid.json(), { ok: false, error: 'invalid', fields: ['email', 'message'] })
  assert.equal((await api.post('{not json')).status, 400)
  assert.equal((await api.post('[]')).status, 400)
  assert.equal((await api.post('email=a', { 'Content-Type': 'application/x-www-form-urlencoded' })).status, 415)
  assert.equal((await api.post({ ...lead, message: 'x'.repeat(40 * 1024) })).status, 413)
  const get = await fetch(api.url)
  assert.equal(get.status, 405)
  assert.equal(get.headers.get('allow'), 'POST')
  assert.equal(mail.sent.length, 0)
})

test('a filled-in spam trap looks like success to the bot, but nothing is sent', async (t) => {
  const mail = recorder()
  const api = await serve(createEnquiryHandler({ env, send: mail.send, log: quiet }))
  t.after(api.close)
  const response = await api.post({ ...lead, 'bot-field': 'http://spam.example' })
  assert.deepEqual([response.status, await response.json()], [200, { ok: true }])
  assert.equal(mail.sent.length, 0)
})

test('without an API key or a recipient the form says it was not sent', async (t) => {
  for (const missing of ['RESEND_API_KEY', 'ENQUIRY_TO']) {
    const api = await serve(createEnquiryHandler({ env: { ...env, [missing]: '' }, log: quiet }))
    t.after(api.close)
    const response = await api.post(lead)
    assert.equal(response.status, 503, missing)
    assert.equal((await response.json()).ok, false)
  }
})

test('when Resend refuses the email, the visitor is told it was not sent', async (t) => {
  const errors = []
  const mail = recorder({ fail: 'Resend refused it: validation_error: domain not verified' })
  const api = await serve(createEnquiryHandler({ env, send: mail.send, log: { error: (line) => errors.push(line) } }))
  t.after(api.close)
  const response = await api.post(lead)
  assert.equal(response.status, 502)
  assert.equal((await response.json()).ok, false)
  // The log says why, without the visitor's details.
  assert.match(errors[0], /domain not verified/)
  assert.doesNotMatch(errors[0], /test@example\.com|Asha/)
})

test('one address can send only a few enquiries in a short time', async (t) => {
  let time = 1_000_000
  const mail = recorder()
  const api = await serve(createEnquiryHandler({ env, send: mail.send, now: () => time, log: quiet }))
  t.after(api.close)
  const from = (ip) => ({ 'X-Forwarded-For': `${ip}, 10.0.0.1` })
  for (let i = 0; i < RATE_LIMIT.max; i++) assert.equal((await api.post(lead, from('203.0.113.7'))).status, 200)
  const limited = await api.post(lead, from('203.0.113.7'))
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) > 0)
  assert.equal((await api.post(lead, from('198.51.100.2'))).status, 200, 'another visitor is unaffected')
  time += RATE_LIMIT.windowMs
  assert.equal((await api.post(lead, from('203.0.113.7'))).status, 200, 'allowed again after the window')
  assert.equal(mail.sent.length, RATE_LIMIT.max + 2)
})

test('the server log warns about missing or test-only email settings', () => {
  assert.deepEqual(configWarnings(emailConfig(env)), [])
  const warnings = configWarnings(emailConfig({}))
  assert.equal(warnings.length, 3)
  assert.equal(emailConfig({}).from, TEST_SENDER)
})
