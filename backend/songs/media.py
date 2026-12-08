"""Uploaded media: receiving files in chunks, deciding what they are, and serving them back.

Browsers send small files in one request. On hosts with writable local storage, larger files
are sent in pieces that are appended to a ".part" file on disk. Finished files go to the media
folder, or to Supabase Storage when that is set up (see settings.STORAGES).
Files in the media folder are served with byte ranges (so videos can seek and loop) and streamed
in chunks; files in Supabase are served by Supabase.
"""
import asyncio
import mimetypes
import os
import re
import time
import uuid
from pathlib import PurePath

from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.core.files import File
from django.core.files.storage import FileSystemStorage
from django.http import Http404, HttpResponse, StreamingHttpResponse
from django.utils._os import safe_join

CHUNK = 1024 * 1024
DIRECT_UPLOAD_MB = 4  # Leaves room for multipart headers under Vercel's default 4.5 MB request cap.
RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")
UPLOAD_ID_RE = re.compile(r"^[0-9a-f]{32}$")
PART_DIR = "uploads"
STALE_PART_SECONDS = 24 * 60 * 60

# Windows' registry often lacks these, so name them explicitly.
TYPES = {
    ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
    ".mkv": "video/x-matroska", ".ogv": "video/ogg", ".avi": "video/x-msvideo", ".wmv": "video/x-ms-wmv",
    ".mpg": "video/mpeg", ".mpeg": "video/mpeg", ".3gp": "video/3gpp", ".ts": "video/mp2t",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif",
    ".webp": "image/webp", ".avif": "image/avif", ".bmp": "image/bmp", ".svg": "image/svg+xml",
    ".ico": "image/x-icon", ".tif": "image/tiff", ".tiff": "image/tiff", ".heic": "image/heic",
    ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2",
}


def content_type_for(name):
    ext = PurePath(name).suffix.lower()
    return TYPES.get(ext) or mimetypes.guess_type(name)[0] or "application/octet-stream"


def screen_extension(header):
    """Choose a playback extension from the file itself for the public screen URL."""
    for prefix, extension in (
        (b"\x89PNG\r\n\x1a\n", ".png"), (b"\xff\xd8\xff", ".jpg"),
        (b"GIF87a", ".gif"), (b"GIF89a", ".gif"), (b"BM", ".bmp"),
        (b"\x1a\x45\xdf\xa3", ".webm"), (b"OggS", ".ogv"),
    ):
        if header.startswith(prefix):
            return extension
    if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
        return ".webp"
    if header[4:8] == b"ftyp":
        box_end = min(len(header), int.from_bytes(header[:4], "big"))
        brands = (header[i:i + 4] for i in range(8, box_end, 4) if i != 12)
        if any(brand in (b"avif", b"avis") for brand in brands):
            return ".avif"
        return ".mov" if header[8:12] == b"qt  " else ".mp4"
    return None


def classify(name, content_type=""):
    """'image', 'video' or 'font' for an uploaded file, or None for anything else."""
    for kind_type in (content_type or "", content_type_for(name)):
        if kind_type.startswith("font/"):
            return "font"
        if kind_type.startswith("image/"):
            return "image"
        if kind_type.startswith("video/"):
            return "video"
    return None


def upload_limit_mb():
    configured = settings.MEDIA_MAX_UPLOAD_MB or None
    if settings.VERCEL_DEPLOYMENT:
        return min(configured or DIRECT_UPLOAD_MB, DIRECT_UPLOAD_MB)
    return configured

def upload_problem(name, size):
    """(status, message) when a file can't be uploaded, else None. size may be unknown (None)."""
    if settings.UPLOADS_DISABLED:
        return 503, "Uploads are unavailable on this host until Supabase Storage is set up."
    limit = upload_limit_mb()
    if limit and size is not None and size > limit * 1024 * 1024:
        return 413, f"“{name}” exceeds the {limit} MB upload limit."
    return None


# ---------- chunked uploads ----------

def _part_dir():
    return os.path.join(settings.MEDIA_ROOT, PART_DIR)


def part_path(upload_id):
    """Path of an unfinished upload, or None for a malformed id."""
    if not UPLOAD_ID_RE.match(upload_id or ""):
        return None
    return os.path.join(_part_dir(), f"{upload_id}.part")


def start_upload():
    folder = _part_dir()
    os.makedirs(folder, exist_ok=True)
    _remove_stale_parts(folder)
    upload_id = uuid.uuid4().hex
    open(part_path(upload_id), "wb").close()
    return upload_id


def _remove_stale_parts(folder):
    """Uploads abandoned for a day (closed browser, lost Wi-Fi) are deleted."""
    cutoff = time.time() - STALE_PART_SECONDS
    for name in os.listdir(folder):
        path = os.path.join(folder, name)
        try:
            if name.endswith(".part") and os.path.getmtime(path) < cutoff:
                os.remove(path)
        except OSError:
            pass


def append_chunk(path, stream):
    with open(path, "ab") as f:
        for block in iter(lambda: stream.read(CHUNK), b""):
            f.write(block)
    return os.path.getsize(path)


class StorageError(Exception):
    """A finished upload could not be saved to Supabase Storage."""


def store_part(path, item, name):
    """Move a finished upload to its final place; returns the storage name for item.file."""
    storage = item.file.storage
    target = storage.get_available_name(item.file.field.generate_filename(item, name))
    if not isinstance(storage, FileSystemStorage):  # Supabase Storage: send it, drop the local copy
        try:
            with open(path, "rb") as f:
                upload = File(f, name=name)
                upload.content_type = item.content_type or content_type_for(name)
                return storage.save(target, upload)
        except Exception as e:  # boto3 raises several kinds; all mean the same to the user
            raise StorageError(str(e)) from e
        finally:
            os.remove(path)
    dest = storage.path(target)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    os.replace(path, dest)
    return target


# ---------- serving ----------

def _parse_range(header, size):
    """(start, end) for a single-range header, None for no/ignored range, or 'bad' when unsatisfiable."""
    match = RANGE_RE.match(header or "")
    if not match or match.groups() == ("", ""):
        return None
    first, last = match.groups()
    if first == "":  # "bytes=-500": the last 500 bytes
        start, end = max(0, size - int(last)), size - 1
    else:
        start = int(first)
        end = min(int(last), size - 1) if last else size - 1
    if start >= size or start > end:
        return "bad"
    return start, end


async def serve_media(request, path):
    try:
        full = safe_join(settings.MEDIA_ROOT, path)
    except SuspiciousFileOperation:
        raise Http404
    if not os.path.isfile(full):
        raise Http404
    size = os.path.getsize(full)

    rng = _parse_range(request.headers.get("Range"), size)
    if rng == "bad":
        return HttpResponse(status=416, headers={"Content-Range": f"bytes */{size}"})
    start, end = rng or (0, size - 1)
    length = max(0, end - start + 1)

    async def body():
        f = await asyncio.to_thread(open, full, "rb")
        try:
            await asyncio.to_thread(f.seek, start)
            left = length
            while left > 0:
                chunk = await asyncio.to_thread(f.read, min(CHUNK, left))
                if not chunk:
                    break
                left -= len(chunk)
                yield chunk
        finally:
            await asyncio.to_thread(f.close)

    response = StreamingHttpResponse(body(), status=206 if rng else 200, content_type=content_type_for(full))
    response["Content-Length"] = str(length)
    response["Accept-Ranges"] = "bytes"
    response["Cache-Control"] = "no-store" if path.startswith("screen/") else "public, max-age=31536000, immutable"
    if rng:
        response["Content-Range"] = f"bytes {start}-{end}/{size}"
    return response
