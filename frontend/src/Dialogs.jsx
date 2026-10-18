import { useCallback, useEffect, useMemo, useState } from 'react'
import { DialogContext } from './dialog'

export default function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null)
  const [toast, setToast] = useState(null)

  const ask = useCallback((options) => new Promise((resolve) => setDialog({ ...options, resolve })), [])
  const notify = useCallback((text, kind = 'ok') => setToast({ text, kind, id: Date.now() }), [])
  const value = useMemo(() => ({ ask, notify }), [ask, notify])

  useEffect(() => {
    if (!toast) return
    // Errors stay up longer: they often say what to do next.
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 8000 : 2800)
    return () => clearTimeout(t)
  }, [toast])

  const done = (result) => {
    dialog.resolve(result)
    setDialog(null)
  }

  return (
    <DialogContext.Provider value={value}>
      {children}
      {dialog && <Dialog key={dialog.title} {...dialog} onDone={done} />}
      {toast && (
        <div key={toast.id} className={`toast toast--${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </DialogContext.Provider>
  )
}

function Dialog({ title, message, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false, input, placeholder, onDone }) {
  const isPrompt = input !== undefined
  const [value, setValue] = useState(input ?? '')
  const cancel = () => onDone(isPrompt ? null : false)

  const submit = (e) => {
    e.preventDefault()
    if (!isPrompt) onDone(true)
    else if (value.trim()) onDone(value.trim())
  }

  return (
    <div className="modal modal--dialog" onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
      <form
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            cancel()
          }
        }}
      >
        <h2 id="dialog-title" className="dialog__title">{title}</h2>
        {message && <p className="dialog__msg">{message}</p>}
        {isPrompt && (
          <input autoFocus value={value} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} />
        )}
        <div className="dialog__btns">
          <button type="button" className="btn" onClick={cancel}>
            {cancelLabel}
          </button>
          <button
            type="submit"
            autoFocus={!isPrompt}
            className={`btn ${danger ? 'btn--danger-solid' : 'btn--primary'}`}
            disabled={isPrompt && !value.trim()}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
