"""Search and fetch lyrics from free online lyrics services.

LRCLIB (https://lrclib.net) is tried first; if it is down, lyrics.ovh is used instead.
Track ids carry their source: "lrclib:123" or "ovh:<artist>/<title>" (URL-encoded parts).

Displaying song lyrics in public usually needs a licence (e.g. CCLI); that is up to the user.
"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request

HEADERS = {"User-Agent": "NPresenter/1.0 (Northpraise church lyrics app)"}
RETRIES = 2


class OnlineError(Exception):
    pass


def _get_json(url, timeout=10):
    """GET JSON, retrying briefly on 5xx and network errors."""
    last = None
    for attempt in range(RETRIES + 1):
        req = urllib.request.Request(url, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return json.load(res)
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code < 500:
                break  # 404 and friends won't fix themselves
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            last = exc
        if attempt < RETRIES:
            time.sleep(0.6 * (attempt + 1))
    raise OnlineError(_describe(last))


def _describe(exc):
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code == 404:
            return "Lyrics not found for this song."
        if exc.code >= 500:
            return f"The online lyrics service is busy right now ({exc.code}). Try again in a minute."
        return f"Online lyrics service error ({exc.code})."
    return "Cannot reach the online lyrics service. Check the internet connection."


# ---------- LRCLIB ----------

def _lrclib_item(item):
    return {
        "id": f"lrclib:{item['id']}",
        "title": item.get("trackName") or "",
        "artist": item.get("artistName") or "",
        "album": item.get("albumName") or "",
        "lyrics": (item.get("plainLyrics") or "").strip(),
        "source": "LRCLIB",
    }


def _lrclib_search(query):
    data = _get_json("https://lrclib.net/api/search?" + urllib.parse.urlencode({"q": query}))
    return [r for r in map(_lrclib_item, data) if r["lyrics"]]


def _lrclib_fetch(track_id):
    return _lrclib_item(_get_json(f"https://lrclib.net/api/get/{int(track_id)}"))


# ---------- lyrics.ovh (fallback) ----------

def _ovh_id(artist, title):
    return "ovh:" + urllib.parse.quote(artist, safe="") + "/" + urllib.parse.quote(title, safe="")


def _ovh_search(query):
    data = _get_json("https://api.lyrics.ovh/suggest/" + urllib.parse.quote(query))
    out = []
    for item in data.get("data", []):
        artist = (item.get("artist") or {}).get("name") or ""
        title = item.get("title") or ""
        if artist and title:
            out.append({
                "id": _ovh_id(artist, title),
                "title": title,
                "artist": artist,
                "album": (item.get("album") or {}).get("title") or "",
                "lyrics": "",  # fetched when the user opens the result
                "source": "lyrics.ovh",
            })
    return out


def _ovh_fetch(key):
    artist, _, title = key.partition("/")
    artist, title = urllib.parse.unquote(artist), urllib.parse.unquote(title)
    url = f"https://api.lyrics.ovh/v1/{urllib.parse.quote(artist, safe='')}/{urllib.parse.quote(title, safe='')}"
    lyrics = (_get_json(url, timeout=15).get("lyrics") or "").replace("\r\n", "\n").strip()
    first, _, rest = lyrics.partition("\n")
    if first.lower().startswith("paroles de la chanson"):  # header some entries carry
        lyrics = rest.strip()
    return {"id": _ovh_id(artist, title), "title": title, "artist": artist, "album": "",
            "lyrics": lyrics, "source": "lyrics.ovh"}


# ---------- public ----------

def search(query):
    try:
        results = _lrclib_search(query)
    except OnlineError as primary:
        try:
            results = _ovh_search(query)
        except OnlineError:
            raise primary
    seen, out = set(), []
    for r in results:
        key = (r["title"].lower(), r["artist"].lower())
        if key not in seen:
            seen.add(key)
            out.append(r)
    return out[:25]


def fetch(track_id):
    source, _, key = str(track_id).partition(":")
    try:
        if source == "lrclib":
            r = _lrclib_fetch(key)
        elif source == "ovh":
            r = _ovh_fetch(key)
        else:
            raise OnlineError("Unknown song id.")
    except ValueError as exc:
        raise OnlineError("Unknown song id.") from exc
    if not r["lyrics"]:
        raise OnlineError("This song has no lyrics in the online database.")
    return r
