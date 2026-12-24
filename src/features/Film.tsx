import { useEffect, useRef, useState } from 'react'
import { Bookmark, SkipBack, SkipForward, Link2, Clock3, Tag } from 'lucide-react'
import { useApp } from '../frontend/context'
import { can, elapsed, mmss, payload, remaining, time, type Entry } from '../shared/types'
import { chance, manpower } from '../models/xg'
import { api } from '../offline/store'
export default function Film() {
  const { g, t, w, room, roster, plays, me, save, notify, refresh } = useApp()
  const local = w.videos.find((v) => v.game === g.id && v.source === 'local')
  const external = w.videos.find((v) => v.game === g.id && v.source === 'external')
  const video = useRef<HTMLVideoElement>(null)
  const [src, source] = useState(external?.url || ''),
    [stream, hosted] = useState(''),
    [offset, set] = useState(external?.offset ?? local?.offset ?? 0),
    [playlist, filter] = useState('All events'),
    [who, pick] = useState(''),
    [position, seek] = useState(0),
    [status, report] = useState(''),
    [fps, frames] = useState(30)
  useEffect(
    () => () => {
      if (src.startsWith('blob:')) URL.revokeObjectURL(src)
    },
    [src],
  )
  const coach = can(t.role, 'coach'),
    writer = can(t.role, 'track')
  const captions = ['All events', 'Goals', 'Chances', 'Zone entries', 'Defense', 'Special teams', 'Shifts']
  const filters = [
    () => true,
    (e: Entry) => e.type === 'Goal',
    chance,
    (e: Entry) => e.type === 'Entry',
    (e: Entry) => e.type === 'Observation' || e.type === 'Block',
    (e: Entry) => !!manpower(e),
    (e: Entry) => e.type.startsWith('Shift'),
  ]
  const rows = plays.filter(
    (e) => (!who || e.player === who || e.ice.includes(who)) && filters[captions.indexOf(playlist)](e),
  )
  function jump(s: number) {
    if (video.current) {
      video.current.currentTime = Math.max(0, s)
      video.current.pause()
    }
  }
  const path = '/t/' + t.id + '/stream/' + g.id
  async function upload(f: File) {
    const k = path + ':' + me.user + ':' + f.name + f.size + f.lastModified
    try {
      const url = sessionStorage[k] || (sessionStorage[k] = (await api(path, { size: f.size })).url)
      const headers = { 'Tus-Resumable': '1.0.0' }
      const head = await fetch(url, { method: 'HEAD', headers })
      if (!head.ok) {
        sessionStorage.removeItem(k)
        throw Error('Expired upload')
      }
      let i = Number(head.headers.get('Upload-Offset'))
      while (i < f.size) {
        const chunk = f.slice(i, i + 52428800)
        const r = await fetch(url, {
          method: 'PATCH',
          headers: {
            ...headers,
            'Upload-Offset': String(i),
            'Content-Type': 'application/offset+octet-stream',
          },
          body: chunk,
        })
        if (!r.ok) throw Error('Upload paused')
        i += chunk.size
        report(Math.round((i / f.size) * 100) + '% uploaded')
      }
      sessionStorage.removeItem(k)
      report('Video processing')
      await refresh()
    } catch {
      report('Upload interrupted. Select the same file again to resume.')
    }
  }
  return (
    <div className="stack">
      <section className="panel stack">
        <header>
          <h2>Game film</h2>
          <small>
            {g.date} · {g.rival}
          </small>
        </header>
        <div className="grid">
          <label>
            Local recording · stays on your device
            <input
              type="file"
              accept="video/*"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0]
                if (f) {
                  hosted('')
                  source(URL.createObjectURL(f))
                  set(local?.offset ?? 0)
                }
              }}
            />
          </label>
          <form
            style={{ display: 'flex', flexDirection: 'row', alignItems: 'end' }}
            onSubmit={(e) => {
              e.preventDefault()
              const url = String(new FormData(e.currentTarget).get('url'))
              if (new URL(url).protocol !== 'https:') return
              hosted('')
              source(url)
              set(external?.offset || 0)
              if (coach)
                void save('video', { game: g.id, source: 'external', url, offset: external?.offset || 0 })
            }}
          >
            <label style={{ flex: 1 }}>
              Authorized HTTPS media URL
              <input type="url" name="url" required defaultValue={external?.url} placeholder="https://…" />
            </label>
            <button>
              <Link2 />
              {coach ? 'Save link' : 'Open'}
            </button>
          </form>
        </div>
        {stream ? (
          <iframe className="media" title="Private Stream video" src={stream} allowFullScreen />
        ) : src ? (
          <video
            className="media"
            src={src}
            controls
            ref={video}
            playsInline
            onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
            onError={() => notify('Unable to play media. Use a supported direct video URL or local file.')}
          />
        ) : (
          <p className="empty media">
            <Clock3 />
            Select a recording to review this game.
          </p>
        )}
        {src && !stream && (
          <div className="row">
            <button title="Previous frame" onClick={() => jump(position - 1 / fps)}>
              <SkipBack />
            </button>
            <button title="Next frame" onClick={() => jump(position + 1 / fps)}>
              <SkipForward />
            </button>
            <select aria-label="Frame rate" value={fps} onChange={(e) => frames(+e.target.value)}>
              {[24, 25, 30, 50, 60].map((v) => (
                <option value={v} key={v}>
                  {v} fps
                </option>
              ))}
            </select>
            <select
              aria-label="Playback rate"
              defaultValue={1}
              onChange={(e) => {
                video.current!.playbackRate = +e.target.value
              }}
            >
              {[0.25, 0.5, 0.75, 1, 1.5, 2].map((v) => (
                <option value={v} key={v}>
                  {v}×
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                const n = position - elapsed(g, room.clock.period, remaining(room.clock, room.now))
                set(n)
                if (coach)
                  void save('video', {
                    game: g.id,
                    source: src.startsWith('blob:') ? 'local' : 'external',
                    url: src.startsWith('blob:') ? '' : src,
                    offset: n,
                  })
              }}
            >
              Align with P{room.clock.period} {mmss(remaining(room.clock, room.now))}
            </button>
            {writer && (
              <button
                className="primary"
                onClick={() => {
                  const body = prompt('Bookmark at ' + mmss(position))
                  if (body) void save('bookmark', { game: g.id, seconds: position, body })
                }}
              >
                <Bookmark />
                Bookmark
              </button>
            )}
          </div>
        )}
        {me.stream && (
          <div className="stack">
            {coach && (
              <label>
                Upload private video to Stream
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void upload(f)
                    e.target.value = ''
                  }}
                />
              </label>
            )}
            {w.videos
              .filter((v) => v.source === 'stream' && v.game === g.id)
              .map((v) => (
                <button
                  key={v.id}
                  onClick={async () => {
                    try {
                      const r = await api(path, { video: v.id })
                      if (r.url) hosted(r.url)
                      report(r.status)
                    } catch {
                      report('Playback unavailable')
                    }
                  }}
                >
                  Check and play · {v.id.slice(-6)} · {v.status}
                </button>
              ))}
            <p>{status}</p>
          </div>
        )}
      </section>
      <div className="grid">
        <section className="panel stack">
          <h2>Event playlist</h2>
          <div className="row">
            <select aria-label="Playlist" value={playlist} onChange={(e) => filter(e.target.value)}>
              {captions.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <select aria-label="Player" value={who} onChange={(e) => pick(e.target.value)}>
              <option value="">All players</option>
              {roster.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="scroll">
            {rows.map((e) => (
              <div key={e.id} className="listrow">
                <button disabled={!src || !!stream} onClick={() => jump(e.seconds ?? time(g, e) + offset)}>
                  {mmss(Math.max(0, e.seconds ?? time(g, e) + offset))} · {e.type}
                </button>
                <small>
                  P{e.period} {mmss(e.clock)}
                </small>
                {writer && src && !stream && (
                  <button
                    title="Tag current frame"
                    onClick={() => room.commit({ ...payload(e), seconds: position }, e.rev)}
                  >
                    <Tag />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="panel stack">
          <h2>Bookmarks</h2>
          {w.bookmarks
            .filter((b) => b.game === g.id)
            .map((b) => (
              <button key={b.id} className="wrap" disabled={!src || !!stream} onClick={() => jump(b.seconds)}>
                {mmss(b.seconds)} · {b.body}
              </button>
            ))}
          <p className="sub">
            Alignment uses elapsed playing time. Tag individual events after stoppages to match the recording.
          </p>
        </section>
      </div>
    </div>
  )
}
