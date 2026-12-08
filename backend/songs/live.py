"""What is on screen right now.

The server owns the live state so every device (operator, output, stage display,
phone remote) sees the same thing. Single-process hosts use memory, and deployments
with multiple workers share the same snapshot in the database.
"""
import copy
import json
import re
import threading
from uuid import uuid4

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.conf import settings
from django.db import connection, transaction

from .models import LivePresentation, Media, SavedText, Setlist, SetlistItem, Song, TEXT_KIND_VALUES
from .parsing import parse_slides, text_slides

GROUP = "live"
POSTGRES_CHANNEL = "npresenter_live_presentation"
MAX_MESSAGE = 500
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
# A preset key ("sans"), an installed font's family name, or "media:<id>" for an uploaded font.
# Quotes, semicolons and braces are not allowed, so the name is safe inside CSS.
FONT_RE = re.compile(r"^[\w .:&+()-]{1,120}$")
DEFAULT_CUSTOM = {"type": "linear", "from": "#16a34a", "to": "#052e16", "angle": 160}
DEFAULT_LOOK = {
    "fontSize": 5.5,
    "uppercase": False,
    "background": "black",  # a preset key, "custom" to use `custom`, or "media" to use `media`
    "custom": DEFAULT_CUSTOM,
    "media": None,  # {"id", "url", "kind", "name"}; filled in by the server from the upload
    "mediaFit": "cover",
    "mediaLoop": True,
    "mediaSound": False,
    "mediaPaused": False,
    "dim": 0,  # black overlay that keeps lyrics readable on bright backgrounds
    "showLabel": False,
    "animate": False,
    "position": "center",
    "font": "sans",
    "fontUrl": None,  # set by the server for uploaded fonts
    "fontWeight": 600,
    "italic": False,
    "textColor": "#ffffff",
    "align": "center",
    "lineHeight": 1.25,
    "letterSpacing": 0,
    "textEffect": "shadow",
}
SERVER_KEYS = {"fontUrl"}  # clients can't set these directly
LOOK_KEYS = set(DEFAULT_LOOK) - SERVER_KEYS
BOOL_KEYS = {"uppercase", "showLabel", "animate", "italic", "mediaLoop", "mediaSound", "mediaPaused"}
COLOR_KEYS = {"textColor"}
NUMBER_RANGES = {
    "fontSize": (1, 20),
    "dim": (0, 0.8),
    "lineHeight": (0.8, 2.5),
    "letterSpacing": (-0.1, 0.5),
}
MAX_DIM = NUMBER_RANGES["dim"][1]
# Keys limited to a fixed set of values; anything else is ignored.
LOOK_CHOICES = {
    "position": {"top", "center", "bottom"},
    "align": {"left", "center", "right"},
    "textEffect": {"none", "shadow", "outline", "glow"},
    "mediaFit": {"cover", "contain"},
    "fontWeight": {300, 400, 500, 600, 700, 800, 900},
}
CUSTOM_TYPES = {"solid", "linear", "radial"}
# What a song can save as its own look: the background (colour, picture or video) and the
# text style. Not mediaPaused, which is a moment-to-moment control.
SONG_LOOK_KEYS = LOOK_KEYS - {"mediaPaused"}

_lock = threading.Lock()
_INITIAL_STATE = {
    "revision": 0,
    "song": None,  # {"id", "title", "slides"}
    "index": None,  # None when a song is cued but no slide shown yet
    "mode": "clear",  # "live" | "clear" | "black" | "logo" | "media" | "message"
    "screenMedia": None,
    "message": "",
    "service": None,  # {"id", "name", "items": [{"song", "title", "artist"}]}; shared by every device
    "mediaEpoch": 0,  # bumped by "media_restart" so every screen restarts the background video
    "look": copy.deepcopy(DEFAULT_LOOK),
}
_state = None
PRESENTATION_ID = 1
PROCESS_STREAM = uuid4().hex


