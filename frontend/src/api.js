const BASE = import.meta.env.VITE_API_URL || '/api'

function responseJson(res) {
  return res.headers.get('content-type')?.includes('json') ? res.json().catch(() => null) : null
}

function errorMessage(res, body, fallback) {
  const isMessage = (value) => typeof value === 'string' && value.trim() && value.length <= 320
    && !/<[^>]+>|&lt;[^&]+&gt;/i.test(value)
  if (isMessage(body?.detail)) return body.detail
  if (res.status < 500 && body && typeof body === 'object') {
    for (const value of Object.values(body)) {
      const messages = Array.isArray(value) ? value : [value]
      const message = messages.find(isMessage)
      if (message) return message
    }
  }
  if (res.status === 413) return 'The request exceeds the server’s upload size limit.'
  return fallback ?? (res.status >= 500
    ? 'The server encountered an error. Please try again.'
    : `The server could not complete the request (HTTP ${res.status}).`)
}

async function request(path, options = {}, fallback) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (res.status === 204) return null
  const body = await responseJson(res)
  if (!res.ok || body === null) throw new Error(errorMessage(res, body, fallback))
  return body
}

export const api = {
  liveState: (signal) => request('/live/state/', { signal, cache: 'no-store' }),
  listSongs: (q = '', signal) => request(`/songs/${q ? `?q=${encodeURIComponent(q)}` : ''}`, { signal }),
  getSong: (id, signal) => request(`/songs/${id}/`, { signal }),
  createSong: (data) => request('/songs/', { method: 'POST', body: JSON.stringify(data) }),
  updateSong: (id, data) => request(`/songs/${id}/`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSong: (id) => request(`/songs/${id}/`, { method: 'DELETE' }),
  network: () => request('/network/'),
  searchOnline: (q, signal) => request(`/online/search/?q=${encodeURIComponent(q)}`, { signal }),
  onlineTrack: (id, signal) => request(`/online/track/?id=${encodeURIComponent(id)}`, { signal }),
  importOnline: (id, linesPerSlide) =>
    request('/online/import/', { method: 'POST', body: JSON.stringify({ id, lines_per_slide: linesPerSlide }) }),
  formatLyrics: (lyrics, linesPerSlide) =>
    request('/format/', { method: 'POST', body: JSON.stringify({ lyrics, lines_per_slide: linesPerSlide }) }),
  previewText: (data, signal) =>
    request('/format/', { method: 'POST', body: JSON.stringify(data), signal }),
  listSavedText: (kind, query, signal) =>
    request(`/saved-text/?${new URLSearchParams({ kind, q: query })}`, { signal }),
  getSavedText: (id, signal) => request(`/saved-text/${id}/`, { signal }),
  createSavedText: (data) => request('/saved-text/', { method: 'POST', body: JSON.stringify(data) }),
  updateSavedText: (id, data) => request(`/saved-text/${id}/`, { method: 'PUT', body: JSON.stringify(data) }),
  saveTextLook: (id, background) => request(`/saved-text/${id}/`, { method: 'PATCH', body: JSON.stringify({ background }) }),
  deleteSavedText: (id) => request(`/saved-text/${id}/`, { method: 'DELETE' }),
  exportSongs: () => request('/songs/export/'),
  importSongs: (data) => request('/songs/import/', { method: 'POST', body: JSON.stringify(data) }),
  listSetlists: () => request('/setlists/'),
  createSetlist: (data) => request('/setlists/', { method: 'POST', body: JSON.stringify(data) }),
  updateSetlist: (id, data) => request(`/setlists/${id}/`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSetlist: (id) => request(`/setlists/${id}/`, { method: 'DELETE' }),
  addSetlistItem: (id, item) => request(`/setlists/${id}/items/`, { method: 'POST', body: JSON.stringify(item) }),
  saveSetlistItemLook: (id, itemId, background) =>
    request(`/setlists/${id}/items/${itemId}/design/`, { method: 'PATCH', body: JSON.stringify({ background }) }),
  // A song's saved look is kept in its `background` field (named for when it held only that).
  saveSongLook: (id, look) => request(`/songs/${id}/`, { method: 'PATCH', body: JSON.stringify({ background: look }) }),
  listMedia: () => request('/media/'),
  getUploadLimits: () => request('/media/uploads/'),
  deleteMedia: (id) => request(`/media/${id}/`, { method: 'DELETE' }),
  uploadMedia: upload,
}

// Larger files are sent in pieces on hosts that support staging them on disk.
const PIECE = 8 * 1024 * 1024
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function upload(file, onProgress, directUploadMb = 4, purpose = 'library') {
  const fallback = `“${file.name}” could not be uploaded. The server returned an unexpected response. Please try again.`
  if (file.size <= directUploadMb * 1024 ** 2) {
    const form = new FormData()
    form.set('file', file)
    form.set('purpose', purpose)
    onProgress?.(0)
    const item = await request('/media/', { method: 'POST', headers: {}, body: form }, fallback)
    onProgress?.(1)
    return item
  }
  // Name and size first, so the server can refuse a file it can't keep before it is sent.
  const { id } = await request('/media/uploads/', {
    method: 'POST',
    body: JSON.stringify({ name: file.name, size: file.size }),
  }, fallback)
  let offset = 0
  onProgress?.(0)
  while (offset < file.size) {
    offset = await sendPiece(file, id, offset, fallback)
    onProgress?.(offset / file.size)
  }
  return request(`/media/uploads/${id}/finish/`, {
    method: 'POST',
    body: JSON.stringify({ name: file.name, content_type: file.type, size: file.size, purpose }),
  }, fallback)
}

async function sendPiece(file, id, offset, fallback) {
  for (let attempt = 1; ; attempt++) {
    let res
    try {
      res = await fetch(`${BASE}/media/uploads/${id}/?offset=${offset}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file.slice(offset, offset + PIECE),
      })
    } catch {
      if (attempt < 4) {
        await wait(1000 * attempt)
        continue
      }
      throw new Error(`Upload of ${file.name} stopped. Is the backend running?`)
    }
    const body = await responseJson(res)
    if ((res.ok || res.status === 409) && Number.isInteger(body?.size)) return body.size
    throw new Error(errorMessage(res, body, fallback))
  }
}
