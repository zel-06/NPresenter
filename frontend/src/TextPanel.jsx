import { useEffect, useRef, useState } from 'react'
import { useConfirm } from './dialog'
import { FONTS, FONT_GROUPS, WEIGHTS, familyCss, fontCss } from './fonts'
import { Icon } from './icons'
import UploadFeedback from './UploadFeedback'

const ALIGNS = [
  ['left', 'alignLeft', 'Align left'],
  ['center', 'alignCenter', 'Centre'],
  ['right', 'alignRight', 'Align right'],
]
const EFFECTS = [
  ['none', 'None'],
  ['shadow', 'Shadow'],
  ['outline', 'Outline'],
  ['glow', 'Glow'],
]
const POSITIONS = [
  ['top', 'Top'],
  ['center', 'Middle'],
  ['bottom', 'Bottom'],
]
const TEXT_COLORS = ['#ffffff', '#fef9c3', '#bbf7d0', '#fde047', '#fdba74', '#000000']
const TEXT_DEFAULTS = {
  font: 'sans',
  fontWeight: 600,
  italic: false,
  uppercase: false,
  textColor: '#ffffff',
  align: 'center',
  lineHeight: 1.25,
  letterSpacing: 0,
  textEffect: 'shadow',
}
// Same characters the server accepts for a font name.
const FONT_NAME_RE = /^[\p{L}\p{N}_ .:&+()-]{1,120}$/u
const SAMPLE = 'Amazing grace'

const fileTitle = (name) => name.replace(/\.[^.]+$/, '')

