import { useCallback, useEffect, useRef, useState } from 'react'

const LOCAL_SYNC_MS = 12000
const SHARED_SYNC_MS = 750
const DISPLAY_SYNC_MS = 250
const CONNECTION_TIMEOUT_MS = 5000
const RECONNECT_MS = 1000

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

export function useLive({ display = false } = {}) {
  const [state, setState] = useState(EMPTY_STATE)
  const [connected, setConnected] = useState(false)
  const [pending, setPending] = useState(null)
  const [issue, setIssue] = useState('')
  const ws = useRef(null)
  const ready = useRef(false)
  const sequence = useRef(0)
  const inFlight = useRef(null)
  const deadline = useRef(null)

  useEffect(() => {
    let stopped = false
    let retry
    let syncTimer
    let responseTimer
    let checkSocket
    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const sock = new WebSocket(`${proto}://${window.location.host}/ws/live/`)
      ws.current = sock
      let revision = -1
      let syncDelay = LOCAL_SYNC_MS
      let lastCheck = 0
      let checking = false
      const reconnect = () => {
        if (stopped || ws.current !== sock) return
        ws.current = null
        ready.current = false
        setConnected(false)
        clearTimeout(syncTimer)
        clearTimeout(responseTimer)
        if (inFlight.current !== null) setIssue('Connection lost before the presenter confirmed the command.')
        inFlight.current = null
        clearTimeout(deadline.current)
        setPending(null)
        sock.close()
        retry = setTimeout(connect, RECONNECT_MS)
      }
      responseTimer = setTimeout(reconnect, CONNECTION_TIMEOUT_MS)
      checkSocket = () => {
        if (!ready.current || checking || sock.readyState !== WebSocket.OPEN) return
        clearTimeout(syncTimer)
        checking = true
        lastCheck = performance.now()
        sock.send(JSON.stringify({ action: 'sync', revision }))
        responseTimer = setTimeout(reconnect, CONNECTION_TIMEOUT_MS)
      }
      // "connected" means the server's state has arrived, not just that the socket opened.
      sock.onmessage = (e) => {
        if (stopped || ws.current !== sock) return
        const msg = JSON.parse(e.data)
        if (msg.state && (msg.state.revision == null || msg.state.revision > revision)) {
          revision = msg.state.revision ?? revision
          setState({ ...msg.state, look: { ...EMPTY_STATE.look, ...msg.state.look } })
        }
        if (!ready.current && msg.type === 'state') {
          clearTimeout(responseTimer)
          if (msg.shared) syncDelay = display ? DISPLAY_SYNC_MS : SHARED_SYNC_MS
          ready.current = true
          setConnected(true)
          syncTimer = setTimeout(checkSocket, syncDelay)
        } else if (msg.type === 'sync') {
          clearTimeout(responseTimer)
          checking = false
          const elapsed = performance.now() - lastCheck
          syncTimer = setTimeout(checkSocket, Math.max(50, syncDelay - elapsed))
        }
        if (inFlight.current !== null && msg.requestId === inFlight.current) {
          inFlight.current = null
          clearTimeout(deadline.current)
          setPending(null)
          if (msg.rejected) setIssue('The presenter could not load that selection.')
        }
      }
      sock.onclose = reconnect
      sock.onerror = reconnect
    }
    const resume = () => {
      if (document.hidden) return
      if (ws.current) checkSocket()
      else {
        clearTimeout(retry)
        connect()
      }
    }
    connect()
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      stopped = true
      ready.current = false
      clearTimeout(retry)
      clearTimeout(syncTimer)
      clearTimeout(responseTimer)
      clearTimeout(deadline.current)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      ws.current?.close()
      ws.current = null
    }
  }, [display])

  const send = useCallback((msg) => {
    const socket = ws.current
    if (!ready.current || socket?.readyState !== WebSocket.OPEN) {
      setIssue('Presenter disconnected. Try again when it reconnects.')
      return false
    }
    if (msg.action === 'look') {
      socket.send(JSON.stringify(msg))
      return true
    }
    const requestId = ++sequence.current
    socket.send(JSON.stringify({ ...msg, requestId }))
    setIssue('')
    setPending(msg)
    inFlight.current = requestId
    clearTimeout(deadline.current)
    deadline.current = setTimeout(() => {
      inFlight.current = null
      setPending(null)
      setIssue('Still waiting for the presenter. Check the live screen before trying again.')
    }, 6000)
    return true
  }, [])

  return { state, send, connected, pending, issue }
}

export function liveSlide(state) {
  return state.song?.slides[state.index] ?? null
}
