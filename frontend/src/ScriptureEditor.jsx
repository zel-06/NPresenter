import { useState } from 'react'
import { useConfirm } from './dialog'
import { Icon } from './icons'

// Add or edit a scripture passage. It belongs to one service only, not to the song library.
export default function ScriptureEditor({ item, serviceName, onSave, onClose }) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [text, setText] = useState(item?.text ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const confirm = useConfirm()
  const dirty = title !== (item?.title ?? '') || text !== (item?.text ?? '')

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
    if (!title.trim()) return setError('Type the reference, for example John 3:16-17.')
    if (!text.trim()) return setError('Type or paste the verses.')
    setSaving(true)
    const ok = await onSave({ title: title.trim(), text: text.trim() })
    if (!ok) setSaving(false)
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
        <label className="editor__lyrics">
          <span>Verses</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'For God so loved the world that he gave his one and only Son...\n\nFor God did not send his Son into the world to condemn the world...'}
          />
        </label>
        <p className="editor__hint">
          A blank line starts a new slide. Long paragraphs are split automatically. The reference shows on every slide.
        </p>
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
