import { useRef, useState } from 'react'
import { api } from './api'
import { useNotify } from './dialog'
import { Icon } from './icons'

// Check playback before replacing the current file, including video codec support.
async function checkPlayback(file) {
  const url = URL.createObjectURL(file)
  const isVideo = file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|ogv|mkv)$/i.test(file.name)
  const element = isVideo ? document.createElement('video') : new Image()
  let timer
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(reject, 15000)
      element.onerror = reject
      if (isVideo) {
        element.muted = true
        element.playsInline = true
        element.preload = 'auto'
        element.onloadeddata = () => element.videoWidth ? resolve() : reject()
      } else {
        element.onload = resolve
      }
      element.src = url
    })
  } catch {
    throw new Error(`This browser could not display “${file.name}”. Choose another image, GIF, or video.`)
  } finally {
    clearTimeout(timer)
    element.onerror = element.onload = element.onloadeddata = null
    element.removeAttribute('src')
    if (isVideo) element.load()
    URL.revokeObjectURL(url)
  }
}

export default function ScreenMediaButton({ media, active, connected, onToggle, limits }) {
  const picker = useRef(null)
  const [progress, setProgress] = useState(null)
  const notify = useNotify()
  const busy = progress !== null
  const pick = () => picker.current.click()
  const title = media ? `${active ? 'Hide' : 'Show'} ${media.name}` : 'Upload an image, GIF, or video to show on the output'

  const upload = async (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file || busy) return
    setProgress(0)
    try {
      if (limits?.max_upload_mb && file.size > limits.max_upload_mb * 1024 ** 2) {
        throw new Error(`“${file.name}” exceeds the ${limits.max_upload_mb} MB upload limit.`)
      }
      await checkPlayback(file)
      await api.uploadMedia(file, setProgress, limits?.direct_upload_mb, 'screen')
      notify(`Showing ${file.name}`)
    } catch (error) {
      notify(error.message, 'error')
    } finally {
      setProgress(null)
    }
  }

  return (
    <div className="screen-media-control" role="group" aria-label="Full-screen media" aria-busy={busy}>
      <button
        className={`btn ${active ? 'is-on' : ''}`}
        title={title}
        aria-label={`Media. ${title}`}
        aria-pressed={active}
        disabled={!connected || busy}
        onClick={media ? onToggle : pick}
      >
        <Icon name={busy ? 'upload' : 'image'} />
        <span className="btn__label">{busy ? (progress > 0 ? `${Math.round(progress * 100)}%` : 'Uploading…') : 'Media'}</span>
      </button>
      {media && (
        <button
          className="btn screen-media-control__replace"
          title="Replace file"
          aria-label="Replace full-screen media file"
          disabled={!connected || busy}
          onClick={pick}
        >
          <Icon name="down" size={14} />
        </button>
      )}
      <input ref={picker} type="file" accept="image/*,video/*,.gif,.webm,.mp4,.mov" hidden onChange={upload} />
    </div>
  )
}
