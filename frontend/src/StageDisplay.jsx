import { useEffect } from 'react'
import { APP_NAME } from './brand'
import ScreenClock from './ScreenClock'
import FittedText from './FittedText'
import { liveSlide, useLive } from './live'

const MODE_NOTE = { clear: 'Screen cleared', black: 'Black screen', logo: 'Logo on screen', media: 'Media on screen' }

// Confidence monitor for the worship team: big current lyric, the next one, and a clock.
export default function StageDisplay() {
  const { state, connected } = useLive({ display: true })
  const slide = liveSlide(state)
  const slides = state.song?.slides ?? []
  const next = slides[(state.index ?? -1) + 1]

  useEffect(() => {
    document.title = `${APP_NAME} Stage`
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen()
  }

  const isMessage = state.mode === 'message'
  const nowText = isMessage ? state.message : slide?.text
  const off = state.mode !== 'live' && !isMessage

  return (
    <div className="sd" onDoubleClick={toggleFullscreen} title="Double-click for fullscreen">
      <header className="sd__bar">
        <span className={`conn ${connected ? 'is-on' : ''}`} title={connected ? 'Connected' : 'Reconnecting'} />
        <span className="sd__song">{state.song?.title ?? 'No song on screen'}</span>
        {slides.length > 0 && (
          <span className="sd__count">
            {state.index == null ? '-' : state.index + 1} / {slides.length}
          </span>
        )}
        <span className={`status status--${state.mode}`}>{state.mode.toUpperCase()}</span>
        <ScreenClock className="sd__clock" seconds />
      </header>

      <section className="sd__now">
        <span className="sd__tag">
          {isMessage ? 'Message' : slide?.label || 'Now'}
          {off && MODE_NOTE[state.mode] && <em> · {MODE_NOTE[state.mode]}</em>}
        </span>
        <FittedText className={`sd__text ${off ? 'is-off' : ''}`}>{nowText}</FittedText>
      </section>

      <section className="sd__next">
        <span className="sd__tag">Next{next?.label && ` · ${next.label}`}</span>
        <FittedText className="sd__text sd__text--next">{next?.text ?? (state.song ? 'End of song' : '')}</FittedText>
      </section>
    </div>
  )
}
