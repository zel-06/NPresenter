import json
import logging
import os
import socket

from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from django.db import DatabaseError, transaction
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_http_methods, require_POST
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from . import live, media, online
from .models import Media, SavedText, Setlist, SetlistItem, Song, TEXT_KIND_VALUES
from .parsing import format_for_slides, text_slides
from .serializers import (
    BackgroundField, MediaSerializer, SavedTextListSerializer, SavedTextSerializer,
    SetlistSerializer, SongListSerializer, SongSerializer, clean_items, item_data,
)

logger = logging.getLogger(__name__)


@never_cache
@require_GET
def live_state(request):
    return JsonResponse({"state": live.snapshot(), "stream": live.stream_id()})


class SongViewSet(viewsets.ModelViewSet):
    def get_queryset(self):
        qs = Song.objects.all()
        q = self.request.query_params.get("q")
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(artist__icontains=q) | Q(lyrics__icontains=q))
        return qs

    def get_serializer_class(self):
        return SongListSerializer if self.action == "list" else SongSerializer

    # Keep the screen (and the shared service list) in sync when a song is edited or deleted.
    def perform_update(self, serializer):
        song = serializer.save()
        live.apply_and_broadcast({"action": "reload", "song_id": song.id})
        live.apply_and_broadcast({"action": "service_reload"})

    def perform_destroy(self, instance):
        song_id = instance.id
        instance.delete()
        live.apply_and_broadcast({"action": "reload", "song_id": song_id})
        live.apply_and_broadcast({"action": "service_reload"})

    @action(detail=False, methods=["get"])
    def export(self, request):
        """The whole library as one JSON backup file."""
        songs = Song.objects.order_by("title").values("title", "artist", "lyrics")
        return Response({"app": "NPresenter", "version": 1, "songs": list(songs)})

    @action(detail=False, methods=["post"], url_path="import")
    def import_songs(self, request):
        """Add songs from a backup. Songs already in the library (same title and artist) are skipped."""
        data = request.data
        items = data.get("songs") if isinstance(data, dict) else data
        if not isinstance(items, list):
            return Response({"detail": "This is not an NPresenter backup file."}, status=status.HTTP_400_BAD_REQUEST)
        existing = {(t.lower(), a.lower()) for t, a in Song.objects.values_list("title", "artist")}
        new = []
        for item in items:
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or "").strip()[:200]
            artist = str(item.get("artist") or "").strip()[:200]
            key = (title.lower(), artist.lower())
            if not title or key in existing:
                continue
            existing.add(key)
            new.append(Song(title=title, artist=artist, lyrics=str(item.get("lyrics") or "")))
        Song.objects.bulk_create(new)
        return Response({"added": len(new), "skipped": len(items) - len(new)})


class SavedTextViewSet(viewsets.ModelViewSet):
    def get_queryset(self):
        queryset = SavedText.objects.all()
        if self.action == "list":
            kind = self.request.query_params.get("kind")
            query = self.request.query_params.get("q", "").strip()
            if kind:
                queryset = queryset.filter(kind=kind)
            if query:
                queryset = queryset.filter(Q(title__icontains=query) | Q(text__icontains=query))
        return queryset

    def get_serializer_class(self):
        return SavedTextListSerializer if self.action == "list" else SavedTextSerializer

    def perform_update(self, serializer):
        item = serializer.save()
        live.apply_and_broadcast({"action": "saved_text_reload", "saved_text_id": item.id})

    def perform_destroy(self, instance):
        item_id = instance.id
        instance.delete()
        live.apply_and_broadcast({"action": "saved_text_reload", "saved_text_id": item_id})


