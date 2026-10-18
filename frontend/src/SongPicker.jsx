import { useEffect, useState } from 'react'
import { api } from './api'
import { useConfirm, useNotify } from './dialog'
import { Icon } from './icons'

// Choose songs from the library to add to a service. Tap a song to add it straight away, or
// tick several and add them together. Used by the operator and the phone remote.
// askBeforeDuplicate: ask before adding a song that is already in the service (off on the remote).
export default function SongPicker({ service, onAdded, onClose, askBeforeDuplicate = true }) {
  const [query, setQuery] = useState('')
  const [songs, setSongs] = useState(null)
  const [error, setError] = useState('')
  // Ticked songs, in the order they were ticked. Kept whole, so a new search doesn't lose them.
  const [picked, setPicked] = useState([])
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()
  const notify = useNotify()
  const inService = new Set(service.items.filter((i) => i.kind !== 'scripture').map((i) => i.song))

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .listSongs(query.trim())
        .then((list) => {
          setSongs(list)
          setError('')
        })
        .catch(() => setError('Cannot reach the presenter.'))
    }, 200)
    return () => clearTimeout(t)
  }, [query])

  // Songs are added one at a time, in order: each request appends to the end of the service.
  const add = async (list) => {
    setBusy(true)
    let added = 0
    try {
      for (const song of list) {
        await api.addSetlistItem(service.id, { song: song.id })
        added++
      }
      notify(added === 1 ? `Added “${list[0].title}” to ${service.name}` : `Added ${added} songs to ${service.name}`)
      onAdded?.()
      onClose()
    } catch (e) {
      notify(added ? `Added ${added} of ${list.length} songs. ${e.message}` : e.message, 'error')
      if (added) onAdded?.()
      setBusy(false)
    }
  }

  const isPicked = (song) => picked.some((p) => p.id === song.id)
  const toggle = (song) =>
    setPicked((list) => (list.some((p) => p.id === song.id) ? list.filter((p) => p.id !== song.id) : [...list, song]))

  // While songs are ticked, tapping a row ticks it too; otherwise it adds that one song.
  const tap = async (song) => {
    if (busy) return
    if (picked.length) return toggle(song)
    if (
      askBeforeDuplicate &&
      inService.has(song.id) &&
      !(await confirm({ title: `“${song.title}” is already in ${service.name}`, message: 'Add it again?', confirmLabel: 'Add again' }))
    ) {
      return
    }
    add([song])
  }

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="sheet sheet--songs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="songpick-title"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="sheet__head">
          <span className="sheet__title" id="songpick-title">
            <Icon name="music" /> Add songs to {service.name}
          </span>
          <button type="button" className="btn btn--ghost btn--icon" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <input
          className="songpick__search"
          type="search"
          placeholder="Search title, artist, lyrics"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus={!window.matchMedia('(pointer: coarse)').matches}
        />
        <ul className="songpick__list">
          {songs?.map((s) => {
            const on = isPicked(s)
            return (
              <li key={s.id} className="pick-row">
                <button className={`pick ${on ? 'is-current' : ''}`} onClick={() => tap(s)} disabled={busy}>
                  <span className="pick__text">
                    <span className="pick__title">{s.title}</span>
                    <span className="pick__artist">{s.artist || 'Unknown artist'}</span>
                  </span>
                  {inService.has(s.id) && (
                    <span className="pick__in" title="Already in the service">
                      <Icon name="check" size={13} /> In service
                    </span>
                  )}
                </button>
                <button
                  className={`pick__add pick__tick ${on ? 'is-on' : ''}`}
                  onClick={() => toggle(s)}
                  disabled={busy}
                  aria-pressed={on}
                  aria-label={`${on ? 'Untick' : 'Tick'} ${s.title}`}
                  title={on ? 'Untick' : 'Tick to add several songs'}
                >
                  <Icon name="check" size={16} />
                </button>
              </li>
            )
          })}
          {songs && !songs.length && <li className="empty">No songs found.</li>}
          {!songs && !error && <li className="empty">Loading songs...</li>}
        </ul>
        {error && <p className="editor__error">{error}</p>}
        <div className="editor__foot songpick__foot">
          <span className="songpick__hint">
            {picked.length ? `${picked.length} ticked` : 'Tap a song to add it, or tick several.'}
          </span>
          <span className="spacer" />
          {picked.length > 0 && (
            <button type="button" className="btn" onClick={() => setPicked([])} disabled={busy}>
              Clear
            </button>
          )}
          <button type="button" className="btn btn--primary" onClick={() => add(picked)} disabled={!picked.length || busy}>
            {busy ? 'Adding' : picked.length === 1 ? 'Add 1 song' : picked.length ? `Add ${picked.length} songs` : 'Add songs'}
          </button>
        </div>
      </div>
    </div>
  )
}
