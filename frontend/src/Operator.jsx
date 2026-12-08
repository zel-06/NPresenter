import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import BackgroundPicker from './BackgroundPicker'
import { stageBackground } from './backgrounds'
import { APP_NAME, CHURCH, TAGLINE } from './brand'
import ScreenClock from './ScreenClock'
import ScreenMediaButton from './ScreenMediaButton'
import Footer from './Footer'
import FittedText from './FittedText'
import { useConfirm, useNotify } from './dialog'
import { BrandMark, Icon } from './icons'
import { fontCss } from './fonts'
import { liveSlide, useLive } from './live'
import { useMedia } from './media'
import OnlineSearch from './OnlineSearch'
import PresentationLook, { lookPayload } from './PresentationLook'
import RemoteQR from './RemoteQR'
import SavedTextList from './SavedTextList'
import { isTextEntry, itemMatches, songTarget, textEntryLabel, textPresentation, useService } from './service'
import ServicePanel from './ServicePanel'
import SongEditor from './SongEditor'
import SongPicker from './SongPicker'
import { useSongSearch } from './songSearch'
import Stage from './Stage'
import TextPanel from './TextPanel'
import TextSlideEditor from './TextSlideEditor'
import { useTheme } from './theme'

const PANES = [
  ['library', 'Library', 'music'],
  ['slides', 'Slides', 'list'],
  ['live', 'Live', 'monitor'],
]
const PRESETS = [`Welcome to ${CHURCH}!`, 'Please silence your phones', "Let's pray", 'Tithes & offerings', 'God bless you!']
const MODE_LABEL = { live: 'Live', clear: 'Clear', black: 'Black', logo: 'Logo', media: 'Media', message: 'Message' }
const LIBRARY_TABS = [['library', 'Library', 'music'], ['saved', 'Saved', 'save'], ['service', 'Service', 'calendar']]
const SAVED_TABS = [['song', 'Songs'], ['scripture', 'Scripture'], ['points', 'Key points']]
const MONITOR_TABS = [['live', 'Live', 'monitor'], ['design', 'Design', 'droplet'], ['message', 'Message', 'message']]

