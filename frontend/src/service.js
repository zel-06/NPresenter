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

export const isTextEntry = (entry) => entry?.kind === 'scripture' || entry?.kind === 'points'
export const textEntryLabel = (kind) => kind === 'scripture' ? 'Scripture' : 'Key points'
export const textEntryIcon = (kind) => kind === 'scripture' ? 'book' : 'list'

export function textPresentation(entry, saved = false) {
  if (!entry) return null
  return saved
    ? { ...entry, id: `saved-text-${entry.id}`, saved_text: entry.id }
    : { ...entry, id: `${entry.kind}-${entry.id}`, item: entry.id }
}

// Is this service item the given song (a library song, or a scripture shaped like one)?
export function itemMatches(item, song) {
  if (!song) return false
  return isTextEntry(song) ? item.id === song.item : !isTextEntry(item) && item.song === song.id
}

// What to send with "goto" / "cue" for a song or a service item.
export function songTarget(song) {
  if (song.saved_text != null) return { saved_text_id: song.saved_text }
  if (isTextEntry(song)) return { item_id: song.item, item_kind: song.kind }
  return { song_id: song.id }
}
export const itemTarget = (item) => isTextEntry(item) ? { item_id: item.id, item_kind: item.kind } : { song_id: item.song }

// Items as the server expects them; real ids are sent back so scriptures keep theirs.
const payload = (items) =>
  items.map((i) => {
    const id = typeof i.id === 'number' ? i.id : undefined
    return isTextEntry(i)
      ? { id, kind: i.kind, title: i.title, text: i.text, points_on_one_slide: i.points_on_one_slide }
      : { id, song: i.song }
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

  const addText = async ({ kind, title, text, points_on_one_slide, background }) => {
    const target = active ?? (await create(defaultServiceName()))
    if (!target) return null
    const setlist = await writeItems(target, () => api.addSetlistItem(target.id, { kind, title, text, points_on_one_slide, background }))
    if (!setlist) return null
    notify(`Added ${title} to ${setlist.name}`)
    return setlist.added_item ?? setlist.items.at(-1)
  }

  const updateText = async (itemId, { title, text, points_on_one_slide }) => {
    const setlist = setlists.find((entry) => entry.items.some((item) => item.id === itemId))
    if (!setlist) return null
    const items = setlist.items.map((item) => (
      item.id === itemId ? { ...item, title, text, points_on_one_slide } : item
    ))
    const saved = await commit(setlist, items)
    return saved?.items.find((item) => item.id === itemId) ?? null
  }

  const saveTextLook = async (itemId, background) => {
    const setlist = setlists.find((entry) => entry.items.some((item) => item.id === itemId))
    if (!setlist) return null
    const saved = await writeItems(setlist, () => api.saveSetlistItemLook(setlist.id, itemId, background))
    return saved?.items.find((item) => item.id === itemId) ?? null
  }

  const move = (index, delta) => {
    const items = [...active.items]
    const j = index + delta
    if (j < 0 || j >= items.length) return
    ;[items[index], items[j]] = [items[j], items[index]]
    commit(active, items)
  }

  const removeAt = (index) => commit(active, active.items.filter((_, i) => i !== index))

  return { setlists, active, saving, select, create, remove, addSong, addText, updateText, saveTextLook, move, removeAt, refresh }
}
