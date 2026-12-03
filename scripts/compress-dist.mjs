// Writes Brotli (.br) and gzip (.gz) copies of the built text and WebAssembly files, once, at build time.
// The server (server/app.mjs) sends the smaller copy to browsers that accept it, so pages and scripts download
// faster without compressing on every request. Pictures and video are already compressed and are left alone.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const dist = fileURLToPath(new URL('../dist', import.meta.url))
const COMPRESSIBLE = /\.(html|js|mjs|css|svg|xml|txt|json|webmanifest|wasm)$/
const MIN_BYTES = 1024

let count = 0
let before = 0
let after = 0
for (const file of readdirSync(dist, { recursive: true })) {
  // Dotfiles (.routing.json) are never served, so they need no copies.
  if (!COMPRESSIBLE.test(file) || /(^|[\\/])\./.test(file)) continue
  const path = `${dist}/${file}`
  if (statSync(path).size < MIN_BYTES) continue
  const source = readFileSync(path)
  const br = brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: source.length } })
  writeFileSync(`${path}.br`, br)
  writeFileSync(`${path}.gz`, gzipSync(source, { level: 9 }))
  count++
  before += source.length
  after += br.length
}
console.log(`compressed ${count} files: ${(before / 1024).toFixed(0)} KB → ${(after / 1024).toFixed(0)} KB with Brotli`)
