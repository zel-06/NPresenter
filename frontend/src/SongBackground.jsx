import { useConfirm } from './dialog'
import { Icon } from './icons'

// The parts of the look a song can save (same as BACKGROUND_KEYS on the server).
const KEYS = ['background', 'custom', 'media', 'mediaFit', 'mediaLoop', 'mediaSound', 'dim', 'animate']

const pick = (look) => Object.fromEntries(KEYS.map((k) => [k, look[k]]))

// Compare what is visible, ignoring details that don't change the picture.
const fingerprint = (b) =>
  JSON.stringify([
    b.background,
    b.background === 'custom' ? [b.custom?.type, b.custom?.from, b.custom?.to, b.custom?.angle] : null,
    b.background === 'media' ? [b.media?.id, b.mediaFit, b.mediaLoop, b.mediaSound] : null,
    Number(b.dim) || 0,
    !!b.animate,
  ])

// "Save to song": the song brings this background with it every time it goes live, until changed.
export default function SongBackground({ target, look, onSave }) {
  const confirm = useConfirm()

  if (!target) {
    return <p className="songbg songbg--empty">Open or show a song to give it its own background.</p>
  }

  const saved = target.background
  const matches = saved && fingerprint(saved) === fingerprint(look)

  const save = async () => {
    const ok = await confirm({
      title: saved ? `Update the background for “${target.title}”?` : `Save this background for “${target.title}”?`,
      message: 'Every time this song goes live, this background comes back, until you save a different one.',
      confirmLabel: saved ? 'Update' : 'Save to song',
    })
    if (ok) onSave(target, pick(look))
  }

  const forget = async () => {
    const ok = await confirm({
      title: `Forget the saved background for “${target.title}”?`,
      message: 'The song will use whatever background is showing when it goes live.',
      confirmLabel: 'Forget',
      danger: true,
    })
    if (ok) onSave(target, null)
  }

  return (
    <div className={`songbg ${saved ? 'has-saved' : ''} ${matches ? 'is-match' : ''}`}>
      <span className="songbg__text">
        <Icon name={matches ? 'check' : 'save'} size={14} />
        <span>
          {matches ? 'Saved for ' : saved ? 'Different from the saved one for ' : 'No saved background for '}
          <b>{target.title}</b>
        </span>
      </span>
      <span className="songbg__btns">
        {!matches && (
          <button type="button" className="btn btn--small btn--primary" onClick={save}>
            <Icon name="save" size={13} /> {saved ? 'Update' : 'Save to song'}
          </button>
        )}
        {saved && (
          <button type="button" className="btn btn--small btn--ghost" onClick={forget}>
            Forget
          </button>
        )}
      </span>
    </div>
  )
}
