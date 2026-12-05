import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

export function useSongSearch(query, enabled = true) {
  const search = query.trim()
  const [result, setResult] = useState(null)
  const [refreshCount, setRefreshCount] = useState(0)
  const refresh = useCallback(() => setRefreshCount((count) => count + 1), [])

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const load = async () => {
      try {
        const songs = await api.listSongs(search, controller.signal)
        if (!controller.signal.aborted) setResult({ search, songs, error: '' })
      } catch {
        if (!controller.signal.aborted) setResult({ search, songs: null, error: 'Could not load songs. Check the connection.' })
      }
    }
    const timer = search ? setTimeout(load, 150) : null
    if (!search) load()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search, enabled, refreshCount])

  const current = result?.search === search ? result : null
  return { songs: current?.songs ?? null, error: current?.error ?? '', refresh }
}
