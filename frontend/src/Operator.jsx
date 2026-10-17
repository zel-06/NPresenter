import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import BackgroundPicker from './BackgroundPicker'
import { stageBackground } from './backgrounds'
import { APP_NAME, CHURCH, TAGLINE } from './brand'
import { timeText, useClock } from './clock'
import Footer from './Footer'
import { useConfirm, useNotify } from './dialog'
import { BrandMark, Icon } from './icons'
import { fontCss } from './fonts'
import { liveSlide, useLive } from './live'
import { useMedia } from './media'
import OnlineSearch from './OnlineSearch'
import RemoteQR from './RemoteQR'
import ScriptureEditor from './ScriptureEditor'
import { itemMatches, scriptureSong, songTarget, useService } from './service'
import ServicePanel from './ServicePanel'
import SongEditor from './SongEditor'
import SongLook from './SongLook'
import SongPicker from './SongPicker'
import Stage from './Stage'
import TextPanel from './TextPanel'
import { useTheme } from './theme'

const PANES = [
  ['library', 'Library', 'music'],
  ['slides', 'Slides', 'list'],
  ['live', 'Live', 'monitor'],
]
const PRESETS = [`Welcome to ${CHURCH}!`, 'Please silence your phones', "Let's pray", 'Tithes & offerings', 'God bless you!']
const MODE_LABEL = { live: 'Live', clear: 'Clear', black: 'Black', logo: 'Logo', message: 'Message' }

