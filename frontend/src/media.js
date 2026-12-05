import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

// Uploaded backgrounds (images, videos) and fonts, shared by the background and text panels.
export function useMedia(notify) {
  const [items, setItems] = useState([])
  const [uploads, setUploads] = useState([]) // in progress: { id, name, progress }
  const [uploadLimits, setUploadLimits] = useState(undefined)
  const [uploadErrors, setUploadErrors] = useState({})

  useEffect(() => {
    api
      .listMedia()
      .then(setItems)
      .catch(() => {})
    api
      .getUploadLimits()
      .then(setUploadLimits)
      .catch(() => setUploadLimits(null))
  }, [])

  // Uploads one file at a time; returns the files that made it.
  const upload = useCallback(
    async (files, source) => {
      const maxUploadMb = uploadLimits?.max_upload_mb
      const errors = []
      const queued = files.filter((file) => {
        if (!maxUploadMb || file.size <= maxUploadMb * 1024 ** 2) return true
        errors.push(`“${file.name}” exceeds the ${maxUploadMb} MB upload limit.`)
        return false
      })
      setUploadErrors((current) => ({ ...current, [source]: errors }))
      const done = []
      for (const file of queued) {
        const id = `${Date.now()}-${Math.random()}`
        setUploads((list) => [...list, { id, name: file.name, progress: 0 }])
        try {
          const onProgress = (progress) =>
            setUploads((list) => list.map((u) => (u.id === id ? { ...u, progress } : u)))
          const item = await api.uploadMedia(file, onProgress, uploadLimits?.direct_upload_mb)
          setItems((list) => [item, ...list])
          done.push(item)
          notify(`Uploaded ${file.name}`)
        } catch (e) {
          setUploadErrors((current) => ({ ...current, [source]: [...current[source], e.message] }))
        } finally {
          setUploads((list) => list.filter((u) => u.id !== id))
        }
      }
      return done
    },
    [notify, uploadLimits],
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

  return { items, uploads, uploadLimits, uploadErrors, upload, remove }
}

export function sizeText(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
