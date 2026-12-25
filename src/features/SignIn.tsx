import { useState, type FormEvent } from 'react'
import { ArrowRight, Check, Copy, Eye, EyeOff, KeyRound, UserPlus } from 'lucide-react'
import { useApp } from '../frontend/context'
import { api } from '../offline/store'
import { roles } from '../shared/types'

const fragment = new URLSearchParams(location.hash.slice(1))
export const setup = fragment.get('setup')
if (setup) history.replaceState(null, '', location.pathname)
function Password({ label, name, fresh = false }: { label: string; name: string; fresh?: boolean }) {
  const [visible, toggle] = useState(false)
  return (
    <label>
      {label}
      <div className="pass-field">
        <input
          name={name}
          aria-label={label}
          type={visible ? 'text' : 'password'}
          required
          autoComplete={fresh ? 'new-password' : 'current-password'}
          minLength={fresh ? 15 : 1}
          maxLength={256}
        />
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => toggle(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </label>
  )
}
function NewPassword() {
  return (
    <>
      <Password label="New password" name="password" fresh />
      <small>Use at least 15 characters.</small>
      <Password label="Confirm password" name="confirm" fresh />
    </>
  )
}
function accountInput(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  const { confirm, ...fields } = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
  if (confirm !== undefined && confirm !== fields.password) throw Error('Passwords do not match.')
  return fields
}
export function SignIn() {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    setBusy(true)
    fail('')
    try {
      const fields = accountInput(e)
      await api(setup ? '/auth/activate' : '/auth/login', setup ? { ...fields, token: setup } : fields)
      localStorage.removeItem('signed-out')
      location.reload()
    } catch (e) {
      fail((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="welcome auth-screen">
      <section className="auth-card">
        <div className="brand">
          <img src="/mark.svg" width="35" alt="" />
          Rink<span>IQ</span>
        </div>
        <div>
          <h1>{setup ? 'Set your password' : 'Sign in'}</h1>
          <p>{setup ? 'Choose a password for your RinkIQ account.' : 'Access your team workspace.'}</p>
        </div>
        <form onSubmit={submit}>
          <label>
            Username
            <input
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              minLength={3}
              maxLength={32}
              required
              readOnly={!!setup}
              defaultValue={setup ? fragment.get('user') || '' : ''}
            />
          </label>
          {setup ? <NewPassword /> : <Password label="Password" name="password" />}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'Please wait…' : setup ? 'Set password and sign in' : 'Sign in'}
            <ArrowRight />
          </button>
        </form>
        {setup ? (
          <a href="/">Return to sign in</a>
        ) : (
          <small>New to RinkIQ? Use the setup link from your team owner.</small>
        )}
      </section>
    </div>
  )
}
export function PasswordChange() {
  const { notify, update } = useApp()
  const [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <details>
      <summary>
        <KeyRound size={16} /> Change password
      </summary>
      <form
        onSubmit={async (e) => {
          const form = e.currentTarget
          fail('')
          setBusy(true)
          try {
            const fields = accountInput(e)
            await api('/auth/password', fields)
            form.reset()
            await update()
            notify('Password changed. Other sessions have been signed out.')
          } catch (e) {
            fail((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <Password label="Current password" name="currentPassword" />
        <NewPassword />
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="primary">
          Save password
        </button>
      </form>
    </details>
  )
}
export function StaffAccess() {
  const { refresh, t, notify } = useApp()
  const [url, setUrl] = useState(''),
    [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false)
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        const fields = Object.fromEntries(new FormData(e.currentTarget))
        setBusy(true)
        setUrl('')
        setCopied(false)
        try {
          const result = await api('/t/' + t.id + '/records/invite', fields)
          if (result.setup)
            setUrl(
              location.origin +
                '/#setup=' +
                result.setup +
                '&user=' +
                encodeURIComponent(String(fields.username).trim().toLowerCase()),
            )
          await refresh()
          notify(result.setup ? 'Setup link ready' : 'Team access updated')
        } catch (e) {
          notify((e as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <label>
        Staff username
        <input
          name="username"
          required
          pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,31}"
          title="3–32 letters, digits, dots, dashes or underscores. Start with a letter or digit."
          autoComplete="off"
        />
      </label>
      <label>
        Permission
        <select name="role" defaultValue="viewer">
          {[...roles.slice(1), 'remove'].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <button disabled={busy}>
        <UserPlus />
        Assign access
      </button>
      <p className="sub">
        Existing accounts get access immediately. New users receive a private setup link for you to share.
        Assigning a pending account again replaces its link.
      </p>
      {url && (
        <>
          <label>
            One-time link · expires in 24 hours
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url)
                setCopied(true)
              } catch {
                notify('Select the link to copy it.')
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? 'Copied' : 'Copy setup link'}
          </button>
        </>
      )}
    </form>
  )
}