class SetlistViewSet(viewsets.ModelViewSet):
    queryset = Setlist.objects.prefetch_related("items__song")
    serializer_class = SetlistSerializer

    # Phones show the chosen service from the live state, so push edits to them; a scripture
    # that is on screen follows its edits too.
    def _changed(self, setlist_id):
        live.apply_and_broadcast({"action": "service_reload", "id": setlist_id})
        live.apply_and_broadcast({"action": "item_reload"})

    def perform_update(self, serializer):
        self._changed(serializer.save().id)

    def perform_destroy(self, instance):
        setlist_id = instance.id
        instance.delete()
        self._changed(setlist_id)

    @action(detail=True, methods=["post"], url_path="items")
    def add_item(self, request, pk=None):
        """Append a song or a text entry to the service."""
        setlist = self.get_object()
        data = clean_items([dict(request.data)])[0]
        item = SetlistItem.objects.create(
            setlist=setlist, position=setlist.items.count(), kind=data["kind"],
            song_id=data["song"], title=data["title"], text=data["text"],
            points_on_one_slide=data.get("points_on_one_slide", False),
            background=data.get("background"),
        )
        self._changed(setlist.id)
        saved = SetlistSerializer(Setlist.objects.get(pk=setlist.pk)).data
        return Response({**saved, "added_item": item_data(item)}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["patch"], url_path=r"items/(?P<item_id>\d+)/design")
    def update_item_design(self, request, pk=None, item_id=None):
        setlist = self.get_object()
        item = get_object_or_404(setlist.items.filter(kind__in=TEXT_KIND_VALUES), pk=item_id)
        if "background" not in request.data:
            raise serializers.ValidationError({"background": "A design is required."})
        item.background = BackgroundField(allow_null=True).run_validation(request.data["background"])
        item.save(update_fields=["background"])
        self._changed(setlist.id)
        return Response(SetlistSerializer(Setlist.objects.get(pk=setlist.pk)).data)