export default function Operator() {
  const live = useLive()
  const { state, send, connected } = live
  const [theme, toggleTheme] = useTheme()
  const now = useClock()
  const [songs, setSongs] = useState([])
  const [query, setQuery] = useState('')
  const [opened, setOpened] = useState(null) // the song or scripture being browsed, not necessarily live
  const [modal, setModal] = useState(null) // null | 'new' | 'edit' | 'online' | 'qr' | 'scripture-new' | 'scripture-edit' | 'add-songs'
  const [pane, setPane] = useState('library') // which panel shows on phones / small tablets
  const [libTab, setLibTab] = useState('library') // 'library' | 'service'
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const fileRef = useRef(null)
  const { look, mode } = state
  const current = liveSlide(state)
  const notify = useNotify()
  const confirm = useConfirm()

  const service = useService(notify, live)
  const mediaLib = useMedia(notify)
  const serviceItems = service.active?.items ?? []

  // A scripture is read from the service list (or the live state), so edits show straight away.
  const song =
    opened?.kind === 'scripture'
      ? (scriptureSong(service.setlists.flatMap((sl) => sl.items).find((i) => i.id === opened.item)) ??
        (state.song?.id === opened.id ? state.song : null))
      : opened

  const refreshList = useCallback(async (q) => {
    try {
      setSongs(await api.listSongs(q))
      setError('')
    } catch {
      setError('Cannot reach the Django API on port 8000. Is the backend running?')
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => refreshList(query), 150)
    return () => clearTimeout(t)
  }, [query, refreshList])

  const openSong = useCallback(async (id) => {
    try {
      setOpened(await api.getSong(id))
      setPane('slides')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  const openItem = useCallback(
    (item) => {
      if (item.kind === 'scripture') {
        setOpened(scriptureSong(item))
        setPane('slides')
      } else {
        openSong(item.song)
      }
    },
    [openSong],
  )

  // When the live song changes (for example from a phone remote), show it here too.
  const liveSongId = state.song?.id
  useEffect(() => {
    if (!liveSongId) return
    let stale = false
    const isScripture = String(liveSongId).startsWith('scripture-')
    const load = isScripture
      ? Promise.resolve({ id: liveSongId, kind: 'scripture', item: Number(String(liveSongId).slice(10)) })
      : api.getSong(liveSongId)
    load.then((s) => !stale && setOpened((cur) => (cur?.id === s.id ? cur : s))).catch(() => {})
    return () => {
      stale = true
    }
  }, [liveSongId])

  const goLive = useCallback((s, index) => send({ action: 'goto', ...songTarget(s), index }), [send])

  // Next/prev act on the live song, unless a different song is open: then start it.
  const step = useCallback(
    (delta) => {
      if (song && state.song?.id !== song.id) {
        if (delta > 0 && song.slides.length) goLive(song, 0)
        return
      }
      send({ action: delta > 0 ? 'next' : 'prev' })
    },
    [song, state.song?.id, goLive, send],
  )

  const clearText = useCallback(() => send({ action: 'clear' }), [send])
  const toggleBlack = useCallback(() => send({ action: 'black' }), [send])
  const toggleLogo = useCallback(() => send({ action: 'logo' }), [send])
  const setLook = (patch) => send({ action: 'look', look: patch })
  const showMessage = (text) => text.trim() && send({ action: 'message', text: text.trim() })

  // Where the open song sits in the chosen service.
  const servicePos = song ? serviceItems.findIndex((i) => itemMatches(i, song)) : -1
  const prevInService = servicePos > 0 ? serviceItems[servicePos - 1] : null
  const nextInService = servicePos >= 0 ? serviceItems[servicePos + 1] : null
  const inService = new Set(serviceItems.filter((i) => i.kind !== 'scripture').map((i) => i.song))
  const isScripture = song?.kind === 'scripture'

  useEffect(() => {
    const onKey = (e) => {
      if (modal || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select, .modal')) return
      if (document.querySelector('.modal')) return // a pop-up is open
      const k = e.key
      const lower = k.toLowerCase()
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(k)) step(1)
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) step(-1)
      else if (k === 'Home' && song) goLive(song, 0)
      else if (/^[0-9]$/.test(k) && song?.slides[k === '0' ? 9 : Number(k) - 1]) goLive(song, k === '0' ? 9 : Number(k) - 1)
      else if (k === 'Escape' || lower === 'c') clearText()
      else if (lower === 'b') toggleBlack()
      else if (lower === 'l') toggleLogo()
      else if (lower === 'n' && nextInService) openItem(nextInService)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, song, modal, goLive, clearText, toggleBlack, toggleLogo, nextInService, openItem])

  const openWindow = (path, name) => window.open(path, name, 'width=1280,height=720')

  const save = async (data) => {
    const saved = modal === 'new' ? await api.createSong(data) : await api.updateSong(song.id, data)
    setModal(null)
    setOpened(saved)
    setPane('slides')
    refreshList(query)
    service.refresh()
    notify(modal === 'new' ? `Added “${saved.title}”` : 'Song saved')
  }

  const remove = async () => {
    await api.deleteSong(song.id)
    setModal(null)
    setOpened(null)
    setPane('library')
    refreshList(query)
    service.refresh()
    notify(`Deleted “${song.title}”`)
  }

  const saveScripture = async (data) => {
    if (modal === 'scripture-edit') {
      await service.updateScripture(song.item, data)
      setModal(null)
      notify('Scripture saved')
      return true
    }
    const item = await service.addScripture(data)
    if (!item) return false
    setModal(null)
    setOpened(scriptureSong(item))
    setPane('slides')
    return true
  }

  // Save (or with null, forget) the look a song brings with it when it goes live.
  const saveSongLook = async (target, songLook) => {
    try {
      const saved = await api.saveSongLook(target.id, songLook)
      setOpened((cur) => (cur?.id === saved.id ? saved : cur))
      notify(songLook ? `Look saved for “${saved.title}”` : `“${saved.title}” no longer has its own look`)
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const imported = (s) => {
    setModal(null)
    setOpened(s)
    setPane('slides')
    refreshList(query)
    notify(`Added “${s.title}” from online`)
  }

  const exportLibrary = async () => {
    try {
      const data = await api.exportSongs()
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `npresenter-library-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      notify(`Exported ${data.songs.length} songs`)
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const importLibrary = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      const count = (Array.isArray(data) ? data : data.songs)?.length ?? 0
      const ok = await confirm({
        title: 'Import songs?',
        message: `${file.name} has ${count} song${count === 1 ? '' : 's'}. Songs already in the library are skipped.`,
        confirmLabel: 'Import',
      })
      if (!ok) return
      const { added, skipped } = await api.importSongs(data)
      notify(`Imported ${added} song${added === 1 ? '' : 's'}${skipped ? `, skipped ${skipped}` : ''}`)
      refreshList(query)
    } catch (err) {
      notify(err instanceof SyntaxError ? 'That file is not a valid backup.' : err.message, 'error')
    }
  }

  const songIsLive = song && state.song?.id === song.id
  // The live song gets the saved look; with none live, the open song does.
  const lookTarget = state.song?.kind === 'song' ? state.song : song && !isScripture ? song : null
  // Thumbnails and "Up next" show the open song with its saved look.
  const thumbLook = song?.background ? { ...look, ...song.background } : look
  const next = songIsLive ? song.slides[(state.index ?? -1) + 1] : song?.slides[0]

  const nowText =
    mode === 'live' && current
      ? // A scripture's slide label is its reference, which is already the title.
        `${state.song.title}${current.label && current.label !== state.song.title ? ` / ${current.label}` : ''}`
      : mode === 'message'
        ? state.message
        : mode === 'logo'
          ? `${CHURCH} logo`
          : mode === 'black'
            ? 'Black screen'
            : 'Nothing on screen'

  return (
    <div className={`op op--pane-${pane}`}>
      <header className="op__bar">
        <div className="brand">
          <BrandMark size={34} />
          <div className="brand__text">
            <span className="brand__name">{APP_NAME}</span>
            <span className="brand__sub">
              {CHURCH} · {TAGLINE}
            </span>
          </div>
        </div>
        <div className="op__now">
          <span className={`now-pill now-pill--${mode}`}>
            <i /> {MODE_LABEL[mode]}
          </span>
          <span className="op__now-text">{nowText}</span>
        </div>
        <time className="op__clock">{timeText(now)}</time>
        <div className="op__actions">
          {!connected && <span className="offline">Offline</span>}
          <button className={`btn ${mode === 'clear' ? 'is-on' : ''}`} onClick={clearText} title="Clear text (C)">
            <Icon name="hide" />
            <span className="btn__label">Clear</span> <kbd>C</kbd>
          </button>
          <button className={`btn ${mode === 'black' ? 'is-on is-warn' : ''}`} onClick={toggleBlack} title="Black screen (B)">
            <Icon name="black" />
            <span className="btn__label">Black</span> <kbd>B</kbd>
          </button>
          <button className={`btn ${mode === 'logo' ? 'is-on' : ''}`} onClick={toggleLogo} title="Church logo screen (L)">
            <Icon name="logo" />
            <span className="btn__label">Logo</span> <kbd>L</kbd>
          </button>
          <span className="op__sep" />
          <button className="btn" onClick={() => setModal('qr')} title="Phone remote">
            <Icon name="phone" />
            <span className="btn__label">Remote</span>
          </button>
          <button className="btn" onClick={() => openWindow('/stage', 'np-stage')} title="Stage display for the worship team">
            <Icon name="stage" />
            <span className="btn__label">Stage</span>
          </button>
          <button className="btn btn--primary" onClick={() => openWindow('/output', 'np-output')} title="Open the projector output">
            <Icon name="monitor" />
            <span className="btn__label">Output</span>
          </button>
          <button
            className="btn btn--icon"
            onClick={toggleTheme}
            title={theme === 'light' ? 'Dark mode' : 'Light mode'}
            aria-label="Toggle dark mode"
          >
            <Icon name={theme === 'light' ? 'moon' : 'sun'} />
          </button>
        </div>
      </header>

      <aside className="lib pane pane--library">
        <div className="panel-head panel-head--tabs">
          <div className="seg" role="tablist">
            <button role="tab" aria-selected={libTab === 'library'} className={libTab === 'library' ? 'is-on' : ''} onClick={() => setLibTab('library')}>
              <Icon name="music" size={14} /> Library
            </button>
            <button role="tab" aria-selected={libTab === 'service'} className={libTab === 'service' ? 'is-on' : ''} onClick={() => setLibTab('service')}>
              <Icon name="calendar" size={14} /> Service
              {serviceItems.length > 0 && <span className="count">{serviceItems.length}</span>}
            </button>
          </div>
        </div>

        {libTab === 'library' ? (
          <>
            <input
              className="lib__search"
              type="search"
              placeholder="Search title, artist, lyrics"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="lib__btns">
              <button className="btn btn--small btn--primary" onClick={() => setModal('new')}>
                <Icon name="plus" size={14} /> New song
              </button>
              <button className="btn btn--small" onClick={() => setModal('online')}>
                <Icon name="globe" size={14} /> Online
              </button>
            </div>
            {error && <p className="lib__error">{error}</p>}
            <ul className="lib__list">
              {songs.map((s) => (
                <li key={s.id}>
                  <button className={`lib__item ${song?.id === s.id ? 'is-selected' : ''}`} onClick={() => openSong(s.id)}>
                    <span className="lib__title">
                      {state.song?.id === s.id && mode === 'live' && <i className="dot" />}
                      {s.title}
                      {inService.has(s.id) && (
                        <span className="lib__badge" title="In the current service">
                          <Icon name="calendar" size={11} />
                        </span>
                      )}
                    </span>
                    {s.artist && <span className="lib__artist">{s.artist}</span>}
                  </button>
                </li>
              ))}
              {!songs.length && !error && <li className="empty">No songs found.</li>}
            </ul>
            <div className="lib__foot">
              <span>
                {songs.length} song{songs.length === 1 ? '' : 's'}
                {query && ' found'}
              </span>
              <span className="spacer" />
              <button className="icon-btn" title="Export library backup" aria-label="Export library" onClick={exportLibrary}>
                <Icon name="download" size={15} />
              </button>
              <button className="icon-btn" title="Import library backup" aria-label="Import library" onClick={() => fileRef.current.click()}>
                <Icon name="upload" size={15} />
              </button>
              <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importLibrary} />
            </div>
          </>
        ) : (
          <ServicePanel
            service={service}
            openSong={song}
            liveSong={mode === 'live' ? state.song : null}
            onOpenItem={openItem}
            onAddSongs={() => setModal('add-songs')}
            onAddScripture={() => setModal('scripture-new')}
          />
        )}
      </aside>

      <main className="slides pane pane--slides">
        {song ? (
          <>
            <div className="panel-head">
              <span className="slides__title">
                {isScripture && <Icon name="book" size={15} />} {song.title}
                <span className="muted">
                  {' '}
                  · {isScripture ? 'Scripture · ' : ''}
                  {song.slides.length} slides
                </span>
              </span>
              <span className="panel-head__btns">
                {servicePos >= 0 ? (
                  <>
                    <button
                      className="btn btn--small btn--icon"
                      disabled={!prevInService}
                      onClick={() => openItem(prevInService)}
                      title="Previous song in service"
                      aria-label="Previous song in service"
                    >
                      <Icon name="left" size={14} />
                    </button>
                    <span className="svc-pos">
                      {servicePos + 1}/{serviceItems.length}
                    </span>
                    <button
                      className="btn btn--small"
                      disabled={!nextInService}
                      onClick={() => openItem(nextInService)}
                      title="Next song in service (N)"
                    >
                      Next song <Icon name="right" size={14} />
                    </button>
                  </>
                ) : (
                  !isScripture && (
                    <button className="btn btn--small" onClick={() => service.addSong(song)}>
                      <Icon name="plus" size={14} /> Add to service
                    </button>
                  )
                )}
                <button className="btn btn--small" onClick={() => setModal(isScripture ? 'scripture-edit' : 'edit')}>
                  <Icon name="edit" size={14} /> Edit
                </button>
              </span>
            </div>
            <div
              className="slides__grid"
              style={{ '--thumb-bg': stageBackground(thumbLook), '--thumb-font': fontCss(thumbLook), '--thumb-color': thumbLook.textColor }}
            >
              {song.slides.map((sl) => {
                const isLive = songIsLive && state.index === sl.index
                return (
                  <button
                    key={sl.index}
                    className={`slide g-${sl.group} ${isLive ? 'is-live' : ''} ${isLive && mode !== 'live' ? 'is-held' : ''}`}
                    onClick={() => goLive(song, sl.index)}
                  >
                    <span className="slide__text">{sl.text}</span>
                    <span className="slide__foot">
                      <span>{sl.index + 1}</span>
                      <span>{sl.label}</span>
                    </span>
                  </button>
                )
              })}
              {!song.slides.length && <p className="empty">This song has no lyrics. Click Edit to add some.</p>}
            </div>
          </>
        ) : (
          <div className="welcome">
            <BrandMark size={68} />
            <h2>Welcome to {APP_NAME}</h2>
            <p className="welcome__church">
              {CHURCH} · <em>{TAGLINE}</em>
            </p>
            <p className="muted">Pick a song from the library, or add a new one to get started.</p>
            <div className="welcome__btns">
              <button className="btn btn--primary" onClick={() => setModal('new')}>
                <Icon name="plus" /> New song
              </button>
              <button className="btn" onClick={() => setModal('online')}>
                <Icon name="globe" /> Find online
              </button>
            </div>
          </div>
        )}
      </main>

      <aside className="mon pane pane--live">
        <div className="panel-head">
          <span>Live preview</span>
          <span className={`status status--${mode}`}>{mode.toUpperCase()}</span>
        </div>
        <Stage
          text={current?.text}
          label={current?.label}
          group={current?.group}
          mode={mode}
          message={state.message}
          look={look}
          epoch={state.mediaEpoch}
        />
        <div className="mon__steps">
          <button className="btn" onClick={() => step(-1)}>
            <Icon name="left" /> Prev
          </button>
          <button className="btn btn--primary" onClick={() => step(1)}>
            Next <Icon name="right" />
          </button>
        </div>
        {state.song && (
          <p className="mon__count">
            {state.song.title} ·{' '}
            {state.index == null ? 'loaded, press Next to show' : `slide ${state.index + 1} of ${state.song.slides.length}`}
          </p>
        )}

        <div className="panel-head panel-head--sub"><span>Up next</span></div>
        <Stage text={next?.text} label={next?.label} group={next?.group} look={thumbLook} still className="stage--next" />

        <div className="panel-head panel-head--sub">
          <span>Message</span>
          {mode === 'message' && <span className="status status--message">ON SCREEN</span>}
        </div>
        <form
          className="msg"
          onSubmit={(e) => {
            e.preventDefault()
            showMessage(draft)
          }}
        >
          <div className="msg__row">
            <textarea
              rows={2}
              value={draft}
              placeholder="Announcement, scripture, welcome..."
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  showMessage(draft)
                }
              }}
            />
            <button className="btn btn--primary" disabled={!draft.trim()}>
              <Icon name="message" size={14} /> Show
            </button>
          </div>
          <div className="chips">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className="chip"
                onClick={() => {
                  setDraft(p)
                  showMessage(p)
                }}
              >
                {p}
              </button>
            ))}
          </div>
        </form>

        <div className="panel-head panel-head--sub"><span>Song look</span></div>
        <SongLook target={lookTarget} look={look} onSave={saveSongLook} />

        <div className="panel-head panel-head--sub"><span>Background</span></div>
        <BackgroundPicker
          look={look}
          setLook={setLook}
          media={mediaLib}
          onRestart={() => send({ action: 'media_restart' })}
        />

        <div className="panel-head panel-head--sub"><span>Text</span></div>
        <TextPanel look={look} setLook={setLook} media={mediaLib} />

        <dl className="keys">
          <dt><kbd>→</kbd> <kbd>Space</kbd></dt><dd>Next slide</dd>
          <dt><kbd>←</kbd></dt><dd>Previous slide</dd>
          <dt><kbd>1</kbd>–<kbd>9</kbd> <kbd>0</kbd></dt><dd>Jump to slide 1–10</dd>
          <dt><kbd>Home</kbd></dt><dd>First slide</dd>
          <dt><kbd>C</kbd> <kbd>Esc</kbd></dt><dd>Clear text</dd>
          <dt><kbd>B</kbd></dt><dd>Black screen</dd>
          <dt><kbd>L</kbd></dt><dd>Logo screen</dd>
          <dt><kbd>N</kbd></dt><dd>Next song in service</dd>
        </dl>
      </aside>

      <nav className="tabs">
        {PANES.map(([key, name, icon]) => (
          <button key={key} className={pane === key ? 'is-on' : ''} onClick={() => setPane(key)}>
            <Icon name={icon} />
            {name}
            {key === 'live' && mode !== 'clear' && <i className="dot" />}
          </button>
        ))}
      </nav>

      <Footer />

      {(modal === 'new' || modal === 'edit') && (
        <SongEditor
          song={modal === 'edit' ? song : null}
          onSave={save}
          onDelete={remove}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'online' && <OnlineSearch onImported={imported} onClose={() => setModal(null)} />}
      {modal === 'qr' && <RemoteQR onClose={() => setModal(null)} />}
      {modal === 'add-songs' && service.active && (
        <SongPicker service={service.active} onAdded={service.refresh} onClose={() => setModal(null)} />
      )}
      {(modal === 'scripture-new' || (modal === 'scripture-edit' && isScripture)) && (
        <ScriptureEditor
          item={modal === 'scripture-edit' ? song : null}
          serviceName={service.active?.name}
          onSave={saveScripture}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
