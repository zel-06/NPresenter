import { useEffect, useState } from 'react'
import { api } from './api'
import { useConfirm } from './dialog'
import { Icon } from './icons'

// Add or edit a scripture passage. It belongs to one service only, not to the song library.
export default function ScriptureEditor({ item, serviceName, onSave, onClose }) {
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
        const { slides } = await api.previewScripture(title, text, controller.signal)
        setPreview({ title, text, slides })
      } catch {
        if (!controller.signal.aborted) setPreview({ title, text, error: 'Preview unavailable.' })
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [title, text])

  const close = async () => {
    if (
      !dirty ||
      (await confirm({ title: 'Discard this scripture?', message: 'What you typed will be lost.', confirmLabel: 'Discard', danger: true }))
    ) {
      onClose()
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    if (saving) return
    if (!title.trim()) return setError('Type the reference, for example John 3:16-17.')
    if (!text.trim()) return setError('Type or paste the verses.')
    setSaving(true)
    setError('')
    try {
      if (!(await onSave({ title: title.trim(), text: text.trim() }))) setSaving(false)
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
            <Icon name="book" /> {item ? 'Edit scripture' : 'Add scripture'}
          </span>
          <button type="button" className="btn btn--ghost btn--icon" onClick={close} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        {serviceName && (
          <p className="editor__hint">
            Only in <strong>{serviceName}</strong>. It is not added to the song library.
          </p>
        )}
        <label>
          Reference
          <input autoFocus placeholder="John 3:16-17 (NIV)" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="verse-editor">
          <label className="editor__lyrics">
            <span>Verses</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={20000}
              placeholder={'16 For God so loved the world...\n17 For God did not send his Son into the world...'}
            />
          </label>
          <section className="verse-preview" aria-label="Slide preview">
            <strong>{currentPreview?.slides ? `${currentPreview.slides.length} slides` : 'Slide preview'}</strong>
            {text.trim() && currentPreview?.slides ? (
              <ol>{currentPreview.slides.map((slide) => <li key={slide.index}>{slide.text}</li>)}</ol>
            ) : (
              <p>{text.trim() ? currentPreview?.error || 'Splitting verses…' : 'Paste verses to preview the slides.'}</p>
            )}
          </section>
        </div>
        <p className="editor__hint">Blank lines and numbered verses start new slides. Long verses split automatically.</p>
        {error && <p className="editor__error">{error}</p>}
        <div className="editor__foot">
          <span className="spacer" />
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Saving' : item ? 'Save scripture' : 'Add to service'}
          </button>
        </div>
      </form>
    </div>
  )
}