// Typography for a design preview or the live screen.
export default function TextPanel({ look, setLook, media }) {
  const confirm = useConfirm()
  const reset = async () => {
    const ok = await confirm({
      title: 'Reset the text style?',
      message: 'Restore the default font, weight, colour, alignment, effect and spacing.',
      confirmLabel: 'Reset',
    })
    if (ok) setLook(TEXT_DEFAULTS)
  }

  return (
    <div className="look">
      <label>
        Max size
        <input
          type="range"
          min="2.5"
          max="12"
          step="0.25"
          value={look.fontSize}
          onChange={(e) => setLook({ fontSize: Number(e.target.value) })}
        />
      </label>

      <div className="look__row look__row--top">
        <span>Font</span>
        <FontPicker look={look} setLook={setLook} media={media} />
      </div>

      <div className="look__row">
        <span>Style</span>
        <div className="textstyle">
          <select
            value={look.fontWeight}
            onChange={(e) => setLook({ fontWeight: Number(e.target.value) })}
            aria-label="Weight"
            style={{ fontWeight: look.fontWeight }}
          >
            {WEIGHTS.map(([w, name]) => (
              <option key={w} value={w} style={{ fontWeight: w }}>{name}</option>
            ))}
          </select>
          <button
            type="button"
            className={`tbtn ${look.italic ? 'is-on' : ''}`}
            title="Italic"
            aria-pressed={look.italic}
            onClick={() => setLook({ italic: !look.italic })}
          >
            <i>I</i>
          </button>
          <button
            type="button"
            className={`tbtn ${look.uppercase ? 'is-on' : ''}`}
            title="Uppercase"
            aria-pressed={look.uppercase}
            onClick={() => setLook({ uppercase: !look.uppercase })}
          >
            AA
          </button>
        </div>
      </div>

      <div className="look__row">
        <span>Align</span>
        <div className="seg seg--small">
          {ALIGNS.map(([key, icon, name]) => (
            <button
              key={key}
              type="button"
              className={(look.align || 'center') === key ? 'is-on' : ''}
              title={name}
              aria-label={name}
              onClick={() => setLook({ align: key })}
            >
              <Icon name={icon} size={14} />
            </button>
          ))}
        </div>
      </div>

      <div className="look__row">
        <span>Colour</span>
        <div className="textcolor">
          <label className="color color--compact" title="Pick any colour">
            <input type="color" value={look.textColor} onChange={(e) => setLook({ textColor: e.target.value })} />
            <code>{look.textColor}</code>
          </label>
          {TEXT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`dotswatch ${look.textColor === c ? 'is-on' : ''}`}
              style={{ background: c }}
              title={c}
              aria-label={`Text colour ${c}`}
              onClick={() => setLook({ textColor: c })}
            />
          ))}
        </div>
      </div>

      <div className="look__row">
        <span>Effect</span>
        <div className="seg seg--small">
          {EFFECTS.map(([key, name]) => (
            <button
              key={key}
              type="button"
              className={(look.textEffect || 'shadow') === key ? 'is-on' : ''}
              onClick={() => setLook({ textEffect: key })}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <label>
        Line gap
        <input
          type="range"
          min="0.8"
          max="2.2"
          step="0.05"
          value={look.lineHeight}
          onChange={(e) => setLook({ lineHeight: Number(e.target.value) })}
        />
      </label>
      <label>
        Spacing
        <input
          type="range"
          min="-0.05"
          max="0.4"
          step="0.01"
          value={look.letterSpacing}
          onChange={(e) => setLook({ letterSpacing: Number(e.target.value) })}
        />
      </label>

      <div className="look__row">
        <span>Position</span>
        <div className="seg seg--small">
          {POSITIONS.map(([key, name]) => (
            <button
              key={key}
              type="button"
              className={(look.position || 'center') === key ? 'is-on' : ''}
              onClick={() => setLook({ position: key })}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <label className="check">
        <input type="checkbox" checked={look.showLabel} onChange={(e) => setLook({ showLabel: e.target.checked })} />
        Show section label
      </label>
      <label className="check">
        <input type="checkbox" checked={!!look.animate} onChange={(e) => setLook({ animate: e.target.checked })} />
        Slowly move gradient
      </label>
      <button type="button" className="btn btn--small btn--ghost look__reset" onClick={reset}>
        <Icon name="restart" size={13} /> Reset text style
      </button>
    </div>
  )
}

function FontPicker({ look, setLook, media }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [installed, setInstalled] = useState(null) // family names, once the operator asks for them
  const [loading, setLoading] = useState(false)
  const box = useRef(null)
  const confirm = useConfirm()
  const askDelete = async (f) => {
    const ok = await confirm({
      title: `Delete the font “${f.name}”?`,
      message: 'If it is in use, the lyrics switch back to the default font.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok) media.remove(f.item)
  }
  const uploaded = media.items.filter((m) => m.kind === 'font')

  useEffect(() => {
    if (!open) return
    const onDown = (e) => !box.current?.contains(e.target) && setOpen(false)
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const current = look.font
  const currentUpload = uploaded.find((m) => `media:${m.id}` === current)
  const label = FONTS[current]?.name ?? (currentUpload ? fileTitle(currentUpload.name) : current?.startsWith('media:') ? 'Uploaded font' : current)

  const choose = (font) => {
    setLook({ font })
    setOpen(false)
  }

  // Chrome and Edge can list every font installed on this computer (the browser asks first).
  const loadInstalled = async () => {
    setLoading(true)
    try {
      const fonts = await window.queryLocalFonts()
      const families = [...new Set(fonts.map((f) => f.family))].filter((f) => FONT_NAME_RE.test(f))
      setInstalled(families.sort((a, b) => a.localeCompare(b)))
    } catch {
      setInstalled([])
    } finally {
      setLoading(false)
    }
  }

  const q = query.trim().toLowerCase()
  const groups = [
    uploaded.length > 0 && {
      group: 'Uploaded',
      fonts: uploaded.map((m) => ({ key: `media:${m.id}`, name: fileTitle(m.name), css: familyCss(`media:${m.id}`, m.url), item: m })),
    },
    ...FONT_GROUPS,
    installed?.length > 0 && {
      group: 'On this computer',
      fonts: installed.map((f) => ({ key: f, name: f, css: familyCss(f) })),
    },
  ]
    .filter(Boolean)
    .map((g) => ({ ...g, fonts: g.fonts.filter((f) => !q || f.name.toLowerCase().includes(q)) }))
    .filter((g) => g.fonts.length)

  return (
    <div className="fontpick" ref={box}>
      <button
        type="button"
        className="fontpick__btn"
        style={{ fontFamily: fontCss(look) }}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span>{label}</span>
        <Icon name={open ? 'up' : 'down'} size={14} />
      </button>

      {open && (
        <div className="fontpick__panel">
          <input type="search" autoFocus placeholder="Search fonts" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="fontpick__list">
            {groups.map((g) => (
              <div key={g.group}>
                <div className="fontpick__group">{g.group}</div>
                {g.fonts.map((f) => (
                  <div key={f.key} className={`fontpick__item ${f.key === current ? 'is-on' : ''}`}>
                    <button type="button" style={{ fontFamily: f.css }} onClick={() => choose(f.key)}>
                      <span>{f.name}</span>
                      <small>{SAMPLE}</small>
                    </button>
                    {f.item && (
                      <button
                        type="button"
                        className="icon-btn icon-btn--danger"
                        title="Delete this font"
                        aria-label={`Delete ${f.name}`}
                        onClick={() => askDelete(f)}
                      >
                        <Icon name="x" size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
            {!groups.length && <p className="empty">No fonts match “{query}”.</p>}
          </div>
          <div className="fontpick__foot">
            {'queryLocalFonts' in window && installed == null && (
              <button type="button" className="btn btn--small" disabled={loading} onClick={loadInstalled}>
                <Icon name="monitor" size={14} /> {loading ? 'Loading…' : 'All fonts on this PC'}
              </button>
            )}
            <label className="btn btn--small">
              <Icon name="upload" size={14} /> Upload font
              <input
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                aria-describedby="font-upload-limit"
                multiple
                hidden
                onChange={(e) => {
                  const files = [...e.target.files]
                  e.target.value = ''
                  if (files.length) media.upload(files, 'font')
                }}
              />
            </label>
          </div>
          <UploadFeedback limits={media.uploadLimits} errors={media.uploadErrors.font} source="font" />
          {media.uploads.length > 0 && (
            <p className="fontpick__note">Uploading {media.uploads.map((u) => u.name).join(', ')}…</p>
          )}
          {installed?.length > 0 && (
            <p className="fontpick__note">
              Fonts from this PC only show on screens run from this computer. Upload the font file to use it on
              phones and other computers too.
            </p>
          )}
          {installed?.length === 0 && <p className="fontpick__note">The browser did not share the font list.</p>}
        </div>
      )}
    </div>
  )
}
