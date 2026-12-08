import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

const LOCAL_SYNC_MS = 12000
const SHARED_SYNC_MS = 750
const DISPLAY_SYNC_MS = 250
const CONNECTION_TIMEOUT_MS = 5000
const RECONNECT_MS = 1000
const DISPLAY_FALLBACK_MS = 750
const DISPLAY_CHECK_MS = 15000

// The live state lives on the Django server; every screen (operator, output,
// stage display, phone remote) holds a WebSocket and gets the full state on each change.
export const EMPTY_STATE = {
  song: null, // { id, title, slides: [{ index, label, group, text }] }
  index: null,
  mode: 'clear', // 'live' | 'clear' | 'black' | 'logo' | 'media' | 'message'
  screenMedia: null,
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
    let replaceSocket
    let snapshotTimer
    let snapshotRequest
    let revision = -1
    let stream = null

    const acceptState = (state, incomingStream) => {
      if (stream === incomingStream && state.revision != null && state.revision <= revision) return
      stream = incomingStream
      revision = state.revision ?? -1
      setState({ ...state, look: { ...EMPTY_STATE.look, ...state.look } })
    }

    const refreshDisplay = async () => {
      if (!display || stopped || snapshotRequest) return
      clearTimeout(snapshotTimer)
      const controller = new AbortController()
      snapshotRequest = controller
      const startedOnStream = stream
      const timeout = setTimeout(() => controller.abort(), CONNECTION_TIMEOUT_MS)
      try {
        const latest = await api.liveState(controller.signal)
        if (stopped || controller.signal.aborted) return
        if (startedOnStream === stream || latest.stream === stream) {
          const changedStream = stream !== null && latest.stream !== stream
          acceptState(latest.state, latest.stream)
          if (changedStream && ready.current) replaceSocket()
        }
        setConnected(true)
      } catch {
        // Keep displaying the last known slide until either connection recovers.
        if (!stopped && !ready.current) setConnected(false)
      } finally {
        clearTimeout(timeout)
        snapshotRequest = null
        if (!stopped) {
          snapshotTimer = setTimeout(refreshDisplay, ready.current ? DISPLAY_CHECK_MS : DISPLAY_FALLBACK_MS)
        }
      }
    }

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const sock = new WebSocket(`${proto}://${window.location.host}/ws/live/`)
      ws.current = sock
      let socketStream = null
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
        refreshDisplay()
      }
      replaceSocket = reconnect
      responseTimer = setTimeout(reconnect, CONNECTION_TIMEOUT_MS)
      checkSocket = () => {
        if (!ready.current || checking || sock.readyState !== WebSocket.OPEN) return
        clearTimeout(syncTimer)
        checking = true
        lastCheck = performance.now()
        sock.send(JSON.stringify({ action: 'sync', revision: socketStream === stream ? revision : -1 }))
        responseTimer = setTimeout(reconnect, CONNECTION_TIMEOUT_MS)
      }
      // "connected" means the server's state has arrived, not just that the socket opened.
      sock.onmessage = (e) => {
        if (stopped || ws.current !== sock) return
        const msg = JSON.parse(e.data)
        const initialState = !ready.current && msg.type === 'state'
        if (initialState) {
          socketStream = msg.stream ?? 'legacy'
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
        if (msg.state && (initialState || socketStream === stream)) acceptState(msg.state, socketStream)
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
      refreshDisplay()
      if (ws.current) checkSocket()
      else {
        clearTimeout(retry)
        connect()
      }
    }
    connect()
    refreshDisplay()
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      stopped = true
      ready.current = false
      clearTimeout(retry)
      clearTimeout(syncTimer)
      clearTimeout(responseTimer)
      clearTimeout(snapshotTimer)
      snapshotRequest?.abort()
      clearTimeout(deadline.current)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('pageshow', resume)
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
