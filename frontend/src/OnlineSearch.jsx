import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { Icon } from './icons'

export default function OnlineSearch({ onImported, onClose }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [picked, setPicked] = useState(null)
  const [linesPerSlide, setLinesPerSlide] = useState(2)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const activeRequest = useRef(null)

  useEffect(() => () => activeRequest.current?.abort(), [])

  const beginRequest = (status) => {
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setBusy(status)
    setError('')
    return controller.signal
  }

  const search = async (e) => {
    e.preventDefault()
    if (query.trim().length < 2 || busy === 'import') return
    const signal = beginRequest('search')
    setResults(null)
    setPicked(null)
    try {
      const list = await api.searchOnline(query.trim(), signal)
      if (!signal.aborted) setResults(list)
    } catch (err) {
      if (!signal.aborted) setError(err.message)
    } finally {
      if (!signal.aborted) setBusy('')
    }
  }

  // Fallback-source results arrive without lyrics; load them when opened.
  const pick = async (r) => {
    if (busy === 'import') return
    setPicked(r)
    const signal = beginRequest(r.lyrics ? '' : 'lyrics')
    if (r.lyrics) return
    try {
      const full = await api.onlineTrack(r.id, signal)
      if (signal.aborted) return
      setResults((list) => list.map((x) => (x.id === r.id ? full : x)))
      setPicked((p) => (p?.id === r.id ? full : p))
    } catch (err) {
      if (!signal.aborted) setError(err.message)
    } finally {
      if (!signal.aborted) setBusy('')
    }
  }

  const importSong = async () => {
    setBusy('import')
    setError('')
    try {
      onImported(await api.importOnline(picked.id, linesPerSlide))
    } catch (err) {
      setError(err.message)
      setBusy('')
    }
  }

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet sheet--online" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="sheet__head">
          <span className="sheet__title">
            <Icon name="globe" /> Find songs online
          </span>
          <button className="btn btn--ghost btn--icon" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <form className="online__search" onSubmit={search}>
          <input
            autoFocus
            placeholder="Song title and/or artist"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn btn--primary" disabled={busy === 'search' || busy === 'import'}>
            {busy === 'search' ? 'Searching' : 'Search'}
          </button>
        </form>
        {error && <p className="editor__error">{error}</p>}

        <div className={`online__body ${picked ? 'has-pick' : ''}`}>
          <ul className="online__results">
            {results?.map((r) => (
              <li key={r.id}>
                <button
                  className={`lib__item ${picked?.id === r.id ? 'is-selected' : ''}`}
                  onClick={() => pick(r)}
                >
                  <span className="lib__title">{r.title}</span>
                  <span className="lib__artist">
                    {r.artist}
                    {r.album && ` · ${r.album}`}
                    {r.source !== 'LRCLIB' && ` · ${r.source}`}
                  </span>
                </button>
              </li>
            ))}
            {results && !results.length && <li className="empty">No results. Try the artist name too.</li>}
            {!results && (
              <li className="empty">Lyrics come from LRCLIB, with lyrics.ovh as a backup when LRCLIB is down.</li>
            )}
          </ul>

          {picked && (
            <div className="online__preview">
              <button className="btn btn--small online__back" onClick={() => setPicked(null)}>Back to results</button>
              <div className="online__meta">
                <strong>{picked.title}</strong>
                <span className="muted">{picked.artist}</span>
              </div>
              <pre>{picked.lyrics || (busy === 'lyrics' ? 'Loading lyrics...' : '')}</pre>
              <div className="online__actions">
                <label>
                  Lines per slide
                  <select value={linesPerSlide} onChange={(e) => setLinesPerSlide(Number(e.target.value))}>
                    {[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}
                  </select>
                </label>
                <button
                  className="btn btn--primary"
                  onClick={importSong}
                  disabled={busy === 'import' || !picked.lyrics}
                >
                  {busy === 'import' ? 'Adding' : 'Add to library'}
                </button>
              </div>
            </div>
          )}
        </div>
        <p className="muted small">
          Showing copyrighted songs in public usually needs a licence (for example CCLI).
        </p>
      </div>
    </div>
  )
}