def stream_id():
    """Revisions in the database survive restarts. In-memory revisions start over."""
    return "shared" if settings.LIVE_STATE_SHARED else PROCESS_STREAM


def _local_state():
    """Called under _lock. The toolbar file survives a single-process server restart."""
    global _state
    if _state is None:
        item = Media.objects.filter(purpose="screen").first()
        _state = copy.deepcopy(_INITIAL_STATE)
        _state["screenMedia"] = _media_info(item) if item else None
    return _state


def snapshot(after_revision=None):
    """Return the current state, or None when a sync client already has it."""
    if settings.LIVE_STATE_SHARED:
        presentation = LivePresentation.objects.filter(pk=PRESENTATION_ID)
        if after_revision is not None:
            return presentation.filter(state__revision__gt=after_revision).values_list("state", flat=True).first()
        state = presentation.values_list("state", flat=True).first()
        return copy.deepcopy(_INITIAL_STATE) if state is None else state
    with _lock:
        state = _local_state()
        if after_revision is not None and state["revision"] <= after_revision:
            return None
        return copy.deepcopy(state)


def _load(song_id):
    song = Song.objects.filter(pk=song_id).first() if _is_number(song_id) else None
    if song is None:
        return None
    return {"id": song.id, "kind": "song", "title": song.title, "slides": parse_slides(song.lyrics),
            "background": song.background}


def _load_item(item_id):
    item = SetlistItem.objects.filter(pk=item_id, kind__in=TEXT_KIND_VALUES).first() if _is_number(item_id) else None
    if item is None:
        return None
    return {"id": f"{item.kind}-{item.id}", "kind": item.kind, "item": item.id, "title": item.title,
            "slides": text_slides(item.kind, item.title, item.text, item.points_on_one_slide),
            "background": item.background}


def _load_saved_text(item_id):
    item = SavedText.objects.filter(pk=item_id).first() if _is_number(item_id) else None
    if item is None:
        return None
    return {"id": f"saved-text-{item.id}", "kind": item.kind, "saved_text": item.id, "title": item.title,
            "slides": text_slides(item.kind, item.title, item.text, item.points_on_one_slide),
            "background": item.background}


def _load_target(msg):
    if msg.get("saved_text_id") is not None:
        return _load_saved_text(msg["saved_text_id"])
    return _load_item(msg["item_id"]) if msg.get("item_id") is not None else _load(msg.get("song_id"))


def _load_service(setlist_id):
    setlist = Setlist.objects.filter(pk=setlist_id).first() if setlist_id else None
    if setlist is None:
        return None
    items = [
        {"id": item.id, "kind": item.kind, "song": item.song_id,
         "title": item.song.title if item.kind == "song" else item.title,
         "artist": item.song.artist if item.kind == "song" else ""}
        for item in setlist.items.select_related("song")
    ]
    return {"id": setlist.id, "name": setlist.name, "items": items}


def _clamp(index, song):
    if not song or not song["slides"]:
        return None
    return max(0, min(int(index), len(song["slides"]) - 1))


def _toggle(s, mode):
    """Turn a full-screen mode on, or back off to the lyrics (or clear if there are none)."""
    if s["mode"] == mode:
        s["mode"] = "live" if s["song"] and s["index"] is not None else "clear"
    else:
        s["mode"] = mode


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _valid_custom(value):
    if not isinstance(value, dict):
        return {}
    out = {}
    if value.get("type") in CUSTOM_TYPES:
        out["type"] = value["type"]
    for key in ("from", "to"):
        if isinstance(value.get(key), str) and HEX_RE.match(value[key]):
            out[key] = value[key].lower()
    if _is_number(value.get("angle")):
        out["angle"] = int(value["angle"]) % 360
    return out


def _look_patch(msg):
    patch = msg.get("look")
    return patch if isinstance(patch, dict) else {}


def _media_info(item):
    return {"id": item.id, "url": item.file.url, "kind": item.kind, "name": item.name}


