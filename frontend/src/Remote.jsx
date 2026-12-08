import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { APP_NAME } from './brand'
import ScreenClock from './ScreenClock'
import { useNotify } from './dialog'
import Footer from './Footer'
import { BrandMark, Icon } from './icons'
import { isTextEntry, itemMatches, itemTarget, songTarget, textEntryIcon, textEntryLabel } from './service'
import SongEditor from './SongEditor'
import SongPicker from './SongPicker'
import { useSongSearch } from './songSearch'
import TextSlideEditor from './TextSlideEditor'
import { useLive } from './live'

const MODE_NOTE = {
  clear: 'Screen is cleared.',
  black: 'Screen is black.',
  logo: 'The church logo is on screen.',
  media: 'Full-screen media is on screen.',
  message: 'A message is on screen.',
}

const SCREEN_ACTIONS = {
  clear: { label: 'Clear', icon: 'hide' },
  black: { label: 'Black', icon: 'black' },
  logo: { label: 'Logo', icon: 'logo' },
  media: { label: 'Media', icon: 'image' },
}

// Phone remote: changes slides, controls the screen, and switches or adds songs and scriptures.
// Every button acts straight away, with no "are you sure?" pop-ups.
export default function Remote() {
  const { state, send, connected, pending, issue } = useLive()
  const [view, setView] = useState('slides') // 'slides' | 'songs'
  const [modal, setModal] = useState(null)
  const notify = useNotify()
  const slides = state.song?.slides ?? []
  const service = state.service
  const listRef = useRef(null)
  const canControlSlides = connected && pending?.action !== 'cue'

  useEffect(() => {
    document.title = `${APP_NAME} Remote`
  }, [])

  useEffect(() => {
    listRef.current?.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [state.index, state.song?.id, view])

  const go = (msg) => {
    if (!send(msg)) return false
    navigator.vibrate?.(12)
    return true
  }

  const screen = (action) => {
    if (state.mode === 'clear' && action === 'clear') return
    go({ action })
  }

  // Load a song or scripture with the screen cleared; Next or a slide tap then shows it.
  const cue = (item) => {
    if (go({ action: 'cue', ...itemTarget(item) })) setView('slides')
  }

  const selectService = (id) => go({ action: 'service', id })

  const addToService = async (song) => {
    try {
      await api.addSetlistItem(service.id, { song: song.id })
      notify(`Added “${song.title}” to ${service.name}`)
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  // A song written on the phone goes into the library and straight into the service.
  const saveNewSong = async (data) => {
    const saved = await api.createSong(data) // errors are shown in the editor
    setModal(null)
    if (service) await addToService(saved)
    else notify(`Added “${saved.title}” to the library`)
  }

  const saveServiceText = async (data) => {
    try {
      const setlist = await api.addSetlistItem(service.id, data)
      setModal(null)
      notify(`Added ${data.title} to ${setlist.name}`)
      return true
    } catch (e) {
      notify(e.message, 'error')
      return false
    }
  }

  const saveTextCopy = async (data) => {
    const item = await api.createSavedText(data)
    setModal(null)
    notify(`Saved “${item.title}”`)
    return true
  }

  const atStart = state.index == null || state.index <= 0
  const atEnd = state.index != null && state.index >= slides.length - 1
  const pendingIndex = pending?.action === 'next' ? Math.min((state.index ?? -1) + 1, slides.length - 1)
    : pending?.action === 'prev' ? Math.max((state.index ?? 0) - 1, 0)
    : pending?.action === 'goto' ? pending.index : null

  const items = service?.items ?? []
  const servicePos = state.song ? items.findIndex((i) => itemMatches(i, state.song)) : -1
  const prevItem = servicePos > 0 ? items[servicePos - 1] : null
  const nextItem = servicePos >= 0 ? items[servicePos + 1] : items[0]

  return (
    <div className="remote">
      <header className="remote__bar">
        <BrandMark size={30} />
        <span className="remote__title">
          {isTextEntry(state.song) && <Icon name={textEntryIcon(state.song.kind)} size={14} />} {state.song?.title ?? 'No song loaded'}
        </span>
        {slides.length > 0 && (
          <span className="remote__count">
            {state.index == null ? '-' : state.index + 1} / {slides.length}
          </span>
        )}
        <span className={`conn ${connected ? 'is-on' : ''}`} title={connected ? 'Connected' : 'Reconnecting'} />
      </header>

      <div className="remote__ctl">
        <ScreenClock className="remote__clock" />
        {Object.entries(SCREEN_ACTIONS).filter(([action]) => action !== 'media' || state.screenMedia).map(([action, info]) => (
          <button
            key={action}
            className={`btn ${state.mode === action ? 'is-on' : ''} ${action === 'black' && state.mode === 'black' ? 'is-warn' : ''}`}
            onClick={() => screen(action)}
            disabled={!connected}
            aria-pressed={state.mode === action}
          >
            <Icon name={info.icon} /> {info.label}
          </button>
        ))}
      </div>

      <div className="remote__views seg" role="tablist">
        <button role="tab" aria-selected={view === 'slides'} className={view === 'slides' ? 'is-on' : ''} onClick={() => setView('slides')}>
          <Icon name="list" size={15} /> Slides
        </button>
        <button role="tab" aria-selected={view === 'songs'} className={view === 'songs' ? 'is-on' : ''} onClick={() => setView('songs')}>
          <Icon name="music" size={15} /> Songs
          {items.length > 0 && <span className="count">{items.length}</span>}
        </button>
      </div>

      {view === 'slides' ? (
        <>
          {state.mode !== 'live' && slides.length > 0 && (
            <p className="remote__note">{MODE_NOTE[state.mode]} Tap Next or a slide to show the lyrics.</p>
          )}

          {items.length > 0 && (servicePos >= 0 || nextItem) && (
            <div className="remote__songnav">
              <button disabled={!prevItem || !canControlSlides} onClick={() => cue(prevItem)}>
                <Icon name="left" size={16} /> Prev item
              </button>
              <span>{servicePos >= 0 ? `${servicePos + 1} / ${items.length}` : 'Service'}</span>
              <button disabled={!nextItem || !canControlSlides} onClick={() => cue(nextItem)} title={nextItem?.title}>
                {servicePos >= 0 ? 'Next item' : 'First item'} <Icon name="right" size={16} />
              </button>
            </div>
          )}

          <ol className="remote__grid" ref={listRef} aria-label="Slides">
            {slides.map((s) => (
              <li key={s.index}>
                <button
                  className={`remote__slide g-${s.group} ${s.index === state.index ? 'is-current' : ''} ${s.index === pendingIndex ? 'is-pending' : ''}`}
                  onClick={() => go({ action: 'goto', ...songTarget(state.song), index: s.index })}
                  disabled={!canControlSlides}
                  aria-current={s.index === state.index ? 'true' : undefined}
                >
                  <span className="remote__label">
                    <span className="remote__number">{s.index + 1}</span>
                    <span className="remote__section">{s.label}</span>
                  </span>
                  <span className="remote__text">{s.text}</span>
                </button>
              </li>
            ))}
            {!slides.length && (
              <li className="empty">
                {connected ? (
                  <>
                    No song loaded yet.{' '}
                    <button className="link" onClick={() => setView('songs')}>Choose a song</button>
                  </>
                ) : (
                  'Connecting to the presenter...'
                )}
              </li>
            )}
          </ol>
        </>
      ) : (
        <RemoteSongs
          state={state}
          onCue={cue}
          onSelectService={selectService}
          onAddToService={service ? addToService : null}
          onNewSong={() => setModal('song')}
          onAddText={service ? setModal : null}
          onAddSongs={service ? () => setModal('add-songs') : null}
        />
      )}

      <nav className="remote__nav">
        <button className="remote__btn" disabled={!canControlSlides || !slides.length || atStart} onClick={() => go({ action: 'prev' })}>
          <Icon name="left" size={18} /> Prev
        </button>
        <button
          className="remote__btn remote__btn--next"
          disabled={!canControlSlides || !slides.length || (atEnd && state.mode === 'live')}
          onClick={() => go({ action: 'next' })}
        >
          Next <Icon name="right" size={18} />
        </button>
      </nav>
      {(pending || issue) && <p className={`command-status ${issue ? 'command-status--error' : ''}`} role="status">
        {issue || 'Sending to presenter…'}
      </p>}
      <Footer className="foot--remote" />

      {modal === 'song' && <SongEditor song={null} onSave={saveNewSong} onClose={() => setModal(null)} />}
      {/* The live service update refreshes the list, so nothing to reload after adding. */}
      {modal === 'add-songs' && service && <SongPicker service={service} askBeforeDuplicate={false} onClose={() => setModal(null)} />}
      {(modal === 'scripture' || modal === 'points') && service && (
        <TextSlideEditor
          kind={modal}
          saveLabel="Add to service"
          onSave={saveServiceText}
          onSaveCopy={saveTextCopy}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}

function RemoteSongs({ state, onCue, onSelectService, onAddToService, onNewSong, onAddText, onAddSongs }) {
  const [tab, setTab] = useState(state.service ? 'service' : 'library')
  const [setlists, setSetlists] = useState([])
  const [query, setQuery] = useState('')
  const { songs, error: searchError } = useSongSearch(query, tab === 'library')
  const [error, setError] = useState('')
  const items = state.service?.items ?? []
  const inService = new Set(items.filter((i) => i.song != null).map((i) => i.song))

  useEffect(() => {
    api
      .listSetlists()
      .then(setSetlists)
      .catch(() => setError('Cannot reach the presenter.'))
  }, [state.service?.id])

  const row = (key, item, num, addable) => {
    const current = itemMatches(item, state.song)
    return (
      <li key={key} className="pick-row">
        <button className={`pick ${current ? 'is-current' : ''}`} onClick={() => onCue(item)}>
          {num != null && (
            <span className={`svc__num ${isTextEntry(item) ? 'svc__num--scripture' : ''}`}>
              {isTextEntry(item) ? <Icon name={textEntryIcon(item.kind)} size={12} /> : num}
            </span>
          )}
          <span className="pick__text">
            <span className="pick__title">{item.title}</span>
            <span className="pick__artist">{isTextEntry(item) ? textEntryLabel(item.kind) : item.artist}</span>
          </span>
          {current && <span className="pick__live">{state.mode === 'live' ? 'On screen' : 'Loaded'}</span>}
        </button>
        {addable &&
          (inService.has(item.song) ? (
            <span className="pick__add is-in" title="Already in the service">
              <Icon name="check" size={16} />
            </span>
          ) : (
            <button className="pick__add" title="Add to the service" aria-label={`Add ${item.title} to the service`} onClick={() => onAddToService({ id: item.song, title: item.title })}>
              <Icon name="plus" size={16} />
            </button>
          ))}
      </li>
    )
  }

  return (
    <div className="rsongs">
      <div className="seg seg--small rsongs__tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'service'} className={tab === 'service' ? 'is-on' : ''} onClick={() => setTab('service')}>
          <Icon name="calendar" size={13} /> Service plan
        </button>
        <button role="tab" aria-selected={tab === 'library'} className={tab === 'library' ? 'is-on' : ''} onClick={() => setTab('library')}>
          <Icon name="music" size={13} /> All songs
        </button>
      </div>

      {tab === 'service' ? (
        <>
          <div className="rsongs__bar">
            <select
              className="rsongs__field"
              value={state.service?.id ?? ''}
              onChange={(e) => {
                const picked = setlists.find((s) => s.id === Number(e.target.value))
                if (picked) onSelectService(picked.id)
              }}
              disabled={!setlists.length}
              aria-label="Service"
            >
              {!setlists.length && <option value="">No services yet</option>}
              {setlists.length > 0 && !state.service && <option value="">Choose a service</option>}
              {setlists.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          {onAddSongs && (
            <div className="rsongs__add">
              <button className="btn" onClick={onAddSongs}>
                <Icon name="plus" size={15} /> Song
              </button>
              <button className="btn" onClick={() => onAddText('scripture')}>
                <Icon name="book" size={15} /> Scripture
              </button>
              <button className="btn" onClick={() => onAddText('points')}>
                <Icon name="list" size={15} /> Key points
              </button>
            </div>
          )}
          <ol className="rsongs__list">
            {items.map((it, i) => row(`${it.id}-${i}`, it, i + 1, false))}
            {state.service && !items.length && <li className="empty">Add a song, scripture, or key points to this service.</li>}
            {!state.service && <li className="empty">Plan a service on the operator computer, or pick from All songs.</li>}
          </ol>
        </>
      ) : (
        <>
          <div className="rsongs__bar">
            <input
              className="rsongs__field"
              type="search"
              placeholder="Search title, artist, lyrics"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button className="btn" onClick={onNewSong}>
              <Icon name="plus" size={15} /> New
            </button>
          </div>
          <ul className="rsongs__list">
            {songs?.map((s) => row(s.id, { kind: 'song', song: s.id, title: s.title, artist: s.artist }, null, !!onAddToService))}
            {!songs && !searchError && <li className="empty">Loading songs…</li>}
            {songs && !songs.length && <li className="empty">No songs found.</li>}
          </ul>
        </>
      )}
      {(tab === 'library' ? searchError : error) && <p className="remote__note">{tab === 'library' ? searchError : error}</p>}
      <p className="rsongs__hint">Tap a song to load it. Tap + to add a song to the service plan.</p>
    </div>
  )
}
