// Starts the website server: `npm start` after `npm run build`. Render runs this (render.yaml).
// Locally it also reads a .env file if there is one. Variables already set (as on Render) are never overridden.
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { ROUTING_FILE, createApp } from './app.mjs'
import { configWarnings, createEnquiryHandler, emailConfig } from './enquiry.mjs'

try {
  process.loadEnvFile()
} catch {
  // No .env file: normal on Render, where the variables are set on the service.
}

const dist = fileURLToPath(new URL('../dist', import.meta.url))
if (!existsSync(`${dist}/${ROUTING_FILE}`)) {
  console.error('dist/ has no build. Run `npm run build` first.')
  process.exit(1)
}

for (const warning of configWarnings(emailConfig())) console.warn(`WARNING: ${warning}`)

const server = createServer(createApp({ dist, enquiry: createEnquiryHandler() }))
// Longer than the load balancer's idle timeout, so it never reuses a connection this server has just closed (a 502).
server.keepAliveTimeout = 120_000
server.headersTimeout = 121_000

const port = Number(process.env.PORT) || 3000
server.listen(port, '0.0.0.0', () => console.log(`Serving dist/ on http://localhost:${port}`))

// Render sends SIGTERM before replacing the server with a new deploy: finish open requests first.
process.on('SIGTERM', () => server.close(() => process.exit(0)))
