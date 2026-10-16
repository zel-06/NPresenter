import { useCallback, useEffect, useRef, useState } from 'react'

// The live state lives on the Django server; every screen (operator, output,
// stage display, phone remote) holds a WebSocket and gets the full state on each change.
export const EMPTY_STATE = {
  song: null, // { id, title, slides: [{ index, label, group, text }] }
  index: null,
  mode: 'clear', // 'live' | 'clear' | 'black' | 'logo' | 'message'
  message: '',
  service: null, // { id, name, items: [{ song, title, artist }] }, the service every device sees
  mediaEpoch: 0, // goes up when the operator restarts the background video
  look: {
    fontSize: 5.5,
    uppercase: false,
    background: 'black', // a BACKGROUNDS key, 'custom', or 'media'
    custom: { type: 'linear', from: '#16a34a', to: '#052e16', angle: 160 },
    media: null, // { id, url, kind: 'image' | 'video', name }
    mediaFit: 'cover', // 'cover' fills the screen, 'contain' shows the whole picture
    mediaLoop: true,
    mediaSound: false,
    mediaPaused: false,
    dim: 0,
    showLabel: false,
    animate: false,
    position: 'center', // 'top' | 'center' | 'bottom'
    font: 'sans', // see fonts.js
    fontUrl: null,
    fontWeight: 600,
    italic: false,
    textColor: '#ffffff',
    align: 'center',
    lineHeight: 1.25,
    letterSpacing: 0,
    textEffect: 'shadow', // 'none' | 'shadow' | 'outline' | 'glow'
  },
}

export function useLive() {
  const [state, setState] = useState(EMPTY_STATE)
  const [connected, setConnected] = useState(false)
  const ws = useRef(null)

  useEffect(() => {
    let stopped = false
    let retry
    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const sock = new WebSocket(`${proto}://${window.location.host}/ws/live/`)
      ws.current = sock
      // "connected" means the server's state has arrived, not just that the socket opened.
      sock.onmessage = (e) => {
        const msg = JSON.parse(e.data)
        if (msg.type === 'state') {
          // Fill in look keys an older server doesn't send.
          setState({ ...msg.state, look: { ...EMPTY_STATE.look, ...msg.state.look } })
          setConnected(true)
        }
      }
      sock.onclose = () => {
        setConnected(false)
        if (!stopped) retry = setTimeout(connect, 1000)
      }
    }
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      ws.current?.close()
    }
  }, [])

  const send = useCallback((msg) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg))
  }, [])

  return { state, send, connected }
}

export function liveSlide(state) {
  return state.song?.slides[state.index] ?? null
}
