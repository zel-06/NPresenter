import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

// Uploaded backgrounds (images, videos) and fonts, shared by the background and text panels.
export function useMedia(notify) {
  const [items, setItems] = useState([])
  const [uploads, setUploads] = useState([]) // in progress: { id, name, progress }

  useEffect(() => {
    api
      .listMedia()
      .then(setItems)
      .catch(() => {})
  }, [])

  // Uploads one file at a time; returns the files that made it.
  const upload = useCallback(
    async (files) => {
      const done = []
      for (const file of files) {
        const id = `${Date.now()}-${Math.random()}`
        setUploads((list) => [...list, { id, name: file.name, progress: 0 }])
        try {
          const item = await api.uploadMedia(file, (progress) =>
            setUploads((list) => list.map((u) => (u.id === id ? { ...u, progress } : u))),
          )
          setItems((list) => [item, ...list])
          done.push(item)
          notify(`Uploaded ${file.name}`)
        } catch (e) {
          notify(e.message, 'error')
        } finally {
          setUploads((list) => list.filter((u) => u.id !== id))
        }
      }
      return done
    },
    [notify],
  )

  const remove = useCallback(
    async (item) => {
      try {
        await api.deleteMedia(item.id)
        setItems((list) => list.filter((m) => m.id !== item.id))
      } catch (e) {
        notify(e.message, 'error')
      }
    },
    [notify],
  )

  return { items, uploads, upload, remove }
}

export function sizeText(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
