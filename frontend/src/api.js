const BASE = import.meta.env.VITE_API_URL || '/api'

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    const body = await res.text()
    let message = body
    try {
      message = JSON.parse(body).detail || body
    } catch {
      // plain text error
    }
    throw new Error(message || `${res.status} ${res.statusText}`)
  }
  return res.status === 204 ? null : res.json()
}

export const api = {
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
  previewScripture: (title, text, signal) =>
    request('/format/', { method: 'POST', body: JSON.stringify({ kind: 'scripture', title, text }), signal }),
  exportSongs: () => request('/songs/export/'),
  importSongs: (data) => request('/songs/import/', { method: 'POST', body: JSON.stringify(data) }),
  listSetlists: () => request('/setlists/'),
  createSetlist: (data) => request('/setlists/', { method: 'POST', body: JSON.stringify(data) }),
  updateSetlist: (id, data) => request(`/setlists/${id}/`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSetlist: (id) => request(`/setlists/${id}/`, { method: 'DELETE' }),
  addSetlistItem: (id, item) => request(`/setlists/${id}/items/`, { method: 'POST', body: JSON.stringify(item) }),
  // A song's saved look is kept in its `background` field (named for when it held only that).
  saveSongLook: (id, look) => request(`/songs/${id}/`, { method: 'PATCH', body: JSON.stringify({ background: look }) }),
  listMedia: () => request('/media/'),
  deleteMedia: (id) => request(`/media/${id}/`, { method: 'DELETE' }),
  uploadMedia: (file, onProgress) => upload(file, onProgress),
}

// Files of any size are sent in 8 MB pieces that the server appends on disk, so a huge video
// never has to fit in one request or in memory. A failed piece is retried a few times.
const PIECE = 8 * 1024 * 1024
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function upload(file, onProgress) {
  // Name and size first, so the server can refuse a file it can't keep before it is sent.
  const { id } = await request('/media/uploads/', {
    method: 'POST',
    body: JSON.stringify({ name: file.name, size: file.size }),
  })
  let offset = 0
  onProgress?.(0)
  while (offset < file.size) {
    offset = await sendPiece(file, id, offset)
    onProgress?.(offset / file.size)
  }
  return request(`/media/uploads/${id}/finish/`, {
    method: 'POST',
    body: JSON.stringify({ name: file.name, content_type: file.type }),
  })
}

async function sendPiece(file, id, offset) {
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
    const body = await res.json().catch(() => ({}))
    if (res.ok || res.status === 409) return body.size // 409: the server says where to carry on
    throw new Error(body.detail || `Upload of ${file.name} failed (${res.status}).`)
  }
}
