import { useConfirm } from './dialog'
import { Icon } from './icons'

// What a song can save as its own look: the background (colour, picture or video) and the text
// style. Same as SONG_LOOK_KEYS on the server.
const KEYS = [
  'background', 'custom', 'media', 'mediaFit', 'mediaLoop', 'mediaSound', 'dim', 'animate',
  'fontSize', 'uppercase', 'showLabel', 'position', 'font', 'fontWeight', 'italic', 'textColor',
  'align', 'lineHeight', 'letterSpacing', 'textEffect',
]

export const songLookPayload = (look) => Object.fromEntries(KEYS.map((key) => [key, look[key]]))

// Compare what is visible, ignoring details that don't change the picture. A look saved before
// text styles were included has no text keys, so it shows as different until it is updated.
const MEDIA_ONLY = new Set(['mediaFit', 'mediaLoop', 'mediaSound'])
const fingerprint = (l) =>
  JSON.stringify(
    KEYS.map((k) => {
      if (k === 'custom') return l.background === 'custom' ? [l.custom?.type, l.custom?.from, l.custom?.to, l.custom?.angle] : null
      if (k === 'media') return l.background === 'media' ? (l.media?.id ?? null) : null
      if (MEDIA_ONLY.has(k)) return l.background === 'media' ? (l[k] ?? null) : null
      if (k === 'dim') return Number(l.dim) || 0
      return l[k] ?? null
    }),
  )

// "Save to song": the song brings this look with it every time it goes live, until changed.
export default function SongLook({ target, look, onSave, busy }) {
  const confirm = useConfirm()

  if (!target) {
    return <p className="songbg songbg--empty">Open or show a song to save its look with it.</p>
  }

  const saved = target.background
  const matches = saved && fingerprint(saved) === fingerprint(look)

  const save = async () => {
    const ok = await confirm({
      title: saved ? `Update the look for “${target.title}”?` : `Save this look for “${target.title}”?`,
      message:
        'The background (colour, picture or video) and the text style come back every time this song goes live, until you save a different look.',
      confirmLabel: saved ? 'Update design' : 'Save to Saved',
    })
    if (ok) onSave(target, songLookPayload(look))
  }

  const forget = async () => {
    const ok = await confirm({
      title: `Forget the saved look for “${target.title}”?`,
      message: 'The song will return to Library and use the current screen design when it goes live.',
      confirmLabel: 'Move to Library',
      danger: true,
    })
    if (ok) onSave(target, null)
  }

  return (
    <div className={`songbg ${saved ? 'has-saved' : ''} ${matches ? 'is-match' : ''}`}>
      <span className="songbg__text">
        <Icon name={matches ? 'check' : 'save'} size={14} />
        <span>
          {matches ? 'Design saved for ' : saved ? 'Unsaved design for ' : 'Preparing '}
          <b>{target.title}</b>
        </span>
      </span>
      <span className="songbg__btns">
        {!matches && (
          <button type="button" className="btn btn--small btn--primary" onClick={save} disabled={busy}>
            <Icon name="save" size={13} /> {saved ? 'Update design' : 'Save to Saved'}
          </button>
        )}
        {saved && (
          <button type="button" className="btn btn--small btn--ghost" onClick={forget} disabled={busy}>
            Move to Library
          </button>
        )}
      </span>
    </div>
  )
}
