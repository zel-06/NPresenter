import { useEffect, useState } from 'react'
import { api } from './api'
import { useConfirm } from './dialog'
import { Icon } from './icons'

export default function TextSlideEditor({ kind, item, saveLabel, onSave, onSaveCopy, onDelete, onClose }) {
  const scripture = kind === 'scripture'
  const name = scripture ? 'scripture' : 'speaker key points'
  const [title, setTitle] = useState(item?.title ?? '')
  const [text, setText] = useState(item?.text ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const confirm = useConfirm()
  const dirty = title !== (item?.title ?? '') || text !== (item?.text ?? '')
  const currentPreview = preview?.title === title && preview.text === text ? preview : null

  useEffect(() => {
    if (!text.trim()) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { slides } = await api.previewText(kind, title, text, controller.signal)
        if (!controller.signal.aborted) setPreview({ title, text, slides })
      } catch {
        if (!controller.signal.aborted) setPreview({ title, text, error: 'Preview unavailable.' })
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [kind, title, text])

  const close = async () => {
    if (!saving && (
      !dirty ||
      (await confirm({ title: 'Discard your changes?', message: 'What you typed will be lost.', confirmLabel: 'Discard', danger: true }))
    )) {
      onClose()
    }
  }

  const save = async (action) => {
    if (saving) return
    if (!title.trim()) return setError(scripture ? 'Type a scripture reference.' : 'Give the key points a title.')
    if (!text.trim()) return setError(scripture ? 'Type or paste the verses.' : 'Enter at least one key point.')
    setSaving(true)
    setError('')
    try {
      if (!(await action({ kind, title: title.trim(), text: text.trim() }))) setSaving(false)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const submit = (e) => {
    e.preventDefault()
    save(onSave)
  }

  const remove = async () => {
    if (!(await confirm({ title: `Delete “${item.title}”?`, confirmLabel: 'Delete', danger: true }))) return
    setSaving(true)
    try {
      await onDelete()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form
        className="editor editor--scripture"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') submit(e)
        }}
      >
        <div className="editor__head">
          <span className="sheet__title">
            <Icon name={scripture ? 'book' : 'list'} /> {item ? 'Edit' : 'New'} {name}
          </span>
          <button type="button" className="btn btn--ghost btn--icon" onClick={close} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <label>
          {scripture ? 'Reference' : 'Title'}
          <input autoFocus maxLength={200} placeholder={scripture ? 'John 3:16-17 (NIV)' : 'Sunday message'} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="verse-editor">
          <label className="editor__lyrics">
            <span>{scripture ? 'Verses' : 'Key points'}</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={20000}
              placeholder={scripture ? '16 For God so loved the world…\n17 For God did not send his Son into the world…' : 'Listen with patience\nPut what you hear into practice'}
            />
          </label>
          <section className="verse-preview" aria-label="Slide preview">
            <strong>{currentPreview?.slides ? `${currentPreview.slides.length} slides` : 'Slide preview'}</strong>
            {text.trim() && currentPreview?.slides ? (
              <ol>{currentPreview.slides.map((slide) => <li key={slide.index}>{slide.text}</li>)}</ol>
            ) : (
              <p>{text.trim() ? currentPreview?.error || 'Preparing slides…' : 'Enter text to preview the slides.'}</p>
            )}
          </section>
        </div>
        <p className="editor__hint">
          {scripture ? 'Blank lines and numbered verses start new slides.' : 'Write one key point per line.'} Long text splits automatically.
        </p>
        {error && <p className="editor__error">{error}</p>}
        <div className="editor__foot text-editor__foot">
          {onDelete && <button type="button" className="btn btn--danger" onClick={remove} disabled={saving}>Delete</button>}
          <span className="spacer" />
          {onSaveCopy && (
            <button type="button" className="btn" onClick={() => save(onSaveCopy)} disabled={saving}>Save to Saved</button>
          )}
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Saving…' : saveLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
