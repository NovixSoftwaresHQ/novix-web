import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { brotliCompressSync } from 'node:zlib'
import { createApp } from '../server/app.mjs'

// A small stand-in for dist/, shaped like the real build.
function fakeDist(routing) {
  const dir = mkdtempSync(join(tmpdir(), 'novix-dist-'))
  const files = {
    '.routing.json': JSON.stringify({ origin: 'https://novix.in', routes: ['/', '/about', '/blog', '/blog/first-post', '/crm-software'], redirects: [['/products/crm', '/crm-software']], ...routing }),
    'index.html': '<h1>Home</h1>',
    'about.html': `<h1>About</h1>${' about'.repeat(300)}`,
    'blog.html': '<h1>Blog</h1>',
    'blog/first-post.html': '<h1>First post</h1>',
    'crm-software.html': '<h1>CRM</h1>',
    '404.html': '<h1>Page not found</h1>',
    'assets/app-abc123.js': 'console.log(1)',
    'robots.txt': 'User-agent: *\nAllow: /\n',
    'videos/film.mp4': Buffer.alloc(1000, 7),
  }
  files['about.html.br'] = brotliCompressSync(files['about.html'])
  for (const [name, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), contents)
  }
  return dir
}

async function site(t, routing = {}) {
  const dist = fakeDist({ indexable: false, release: false, redirectAliases: false, ...routing })
  const enquiries = []
  const server = createServer(createApp({ dist, enquiry: (req, res) => { enquiries.push(req.method); res.end('{"ok":true}') } }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); rmSync(dist, { recursive: true, force: true }) })
  const base = `http://127.0.0.1:${server.address().port}`
  const get = (path, headers = {}) => fetch(base + path, { redirect: 'manual', headers })
  return { base, get, enquiries }
}

test('each route is its own page with status 200, at a clean URL', async (t) => {
  const { get } = await site(t)
  for (const [path, heading] of [['/', 'Home'], ['/about', 'About'], ['/blog', 'Blog'], ['/blog/first-post', 'First post']]) {
    const response = await get(path)
    assert.equal(response.status, 200, path)
    assert.match(response.headers.get('content-type'), /text\/html/)
    assert.equal(response.headers.get('cache-control'), 'public, max-age=0, must-revalidate')
    assert.ok((await response.text()).includes(heading), path)
  }
})

test('anything else is a real 404 with the not-found page, never a copy of another page', async (t) => {
  const { get } = await site(t)
  for (const path of ['/nope', '/404', '/index', '/about/extra', '/.routing.json', '/assets/missing.js', '/api/submit_form.php', '/about%2F']) {
    const response = await get(path)
    assert.equal(response.status, 404, path)
    assert.match(await response.text(), /Page not found/, path)
  }
})

test('old and duplicate URLs answer 301 to the canonical one, keeping the query', async (t) => {
  const { get } = await site(t)
  for (const [from, to] of [
    ['/products/crm', '/crm-software'],
    ['/products/crm/', '/crm-software'],
    ['/about/', '/about'],
    ['/about.html', '/about'],
    ['/index.html', '/'],
    ['/blog/first-post/?utm_source=x', '/blog/first-post?utm_source=x'],
  ]) {
    const response = await get(from)
    assert.equal(response.status, 301, from)
    assert.equal(response.headers.get('location'), to, from)
  }
})

test('a redirect can never lead to another site', async (t) => {
  const { get } = await site(t)
  for (const path of ['//evil.example/', '/\\evil.example/', '//evil.example/about.html']) {
    const response = await get(path)
    assert.equal(response.status, 404, path)
    assert.equal(response.headers.get('location'), null, path)
  }
})

test('a non-release build tells crawlers not to index it, on every response', async (t) => {
  const { get } = await site(t)
  for (const path of ['/', '/nope', '/robots.txt', '/about/']) assert.equal((await get(path)).headers.get('x-robots-tag'), 'noindex, nofollow', path)
})

test('a release build sends no noindex header, plus the security headers', async (t) => {
  const { get } = await site(t, { indexable: true, release: true })
  const response = await get('/about')
  assert.equal(response.headers.get('x-robots-tag'), null)
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN')
  assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin')
})

test('fingerprinted assets are cached for a year; other files for an hour', async (t) => {
  const { get } = await site(t)
  assert.equal((await get('/assets/app-abc123.js')).headers.get('cache-control'), 'public, max-age=31536000, immutable')
  assert.equal((await get('/robots.txt')).headers.get('cache-control'), 'public, max-age=3600')
})

test('pages are sent compressed when the browser accepts it, and revalidate with an ETag', async (t) => {
  const { base } = await site(t)
  // fetch() always decompresses, so ask with the plain http client to see the raw headers.
  const raw = await new Promise((resolve) => request(`${base}/about`, { headers: { 'Accept-Encoding': 'br' } }, resolve).end())
  raw.resume()
  assert.equal(raw.headers['content-encoding'], 'br')
  assert.match(raw.headers['content-type'], /text\/html/)
  assert.equal(raw.headers.vary, 'Accept-Encoding')
  const etag = raw.headers.etag
  assert.ok(etag)
  const again = await fetch(`${base}/about`, { headers: { 'Accept-Encoding': 'br', 'If-None-Match': etag } })
  assert.equal(again.status, 304)
})

test('video can be fetched in ranges, which Safari needs to play it', async (t) => {
  const { get } = await site(t)
  const response = await get('/videos/film.mp4', { Range: 'bytes=0-99' })
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('content-range'), 'bytes 0-99/1000')
  assert.equal((await response.arrayBuffer()).byteLength, 100)
})

test('the enquiry API is routed to its handler; pages refuse other methods', async (t) => {
  const { base, get, enquiries } = await site(t)
  await fetch(`${base}/api/enquiry`, { method: 'POST', body: '{}' })
  assert.deepEqual(enquiries, ['POST'])
  const post = await fetch(`${base}/about`, { method: 'POST' })
  assert.equal(post.status, 405)
  assert.equal((await get('/healthz')).status, 200)
})

test('with REDIRECT_ALIASES on, other hosts move to the production origin; the health check still answers', async (t) => {
  const { base } = await site(t, { indexable: true, release: true, redirectAliases: true })
  // fetch() does not let a caller choose the Host header, so this uses the plain http client.
  const getAs = (host, path) =>
    new Promise((resolve) => {
      request(base + path, { headers: { Host: host } }, (response) => {
        response.resume()
        resolve({ status: response.statusCode, location: response.headers.location })
      }).end()
    })
  for (const host of ['www.novix.in', 'novix-web.onrender.com', 'NOVIX.IN.evil.example']) {
    assert.deepEqual(await getAs(host, '/about?x=1'), { status: 301, location: 'https://novix.in/about?x=1' }, host)
  }
  assert.equal((await getAs('novix.in', '/about')).status, 200)
  assert.equal((await getAs('NOVIX.in', '/about')).status, 200, 'host names are not case-sensitive')
  assert.equal((await getAs('novix-web.onrender.com', '/healthz')).status, 200)
})
