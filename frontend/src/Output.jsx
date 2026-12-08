import { useEffect } from 'react'
import { APP_NAME } from './brand'
import Stage from './Stage'
import { liveSlide, useLive } from './live'

export default function Output() {
  const { state } = useLive({ display: true })
  const slide = liveSlide(state)

  useEffect(() => {
    document.title = `${APP_NAME} Output`
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen()
  }

  return (
    <div className="output" onDoubleClick={toggleFullscreen} title="Double-click for fullscreen">
      <Stage
        text={slide?.text}
        label={slide?.label}
        group={slide?.group}
        mode={state.mode}
        screenMedia={state.screenMedia}
        message={state.message}
        look={state.look}
        epoch={state.mediaEpoch}
        sound
        className="stage--fill"
      />
    </div>
  )
}
