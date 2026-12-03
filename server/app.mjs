// Serves the built site from dist/ the way search engines should see it:
//   - every route is its prerendered HTML file at a clean URL (/about → dist/about.html), with status 200
//   - anything else gets 404.html with status 404, never a 200 copy of another page
//   - /services/:slug and /products/:slug, /about/ and /about.html answer 301 to the canonical URL
//   - with REDIRECT_ALIASES on, any other host (www, *.onrender.com) answers 301 to the production origin
//   - non-release builds send X-Robots-Tag: noindex, nofollow on every response
//   - fingerprinted files in /assets are cached for a year; pages are revalidated on every visit
// What it needs from the build is in dist/.routing.json, written by scripts/prerender.mjs.
// Dotfiles such as that one are never served.
import { readFileSync } from 'node:fs'
import sirv from 'sirv'
import { ENQUIRY_PATH } from '../src/lib/enquiry.js'

export const ROUTING_FILE = '.routing.json'

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
}

// Vite fingerprints everything in /assets, so it never changes. Other files keep their names when replaced.
function cacheFor(res, pathname) {
  const policy = pathname.startsWith('/assets/')
    ? 'public, max-age=31536000, immutable'
    : /\.[a-z0-9]+$/i.test(pathname)
      ? 'public, max-age=3600'
      : 'public, max-age=0, must-revalidate'
  res.setHeader('Cache-Control', policy)
}

/** Returns a Node request listener. `enquiry` handles POST /api/enquiry (server/enquiry.mjs). */
export function createApp({ dist, enquiry }) {
  const routing = JSON.parse(readFileSync(`${dist}/${ROUTING_FILE}`, 'utf8'))
  const notFoundPage = readFileSync(`${dist}/404.html`)
  const routes = new Set(routing.routes)
  const aliases = new Map(routing.redirects)
  const productionHost = new URL(routing.origin).host
  // Serves the matching .br or .gz file (scripts/compress-dist.mjs) when the browser accepts it.
  const files = sirv(dist, { etag: true, brotli: true, gzip: true, extensions: ['html'], setHeaders: cacheFor })

  const notFound = (res) => {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
    res.end(notFoundPage)
  }
  const moved = (res, location) => {
    res.writeHead(301, { Location: location, 'Cache-Control': 'public, max-age=3600' })
    res.end()
  }
  // Only ever redirects to a known route, so no URL can send a visitor to another site.
  const canonical = (path) => (routes.has(path) ? path : aliases.get(path))

  return function app(req, res) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value)
    if (!routing.indexable) res.setHeader('X-Robots-Tag', 'noindex, nofollow')

    const query = req.url.indexOf('?')
    const pathname = query === -1 ? req.url : req.url.slice(0, query)
    const search = query === -1 ? '' : req.url.slice(query)

    // Render's health check. It is answered on every host, so it never follows a redirect.
    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      return res.end('ok')
    }
    if (routing.redirectAliases && (req.headers.host ?? '').toLowerCase() !== productionHost) {
      return moved(res, routing.origin + (pathname.startsWith('/') ? pathname : '/') + search)
    }
    if (pathname === ENQUIRY_PATH) return enquiry(req, res)
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('Method not allowed')
    }

    if (aliases.has(pathname)) return moved(res, aliases.get(pathname) + search)
    // One URL per page: /about/ and /about.html move to /about (and /index.html to /).
    if (pathname.length > 1 && pathname.endsWith('/')) {
      const target = canonical(pathname.replace(/\/+$/, ''))
      return target ? moved(res, target + search) : notFound(res)
    }
    if (pathname.endsWith('.html')) {
      const target = canonical(pathname === '/index.html' ? '/' : pathname.slice(0, -'.html'.length))
      return target ? moved(res, target + search) : notFound(res)
    }
    // A URL without a file extension is a page, and only the routes are pages (so /404 or /index are not found).
    if (!/\.[a-z0-9]+$/i.test(pathname) && !routes.has(pathname)) return notFound(res)

    files(req, res, () => notFound(res))
  }
}