def _resolve(patch):
    """Database lookups a look patch needs, done before taking the lock."""
    out = {}
    media = patch.get("media")
    if isinstance(media, dict) and _is_number(media.get("id")):
        item = Media.objects.filter(pk=int(media["id"]), purpose="library", kind__in=("image", "video")).first()
        out["media"] = _media_info(item) if item else None
    font = patch.get("font")
    if isinstance(font, str) and font.startswith("media:"):
        key = font.removeprefix("media:")
        item = Media.objects.filter(pk=int(key), kind="font").first() if key.isdigit() else None
        out["fontUrl"] = item.file.url if item else None
    return out


def _apply_look(look, patch, resolved):
    for key, value in patch.items():
        if key not in LOOK_KEYS:
            continue
        if key == "custom":
            look["custom"] = {**look["custom"], **_valid_custom(value)}
        elif key == "media":
            if resolved.get("media"):
                look["media"] = resolved["media"]
        elif key == "font":
            if not isinstance(value, str) or not FONT_RE.match(value):
                continue
            if value.startswith("media:"):
                if not resolved.get("fontUrl"):
                    continue
                look["fontUrl"] = resolved["fontUrl"]
            else:
                look["fontUrl"] = None
            look["font"] = value
        elif key in NUMBER_RANGES:
            if _is_number(value):
                low, high = NUMBER_RANGES[key]
                look[key] = round(max(low, min(float(value), high)), 3)
        elif key in BOOL_KEYS:
            if isinstance(value, bool):
                look[key] = value
        elif key in COLOR_KEYS:
            if isinstance(value, str) and HEX_RE.match(value):
                look[key] = value.lower()
        elif key in LOOK_CHOICES:
            if not isinstance(value, bool) and value in LOOK_CHOICES[key]:
                look[key] = value
        elif key == "background":
            if isinstance(value, str) and 0 < len(value) <= 40:
                look[key] = value


def clean_song_look(data):
    """A saved look, validated, with its uploads looked up. fontUrl is kept so slide
    thumbnails can show an uploaded font. Returns None when it can't be used (for example its
    picture was deleted)."""
    if not isinstance(data, dict):
        return None
    patch = {key: value for key, value in data.items() if key in SONG_LOOK_KEYS}
    look = copy.deepcopy(DEFAULT_LOOK)
    _apply_look(look, patch, _resolve(patch))
    if look["background"] == "media" and not look["media"]:
        return None
    return {key: look[key] for key in SONG_LOOK_KEYS | {"fontUrl"}}


def _song_look(loaded):
    """(patch, resolved) to apply a loaded item's saved look, or None.
    Looks saved before text styles were included only hold background keys; those still work."""
    saved = (loaded or {}).get("background")
    if not isinstance(saved, dict):
        return None
    patch = {key: value for key, value in saved.items() if key in SONG_LOOK_KEYS}
    resolved = _resolve(patch)
    if patch.get("background") == "media" and not resolved.get("media"):
        patch.pop("background", None)  # its picture or video was deleted
        patch.pop("media", None)
    return patch, resolved


def _forget_media(look, media_id):
    """An upload was deleted: stop using it. Returns True if the look changed."""
    changed = False
    if (look.get("media") or {}).get("id") == media_id:
        look["media"] = None
        if look["background"] == "media":
            look["background"] = "black"
        changed = True
    if look["font"] == f"media:{media_id}":
        look["font"], look["fontUrl"] = "sans", None
        changed = True
    return changed


def _target_id(msg):
    saved_text_id = msg.get("saved_text_id")
    if saved_text_id is not None:
        return f"saved-text-{saved_text_id}" if _is_number(saved_text_id) else None
    item_id = msg.get("item_id")
    if item_id is not None:
        kind = "points" if msg.get("item_kind") == "points" else "scripture"
        return f"{kind}-{item_id}" if _is_number(item_id) else None
    song_id = msg.get("song_id")
    return song_id if _is_number(song_id) else None


