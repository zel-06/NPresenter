import { useEffect, useState } from 'react'
import { api } from './api'
import { Icon } from './icons'
import { textEntryIcon, textEntryLabel } from './service'

export default function SavedTextList({ kind, query, version, openedId, openingId, onNew, onOpen }) {
  const [result, setResult] = useState(null)
  const search = query.trim()
  const current = result?.kind === kind && result.search === search ? result : null

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const entries = await api.listSavedText(kind, search, controller.signal)
        if (!controller.signal.aborted) setResult({ kind, search, entries })
      } catch (err) {
        if (!controller.signal.aborted) setResult({ kind, search, error: err.message })
      }
    }, search ? 150 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [kind, search, version])

  return (
    <>
      <div className="lib__btns lib__btns--single">
        <button className="btn btn--small btn--primary" onClick={onNew}>
          <Icon name="plus" size={14} /> New {textEntryLabel(kind).toLowerCase()}
        </button>
      </div>
      {current?.error && <p className="lib__error" role="alert">{current.error}</p>}
      <ul className="lib__list">
        {current?.entries?.map((entry) => {
          const id = `saved-text-${entry.id}`
          return (
            <li key={entry.id}>
              <button
                className={`lib__item ${(openingId ?? openedId) === id ? 'is-selected' : ''}`}
                aria-busy={openingId === id}
                onClick={() => onOpen(entry.id, entry.title, true)}
              >
                <span className="lib__art lib__art--plain"><Icon name={textEntryIcon(entry.kind)} /></span>
                <span className="lib__entry"><span className="lib__title">{entry.title}</span></span>
              </button>
            </li>
          )
        })}
        {!current && <li className="empty">Loading…</li>}
        {current?.entries?.length === 0 && (
          <li className="empty">{search ? 'No matching entries.' : `No saved ${textEntryLabel(kind).toLowerCase()} yet.`}</li>
        )}
      </ul>
    </>
  )
}
