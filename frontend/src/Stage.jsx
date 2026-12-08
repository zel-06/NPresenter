import { useEffect, useRef, useState } from 'react'
import { stageBackground } from './backgrounds'
import { CHURCH, TAGLINE } from './brand'
import FittedText from './FittedText'
import { fontCss } from './fonts'

// The shared 16:9 surface for operator previews and projector output.
//   still: show a background video's first frame instead of playing it
//   sound: let a background video play its sound if the operator turned sound on (output only)
//   epoch: changes when the operator presses "restart video"
//   group: the slide's section group; scripture slides always show their reference
export default function Stage({
  text,
  label,
  group,
  mode = 'live',
  screenMedia,
  message = '',
  look,
  still = false,
  sound = false,
  epoch = 0,
  className = '',
  ...rest
}) {
  const body = mode === 'live' ? text : mode === 'message' ? message : ''
  const media = look.background === 'media' ? look.media : null
  const dim = Number(look.dim) || 0
  const showLogo = mode === 'logo'
  const showMedia = mode === 'media'
  const isTextSlide = group === 'scripture' || group === 'points'
  const showLabel = mode === 'live' && label && (look.showLabel || isTextSlide)
  const classes = [
    'stage',
    `stage--${look.position || 'center'}`,
    showLogo && 'stage--logo',
    mode === 'black' && 'is-blackout',
    look.animate && !media && !showLogo && !showMedia && 'stage--animate',
    className,
  ]
  return (
    <div
      className={classes.filter(Boolean).join(' ')}
      style={{ '--stage-bg': media ? '#000' : stageBackground(look), '--stage-font': fontCss(look) }}
      {...rest}
    >
      {media && (
        <StageMedia
          media={media}
          fit={look.mediaFit}
          loop={look.mediaLoop}
          still={still}
          paused={look.mediaPaused || showLogo || showMedia}
          sound={sound && look.mediaSound && mode !== 'black' && !showLogo && !showMedia}
          epoch={epoch}
        />
      )}
      {media && dim > 0 && <div className="stage__dim" style={{ background: `rgba(0, 0, 0, ${dim})` }} />}
      {showMedia && (
        <div className="stage__screen-media">
          {screenMedia && <StageMedia key={screenMedia.url} media={screenMedia} fit="contain" loop />}
        </div>
      )}
      {showLogo && (
        <div className="stage__logo">
          <img src="/logo.png" alt={`${CHURCH} · ${TAGLINE}`} draggable="false" />
        </div>
      )}
      {body && (
        <div className="stage__content">
          <FittedText
            className="stage__text"
            textClass={`fx-${look.textEffect || 'shadow'}`}
            style={{
              '--preferred-size': `${look.fontSize}cqw`,
              textTransform: look.uppercase ? 'uppercase' : 'none',
              fontWeight: look.fontWeight,
              fontStyle: look.italic ? 'italic' : 'normal',
              color: look.textColor,
              textAlign: look.align,
              lineHeight: look.lineHeight,
              letterSpacing: `${look.letterSpacing || 0}em`,
            }}
          >
            {body}
          </FittedText>
          {showLabel && (
            <div className={`stage__label ${isTextSlide ? 'stage__label--ref' : ''}`}>{label}</div>
          )}
        </div>
      )}
    </div>
  )
}

function StageMedia({ media, fit, loop, still, paused: pausedProp, sound, epoch }) {
  const ref = useRef(null)
  const [blocked, setBlocked] = useState(false) // browser refused to autoplay with sound
  const paused = still || pausedProp
  const pausedRef = useRef(paused)

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (paused) {
      video.pause()
      return
    }
    video.muted = !sound
    video.play().catch(() => {
      // Browsers only allow sound after someone has clicked the page; play silently until then.
      if (!video.muted) {
        video.muted = true
        video.play().catch(() => {})
        setBlocked(true)
      }
    })
  }, [paused, sound, media.url])

  // Rewind only when a new restart request arrives, not on pause or sound changes.
  useEffect(() => {
    const video = ref.current
    if (!video || !epoch) return
    video.currentTime = 0
    if (!pausedRef.current) video.play().catch(() => {})
  }, [epoch])

  useEffect(() => {
    if (!blocked) return
    const unmute = () => {
      const video = ref.current
      if (video) {
        video.muted = false
        video.play().catch(() => {})
      }
      setBlocked(false)
    }
    window.addEventListener('pointerdown', unmute, { once: true })
    return () => window.removeEventListener('pointerdown', unmute)
  }, [blocked])

  if (media.kind === 'image') {
    return <img className="stage__media" src={media.url} alt="" style={{ objectFit: fit }} draggable="false" />
  }
  return (
    <>
      <video
        ref={ref}
        key={media.url}
        className="stage__media"
        src={still ? `${media.url}#t=0.1` : media.url}
        style={{ objectFit: fit }}
        loop={loop}
        muted
        playsInline
        autoPlay={!paused}
        preload={still ? 'metadata' : 'auto'}
      />
      {blocked && sound && <div className="stage__sound">Click once to turn on the video sound</div>}
    </>
  )
}
