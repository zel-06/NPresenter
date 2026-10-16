import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { APP_NAME } from './brand'
import { timeText, useClock } from './clock'
import { useConfirm, useNotify } from './dialog'
import Footer from './Footer'
import { BrandMark, Icon } from './icons'
import ScriptureEditor from './ScriptureEditor'
import { itemMatches, itemTarget, songTarget } from './service'
import SongEditor from './SongEditor'
import SongPicker from './SongPicker'
import Stage from './Stage'
import { liveSlide, useLive } from './live'

const MODE_NOTE = {
  clear: 'Screen is cleared.',
  black: 'Screen is black.',
  logo: 'The church logo is on screen.',
  message: 'A message is on screen.',
}

// What each screen button does, and the question asked before turning it on from a phone.
const SCREEN_ACTIONS = {
  clear: { label: 'Clear', icon: 'hide', ask: 'Clear the lyrics from the screen?', okLabel: 'Clear' },
  black: { label: 'Black', icon: 'black', ask: 'Make the screen black?', okLabel: 'Black screen' },
  logo: { label: 'Logo', icon: 'logo', ask: 'Show the church logo?', okLabel: 'Show logo' },
}

// Phone remote: changes slides, controls the screen, and switches or adds songs and scriptures.
export default function Remote() {
  const { state, send, connected } = useLive()
  const [view, setView] = useState('slides') // 'slides' | 'songs'
  const [modal, setModal] = useState(null) // null | 'song' | 'scripture' | 'add-songs'
  const now = useClock()
  const confirm = useConfirm()
  const notify = useNotify()
  const slide = liveSlide(state)
  const slides = state.song?.slides ?? []
  const service = state.service
  const listRef = useRef(null)
  const touchX = useRef(null)

  useEffect(() => {
    document.title = `${APP_NAME} Remote`
  }, [])

  useEffect(() => {
    listRef.current?.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [state.index, state.song?.id, view])

  const go = (msg) => {
    navigator.vibrate?.(12)
    send(msg)
  }

  // Turning Clear / Black / Logo on asks first (a phone is easy to mis-tap); turning off doesn't.
  const screen = async (action) => {
    const turningOff = state.mode === action && action !== 'clear'
    if (state.mode === 'clear' && action === 'clear') return
    const info = SCREEN_ACTIONS[action]
    if (!turningOff && !(await confirm({ title: info.ask, confirmLabel: info.okLabel }))) return
    go({ action })
  }

  // Load a song or scripture with the screen cleared; Next or a slide tap then shows it.
  const cue = async (item) => {
    const ok = await confirm({
      title: `Load “${item.title}”?`,
      message: 'The lyrics on screen are cleared. Then tap Next or a slide to show it.',
      confirmLabel: 'Load',
    })
    if (!ok) return
    go({ action: 'cue', ...itemTarget(item) })
    setView('slides')
  }

  const selectService = async (id, name) => {
    const ok = await confirm({
      title: `Switch to “${name}”?`,
      message: 'The operator computer switches to this service too.',
      confirmLabel: 'Switch',
    })
    if (ok) go({ action: 'service', id })
  }

  const addToService = async (song) => {
    try {
      await api.addSetlistItem(service.id, { song: song.id })
      notify(`Added “${song.title}” to ${service.name}`)
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const saveNewSong = async (data) => {
    const saved = await api.createSong(data) // errors are shown in the editor
    setModal(null)
    notify(`Added “${saved.title}” to the library`)
    if (
      service &&
      (await confirm({
        title: `Add “${saved.title}” to ${service.name}?`,
        confirmLabel: 'Add to service',
        cancelLabel: 'Not now',
      }))
    ) {
      await addToService(saved)
    }
  }

  const saveScripture = async ({ title, text }) => {
    try {
      const setlist = await api.addSetlistItem(service.id, { kind: 'scripture', title, text })
      setModal(null)
      notify(`Added ${title} to ${setlist.name}`)
      const item = setlist.items[setlist.items.length - 1]
      if (await confirm({ title: `Load ${title} now?`, confirmLabel: 'Load', cancelLabel: 'Later' })) {
        go({ action: 'cue', item_id: item.id })
        setView('slides')
      }
      return true
    } catch (e) {
      notify(e.message, 'error')
      return false
    }
  }

  const onTouchStart = (e) => {
    touchX.current = e.touches[0].clientX
  }
  const onTouchEnd = (e) => {
    if (touchX.current == null) return
    const dx = e.changedTouches[0].clientX - touchX.current
    touchX.current = null
    if (dx < -50) go({ action: 'next' })
    else if (dx > 50) go({ action: 'prev' })
  }

  const atStart = state.index == null || state.index <= 0
  const atEnd = state.index != null && state.index >= slides.length - 1

  const items = service?.items ?? []
  const servicePos = state.song ? items.findIndex((i) => itemMatches(i, state.song)) : -1
  const prevItem = servicePos > 0 ? items[servicePos - 1] : null
  const nextItem = servicePos >= 0 ? items[servicePos + 1] : items[0]

  return (
    <div className="remote">
      <header className="remote__bar">
        <BrandMark size={30} />
        <span className="remote__title">
          {state.song?.kind === 'scripture' && <Icon name="book" size={14} />} {state.song?.title ?? 'No song loaded'}
        </span>
        {slides.length > 0 && (
          <span className="remote__count">
            {state.index == null ? '-' : state.index + 1} / {slides.length}
          </span>
        )}
        <span className={`conn ${connected ? 'is-on' : ''}`} title={connected ? 'Connected' : 'Reconnecting'} />
      </header>

      <div className="remote__ctl">
        <time className="remote__clock">{timeText(now)}</time>
        {Object.entries(SCREEN_ACTIONS).map(([action, info]) => (
          <button
            key={action}
            className={`btn ${state.mode === action ? 'is-on' : ''} ${action === 'black' && state.mode === 'black' ? 'is-warn' : ''}`}
            onClick={() => screen(action)}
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
          <Stage
            text={slide?.text}
            label={slide?.label}
            group={slide?.group}
            mode={state.mode}
            message={state.message}
            look={state.look}
            still
            className="remote__stage"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          />
          {state.mode !== 'live' && slides.length > 0 && (
            <p className="remote__note">{MODE_NOTE[state.mode]} Tap Next or a slide to show the lyrics.</p>
          )}

          {items.length > 0 && (servicePos >= 0 || nextItem) && (
            <div className="remote__songnav">
              <button disabled={!prevItem} onClick={() => cue(prevItem)}>
                <Icon name="left" size={16} /> Prev song
              </button>
              <span>{servicePos >= 0 ? `${servicePos + 1} / ${items.length}` : 'Service'}</span>
              <button disabled={!nextItem} onClick={() => cue(nextItem)} title={nextItem?.title}>
                {servicePos >= 0 ? 'Next song' : 'First song'} <Icon name="right" size={16} />
              </button>
            </div>
          )}

          <ol className="remote__list" ref={listRef}>
            {slides.map((s) => (
              <li key={s.index}>
                <button
                  className={`remote__slide g-${s.group} ${s.index === state.index ? 'is-current' : ''}`}
                  onClick={() => go({ action: 'goto', ...songTarget(state.song), index: s.index })}
                >
                  <span className="remote__label">
                    {s.index + 1}
                    {s.label && ` · ${s.label}`}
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
          onAddScripture={service ? () => setModal('scripture') : null}
          onAddSongs={service ? () => setModal('add-songs') : null}
        />
      )}

      <nav className="remote__nav">
        <button className="remote__btn" disabled={!slides.length || atStart} onClick={() => go({ action: 'prev' })}>
          <Icon name="left" size={18} /> Prev
        </button>
        <button
          className="remote__btn remote__btn--next"
          disabled={!slides.length || (atEnd && state.mode === 'live')}
          onClick={() => go({ action: 'next' })}
        >
          Next <Icon name="right" size={18} />
        </button>
      </nav>
      <Footer className="foot--remote" />

      {modal === 'song' && <SongEditor song={null} onSave={saveNewSong} onClose={() => setModal(null)} />}
      {/* The live service update refreshes the list, so nothing to reload after adding. */}
      {modal === 'add-songs' && service && <SongPicker service={service} onClose={() => setModal(null)} />}
      {modal === 'scripture' && service && (
        <ScriptureEditor serviceName={service.name} onSave={saveScripture} onClose={() => setModal(null)} />
      )}
    </div>
  )
}

function RemoteSongs({ state, onCue, onSelectService, onAddToService, onNewSong, onAddScripture, onAddSongs }) {
  const [tab, setTab] = useState(state.service ? 'service' : 'library')
  const [setlists, setSetlists] = useState([])
  const [songs, setSongs] = useState(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const items = state.service?.items ?? []
  const inService = new Set(items.filter((i) => i.kind !== 'scripture').map((i) => i.song))

  useEffect(() => {
    api
      .listSetlists()
      .then(setSetlists)
      .catch(() => setError('Cannot reach the presenter.'))
  }, [state.service?.id])

  useEffect(() => {
    if (tab !== 'library') return
    const t = setTimeout(() => {
      api
        .listSongs(query.trim())
        .then(setSongs)
        .catch(() => setError('Cannot reach the presenter.'))
    }, 200)
    return () => clearTimeout(t)
  }, [tab, query])

  const row = (key, item, num, addable) => {
    const current = itemMatches(item, state.song)
    return (
      <li key={key} className="pick-row">
        <button className={`pick ${current ? 'is-current' : ''}`} onClick={() => onCue(item)}>
          {num != null && (
            <span className={`svc__num ${item.kind === 'scripture' ? 'svc__num--scripture' : ''}`}>
              {item.kind === 'scripture' ? <Icon name="book" size={12} /> : num}
            </span>
          )}
          <span className="pick__text">
            <span className="pick__title">{item.title}</span>
            <span className="pick__artist">{item.kind === 'scripture' ? 'Scripture' : item.artist}</span>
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
                if (picked) onSelectService(picked.id, picked.name)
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
            {onAddSongs && (
              <button className="btn" onClick={onAddSongs}>
                <Icon name="plus" size={15} /> Song
              </button>
            )}
            {onAddScripture && (
              <button className="btn" onClick={onAddScripture}>
                <Icon name="book" size={15} /> Scripture
              </button>
            )}
          </div>
          <ol className="rsongs__list">
            {items.map((it, i) => row(`${it.id}-${i}`, it, i + 1, false))}
            {state.service && !items.length && <li className="empty">This service is empty. Tap Song or Scripture to add to it.</li>}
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
            {songs && !songs.length && <li className="empty">No songs found.</li>}
          </ul>
        </>
      )}
      {error && <p className="remote__note">{error}</p>}
      <p className="rsongs__hint">Tap a song to load it. Tap + to add a song to the service plan.</p>
    </div>
  )
}