def _set_slide(state, song, action, index):
    state["song"] = song
    if action == "cue":
        state["index"] = None
        if state["mode"] == "live":
            state["mode"] = "clear"
    else:
        state["index"] = _clamp(index, song)
        state["mode"] = "live"


def _changed(state):
    state["revision"] += 1
    return copy.deepcopy(state)


def _move_shared_slide(step, target, force, index=None):
    """Lock, advance and publish the active slide in one PostgreSQL statement."""
    table = connection.ops.quote_name(LivePresentation._meta.db_table)
    query = f"""
        WITH active AS (
            SELECT id, state, GREATEST(0, LEAST(
                jsonb_array_length(state #> '{{song,slides}}') - 1,
                COALESCE(%s::integer, COALESCE((state ->> 'index')::integer, -1) + %s)
            )) AS slide_index
            FROM {table}
            WHERE id = %s
              AND jsonb_array_length(state #> '{{song,slides}}') > 0
              AND (%s::jsonb IS NULL OR state #> '{{song,id}}' = %s::jsonb)
            FOR UPDATE
        ), updated AS (
            UPDATE {table} AS presentation
            SET state = active.state || jsonb_build_object(
                'index', active.slide_index,
                'mode', 'live',
                'revision', (active.state ->> 'revision')::bigint + 1
            )
            FROM active
            WHERE presentation.id = active.id
              AND (%s OR active.state ->> 'mode' IS DISTINCT FROM 'live'
                   OR (active.state ->> 'index')::integer IS DISTINCT FROM active.slide_index)
            RETURNING presentation.state
        )
        SELECT state::text, pg_notify(%s, '') FROM updated
    """
    target_json = json.dumps(target) if target is not None else None
    with connection.cursor() as cursor:
        cursor.execute(query, [index, step, PRESENTATION_ID, target_json, target_json, force, POSTGRES_CHANNEL])
        result = cursor.fetchone()
    return json.loads(result[0]) if result else None


def apply(msg):
    """Apply a command and return its new snapshot, or None if it changed nothing."""
    if not settings.LIVE_STATE_SHARED:
        with _lock:
            return _apply(msg, _local_state())

    action = msg.get("action")
    if connection.vendor == "postgresql" and action in ("next", "prev", "goto"):
        target = _target_id(msg)
        if action != "goto" or target is not None:
            switching_allowed = target is not None and action != "prev"
            index = min(max(0, int(msg.get("index", 0))), 2**31 - 1) if action == "goto" else None
            moved = _move_shared_slide(1 if action == "next" else -1, target, switching_allowed, index)
            if moved is not None or not switching_allowed:
                return moved
            # Starting another song still loads its slides and saved design.

    with transaction.atomic():
        # Lock the shared row from loading it through saving the next revision.
        presentation = _locked_presentation()
        state = _apply(msg, copy.deepcopy(presentation.state))
        if state is not None:
            _save_presentation(presentation, state)
        return state


def _locked_presentation():
    presentation, _ = LivePresentation.objects.select_for_update().get_or_create(
        pk=PRESENTATION_ID, defaults={"state": _INITIAL_STATE},
    )
    return presentation


def _save_presentation(presentation, state):
    presentation.state = state
    presentation.save(update_fields=["state"])
    if connection.vendor == "postgresql":
        # PostgreSQL delivers this only if and when the snapshot commits.
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_notify(%s, '')", [POSTGRES_CHANNEL])


def replace_screen_media(item):
    """Publish the stored file and retire its predecessor in the same database transaction."""
    with _lock:
        with transaction.atomic():
            presentation = _locked_presentation() if settings.LIVE_STATE_SHARED else None
            current = presentation.state if presentation else _local_state()
            Media.objects.filter(purpose="screen").update(purpose="retired")
            item.save(force_insert=True)
            state = _changed({**current, "mode": "media", "screenMedia": _media_info(item)})
            if presentation:
                _save_presentation(presentation, state)
        if not presentation:
            current.update(state)
    return state