export default function Operator() {
  const live = useLive()
  const { state, send, connected, pending, issue } = live
  const [theme, toggleTheme] = useTheme()
  const [query, setQuery] = useState('')
  const { songs, error: searchError, refresh: refreshList } = useSongSearch(query)
  const [opened, setOpened] = useState(null) // the song or scripture being browsed, not necessarily live
  const [opening, setOpening] = useState(null)
  const [editorLoading, setEditorLoading] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [modal, setModal] = useState(null)
  const [pane, setPane] = useState('library') // which panel shows on phones / small tablets
  const [libTab, setLibTab] = useState('library')
  const [savedKind, setSavedKind] = useState('song')
  const [savedTextVersion, setSavedTextVersion] = useState(0)
  const [textEditor, setTextEditor] = useState(null)
  const [monitorTab, setMonitorTab] = useState('live')
  const [lookDrafts, setLookDrafts] = useState({})
  const [savingLook, setSavingLook] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const fileRef = useRef(null)
  const selectionRequest = useRef(null)
  const { look, mode } = state
  const current = liveSlide(state)
  const notify = useNotify()
  const confirm = useConfirm()

  const service = useService(notify, live)
  const mediaLib = useMedia(notify)
  const serviceItems = service.active?.items ?? []

  const findServiceItem = (id) => service.setlists.flatMap((entry) => entry.items).find((item) => item.id === id)
  const selectedSong = opened?.item != null ? textPresentation(findServiceItem(opened.item)) : opened
  const song = opening ? null : selectedSong ?? state.song

  useEffect(() => () => selectionRequest.current?.abort(), [])

  const openSong = useCallback(async (id, title, savedText = false) => {
    selectionRequest.current?.abort()
    const controller = new AbortController()
    selectionRequest.current = controller
    setOpening({ id: savedText ? `saved-text-${id}` : id, title })
    setError('')
    setPane('slides')
    try {
      const load = savedText ? api.getSavedText : api.getSong
      const detail = await load(id, controller.signal)
      if (!controller.signal.aborted) setOpened(savedText ? textPresentation(detail, true) : detail)
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message)
    } finally {
      if (!controller.signal.aborted) setOpening(null)
    }
  }, [])

  const openItem = useCallback(
    (item) => {
      if (isTextEntry(item)) {
        selectionRequest.current?.abort()
        setOpening(null)
        setError('')
        setOpened(textPresentation(item))
        setPane('slides')
      } else {
        openSong(item.song, item.title)
      }
    },
    [openSong],
  )

  const goLive = useCallback((s, index) => send({ action: 'goto', ...songTarget(s), index }), [send])

  // Next/prev act on the live song, unless a different song is open: then start it.
  const step = useCallback(
    (delta) => {
      if (opening) return
      if (delta > 0 && song) {
        if (song.slides.length) send({ action: 'next', ...songTarget(song) })
      } else {
        send({ action: delta > 0 ? 'next' : 'prev', ...(song && songTarget(song)) })
      }
    },
    [opening, song, send],
  )

  const clearText = useCallback(() => send({ action: 'clear' }), [send])
  const toggleBlack = useCallback(() => send({ action: 'black' }), [send])
  const toggleLogo = useCallback(() => send({ action: 'logo' }), [send])
  const showMessage = (text) => text.trim() && send({ action: 'message', text: text.trim() })

  // Where the open song sits in the chosen service.
  const servicePos = song ? serviceItems.findIndex((i) => itemMatches(i, song)) : -1
  const prevInService = servicePos > 0 ? serviceItems[servicePos - 1] : null
  const nextInService = servicePos >= 0 ? serviceItems[servicePos + 1] : null
  const inService = new Set(serviceItems.filter((i) => i.song != null).map((i) => i.song))
  const isText = isTextEntry(song)
  const showingSavedText = libTab === 'saved' && savedKind !== 'song'
  const searchLabel = libTab === 'library' ? 'Search library'
    : showingSavedText ? `Search saved ${textEntryLabel(savedKind).toLowerCase()}`
    : 'Search saved songs'

  const openTextEditor = (kind, saved, item = null) => {
    setTextEditor({ kind, saved, item })
    setModal('text')
  }

  const openEditor = async () => {
    if (!song || editorLoading) return
    const previousSelection = selectionRequest.current
    setEditorLoading(true)
    try {
      let detail = song
      if (song.saved_text != null) detail = textPresentation(await api.getSavedText(song.saved_text), true)
      else if (isText) detail = textPresentation(findServiceItem(song.item))
      else if (typeof song.lyrics !== 'string') detail = await api.getSong(song.id)
      if (!detail) throw new Error('Open the entry from its service to edit it.')
      if (previousSelection !== selectionRequest.current) return
      if (isText) openTextEditor(detail.kind, detail.saved_text != null, detail)
      else {
        setEditTarget(detail)
        setModal('edit')
      }
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setEditorLoading(false)
    }
  }

  useEffect(() => {
    const onKey = (e) => {
      if (modal || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select, .modal')) return
      if (document.querySelector('.modal')) return // a pop-up is open
      const k = e.key
      if (k === ' ' && e.target.closest('button, summary, a')) return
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

  const clearLookDraft = (id) => setLookDrafts((drafts) => {
    const next = { ...drafts }
    delete next[id]
    return next
  })

  const save = async (data) => {
    const isNew = modal === 'new'
    const draftLook = isNew ? null : lookDrafts[editTarget.id]
    const storeLook = !isNew && (!editTarget.background || draftLook)
    const saved = isNew
      ? await api.createSong(data)
      : await api.updateSong(editTarget.id, storeLook ? { ...data, background: lookPayload(draftLook ?? look) } : data)
    setModal(null)
    setOpened(saved)
    if (storeLook) clearLookDraft(saved.id)
    setPane('slides')
    refreshList()
    service.refresh()
    notify(isNew ? `Added “${saved.title}” to Library` : `Saved “${saved.title}”`)
  }

  const remove = async () => {
    await api.deleteSong(editTarget.id)
    clearLookDraft(editTarget.id)
    setModal(null)
    setOpened(null)
    setPane('library')
    refreshList()
    service.refresh()
    notify(`Deleted “${editTarget.title}”`)
  }

  const saveToSaved = async (data, id) => {
    const item = id == null ? await api.createSavedText(data) : await api.updateSavedText(id, data)
    setSavedTextVersion((version) => version + 1)
    setOpened(textPresentation(item, true))
    setPane('slides')
    setModal(null)
    notify(`Saved “${item.title}”`)
    return true
  }

  const saveServiceText = async (data) => {
    const item = textEditor.item
      ? await service.updateText(textEditor.item.item, data)
      : await service.addText(data)
    if (!item) return false
    setModal(null)
    setOpened(textPresentation(item))
    setPane('slides')
    if (textEditor.item) notify(`Saved “${item.title}”`)
    return true
  }

  const deleteSavedText = async () => {
    const item = textEditor.item
    await api.deleteSavedText(item.saved_text)
    clearLookDraft(item.id)
    setOpened((current) => current?.id === item.id ? null : current)
    setSavedTextVersion((version) => version + 1)
    setModal(null)
    notify(`Deleted “${item.title}”`)
  }

  const addToService = async () => {
    if (song.saved_text == null) return service.addSong(song)
    try {
      const entry = typeof song.text === 'string' ? song : await api.getSavedText(song.saved_text)
      return service.addText(entry)
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  const saveLook = async (target, background) => {
    setSavingLook(true)
    try {
      const text = isTextEntry(target)
      if (target.item != null) {
        if (!await service.saveTextLook(target.item, background)) return
      } else {
        const saved = text
          ? textPresentation(await api.saveTextLook(target.saved_text, background), true)
          : await api.saveSongLook(target.id, background)
        setOpened((cur) => (cur?.id === saved.id ? saved : cur))
        if (!text) refreshList()
      }
      clearLookDraft(target.id)
      notify(background ? `Saved design for “${target.title}”` : text
        ? `Removed design for “${target.title}”`
        : `Moved “${target.title}” to Library`)
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setSavingLook(false)
    }
  }

  const imported = (s) => {
    setModal(null)
    setOpened(s)
    setPane('slides')
    refreshList()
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
      refreshList()
    } catch (err) {
      notify(err instanceof SyntaxError ? 'That file is not a valid backup.' : err.message, 'error')
    }
  }

  const songIsLive = song && state.song?.id === song.id
  const lookTarget = song
  const thumbLook = song?.background && !songIsLive ? { ...look, ...song.background } : look
  const designLook = lookDrafts[lookTarget?.id] ?? (lookTarget?.background ? { ...look, ...lookTarget.background } : look)
  const designSlide = (songIsLive && song.slides[state.index]) || song?.slides[0]
  const visibleSongs = songs?.filter((entry) => Boolean(entry.background) === (libTab === 'saved')) ?? []
  const pendingSlide = song && pending?.action === 'goto' &&
    Object.entries(songTarget(song)).every(([key, value]) => pending[key] === value) ? pending.index : null
  const editDesign = (patch) => {
    if (!lookTarget) {
      send({ action: 'look', look: patch })
      return
    }
    setLookDrafts((drafts) => {
      const previous = drafts[lookTarget.id] ?? designLook
      const next = { ...previous, ...patch }
      if (patch.custom) next.custom = { ...previous.custom, ...patch.custom }
      if (patch.media) next.media = mediaLib.items.find((item) => item.id === patch.media.id) ?? patch.media
      if (patch.font) next.fontUrl = mediaLib.items.find((item) => `media:${item.id}` === patch.font)?.url ?? null
      return { ...drafts, [lookTarget.id]: next }
    })
  }
  const openDesign = () => {
    setMonitorTab('design')
    setPane('live')
  }
  const next = songIsLive ? song.slides[(state.index ?? -1) + 1] : song?.slides[0]

  const nowText =
    mode === 'live' && current
      ? // A scripture's slide label is its reference, which is already the title.
        `${state.song.title}${current.label && current.label !== state.song.title ? ` / ${current.label}` : ''}`
      : ({
          message: state.message,
          logo: `${CHURCH} logo`,
          media: state.screenMedia?.name,
          black: 'Black screen',
        }[mode] ?? 'Nothing on screen')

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
        <ScreenClock className="op__clock" />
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
          <ScreenMediaButton media={state.screenMedia} active={mode === 'media'} connected={connected}
            onToggle={() => send({ action: 'media' })} limits={mediaLib.uploadLimits} />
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
        <nav className="workspace-switch" aria-label="Browse songs and services">
          {LIBRARY_TABS.map(([key, label, icon]) => (
            <button key={key} aria-pressed={libTab === key} onClick={() => setLibTab(key)}>
              <Icon name={icon} size={16} /> {label}
            </button>
          ))}
        </nav>
        {libTab === 'saved' && (
          <nav className="seg seg--small saved-filters" aria-label="Saved content">
            {SAVED_TABS.map(([key, label]) => (
              <button key={key} className={savedKind === key ? 'is-on' : ''} aria-pressed={savedKind === key} onClick={() => setSavedKind(key)}>
                {label}
              </button>
            ))}
          </nav>
        )}

        {libTab !== 'service' ? (
          <>
            <input
              className="lib__search"
              type="search"
              aria-label={searchLabel}
              placeholder={searchLabel}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {showingSavedText ? (
              <SavedTextList
                kind={savedKind}
                query={query}
                version={savedTextVersion}
                openedId={song?.id}
                openingId={opening?.id}
                onNew={() => openTextEditor(savedKind, true)}
                onOpen={openSong}
              />
            ) : (
              <>
                {libTab === 'library' && <div className="lib__btns">
                  <button className="btn btn--small btn--primary" onClick={() => setModal('new')}>
                    <Icon name="plus" size={14} /> New song
                  </button>
                  <button className="btn btn--small" onClick={() => setModal('online')}>
                    <Icon name="globe" size={14} /> Online
                  </button>
                </div>}
                {searchError && <p className="lib__error" role="alert">{searchError}</p>}
                <ul className="lib__list">
                  {visibleSongs.map((s) => (
                    <li key={s.id}>
                      <button
                        className={`lib__item ${(opening?.id ?? song?.id) === s.id ? 'is-selected' : ''}`}
                        aria-busy={opening?.id === s.id}
                        onClick={() => openSong(s.id, s.title)}
                      >
                        {s.background ? (
                          <span className="lib__art" style={{ background: stageBackground(s.background) }}>
                            {s.background.media?.kind === 'video' && s.background.background === 'media' && <Icon name="play" size={13} />}
                          </span>
                        ) : <span className="lib__art lib__art--plain"><Icon name="music" size={16} /></span>}
                        <span className="lib__entry">
                          <span className="lib__title">{s.title}</span>
                          {s.artist && <span className="lib__artist">{s.artist}</span>}
                        </span>
                        {inService.has(s.id) && <span className="lib__badge" title="In the current service"><Icon name="calendar" size={13} /></span>}
                        {state.song?.id === s.id && mode === 'live' && <i className="dot" aria-label="Live" />}
                      </button>
                    </li>
                  ))}
                  {!songs && !searchError && <li className="empty">Loading songs…</li>}
                  {songs && !visibleSongs.length && (
                    <li className="empty">
                      {query.trim()
                        ? 'No matching songs.'
                        : libTab === 'saved'
                          ? 'Save a song’s design to see it here.'
                          : 'Add or import a song to start preparing it.'}
                    </li>
                  )}
                </ul>
                <div className="lib__foot">
                  <span>{visibleSongs.length} {libTab === 'saved' ? 'saved ' : ''}{visibleSongs.length === 1 ? 'song' : 'songs'}</span>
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
            )}
          </>
        ) : (
          <ServicePanel
            service={service}
            openSong={song}
            liveSong={mode === 'live' ? state.song : null}
            onOpenItem={openItem}
            onAddSongs={() => setModal('add-songs')}
            onAddText={(kind) => openTextEditor(kind, false)}
          />
        )}
      </aside>

      <main className="slides pane pane--slides">
        {(pending || issue) && (
          <p className={`command-status ${issue ? 'command-status--error' : ''}`} role="status">
            {issue || 'Sending to presenter…'}
          </p>
        )}
        {error && <p className="command-status command-status--error" role="alert">{error}</p>}
        {opening ? (
          <div className="welcome" role="status"><h2>{opening.title}</h2><p>Loading slides…</p></div>
        ) : song ? (
          <>
            <div className="slides__head">
              <div className="slides__heading">
                <h1>{song.title}</h1>
                <p>{[isText ? textEntryLabel(song.kind) : song.artist, `${song.slides.length} slides`, song.background && 'Saved design'].filter(Boolean).join(' · ')}</p>
              </div>
              <span className="panel-head__btns">
                {servicePos >= 0 ? (
                  <>
                    <button
                      className="btn btn--small btn--icon"
                      disabled={!prevInService}
                      onClick={() => openItem(prevInService)}
                      title="Previous item in service"
                      aria-label="Previous item in service"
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
                      title="Next item in service (N)"
                    >
                      Next item <Icon name="right" size={14} />
                    </button>
                  </>
                ) : (
                  (!isText || song.saved_text != null) && (
                    <button className="btn btn--small" onClick={addToService} disabled={service.saving}>
                      <Icon name="plus" size={14} /> Add to service
                    </button>
                  )
                )}
                <button className="btn btn--small" onClick={openEditor} disabled={editorLoading}>
                  <Icon name="edit" size={14} /> {editorLoading ? 'Opening…' : 'Edit'}
                </button>
                <button className="btn btn--small btn--primary" onClick={openDesign}>
                  <Icon name="droplet" size={14} /> Design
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
                    className={`slide g-${sl.group} ${isLive ? 'is-live' : ''} ${isLive && mode !== 'live' ? 'is-held' : ''} ${pendingSlide === sl.index ? 'is-pending' : ''}`}
                    disabled={!connected}
                    onClick={() => goLive(song, sl.index)}
                  >
                    <span className="slide__text"><FittedText>{sl.text}</FittedText></span>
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
            <h2>Choose a song to present</h2>
            <p className="muted">Browse Library or Saved to open a song and preview its slides.</p>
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
        <nav className="workspace-switch" aria-label="Screen controls">
          {MONITOR_TABS.map(([key, label, icon]) => (
            <button key={key} aria-pressed={monitorTab === key} onClick={() => setMonitorTab(key)}>
              <Icon name={icon} size={16} /> {label}
            </button>
          ))}
        </nav>
        {monitorTab === 'live' && (
          <>
            <div className="panel-head">
              <span>Live preview</span>
              <span className={`status status--${mode}`}>{mode.toUpperCase()}</span>
            </div>
            <Stage
              text={current?.text}
              label={current?.label}
              group={current?.group}
              mode={mode}
              screenMedia={state.screenMedia}
              message={state.message}
              look={look}
              epoch={state.mediaEpoch}
            />
            <div className="mon__steps">
              <button className="btn" onClick={() => step(-1)} disabled={!connected || !!opening || !song?.slides.length}>
                <Icon name="left" /> Prev
              </button>
              <button className="btn btn--primary" onClick={() => step(1)} disabled={!connected || !!opening || !song?.slides.length}>
                Next <Icon name="right" />
              </button>
            </div>
            {mode !== 'media' && look.background === 'media' && look.media?.kind === 'video' && (
              <div className="mon__steps">
                <button className="btn" onClick={() => send({ action: 'look', look: { mediaPaused: !look.mediaPaused } })}>
                  <Icon name={look.mediaPaused ? 'play' : 'pause'} /> {look.mediaPaused ? 'Play' : 'Pause'} video
                </button>
                <button className="btn" onClick={() => send({ action: 'media_restart' })}>
                  <Icon name="restart" /> Restart video
                </button>
              </div>
            )}
            {state.song && (
              <p className="mon__count">
                {state.song.title} ·{' '}
                {state.index == null ? 'loaded, press Next to show' : `slide ${state.index + 1} of ${state.song.slides.length}`}
              </p>
            )}

            <div className="panel-head panel-head--sub"><span>Up next</span></div>
            <Stage text={next?.text} label={next?.label} group={next?.group} look={thumbLook} still className="stage--next" />
          </>
        )}

        {monitorTab === 'message' && (
          <>
            <div className="panel-head">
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
          </>
        )}

        {monitorTab === 'design' && (
          <>
            <div className="panel-head">
              <span>{lookTarget ? 'Design preview' : 'Live screen design'}</span>
              {lookTarget && songIsLive && (
                <button
                  className="btn btn--small"
                  disabled={!connected}
                  onClick={() => send({ action: 'look', look: lookPayload(designLook) })}
                >
                  Apply live
                </button>
              )}
            </div>
            <Stage text={designSlide?.text} label={designSlide?.label} group={designSlide?.group} look={designLook} still />
            {lookTarget && <PresentationLook target={lookTarget} look={designLook} onSave={saveLook} busy={savingLook || service.saving} />}
            <details className="design-section" open>
              <summary>Background</summary>
              <BackgroundPicker
                look={designLook}
                setLook={editDesign}
                media={mediaLib}
                onRestart={lookTarget ? undefined : () => send({ action: 'media_restart' })}
              />
            </details>
            <details className="design-section">
              <summary>Text style</summary>
              <TextPanel look={designLook} setLook={editDesign} media={mediaLib} />
            </details>
          </>
        )}

        {monitorTab === 'live' && <details className="design-section keyboard-shortcuts">
          <summary>Keyboard shortcuts</summary>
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
        </details>}
      </aside>

      <nav className="tabs">
        {PANES.map(([key, name, icon]) => (
          <button key={key} className={pane === key ? 'is-on' : ''} aria-pressed={pane === key} onClick={() => setPane(key)}>
            <Icon name={icon} />
            {name}
            {key === 'live' && mode !== 'clear' && <i className="dot" />}
          </button>
        ))}
      </nav>

      <Footer />

      {(modal === 'new' || modal === 'edit') && (
        <SongEditor
          song={modal === 'edit' ? editTarget : null}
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
      {modal === 'text' && (
        <TextSlideEditor
          kind={textEditor.kind}
          item={textEditor.item}
          saveLabel={textEditor.saved ? 'Save' : textEditor.item ? 'Save in service' : 'Add to service'}
          onSave={textEditor.saved ? (data) => saveToSaved(data, textEditor.item?.saved_text) : saveServiceText}
          onSaveCopy={textEditor.saved ? undefined : (data) => saveToSaved({ ...data, background: textEditor.item?.background })}
          onDelete={textEditor.saved && textEditor.item ? deleteSavedText : undefined}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
