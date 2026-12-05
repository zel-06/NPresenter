from django.db import transaction
from rest_framework import serializers

from .models import Media, SavedText, Setlist, SetlistItem, Song, TEXT_KIND_VALUES
from . import live
from .parsing import parse_slides, text_slides


class BackgroundField(serializers.JSONField):
    def to_internal_value(self, data):
        cleaned = live.clean_song_look(super().to_internal_value(data))
        if cleaned is None:
            raise serializers.ValidationError("That look can't be saved (was its picture or video deleted?).")
        return cleaned


class SongSerializer(serializers.ModelSerializer):
    slides = serializers.SerializerMethodField()
    background = BackgroundField(required=False, allow_null=True)

    class Meta:
        model = Song
        fields = ["id", "title", "artist", "lyrics", "slides", "background", "updated_at"]

    def get_slides(self, obj):
        return parse_slides(obj.lyrics)


class SongListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Song
        fields = ["id", "title", "artist", "background"]


class SavedTextListSerializer(serializers.ModelSerializer):
    class Meta:
        model = SavedText
        fields = ["id", "kind", "title"]


class SavedTextSerializer(serializers.ModelSerializer):
    slides = serializers.SerializerMethodField()
    background = BackgroundField(required=False, allow_null=True)

    class Meta:
        model = SavedText
        fields = ["id", "kind", "title", "text", "points_on_one_slide", "slides", "background"]

    def get_slides(self, obj):
        return text_slides(obj.kind, obj.title, obj.text, obj.points_on_one_slide)


def item_data(item):
    if item.kind != "song":
        return {
            "id": item.id, "kind": item.kind, "song": None, "title": item.title, "artist": "",
            "text": item.text, "points_on_one_slide": item.points_on_one_slide,
            "slides": text_slides(item.kind, item.title, item.text, item.points_on_one_slide),
            "background": item.background,
        }
    return {"id": item.id, "kind": "song", "song": item.song_id, "title": item.song.title, "artist": item.song.artist}


def _int_or_none(value):
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def clean_items(items):
    """Validate song and text items, each with an optional ID."""
    if not isinstance(items, list):
        raise serializers.ValidationError("Items must be a list.")
    cleaned, song_ids = [], set()
    for raw in items:
        if not isinstance(raw, dict):
            raise serializers.ValidationError("Each item must be an object.")
        kind = raw.get("kind", "song")
        if kind in TEXT_KIND_VALUES:
            title = str(raw.get("title") or "").strip()[:200]
            if not title:
                message = ("A scripture needs a reference, for example John 3:16."
                           if kind == "scripture" else "Speaker key points need a title.")
                raise serializers.ValidationError(message)
            entry = {"id": _int_or_none(raw.get("id")), "kind": kind, "song": None,
                     "title": title, "text": str(raw.get("text") or "").strip()[:20000]}
            if kind == "points" and "points_on_one_slide" in raw:
                entry["points_on_one_slide"] = serializers.BooleanField().run_validation(raw["points_on_one_slide"])
            if "background" in raw:
                entry["background"] = BackgroundField(allow_null=True).run_validation(raw["background"])
            cleaned.append(entry)
        else:
            song = _int_or_none(raw.get("song"))
            if song is None:
                raise serializers.ValidationError("Each song item needs a song id.")
            song_ids.add(song)
            cleaned.append({"id": _int_or_none(raw.get("id")), "kind": "song", "song": song, "title": "", "text": ""})
    missing = sorted(song_ids - set(Song.objects.filter(pk__in=song_ids).values_list("pk", flat=True)))
    if missing:
        raise serializers.ValidationError(f"Unknown song id(s): {missing}")
    return cleaned


class SetlistSerializer(serializers.ModelSerializer):
    """Items are read as a list. Write the whole list at once with `items` (or just songs with `song_ids`).
    Items sent back with their "id" keep it, so text slides on screen stay linked."""

    items = serializers.SerializerMethodField()
    song_ids = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)
    write_items = serializers.JSONField(write_only=True, required=False, source="items_in")

    class Meta:
        model = Setlist
        fields = ["id", "name", "date", "items", "song_ids", "write_items", "updated_at"]

    def to_internal_value(self, data):
        # Accept "items" on write while keeping "items" the read-only list on read.
        if hasattr(data, "get") and "items" in data:
            data = {**data, "write_items": data["items"]}
        return super().to_internal_value(data)

    def get_items(self, obj):
        return [item_data(item) for item in obj.items.select_related("song")]

    def validate_song_ids(self, ids):
        clean_items([{"song": i} for i in ids])
        return ids

    def validate_write_items(self, items):
        return clean_items(items)

    def _items(self, validated_data):
        items = validated_data.pop("items_in", None)
        ids = validated_data.pop("song_ids", None)
        if items is None and ids is not None:
            items = clean_items([{"song": i} for i in ids])
        return items

    def _set_items(self, setlist, items):
        existing = {item.id: item for item in setlist.items.all()}
        keep = []
        for n, data in enumerate(items):
            item = existing.pop(data["id"], None) or SetlistItem(setlist=setlist)
            item.position, item.kind, item.song_id = n, data["kind"], data["song"]
            item.title, item.text = data["title"], data["text"]
            if item.kind == "points":
                item.points_on_one_slide = data.get("points_on_one_slide", item.points_on_one_slide)
            else:
                item.points_on_one_slide = False
            fields = ["position", "kind", "song", "title", "text", "points_on_one_slide"]
            if "background" in data or item.kind == "song":
                item.background = data.get("background")
                fields.append("background")
            item.save(update_fields=fields if item.pk else None)
            keep.append(item.id)
        setlist.items.exclude(id__in=keep).delete()

    @transaction.atomic
    def create(self, validated_data):
        items = self._items(validated_data) or []
        setlist = super().create(validated_data)
        self._set_items(setlist, items)
        return setlist

    @transaction.atomic
    def update(self, instance, validated_data):
        items = self._items(validated_data)
        instance = super().update(instance, validated_data)
        if items is not None:
            self._set_items(instance, items)
        return instance


class MediaSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = Media
        fields = ["id", "name", "kind", "url", "size", "content_type", "created_at"]

    def get_url(self, obj):
        return obj.file.url