class MediaViewSet(mixins.ListModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """Background images and videos, and lyric fonts."""

    queryset = Media.objects.filter(purpose="library")
    serializer_class = MediaSerializer

    def create(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            return Response({"detail": "No file was sent."}, status=status.HTTP_400_BAD_REQUEST)
        problem = media.upload_problem(upload.name, upload.size)
        if problem:
            return Response({"detail": problem[1]}, status=problem[0])
        data, code = _save_upload(upload.name, upload.content_type, upload.size,
                                  request.data.get("purpose") == "screen", upload=upload)
        return Response(data, status=code)

    def perform_destroy(self, instance):
        media_id = instance.id
        instance.file.delete(save=False)
        instance.delete()
        live.apply_and_broadcast({"action": "media_removed", "id": media_id})


def _remove_retired_screen_files():
    # A storage outage leaves a hidden row that the next cleanup can retry.
    for item in Media.objects.filter(purpose="retired"):
        try:
            item.file.delete(save=False)
            item.delete()
        except (BotoCoreError, ClientError, OSError):
            logger.exception("Could not remove retired screen media %s", item.pk)


def _save_upload(name, content_type, size, screen, *, upload=None, part=None):
    storage_name = name
    if screen:
        if part:
            with open(part, "rb") as staged:
                header = staged.read(128)
        else:
            header = upload.read(128)
            upload.seek(0)
        extension = media.screen_extension(header)
        if not extension:
            if part:
                os.remove(part)
            return {"detail": "Choose a supported image, animated GIF, or video."}, 400
        storage_name = "screen" + extension
        content_type = media.content_type_for(storage_name)
        if upload:
            upload.content_type = content_type
    kind = media.classify(storage_name, content_type)
    if kind is None:
        if part:
            os.remove(part)
        return {"detail": f"{name} is not an image, video or font file."}, 400
    item = Media(name=name[:255], kind=kind, content_type=(content_type or "")[:120], size=size,
                 purpose="screen" if screen else "library")
    try:
        if part:
            item.file.name = media.store_part(part, item, storage_name)
        else:
            item.file.save(storage_name, upload, save=False)
    except (media.StorageError, BotoCoreError, ClientError, OSError):
        logger.exception("Could not save an uploaded media file")
        return {"detail": f"“{name}” could not be saved to storage. Please try again."}, 502
    try:
        if screen:
            state = live.replace_screen_media(item)
        else:
            item.save()
    except DatabaseError:
        logger.exception("Could not register an uploaded file")
        item.file.delete(save=False)
        return {"detail": "The file could not be saved. Please try again."}, 503
    if screen:
        transaction.on_commit(lambda: live.broadcast(state), robust=True)
        transaction.on_commit(_remove_retired_screen_files, robust=True)
    return MediaSerializer(item).data, 201


# Chunked uploads on hosts with writable local storage: start, append pieces in order, finish.

EXPIRED = "This upload has expired. Please upload the file again."


@csrf_exempt
@never_cache
@require_http_methods(["GET", "POST"])
def upload_start(request):
    if request.method == "GET":
        _remove_retired_screen_files()
        return JsonResponse({"max_upload_mb": media.upload_limit_mb(), "direct_upload_mb": media.DIRECT_UPLOAD_MB})
    # The browser says what is coming, so a file that can't be kept is refused before it is sent.
    try:
        data = json.loads(request.body or b"{}")
    except ValueError:
        data = {}
    size = data.get("size") if isinstance(data.get("size"), int) else None
    problem = media.upload_problem(str(data.get("name") or "This file")[:255], size)
    if problem:
        return JsonResponse({"detail": problem[1]}, status=problem[0])
    if settings.VERCEL_DEPLOYMENT:
        return JsonResponse({"detail": "Reload the page to upload the file in a single request."}, status=400)
    try:
        upload_id = media.start_upload()
    except OSError:
        logger.exception("Could not allocate temporary storage for an upload")
        return JsonResponse({
            "detail": "The upload could not start because temporary storage is unavailable on the server.",
        }, status=503)
    return JsonResponse({"id": upload_id}, status=201)


@csrf_exempt
@require_http_methods(["PUT"])
def upload_chunk(request, upload_id):
    path = media.part_path(upload_id)
    if not path or not os.path.isfile(path):
        return JsonResponse({"detail": EXPIRED}, status=404)
    try:
        offset = int(request.GET.get("offset", "0"))
    except ValueError:
        return JsonResponse({"detail": "Bad offset."}, status=400)
    size = os.path.getsize(path)
    if offset != size:
        # A piece was lost or sent twice; the browser carries on from `size`.
        return JsonResponse({"detail": "Out of order.", "size": size}, status=409)
    size = media.append_chunk(path, request)
    problem = media.upload_problem("This file", size)  # in case the browser didn't say its size
    if problem:
        os.remove(path)
        return JsonResponse({"detail": problem[1]}, status=problem[0])
    return JsonResponse({"size": size})


@csrf_exempt
@require_POST
def upload_finish(request, upload_id):
    path = media.part_path(upload_id)
    if not path or not os.path.isfile(path):
        return JsonResponse({"detail": EXPIRED}, status=404)
    try:
        data = json.loads(request.body or b"{}")
    except ValueError:
        data = {}
    name = str(data.get("name") or "upload")[:255]
    content_type = str(data.get("content_type") or "")[:120]
    size = os.path.getsize(path)
    if data.get("size", size) != size:
        return JsonResponse({"detail": "The upload is incomplete. Please try again."}, status=400)
    result, code = _save_upload(name, content_type, size, data.get("purpose") == "screen", part=path)
    return JsonResponse(result, status=code)


def _lan_ips():
    ips = []
    try:
        # No packets are sent; this just asks the OS which interface routes outward.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            ips.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip not in ips and not ip.startswith("127."):
                ips.append(ip)
    except OSError:
        pass
    return ips


@api_view(["GET"])
def network(request):
    return Response({"ips": _lan_ips()})


@api_view(["POST"])
def format_lyrics(request):
    """Re-flow pasted lyrics into slides of N lines (used by the song editor)."""
    kind = request.data.get("kind")
    if kind in TEXT_KIND_VALUES:
        title = str(request.data.get("title") or "").strip()[:200]
        text = str(request.data.get("text") or "").strip()[:20000]
        return Response({
            "slides": text_slides(kind, title, text, request.data.get("points_on_one_slide") is True),
        })
    try:
        lines = int(request.data.get("lines_per_slide", 2))
    except (TypeError, ValueError):
        lines = 2
    return Response({"lyrics": format_for_slides(str(request.data.get("lyrics") or ""), lines)})


@api_view(["GET"])
def online_search(request):
    q = request.query_params.get("q", "").strip()
    if len(q) < 2:
        return Response([])
    try:
        return Response(online.search(q))
    except online.OnlineError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)


@api_view(["GET"])
def online_track(request):
    try:
        return Response(online.fetch(request.query_params.get("id", "")))
    except online.OnlineError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)


@api_view(["POST"])
def online_import(request):
    try:
        track = online.fetch(request.data.get("id", ""))
    except online.OnlineError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    song = Song.objects.create(
        title=track["title"][:200],
        artist=track["artist"][:200],
        lyrics=format_for_slides(track["lyrics"], request.data.get("lines_per_slide", 2)),
    )
    return Response(SongSerializer(song).data, status=status.HTTP_201_CREATED)
