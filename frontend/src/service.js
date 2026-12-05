import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

function localDate() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

export function defaultServiceName() {
  return `Sunday Service · ${new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`
}

// A service item is a song ({ kind: 'song', song: id }) or a scripture that lives only in that
// service ({ kind: 'scripture', id, title: reference, text, slides }).
// On screen, a scripture is shaped like a song: { id: 'scripture-<item id>', kind: 'scripture', item }.

export function scriptureSong(item) {
  return item && { id: `scripture-${item.id}`, kind: 'scripture', item: item.id, title: item.title, text: item.text, slides: item.slides ?? [] }
}

// Is this service item the given song (a library song, or a scripture shaped like one)?
export function itemMatches(item, song) {
  if (!song) return false
  return song.kind === 'scripture' ? item.id === song.item : item.kind !== 'scripture' && item.song === song.id
}

// What to send with "goto" / "cue" for a song or a service item.
export const songTarget = (song) => (song.kind === 'scripture' ? { item_id: song.item } : { song_id: song.id })
export const itemTarget = (item) => (item.kind === 'scripture' ? { item_id: item.id } : { song_id: item.song })

// Items as the server expects them; real ids are sent back so scriptures keep theirs.
const payload = (items) =>
  items.map((i) => {
    const id = typeof i.id === 'number' ? i.id : undefined
    return i.kind === 'scripture' ? { id, kind: 'scripture', title: i.title, text: i.text } : { id, song: i.song }
  })

// Service setlists: the songs for one service, in order. Which service is chosen lives in the
// server's live state, so the operator and every phone remote always see the same one.
export function useService(notify, { state, send, connected }) {
  const [setlists, setSetlists] = useState([])
  const [saving, setSaving] = useState(false)
  const request = useRef(0)
  const writing = useRef(false)
  const liveId = state.service?.id ?? null
  const active = setlists.find((s) => s.id === liveId) ?? null

  // A failed load is ignored: the library already shows the "cannot reach the API" message.
  const refresh = useCallback(
    async () => {
      const id = ++request.current
      try {
        const list = await api.listSetlists()
        if (request.current === id && !writing.current) setSetlists(list)
      } catch {
        // The next service update can refresh the list again.
      }
    },
    [],
  )

  useEffect(() => {
    refresh()
  }, [refresh])

  const select = useCallback((id) => send({ action: 'service', id }), [send])

  // Use the newest service when the presenter first connects without a selection.
  useEffect(() => {
    if (!connected) return
    if (!liveId && setlists.length) select(setlists[0].id)
  }, [connected, liveId, setlists, select])

  // Compare item contents and order so another device's reorder triggers a refresh too.
  const liveService = JSON.stringify(state.service)
  const previousService = useRef(liveService)
  useEffect(() => {
    if (previousService.current === liveService || saving) return
    previousService.current = liveService
    refresh()
  }, [liveService, refresh, saving])

  const replace = (setlist) => setSetlists((list) => list.map((s) => (s.id === setlist.id ? setlist : s)))

  const writeItems = async (setlist, write, optimisticItems) => {
    if (writing.current) return null
    writing.current = true
    ++request.current
    setSaving(true)
    if (optimisticItems) replace({ ...setlist, items: optimisticItems })
    try {
      const saved = await write()
      replace(saved)
      return saved
    } catch (e) {
      if (optimisticItems) replace(setlist)
      notify(e.message, 'error')
      return null
    } finally {
      writing.current = false
      setSaving(false)
    }
  }

  // Show the new order straight away, then save it. The server pushes the change to phones.
  const commit = (setlist, items) =>
    writeItems(setlist, () => api.updateSetlist(setlist.id, { items: payload(items) }), items)

  const create = async (name) => {
    try {
      const setlist = await api.createSetlist({ name, date: localDate() })
      setSetlists((list) => [setlist, ...list])
      select(setlist.id)
      return setlist
    } catch (e) {
      notify(e.message, 'error')
      return null
    }
  }

  const remove = async () => {
    try {
      await api.deleteSetlist(active.id)
      setSetlists((list) => list.filter((s) => s.id !== active.id))
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const addSong = async (song) => {
    const target = active ?? (await create(defaultServiceName()))
    if (!target) return
    const saved = await writeItems(target, () => api.addSetlistItem(target.id, { song: song.id }))
    if (saved) notify(`Added “${song.title}” to ${target.name}`)
  }

  // Returns the saved scripture item, or null.
  const addScripture = async ({ title, text }) => {
    if (!active) return null
    const setlist = await writeItems(active, () => api.addSetlistItem(active.id, { kind: 'scripture', title, text }))
    if (!setlist) return null
    notify(`Added ${title} to ${setlist.name}`)
    return setlist.items[setlist.items.length - 1]
  }

  const updateScripture = (itemId, { title, text }) => {
    const setlist = setlists.find((entry) => entry.items.some((item) => item.id === itemId))
    return setlist && commit(setlist, setlist.items.map((item) => (item.id === itemId ? { ...item, title, text } : item)))
  }

  const move = (index, delta) => {
    const items = [...active.items]
    const j = index + delta
    if (j < 0 || j >= items.length) return
    ;[items[index], items[j]] = [items[j], items[index]]
    commit(active, items)
  }

  const removeAt = (index) => commit(active, active.items.filter((_, i) => i !== index))

  return { setlists, active, saving, select, create, remove, addSong, addScripture, updateScripture, move, removeAt, refresh }
}
