import { randomBytes, scryptSync } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
export function localAccount(id) {
  mkdirSync('.cloudflare/test-users', { recursive: true })
  const path = '.cloudflare/local-password'
  if (!existsSync(path))
    writeFileSync(path, randomBytes(18).toString('base64url'), { mode: 0o600, flag: 'wx' })
  const password = readFileSync(path, 'utf8')
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 })
  const verifier = ['scrypt1', salt.toString('hex'), hash.toString('hex')].join('$')
  writeFileSync(
    '.cloudflare/test-users/0001_account.sql',
    `
    INSERT OR IGNORE INTO users(id,email) VALUES ('manager','manager@rinkiq.test');
    INSERT OR IGNORE INTO credentials(user,username,password_hash)
    SELECT id,'manager','${verifier}' FROM users WHERE email='manager@rinkiq.test';`,
  )
  execFileSync(
    'cf',
    [
      'd1',
      'migrations',
      'apply',
      id,
      '--local',
      '--dir',
      '.cloudflare/test-users',
      '--table',
      'local_accounts',
    ],
    { stdio: 'inherit' },
  )
  console.log('Local username is manager. The local-only password is in .cloudflare/local-password.')
}
