import { localAccount } from './local-identity.mjs'
import { preview } from 'vite'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const fresh = process.argv.includes('--fresh')
process.env.D1_ID = fresh ? crypto.randomUUID() : readFileSync('.cloudflare/local-id', 'utf8')
if (fresh)
  execFileSync('cf', ['d1', 'migrations', 'apply', process.env.D1_ID, '--local'], { stdio: 'inherit' })
if (fresh) localAccount(process.env.D1_ID)
const options = { mode: 'localdev', preview: { port: 4193, strictPort: true, host: '127.0.0.1' } }
const { createBuilder } = await import('vite')
await (await createBuilder(options)).buildApp()
const server = await preview(options)
try {
  await import(fresh ? './onboarding.mjs' : './browser.mjs')
} finally {
  await server.close()
}