def _apply(msg, s):
    action = msg.get("action")
    loaded = service = song_look = None
    resolved = {}
    target_id = _target_id(msg)
    targeted_next = action == "next" and target_id is not None
    if action in ("goto", "cue") or targeted_next:
        # Slide taps for the loaded item use its in-memory slides. Editing it
        # refreshes those slides through the existing reload actions.
        current = s["song"]
        if current and current["id"] == target_id:
            index = msg.get("index", 0)
            if targeted_next:
                index = 0 if s["index"] is None else s["index"] + 1
            _set_slide(s, current, action, index)
            return _changed(s)
        loaded = _load_target(msg)
        song_look = _song_look(loaded)
    elif action == "reload":
        loaded = _load(msg.get("song_id"))
    elif action == "item_reload":
        current = s["song"]
        if not current or current.get("item") is None:
            return None
        loaded = _load_item(current["item"])
    elif action == "saved_text_reload":
        current = s["song"]
        item_id = msg.get("saved_text_id")
        if item_id is None or not current or current.get("saved_text") != item_id:
            return None
        loaded = _load_saved_text(item_id)
    elif action == "service":
        service = _load_service(msg.get("id"))
    elif action == "look":
        resolved = _resolve(_look_patch(msg))
    elif action == "service_reload":
        current = s["service"]
        if not current or msg.get("id") not in (None, current["id"]):
            return None
        service = _load_service(current["id"])

    if action in ("goto", "cue") or targeted_next:
        if loaded is None or not loaded["slides"]:
            return None
        switching = not s["song"] or s["song"]["id"] != loaded["id"]
        index = msg.get("index", 0)
        if targeted_next:
            index = 0 if switching or s["index"] is None else s["index"] + 1
        _set_slide(s, loaded, action, index)
        # An item with a saved look brings it along when it goes up.
        if switching and song_look:
            _apply_look(s["look"], *song_look)
    elif action in ("item_reload", "saved_text_reload", "reload"):
        if action == "reload" and (not s["song"] or s["song"]["id"] != msg.get("song_id")):
            return None
        if loaded is None or not loaded["slides"]:
            s["song"], s["index"] = None, None
            if s["mode"] == "live":
                s["mode"] = "clear"
        else:
            s["song"] = loaded
            if s["index"] is not None:
                s["index"] = _clamp(s["index"], loaded)
    elif action in ("next", "prev"):
        if not s["song"] or not s["song"]["slides"]:
            return None
        if target_id is not None and target_id != s["song"]["id"]:
            return None
        step = 1 if action == "next" else -1
        start = -1 if s["index"] is None else s["index"]
        new = _clamp(start + step, s["song"])
        if new == s["index"] and s["mode"] == "live":
            return None
        s["index"] = new
        s["mode"] = "live"
    elif action == "clear":
        s["mode"] = "clear"
    elif action == "black":
        _toggle(s, "black")
    elif action == "logo":
        _toggle(s, "logo")
    elif action == "media" and s.get("screenMedia"):
        _toggle(s, "media")
    elif action == "message":
        text = str(msg.get("text") or "").strip()[:MAX_MESSAGE]
        if not text:
            return None
        s["message"] = text
        s["mode"] = "message"
    elif action == "look":
        _apply_look(s["look"], _look_patch(msg), resolved)
    elif action == "media_restart":
        s["mediaEpoch"] += 1
    elif action == "media_removed":
        if not _forget_media(s["look"], msg.get("id")):
            return None
    elif action in ("service", "service_reload"):
        if s["service"] == service:
            return None
        s["service"] = service
    else:
        return None
    return _changed(s)


def broadcast(state):
    async_to_sync(get_channel_layer().group_send)(GROUP, {"type": "live.state", "state": state})


def apply_and_broadcast(msg):
    state = apply(msg)
    if state is not None:
        broadcast(state)
    return state
