import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { configWarnings, createEnquiryHandler, emailConfig } from './server/enquiry.mjs'
import { resolveSiteEnv } from './scripts/site-env.mjs'

// In `npm run dev`, POST /api/enquiry runs the same handler as the live server, with the Resend settings from .env.
function enquiryApi(env) {
  return {
    name: 'enquiry-api',
    apply: 'serve',
    configureServer(server) {
      for (const warning of configWarnings(emailConfig(env))) server.config.logger.warn(`enquiry form: ${warning}`)
      const handle = createEnquiryHandler({ env })
      server.middlewares.use((req, res, next) => (req.url.split('?')[0] === '/api/enquiry' ? handle(req, res) : next()))
    },
  }
}

export default defineConfig(({ mode }) => {
  // Throws, and so fails the build, when a release has no valid production origin.
  const site = resolveSiteEnv()
  // All variables from .env files, not only VITE_ ones. They stay on the server: only `define` reaches the browser.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), enquiryApi(env)],
    define: {
      __SITE_ORIGIN__: JSON.stringify(site.origin),
      __SITE_INDEXABLE__: JSON.stringify(site.indexable),
    },
  }
})
