import { useState } from 'react'
import { BACKGROUNDS, CUSTOM_DEFAULT, CUSTOM_PRESETS, customCss } from './backgrounds'
import { useConfirm } from './dialog'
import { Icon } from './icons'
import { sizeText } from './media'
import UploadFeedback from './UploadFeedback'

const TYPES = [
  ['solid', 'Solid'],
  ['linear', 'Gradient'],
  ['radial', 'Glow'],
]

// Preset backgrounds, the operator's own colour or gradient, and uploaded pictures and videos.
export default function BackgroundPicker({ look, setLook, media, onRestart }) {
  const custom = { ...CUSTOM_DEFAULT, ...look.custom }
  const isCustom = look.background === 'custom'
  const dim = Number(look.dim) || 0
  // Send only the custom settings that changed.
  const setCustom = (patch) => setLook({ background: 'custom', custom: patch })

  return (
    <>
      <div className="swatches">
        {Object.entries(BACKGROUNDS).map(([key, bg]) => (
          <button
            key={key}
            className={`swatch ${look.background === key ? 'is-on' : ''}`}
            style={{ background: bg.css }}
            title={bg.name}
            aria-label={bg.name}
            aria-pressed={look.background === key}
            onClick={() => setLook({ background: key })}
          />
        ))}
        <button
          className={`swatch swatch--custom ${isCustom ? 'is-on' : ''}`}
          style={{ background: customCss(custom) }}
          title="My colour"
          aria-label="My colour"
          aria-pressed={isCustom}
          onClick={() => setLook({ background: 'custom' })}
        >
          <Icon name="droplet" size={14} />
        </button>
      </div>

      <div className={`custom-bg ${isCustom ? 'is-on' : ''}`}>
        <div className="custom-bg__head">
          <span>My colour</span>
          <div className="seg seg--small">
            {TYPES.map(([type, name]) => (
              <button
                key={type}
                type="button"
                className={isCustom && custom.type === type ? 'is-on' : ''}
                onClick={() => setCustom({ type })}
              >
                {name}
              </button>
            ))}
          </div>
        </div>

        <div className="custom-bg__colors">
          <label className="color">
            <input type="color" value={custom.from} onChange={(e) => setCustom({ from: e.target.value })} />
            <span>
              {custom.type === 'solid' ? 'Colour' : custom.type === 'radial' ? 'Centre' : 'Start'}
              <code>{custom.from}</code>
            </span>
          </label>
          {custom.type !== 'solid' && (
            <>
              <button
                type="button"
                className="icon-btn"
                title="Swap colours"
                aria-label="Swap colours"
                onClick={() => setCustom({ from: custom.to, to: custom.from })}
              >
                <Icon name="swap" size={14} />
              </button>
              <label className="color">
                <input type="color" value={custom.to} onChange={(e) => setCustom({ to: e.target.value })} />
                <span>
                  {custom.type === 'radial' ? 'Edge' : 'End'}
                  <code>{custom.to}</code>
                </span>
              </label>
            </>
          )}
        </div>

        {custom.type === 'linear' && (
          <label className="custom-bg__range">
            Angle
            <input
              type="range"
              min="0"
              max="355"
              step="5"
              value={custom.angle}
              onChange={(e) => setCustom({ angle: Number(e.target.value) })}
            />
            <span>{custom.angle}°</span>
          </label>
        )}

        <div className="chips">
          {CUSTOM_PRESETS.map((p) => (
            <button key={p.name} type="button" className="chip chip--swatch" onClick={() => setCustom(p.custom)}>
              <i style={{ background: customCss({ ...custom, ...p.custom }) }} />
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <MediaBackgrounds look={look} setLook={setLook} media={media} onRestart={onRestart} />

      <label className="custom-bg__range custom-bg__range--dim" title="Darkens any background so white lyrics stay readable">
        Darken
        <input
          type="range"
          min="0"
          max="0.8"
          step="0.05"
          value={dim}
          onChange={(e) => setLook({ dim: Number(e.target.value) })}
        />
        <span>{Math.round(dim * 100)}%</span>
      </label>
    </>
  )
}

function MediaBackgrounds({ look, setLook, media, onRestart }) {
  const [dragging, setDragging] = useState(false)
  const confirm = useConfirm()
  const askDelete = async (m) => {
    const ok = await confirm({
      title: `Delete “${m.name}”?`,
      message: 'The file is removed from this computer. If it is on screen, the background turns black.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok) media.remove(m)
  }
  const items = media.items.filter((m) => m.kind !== 'font')
  const current = look.background === 'media' ? look.media : null

  const upload = (files) => files.length && media.upload(files, 'background')
  const onDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    upload([...e.dataTransfer.files])
  }

  return (
    <div
      className={`custom-bg media-bg ${current ? 'is-on' : ''} ${dragging ? 'is-drag' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <div className="custom-bg__head">
        <span>Pictures & videos</span>
        <label className="btn btn--small">
          <Icon name="upload" size={14} /> Upload
          <input
            type="file"
            accept="image/*,video/*"
            aria-describedby="background-upload-limit"
            multiple
            hidden
            onChange={(e) => {
              const files = [...e.target.files]
              e.target.value = ''
              upload(files)
            }}
          />
        </label>
      </div>
      <UploadFeedback limits={media.uploadLimits} errors={media.uploadErrors.background} source="background" />

      {(items.length > 0 || media.uploads.length > 0) && (
        <div className="media-grid">
          {media.uploads.map((u) => (
            <div key={u.id} className="media-tile is-uploading" title={u.name}>
              <span className="media-tile__name">{u.name}</span>
              <span className="media-tile__bar">
                <i style={{ width: `${Math.round(u.progress * 100)}%` }} />
              </span>
              <span className="media-tile__pct">{Math.round(u.progress * 100)}%</span>
            </div>
          ))}
          {items.map((m) => (
            <div key={m.id} className={`media-tile ${current?.id === m.id ? 'is-on' : ''}`}>
              <button
                type="button"
                className="media-tile__pick"
                title={`${m.name} · ${sizeText(m.size)}`}
                aria-label={m.name}
                onClick={() => setLook({ background: 'media', media: { id: m.id } })}
              >
                {m.kind === 'image' ? (
                  <img src={m.url} alt="" loading="lazy" draggable="false" />
                ) : (
                  <video src={`${m.url}#t=0.5`} muted preload="metadata" playsInline />
                )}
                {m.kind === 'video' && (
                  <span className="media-tile__badge">
                    <Icon name="play" size={10} />
                  </span>
                )}
              </button>
              <button
                type="button"
                className="media-tile__del"
                title="Delete"
                aria-label={`Delete ${m.name}`}
                onClick={() => askDelete(m)}
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      {!items.length && !media.uploads.length && (
        <p className="media-bg__empty">
          <Icon name="image" size={18} />
          Drop pictures or videos here, or press Upload.
        </p>
      )}

      {current && (
        <div className="media-ctl">
          <div className="seg seg--small">
            <button type="button" className={look.mediaFit !== 'contain' ? 'is-on' : ''} onClick={() => setLook({ mediaFit: 'cover' })}>
              Fill
            </button>
            <button type="button" className={look.mediaFit === 'contain' ? 'is-on' : ''} onClick={() => setLook({ mediaFit: 'contain' })}>
              Fit
            </button>
          </div>
          {current.kind === 'video' && (
            <>
              <span className="spacer" />
              {onRestart && (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    title={look.mediaPaused ? 'Play video' : 'Pause video'}
                    aria-label={look.mediaPaused ? 'Play video' : 'Pause video'}
                    onClick={() => setLook({ mediaPaused: !look.mediaPaused })}
                  >
                    <Icon name={look.mediaPaused ? 'play' : 'pause'} />
                  </button>
                  <button type="button" className="icon-btn" title="Restart video" aria-label="Restart video" onClick={onRestart}>
                    <Icon name="restart" />
                  </button>
                </>
              )}
              <button
                type="button"
                className={`icon-btn ${look.mediaSound ? 'is-on' : ''}`}
                title={look.mediaSound ? 'Video sound is on (plays on the output)' : 'Video sound is off'}
                aria-label="Video sound"
                aria-pressed={look.mediaSound}
                onClick={() => setLook({ mediaSound: !look.mediaSound })}
              >
                <Icon name={look.mediaSound ? 'volume' : 'mute'} />
              </button>
              <label className="check-inline">
                <input type="checkbox" checked={look.mediaLoop} onChange={(e) => setLook({ mediaLoop: e.target.checked })} />
                Loop
              </label>
            </>
          )}
        </div>
      )}
    </div>
  )
}
