import { useRef, useState } from 'react'
import { api } from './api'
import { useConfirm } from './dialog'
import { Icon } from './icons'

const HELP = `[Verse 1]
First line of the slide
Second line of the slide

Next slide (blank line splits slides)

[Chorus]
...`

const SECTIONS = ['Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Tag', 'Ending']

export default function SongEditor({ song, onSave, onDelete, onClose }) {
  const [title, setTitle] = useState(song?.title ?? '')
  const [artist, setArtist] = useState(song?.artist ?? '')
  const [lyrics, setLyrics] = useState(song?.lyrics ?? '')
  const [linesPerSlide, setLinesPerSlide] = useState(2)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const textRef = useRef(null)
  const confirm = useConfirm()
  const dirty = title !== (song?.title ?? '') || artist !== (song?.artist ?? '') || lyrics !== (song?.lyrics ?? '')

  // Closing with unsaved changes asks first.
  const close = async () => {
    if (
      !dirty ||
      (await confirm({ title: 'Discard your changes?', message: 'The changes to this song are not saved.', confirmLabel: 'Discard', danger: true }))
    ) {
      onClose()
    }
  }

  const askDelete = async () => {
    const ok = await confirm({
      title: `Delete “${song.title}”?`,
      message: 'The song is removed from the library and from every service plan. This cannot be undone.',
      confirmLabel: 'Delete song',
      danger: true,
    })
    if (ok) onDelete()
  }

  const submit = async (e) => {
    e.preventDefault()
    if (saving) return
    if (!title.trim()) return setError('Title is required.')
    setSaving(true)
    try {
      await onSave({ title: title.trim(), artist: artist.trim(), lyrics })
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') close()
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') submit(e)
  }

  // Put a section line at the cursor, on its own paragraph. Verses number themselves.
  const insertSection = (name) => {
    const ta = textRef.current
    const label = name === 'Verse' ? `Verse ${(lyrics.match(/^\[Verse\b/gim) || []).length + 1}` : name
    const start = ta?.selectionStart ?? lyrics.length
    const before = lyrics.slice(0, start)
    const gap = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    const insert = `${gap}[${label}]\n`
    setLyrics(before + insert + lyrics.slice(start))
    requestAnimationFrame(() => {
      const pos = before.length + insert.length
      ta?.focus()
      ta?.setSelectionRange(pos, pos)
    })
  }

  const tidy = () =>
    setLyrics(
      lyrics
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    )

  const split = async () => {
    try {
      const formatted = (await api.formatLyrics(lyrics, linesPerSlide)).lyrics
      setLyrics((current) => current === lyrics ? formatted : current)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }

  const slideCount = lyrics
    .split(/\n\s*\n/)
    .map((b) => b.split('\n').filter((l) => l.trim()))
    .filter((lines) => lines.length && !(lines.length === 1 && /^\[.+\]$/.test(lines[0].trim()))).length

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="editor" onSubmit={submit} onKeyDown={onKeyDown}>
        <div className="editor__head">
          <span className="sheet__title">
            <Icon name={song ? 'edit' : 'plus'} /> {song ? 'Edit song' : 'New song'}
          </span>
          <button type="button" className="btn btn--ghost btn--icon" onClick={close} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <div className="editor__row">
          <label>
            Title
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Artist / author
            <input value={artist} onChange={(e) => setArtist(e.target.value)} />
          </label>
        </div>

        <div className="editor__tools">
          <span className="editor__tools-label">Insert</span>
          {SECTIONS.map((name) => (
            <button key={name} type="button" className="chip" onClick={() => insertSection(name)}>
              {name}
            </button>
          ))}
          <span className="spacer" />
          <span className="editor__split">
            <select
              value={linesPerSlide}
              onChange={(e) => setLinesPerSlide(Number(e.target.value))}
              aria-label="Lines per slide"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>{n} line{n > 1 ? 's' : ''}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--small"
              onClick={split}
              disabled={!lyrics.trim()}
              title="Cut long stanzas into slides of this many lines"
            >
              Split
            </button>
          </span>
          <button type="button" className="btn btn--small" onClick={tidy} title="Remove extra spaces and blank lines">
            <Icon name="sparkle" size={14} /> Tidy
          </button>
        </div>

        <label className="editor__lyrics">
          <span>
            Lyrics <em>{slideCount} slide{slideCount === 1 ? '' : 's'}</em>
          </span>
          <textarea
            ref={textRef}
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            placeholder={HELP}
            spellCheck={false}
          />
        </label>
        <p className="editor__hint">
          Blank lines start new slides. <code>[Chorus]</code> or <code>Verse 2</code> labels the slides below it.
          {song && !song.background && ' Saving this edit also saves the screen design.'}{' '}
          Press <kbd>Ctrl</kbd> <kbd>S</kbd> to save.
        </p>
        {error && <p className="editor__error">{error}</p>}
        <div className="editor__foot">
          {song && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={askDelete}
            >
              <Icon name="trash" size={14} /> Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Saving' : song && !song.background ? 'Save to Saved' : 'Save song'}
          </button>
        </div>
      </form>
    </div>
  )
}
