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
  const liveId = state.service?.id ?? null
  const active = setlists.find((s) => s.id === liveId) ?? null

  // A failed load is ignored: the library already shows the "cannot reach the API" message.
  const refresh = useCallback(
    () =>
      api
        .listSetlists()
        .then(setSetlists)
        .catch(() => {}),
    [],
  )

  useEffect(() => {
    api
      .listSetlists()
      .then(setSetlists)
      .catch(() => {})
  }, [])

  const select = useCallback((id) => send({ action: 'service', id }), [send])

  // Nothing chosen yet (fresh server start, or the chosen one was deleted): use the newest service.
  // A service chosen or changed on another device: reload the list.
  useEffect(() => {
    if (!connected) return
    if (!liveId && setlists.length) select(setlists[0].id)
    else if (liveId && !setlists.some((s) => s.id === liveId)) refresh()
  }, [connected, liveId, setlists, select, refresh])

  // Something was added to or removed from the service (maybe from a phone): reload the list.
  const liveCount = state.service?.items.length
  const lastCount = useRef(liveCount)
  useEffect(() => {
    if (lastCount.current === liveCount) return
    lastCount.current = liveCount
    refresh()
  }, [liveCount, refresh])

  const replace = (setlist) => setSetlists((list) => list.map((s) => (s.id === setlist.id ? setlist : s)))

  // Show the new order straight away, then save it. The server pushes the change to phones.
  const commit = async (setlist, items) => {
    replace({ ...setlist, items })
    try {
      replace(await api.updateSetlist(setlist.id, { items: payload(items) }))
    } catch (e) {
      notify(e.message, 'error')
      refresh()
    }
  }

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
    const item = { id: `new-${Date.now()}`, kind: 'song', song: song.id, title: song.title, artist: song.artist }
    await commit(target, [...target.items, item])
    notify(`Added “${song.title}” to ${target.name}`)
  }

  // Returns the saved scripture item, or null.
  const addScripture = async ({ title, text }) => {
    if (!active) return null
    try {
      const setlist = await api.addSetlistItem(active.id, { kind: 'scripture', title, text })
      replace(setlist)
      notify(`Added ${title} to ${setlist.name}`)
      return setlist.items[setlist.items.length - 1]
    } catch (e) {
      notify(e.message, 'error')
      return null
    }
  }

  const updateScripture = (itemId, { title, text }) =>
    commit(active, active.items.map((i) => (i.id === itemId ? { ...i, title, text } : i)))

  const move = (index, delta) => {
    const items = [...active.items]
    const j = index + delta
    if (j < 0 || j >= items.length) return
    ;[items[index], items[j]] = [items[j], items[index]]
    commit(active, items)
  }

  const removeAt = (index) => commit(active, active.items.filter((_, i) => i !== index))

  return { setlists, active, select, create, remove, addSong, addScripture, updateScripture, move, removeAt, refresh }
}
