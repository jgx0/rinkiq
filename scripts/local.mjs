import { localAccount } from './local-identity.mjs'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
mkdirSync('.cloudflare', { recursive: true })
const path = '.cloudflare/local-id'
if (!existsSync(path)) writeFileSync(path, crypto.randomUUID())
const id = readFileSync(path, 'utf8')
const cmd = process.argv[2]
const r = spawnSync(
  cmd === 'seed' ? 'tsx' : 'cf',
  cmd === 'migrate'
    ? ['d1', 'migrations', 'apply', id, '--local']
    : cmd === 'seed'
      ? ['scripts/seed.ts']
      : ['dev', '--mode', 'localdev'],
  { stdio: 'inherit', env: { ...process.env, D1_ID: id } },
)
if (cmd === 'migrate' && r.status === 0) localAccount(id)
process.exit(r.status ?? 1)
