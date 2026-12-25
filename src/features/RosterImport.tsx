import { useState } from 'react'
import { Upload, ArrowRight } from 'lucide-react'
import { useApp } from '../frontend/context'
import { api } from '../offline/store'
import { player } from '../shared/forms'
import { parseRoster, nameKey, type Candidate } from '../shared/roster'

type Row = Candidate & { include: boolean; separate?: boolean }
export function RosterImport() {
  const { w, season, t, roster, refresh, close, notify } = useApp()
  const [rows, show] = useState<Row[]>([]),
    [source, setSource] = useState(''),
    [error, fail] = useState(''),
    [busy, work] = useState(false)
  const existing = new Set(roster.map((p) => nameKey(p.name)))
  const link = /^(?:https?:\/\/|www\.|highschoolsports\.)\S+$/i.test(source.trim())
  const read = (list: Candidate[]) => {
    show(list.map((p) => ({ ...p, include: !existing.has(nameKey(p.name)) })))
    fail(
      list.length
        ? ''
        : 'No players found. Include the jersey numbers or the column headings and paste again.',
    )
  }
  function preview(text: string, html?: string) {
    setSource(text)
    show([])
    fail('')
    if (!text.trim() || /^(?:https?:\/\/|www\.|highschoolsports\.)\S+$/i.test(text.trim())) return
    try {
      const table = html && html.length <= 2000000 && /<tr\b/i.test(html) ? parseRoster(html) : []
      read(table.length ? table : parseRoster(text))
    } catch (e) {
      fail((e as Error).message)
    }
  }
  async function fetchPage() {
    work(true)
    fail('')
    try {
      const url = source.trim().replace(/^http:\/\//i, 'https://')
      read(
        (
          await api<{ rows: Candidate[] }>('/t/' + t.id + '/roster-preview', {
            url: /^https:/i.test(url) ? url : 'https://' + url,
          })
        ).rows,
      )
    } catch (e) {
      fail((e as Error).message)
    } finally {
      work(false)
    }
  }
  const patch = (i: number, values: Partial<Row>) =>
    show(rows.map((p, n) => (i === n ? { ...p, ...values } : p)))
  const selected = rows.filter((r) => r.include)
  const checks = rows.map((r) => {
    const key = nameKey(r.name)
    const old = w.players.filter((p) => p.season !== season && nameKey(p.name) === key)
    const match = !r.separate && new Set(old.map((p) => p.id)).size === 1 ? old[0] : undefined
    const issue =
      !key || !r.name.trim() || r.name.length > 90
        ? 'Check name'
        : existing.has(key)
          ? 'Already on roster'
          : !/^\d{1,2}$/.test(r.number)
            ? 'Missing number'
            : roster.some((p) => p.number === +r.number)
              ? 'Number in use'
              : selected.some((p) => p !== r && +p.number === +r.number && p.number !== '')
                ? 'Duplicate number'
                : selected.some((p) => p !== r && nameKey(p.name) === key)
                  ? 'Duplicate name'
                  : ''
    return { match, issue }
  })
  const ready = rows.filter((r, i) => r.include && !checks[i].issue)
  async function submit() {
    work(true)
    fail('')
    let count = 0
    try {
      const list = ready.map((r) => {
        const { match } = checks[rows.indexOf(r)]
        return player.parse({
          season,
          number: +r.number,
          id: match?.id,
          name: match?.name ?? r.name,
          pos: r.pos === 'Unknown' && match ? match.pos : r.pos,
          hand: match?.hand ?? r.hand,
        })
      })
      for (let i = 0; i < list.length; i += 15) {
        const batch = list.slice(i, i + 15)
        await api('/t/' + t.id + '/records/player', batch)
        count += batch.length
      }
      await refresh()
      notify(count + (count === 1 ? ' player added' : ' players added'))
      close()
    } catch (e) {
      show(rows.filter((r) => !ready.slice(0, count).includes(r)))
      fail(count + ' added. ' + (e as Error).message)
      await refresh()
    } finally {
      work(false)
    }
  }
  return (
    <div className="importer stack">
      <label>
        Roster link or copied player list
        <textarea
          aria-label="Roster link or copied player list"
          disabled={busy}
          placeholder={
            'Paste a roster URL, table or text\n#12 Alex Rivera   D   Jr.\n#31 Sam Lee   Goalie   Sr.'
          }
          value={source}
          maxLength={2000000}
          onChange={(e) => preview(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text/plain')
            if (
              text &&
              (!source || e.currentTarget.selectionEnd - e.currentTarget.selectionStart === source.length)
            ) {
              e.preventDefault()
              preview(text, e.clipboardData.getData('text/html'))
            }
          }}
        />
      </label>
      <div className="row">
        {link ? (
          <button className="primary" disabled={busy} onClick={fetchPage}>
            {busy ? 'Reading…' : 'Read roster'} <ArrowRight />
          </button>
        ) : (
          <label className="btn file-button">
            <Upload />
            Choose file
            <input
              aria-label="Roster file"
              disabled={busy}
              type="file"
              accept=".csv,.tsv,.txt,.htm,.html"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                show([])
                setSource('')
                if (f.size > 2000000) return fail('Choose a file under 2 MB.')
                work(true)
                try {
                  preview(await f.text())
                } catch {
                  fail('Unable to read this file.')
                } finally {
                  work(false)
                }
              }}
            />
          </label>
        )}
        {source && (
          <button disabled={busy} onClick={() => preview('')}>
            Clear
          </button>
        )}
        {!source && <small>CSV, TSV, text or saved HTML</small>}
      </div>
      {!rows.length && (
        <small>
          Try a public NJ.com, MaxPreps or Elite Prospects link. For other sites or pages that need sign-in,
          copy and paste the roster including the headings.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {!!rows.length && (
        <>
          <div className="row">
            <b>{ready.length} ready</b>
            <small>
              {selected.length - ready.length} to fix · {rows.length - selected.length} skipped
            </small>
            {selected.length > ready.length && (
              <button
                disabled={busy}
                onClick={() => show(rows.map((p, i) => (checks[i].issue ? { ...p, include: false } : p)))}
              >
                Skip flagged
              </button>
            )}
          </div>
          <div className="review">
            {rows.map((r, i) => {
              const { issue, match } = checks[i]
              return (
                <div key={i} className="review-line">
                  <label className="inline">
                    <input
                      aria-label={'Include row ' + (i + 1)}
                      disabled={busy}
                      type="checkbox"
                      checked={r.include}
                      onChange={() => patch(i, { include: !r.include })}
                    />
                  </label>
                  <input
                    aria-label={'Jersey ' + (i + 1)}
                    disabled={busy}
                    value={r.number}
                    placeholder="#"
                    inputMode="numeric"
                    maxLength={2}
                    onChange={(e) => patch(i, { number: e.target.value.replace(/\D/g, '') })}
                  />
                  <input
                    aria-label={'Name ' + (i + 1)}
                    disabled={busy}
                    value={r.name}
                    maxLength={90}
                    onChange={(e) => patch(i, { name: e.target.value })}
                  />
                  <select
                    aria-label={'Position ' + (i + 1)}
                    disabled={busy}
                    value={r.pos}
                    onChange={(e) => patch(i, { pos: e.target.value })}
                  >
                    {player.shape.pos.options.map((p) => (
                      <option key={p} value={p}>
                        {p === 'Unknown' ? 'Pos?' : p}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={'Shoots ' + (i + 1)}
                    disabled={busy || !!match}
                    value={match?.hand ?? r.hand}
                    onChange={(e) => patch(i, { hand: e.target.value })}
                  >
                    {player.shape.hand.options.map((p) => (
                      <option key={p} value={p}>
                        {p === 'Unknown' ? 'L/R?' : p}
                      </option>
                    ))}
                  </select>
                  {issue ? (
                    <small className={r.include ? 'issue' : ''}>{issue}</small>
                  ) : match ? (
                    <small>
                      Returning · {match.name}{' '}
                      <button disabled={busy} onClick={() => patch(i, { separate: true })}>
                        Use new record
                      </button>
                    </small>
                  ) : null}
                </div>
              )
            })}
          </div>
          <button
            className="primary"
            disabled={busy || !ready.length || selected.length !== ready.length}
            onClick={submit}
          >
            {busy ? 'Importing…' : 'Import ' + ready.length + (ready.length === 1 ? ' player' : ' players')}
          </button>
        </>
      )}
    </div>
  )
}
