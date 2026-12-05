import { useConfirm, usePrompt } from './dialog'
import { Icon } from './icons'
import { defaultServiceName, isTextEntry, itemMatches, textEntryIcon, textEntryLabel } from './service'

// openSong: the song or scripture open in the slide grid; liveSong: what is on screen.
export default function ServicePanel({ service, openSong, liveSong, onOpenItem, onAddSongs, onAddText }) {
  const { setlists, active, saving } = service
  const confirm = useConfirm()
  const prompt = usePrompt()

  const newService = async () => {
    const name = await prompt({ title: 'New service', message: 'Give the service a name.', input: defaultServiceName(), confirmLabel: 'Create' })
    if (name) service.create(name)
  }

  const deleteService = async () => {
    const ok = await confirm({
      title: `Delete “${active.name}”?`,
      message: 'This removes the plan and its service entries.',
      confirmLabel: 'Delete service',
      danger: true,
    })
    if (ok) service.remove()
  }

  const removeItem = async (item, index) => {
    if (await confirm({ title: `Remove “${item.title}” from the service?`, confirmLabel: 'Remove', danger: true })) {
      service.removeAt(index)
    }
  }

  return (
    <div className="svc">
      <div className="svc__pick">
        <select
          value={active?.id ?? ''}
          onChange={(e) => service.select(Number(e.target.value))}
          disabled={!setlists.length}
          aria-label="Service"
        >
          {!setlists.length && <option value="">No services yet</option>}
          {setlists.length > 0 && !active && <option value="">Choose a service</option>}
          {setlists.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <button className="btn btn--small btn--icon" title="New service" aria-label="New service" onClick={newService}>
          <Icon name="plus" />
        </button>
        {active && (
          <button
            className="btn btn--small btn--icon btn--danger"
            title="Delete service"
            aria-label="Delete service"
            onClick={deleteService}
          >
            <Icon name="trash" />
          </button>
        )}
      </div>

      <ol className="svc__list">
        {active?.items.map((it, i) => (
          <li key={it.id} className={`svc__item ${itemMatches(it, openSong) ? 'is-selected' : ''}`}>
            <button className="svc__open" onClick={() => onOpenItem(it)}>
              <span className={`svc__num ${isTextEntry(it) ? 'svc__num--scripture' : ''}`}>
                {isTextEntry(it) ? <Icon name={textEntryIcon(it.kind)} size={12} /> : i + 1}
              </span>
              <span className="svc__text">
                <span className="lib__title">
                  {itemMatches(it, liveSong) && <i className="dot" />}
                  {it.title}
                </span>
                <span className="lib__artist">{isTextEntry(it) ? textEntryLabel(it.kind) : it.artist}</span>
              </span>
            </button>
            <span className="svc__tools">
              <button className="icon-btn" title="Move up" aria-label="Move up" disabled={saving || i === 0} onClick={() => service.move(i, -1)}>
                <Icon name="up" size={14} />
              </button>
              <button
                className="icon-btn"
                title="Move down"
                aria-label="Move down"
                disabled={saving || i === active.items.length - 1}
                onClick={() => service.move(i, 1)}
              >
                <Icon name="down" size={14} />
              </button>
              <button className="icon-btn icon-btn--danger" title="Remove from service" aria-label="Remove" disabled={saving} onClick={() => removeItem(it, i)}>
                <Icon name="x" size={14} />
              </button>
            </span>
          </li>
        ))}
        {active && !active.items.length && (
          <li className="empty">Add a song, scripture, or the speaker’s key points.</li>
        )}
        {!active && <li className="empty">Plan the songs for a service in order. Press + to start one.</li>}
      </ol>

      {active && (
        <div className="svc__foot">
          <button className="btn btn--small" onClick={onAddSongs} disabled={saving}>
            <Icon name="plus" size={14} /> Add song
          </button>
          <button className="btn btn--small" onClick={() => onAddText('scripture')} disabled={saving}>
            <Icon name="book" size={14} /> Scripture
          </button>
          <button className="btn btn--small" onClick={() => onAddText('points')} disabled={saving}>
            <Icon name="list" size={14} /> Key points
          </button>
          {saving && <span className="muted" role="status">Saving…</span>}
        </div>
      )}
    </div>
  )
}
