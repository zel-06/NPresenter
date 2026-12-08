import os
import tempfile
from unittest import mock

from django.core.files.storage import InMemoryStorage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, TransactionTestCase, override_settings
from rest_framework.test import APIClient

from . import live, media
from .models import LivePresentation, Media, Setlist, Song
from .parsing import format_for_slides, parse_slides


class FormatForSlidesTests(TestCase):
    def test_chunks_long_stanzas(self):
        text = format_for_slides("a\nb\nc\nd\ne\n\nf", lines_per_slide=2)
        self.assertEqual(text, "a\nb\n\nc\nd\n\ne\n\nf")

    def test_keeps_section_labels_attached(self):
        text = format_for_slides("Chorus\nx\ny\nz", lines_per_slide=2)
        slides = parse_slides(text)
        self.assertEqual([s["label"] for s in slides], ["Chorus", "Chorus"])
        self.assertEqual(slides[0]["text"], "x\ny")


class LiveStateTests(TestCase):
    def setUp(self):
        self.song = Song.objects.create(title="T", lyrics="a\n\nb\n\nc")
        live.apply({"action": "clear"})

    def test_goto_next_prev_clamps(self):
        s = live.apply({"action": "goto", "song_id": self.song.id, "index": 2})
        self.assertEqual((s["index"], s["mode"]), (2, "live"))
        self.assertIsNone(live.apply({"action": "next"}))  # already last
        self.assertEqual(live.apply({"action": "prev"})["index"], 1)

    def test_fast_selection_reuses_loaded_slides_and_applies_each_next(self):
        other = Song.objects.create(title="Next song", lyrics="first\n\nsecond\n\nthird")
        live.apply({"action": "goto", "song_id": self.song.id, "index": 1})
        first = live.apply({"action": "next", "song_id": other.id})
        self.assertEqual((first["song"]["id"], first["index"]), (other.id, 0))
        with self.assertNumQueries(0):
            second = live.apply({"action": "next", "song_id": other.id})
            third = live.apply({"action": "goto", "song_id": other.id, "index": 2})
        self.assertEqual((second["index"], third["index"]), (1, 2))
        self.assertLess(second["revision"], third["revision"])

    def test_black_toggles_back_to_live(self):
        live.apply({"action": "goto", "song_id": self.song.id, "index": 0})
        self.assertEqual(live.apply({"action": "black"})["mode"], "black")
        self.assertEqual(live.apply({"action": "black"})["mode"], "live")

    def test_logo_toggles(self):
        live.apply({"action": "goto", "song_id": self.song.id, "index": 0})
        self.assertEqual(live.apply({"action": "logo"})["mode"], "logo")
        self.assertEqual(live.apply({"action": "logo"})["mode"], "live")

    def test_message_shows_and_next_returns_to_lyrics(self):
        live.apply({"action": "goto", "song_id": self.song.id, "index": 0})
        s = live.apply({"action": "message", "text": "  Welcome!  "})
        self.assertEqual((s["mode"], s["message"]), ("message", "Welcome!"))
        self.assertIsNone(live.apply({"action": "message", "text": "   "}))
        self.assertEqual(live.apply({"action": "next"})["mode"], "live")

    def test_deleting_live_song_keeps_message_on_screen(self):
        live.apply({"action": "goto", "song_id": self.song.id, "index": 0})
        live.apply({"action": "message", "text": "Hi"})
        song_id = self.song.id
        self.song.delete()
        s = live.apply({"action": "reload", "song_id": song_id})
        self.assertEqual((s["song"], s["mode"]), (None, "message"))

    def test_look_ignores_unknown_keys_and_values(self):
        s = live.apply({"action": "look", "look": {"background": "forest", "evil": 1, "position": "bottom"}})
        self.assertEqual(s["look"]["background"], "forest")
        self.assertEqual(s["look"]["position"], "bottom")
        self.assertNotIn("evil", s["look"])
        s = live.apply({"action": "look", "look": {"position": "sideways", "font": "serif"}})
        self.assertEqual((s["look"]["position"], s["look"]["font"]), ("bottom", "serif"))


    def test_cue_loads_song_without_showing_it(self):
        live.apply({"action": "goto", "song_id": self.song.id, "index": 1})
        other = Song.objects.create(title="U", lyrics="x\n\ny")
        s = live.apply({"action": "cue", "song_id": other.id})
        self.assertEqual((s["song"]["id"], s["index"], s["mode"]), (other.id, None, "clear"))
        s = live.apply({"action": "next"})
        self.assertEqual((s["index"], s["mode"]), (0, "live"))

    def test_cue_keeps_logo_on_screen(self):
        live.apply({"action": "logo"})
        s = live.apply({"action": "cue", "song_id": self.song.id})
        self.assertEqual(s["mode"], "logo")

    def test_custom_background_is_validated(self):
        s = live.apply({"action": "look", "look": {
            "background": "custom",
            "custom": {"type": "radial", "from": "#ABCDEF", "to": "red", "angle": 400},
            "dim": 5,
        }})
        self.assertEqual(s["look"]["custom"]["type"], "radial")
        self.assertEqual(s["look"]["custom"]["from"], "#abcdef")
        self.assertEqual(s["look"]["custom"]["to"], live.DEFAULT_CUSTOM["to"])  # "red" rejected
        self.assertEqual(s["look"]["custom"]["angle"], 40)
        self.assertEqual(s["look"]["dim"], live.MAX_DIM)


class SharedServiceTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.song = Song.objects.create(title="A", lyrics="a")
        self.setlist = Setlist.objects.create(name="Sunday")
        self.setlist.items.create(song=self.song, position=0)

    def test_select_and_follow_edits(self):
        s = live.apply({"action": "service", "id": self.setlist.id})
        item = self.setlist.items.get()
        self.assertEqual(s["service"]["items"],
                         [{"id": item.id, "kind": "song", "song": self.song.id, "title": "A", "artist": ""}])
        self.client.patch(f"/api/setlists/{self.setlist.id}/", {"name": "Sunday AM", "song_ids": []}, format="json")
        s = live.snapshot()
        self.assertEqual((s["service"]["name"], s["service"]["items"]), ("Sunday AM", []))
        self.client.delete(f"/api/setlists/{self.setlist.id}/")
        self.assertIsNone(live.snapshot()["service"])


class ParseSlidesTests(TestCase):
    def test_labels_carry_forward(self):
        slides = parse_slides("[Verse 1]\na\nb\n\nc\n\nChorus:\nd")
        self.assertEqual([s["label"] for s in slides], ["Verse 1", "Verse 1", "Chorus"])
        self.assertEqual(slides[0]["text"], "a\nb")
        self.assertEqual(slides[2]["group"], "chorus")

    def test_label_only_block(self):
        slides = parse_slides("Bridge\n\nline one")
        self.assertEqual(len(slides), 1)
        self.assertEqual(slides[0]["label"], "Bridge")

    def test_empty(self):
        self.assertEqual(parse_slides(""), [])


class SetlistApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.a = Song.objects.create(title="A")
        self.b = Song.objects.create(title="B")

    def test_create_and_reorder(self):
        res = self.client.post("/api/setlists/", {"name": "Sunday", "song_ids": [self.a.id, self.b.id]}, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual([i["title"] for i in res.data["items"]], ["A", "B"])
        res = self.client.patch(f"/api/setlists/{res.data['id']}/", {"song_ids": [self.b.id, self.a.id, self.b.id]},
                                format="json")
        self.assertEqual([i["title"] for i in res.data["items"]], ["B", "A", "B"])

    def test_rejects_unknown_song(self):
        res = self.client.post("/api/setlists/", {"name": "X", "song_ids": [999]}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_deleting_song_removes_it_from_setlists(self):
        setlist = Setlist.objects.create(name="S")
        setlist.items.create(song=self.a, position=0)
        self.a.delete()
        self.assertEqual(setlist.items.count(), 0)


class BackupApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        Song.objects.create(title="Amazing Grace", artist="Newton", lyrics="x")

    def test_export_then_import_skips_duplicates(self):
        data = self.client.get("/api/songs/export/").data
        self.assertEqual(data["songs"][0]["title"], "Amazing Grace")
        data["songs"].append({"title": "New One", "artist": "", "lyrics": "a\n\nb"})
        data["songs"].append({"title": "", "lyrics": "no title"})
        res = self.client.post("/api/songs/import/", data, format="json")
        self.assertEqual(res.data, {"added": 1, "skipped": 2})
        self.assertEqual(Song.objects.count(), 2)

    def test_import_rejects_garbage(self):
        res = self.client.post("/api/songs/import/", {"foo": 1}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_format_endpoint(self):
        res = self.client.post("/api/format/", {"lyrics": "a\nb\nc", "lines_per_slide": 1}, format="json")
        self.assertEqual(res.data["lyrics"], "a\n\nb\n\nc")


class TextStyleTests(TestCase):
    def test_text_style_is_validated(self):
        s = live.apply({"action": "look", "look": {
            "textColor": "#FFEE00", "fontWeight": 700, "align": "left", "letterSpacing": 3,
            "italic": True, "textEffect": "outline", "font": "Segoe Script",
        }})
        look = s["look"]
        self.assertEqual((look["textColor"], look["fontWeight"], look["align"]), ("#ffee00", 700, "left"))
        self.assertEqual((look["letterSpacing"], look["italic"], look["textEffect"]), (0.5, True, "outline"))
        self.assertEqual(look["font"], "Segoe Script")
        s = live.apply({"action": "look", "look": {
            "fontWeight": 650, "italic": "yes", "font": "x'; } body { color: red", "fontUrl": "/evil",
        }})
        look = s["look"]
        self.assertEqual((look["fontWeight"], look["italic"], look["font"], look["fontUrl"]), (700, True, "Segoe Script", None))

    def test_bad_look_payload_is_ignored(self):
        self.assertIsNotNone(live.apply({"action": "look", "look": ["not", "a", "dict"]}))


@override_settings(MEDIA_ROOT=tempfile.mkdtemp(prefix="np-media-test-"))
class MediaTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def upload(self, name, data=b"0123456789", content_type="application/octet-stream"):
        return self.client.post("/api/media/", {"file": SimpleUploadedFile(name, data, content_type=content_type)})

    def test_upload_kinds(self):
        res = self.upload("Sunrise Loop.mp4", content_type="video/mp4")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["kind"], "video")
        self.assertTrue(res.data["url"].startswith("/media/backgrounds/"))
        self.assertEqual(self.upload("cross.PNG").data["kind"], "image")  # type from the extension
        self.assertEqual(self.upload("Church.woff2").data["kind"], "font")
        self.assertTrue(self.upload("Church.woff2").data["url"].startswith("/media/fonts/"))
        self.assertEqual(self.upload("notes.txt", content_type="text/plain").status_code, 400)

    def test_background_and_font_follow_uploads(self):
        bg = self.upload("bg.jpg").data
        font = self.upload("Hymn.ttf").data
        s = live.apply({"action": "look", "look": {"background": "media", "media": {"id": bg["id"]}, "font": f"media:{font['id']}"}})
        self.assertEqual(s["look"]["media"]["url"], bg["url"])
        self.assertEqual(s["look"]["fontUrl"], font["url"])
        self.client.delete(f"/api/media/{bg['id']}/")
        self.client.delete(f"/api/media/{font['id']}/")
        s = live.snapshot()
        self.assertEqual((s["look"]["background"], s["look"]["media"]), ("black", None))
        self.assertEqual((s["look"]["font"], s["look"]["fontUrl"]), ("sans", None))

    def test_unknown_media_is_ignored(self):
        before = live.snapshot()["look"]["media"]
        s = live.apply({"action": "look", "look": {"media": {"id": 999999}, "font": "media:999999"}})
        self.assertEqual(s["look"]["media"], before)
        self.assertNotEqual(s["look"]["font"], "media:999999")

    def test_chunked_upload(self):
        upload_id = self.client.post("/api/media/uploads/").json()["id"]
        url = f"/api/media/uploads/{upload_id}/"
        put = lambda offset, data: self.client.put(f"{url}?offset={offset}", data, content_type="application/octet-stream")
        self.assertEqual(put(0, b"hello ").json(), {"size": 6})
        res = put(0, b"again")
        self.assertEqual((res.status_code, res.json()["size"]), (409, 6))  # out of order: carry on at 6
        put(6, b"world")
        res = self.client.post(f"{url}finish/", {"name": "Loop.mov", "content_type": "video/quicktime"}, format="json")
        self.assertEqual((res.status_code, res.json()["kind"], res.json()["size"]), (201, "video", 11))
        item = Media.objects.get(pk=res.json()["id"])
        with item.file.open("rb") as f:
            self.assertEqual(f.read(), b"hello world")
        self.assertEqual(self.client.post(f"{url}finish/", {"name": "x.mp4"}, format="json").status_code, 404)

    def test_chunked_upload_rejects_other_files_and_bad_ids(self):
        upload_id = self.client.post("/api/media/uploads/").json()["id"]
        res = self.client.post(f"/api/media/uploads/{upload_id}/finish/", {"name": "setup.exe"}, format="json")
        self.assertEqual(res.status_code, 400)
        res = self.client.put("/api/media/uploads/not-an-id/?offset=0", b"x", content_type="application/octet-stream")
        self.assertEqual(res.status_code, 404)

    def test_restart_bumps_epoch(self):
        before = live.snapshot()["mediaEpoch"]
        self.assertEqual(live.apply({"action": "media_restart"})["mediaEpoch"], before + 1)

    @override_settings(LIVE_STATE_SHARED=True)
    def test_replace_screen_upload_while_live(self):
        background = self.upload("background.png").data
        song = Song.objects.create(title="Sunday", lyrics="Current slide")
        live.apply({"action": "goto", "song_id": song.id, "index": 0})
        first = self.client.post("/api/media/", {
            "file": SimpleUploadedFile("welcome.gif", b"GIF89a" + bytes(32)), "purpose": "screen",
        })
        self.assertEqual(first.status_code, 201)
        previous = Media.objects.get(pk=first.data["id"]).file
        snapshot = live.snapshot()
        self.assertEqual((snapshot["mode"], snapshot["screenMedia"]["url"]), ("media", first.data["url"]))
        bad = self.client.post("/api/media/", {
            "file": SimpleUploadedFile("broken.gif", b"unreadable"), "purpose": "screen",
        })
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(live.snapshot(), snapshot)
        self.assertTrue(previous.storage.exists(previous.name))

        upload_id = self.client.post("/api/media/uploads/").json()["id"]
        path = f"/api/media/uploads/{upload_id}/"
        video = b"\x00\x00\x00\x14ftypisom\x00\x00\x00\x00mp42"
        self.client.put(path, video, content_type="application/octet-stream")
        with self.captureOnCommitCallbacks(execute=True):
            second = self.client.post(path + "finish/", {
                "purpose": "screen", "name": "loop.mp4", "size": len(video),
            }, format="json")
        self.assertEqual(second.status_code, 201)
        result = second.json()
        self.assertEqual((result["kind"], live.snapshot()["screenMedia"]["id"]), ("video", result["id"]))
        self.assertFalse(Media.objects.filter(pk=first.data["id"]).exists())
        self.assertFalse(previous.storage.exists(previous.name))
        self.assertEqual([item["id"] for item in self.client.get("/api/media/").data], [background["id"]])
        self.assertEqual(live.apply({"action": "media"})["mode"], "live")
        self.assertEqual(live.apply({"action": "media"})["mode"], "media")

    def test_saved_screen_file_is_available_after_local_restart(self):
        with mock.patch.object(live, "_state", None):
            upload = self.client.post("/api/media/", {
                "file": SimpleUploadedFile("welcome.png", b"\x89PNG\r\n\x1a\n" + bytes(32)), "purpose": "screen",
            })
            self.assertEqual(upload.status_code, 201)
            with mock.patch.object(live, "_state", None):
                self.assertEqual(live.snapshot()["screenMedia"]["id"], upload.data["id"])
                self.assertEqual(live.apply({"action": "media"})["mode"], "media")
                self.assertEqual(live.apply({"action": "media"})["mode"], "clear")


@override_settings(
    MEDIA_ROOT=tempfile.mkdtemp(prefix="np-media-test-"),
    STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    },
)
class RemoteStorageTests(TestCase):
    """A storage that isn't the local media folder, like Supabase: a finished upload is sent to it."""

    def setUp(self):
        self.client = APIClient()

    def chunked(self, name, data):
        upload_id = self.client.post("/api/media/uploads/").json()["id"]
        url = f"/api/media/uploads/{upload_id}/"
        self.client.put(f"{url}?offset=0", data, content_type="application/octet-stream")
        return upload_id, self.client.post(f"{url}finish/", {"name": name}, format="json")

    def test_finished_upload_goes_to_storage(self):
        upload_id, res = self.chunked("Loop.mp4", b"hello world")
        self.assertEqual(res.status_code, 201)
        item = Media.objects.get(pk=res.json()["id"])
        with item.file.open("rb") as f:
            self.assertEqual(f.read(), b"hello world")
        self.assertFalse(os.path.exists(media.part_path(upload_id)))  # the local copy is gone

    @override_settings(VERCEL_DEPLOYMENT=True, MEDIA_MAX_UPLOAD_MB=50, UPLOADS_DISABLED=False)
    def test_vercel_uploads_small_files_without_staging(self):
        self.assertEqual(self.client.get("/api/media/uploads/").json(), {"max_upload_mb": 4, "direct_upload_mb": 4})
        with mock.patch("songs.media.start_upload", side_effect=OSError("read-only filesystem")) as stage:
            for size in (33 * 1024, 9 * 1024):
                with self.subTest(size=size):
                    data = b"x" * size
                    upload = SimpleUploadedFile(f"bg-{size}.png", data, content_type="image/png")
                    res = self.client.post("/api/media/", {"file": upload}, format="multipart")
                    self.assertEqual(res.status_code, 201)
                    item = Media.objects.get(pk=res.json()["id"])
                    with item.file.open("rb") as f:
                        self.assertEqual(f.read(), data)
        stage.assert_not_called()

    def test_storage_failure_is_reported(self):
        with mock.patch.object(InMemoryStorage, "save", side_effect=OSError("bucket is full")):
            with self.assertLogs("songs.views", level="ERROR") as logs:
                upload_id, res = self.chunked("bg.png", b"x")
        self.assertEqual(res.status_code, 502)
        self.assertIn("could not be saved to storage", res.json()["detail"])
        self.assertNotIn("bucket is full", res.json()["detail"])
        self.assertIn("bucket is full", logs.output[0])
        self.assertFalse(Media.objects.exists())
        self.assertFalse(os.path.exists(media.part_path(upload_id)))


@override_settings(MEDIA_ROOT=tempfile.mkdtemp(prefix="np-media-test-"), MEDIA_MAX_UPLOAD_MB=1)
class UploadLimitTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_too_big_is_refused_before_sending(self):
        limits = self.client.get("/api/media/uploads/")
        self.assertEqual(limits.json(), {"max_upload_mb": 1, "direct_upload_mb": 4})
        res = self.client.post("/api/media/uploads/", {"name": "Loop.mp4", "size": 3 * 1024 * 1024}, format="json")
        self.assertEqual(res.status_code, 413)
        self.assertIn("“Loop.mp4” exceeds the 1 MB upload limit", res.json()["detail"])
        ok = self.client.post("/api/media/uploads/", {"name": "Loop.mp4", "size": 1024 * 1024}, format="json")
        self.assertEqual(ok.status_code, 201)

    def test_unwritable_temporary_storage_returns_a_readable_error(self):
        with mock.patch("songs.media.start_upload", side_effect=OSError("read-only internal path")):
            with self.assertLogs("songs.views", level="ERROR"):
                res = self.client.post("/api/media/uploads/", {"name": "bg.png", "size": 10}, format="json")
        self.assertEqual(res.status_code, 503)
        self.assertIn("temporary storage is unavailable", res.json()["detail"])
        self.assertNotIn("internal path", res.json()["detail"])

    def test_too_big_is_refused_while_sending(self):
        upload_id = self.client.post("/api/media/uploads/").json()["id"]  # size not given
        res = self.client.put(f"/api/media/uploads/{upload_id}/?offset=0", b"x" * (1024 * 1024 + 1), content_type="application/octet-stream")
        self.assertEqual(res.status_code, 413)
        self.assertFalse(os.path.exists(media.part_path(upload_id)))
        res = self.client.post("/api/media/", {"file": SimpleUploadedFile("big.png", b"x" * (1024 * 1024 + 1))})
        self.assertEqual(res.status_code, 413)
        self.assertFalse(Media.objects.exists())

    @override_settings(UPLOADS_DISABLED=True)
    def test_uploads_off_where_files_would_be_lost(self):
        res = self.client.post("/api/media/uploads/", {"name": "bg.png", "size": 10}, format="json")
        self.assertEqual(res.status_code, 503)
        self.assertIn("Supabase Storage", res.json()["detail"])
        self.assertEqual(self.client.post("/api/media/", {"file": SimpleUploadedFile("bg.png", b"x")}).status_code, 503)


@override_settings(MEDIA_ROOT=tempfile.mkdtemp(prefix="np-media-test-"))
class ServeMediaTests(TransactionTestCase):
    def setUp(self):
        from django.conf import settings
        os.makedirs(os.path.join(settings.MEDIA_ROOT, "backgrounds"), exist_ok=True)
        with open(os.path.join(settings.MEDIA_ROOT, "backgrounds", "clip.mp4"), "wb") as f:
            f.write(b"0123456789")

    async def read(self, response):
        return b"".join([chunk async for chunk in response.streaming_content])

    async def test_full_and_range(self):
        res = await self.async_client.get("/media/backgrounds/clip.mp4")
        self.assertEqual((res.status_code, res["Content-Type"], res["Accept-Ranges"]), (200, "video/mp4", "bytes"))
        self.assertEqual(await self.read(res), b"0123456789")
        res = await self.async_client.get("/media/backgrounds/clip.mp4", headers={"Range": "bytes=2-5"})
        self.assertEqual((res.status_code, res["Content-Range"]), (206, "bytes 2-5/10"))
        self.assertEqual(await self.read(res), b"2345")
        res = await self.async_client.get("/media/backgrounds/clip.mp4", headers={"Range": "bytes=-3"})
        self.assertEqual(await self.read(res), b"789")
        res = await self.async_client.get("/media/backgrounds/clip.mp4", headers={"Range": "bytes=20-"})
        self.assertEqual(res.status_code, 416)

    async def test_no_escape_from_media_root(self):
        res = await self.async_client.get("/media/../manage.py")
        self.assertEqual(res.status_code, 404)



@override_settings(LIVE_STATE_SHARED=True)
class SharedPresentationTests(TestCase):
    def test_new_song_and_scripture_update_the_shared_snapshot(self):
        client = APIClient()
        service = Setlist.objects.create(name="Shared service")
        live.apply({"action": "service", "id": service.id})
        song = client.post("/api/songs/", {"title": "New song", "lyrics": "One\n\nTwo"}, format="json").data
        first = live.apply({"action": "goto", "song_id": song["id"], "index": 0})
        self.assertEqual(live.snapshot()["song"]["title"], "New song")
        res = client.post(f"/api/setlists/{service.id}/items/", {
            "kind": "scripture", "title": "John 3:16", "text": "16 First verse\n17 Second verse",
        }, format="json")
        item = res.data["items"][-1]
        live.apply({"action": "goto", "item_id": item["id"], "index": 0})
        final = live.apply({"action": "next"})
        self.assertEqual(final["song"]["slides"][final["index"]]["text"], "17 Second verse")
        self.assertGreater(final["revision"], first["revision"])
        self.assertEqual(LivePresentation.objects.get().state, final)
        self.assertEqual(live.snapshot(), final)
        self.assertEqual(live.snapshot(after_revision=first["revision"]), final)
        self.assertIsNone(live.snapshot(after_revision=final["revision"]))
        fallback = client.get("/api/live/state/")
        self.assertEqual(fallback.json(), {
            "state": final, "stream": "shared",
        })
        self.assertIn("no-store", fallback["Cache-Control"])


class ScriptureTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.song = Song.objects.create(title="Song", lyrics="la")
        self.setlist = Setlist.objects.create(name="Sunday")
        self.setlist.items.create(song=self.song, position=0)
        live.apply({"action": "clear"})

    def add_scripture(self, text="For God so loved the world.\n\nThat whoever believes..."):
        return self.client.post(f"/api/setlists/{self.setlist.id}/items/",
                                {"kind": "scripture", "title": "John 3:16", "text": text}, format="json")

    def test_add_and_show_scripture(self):
        res = self.add_scripture()
        self.assertEqual(res.status_code, 201)
        item = res.data["items"][1]
        self.assertEqual((item["kind"], item["title"], len(item["slides"])), ("scripture", "John 3:16", 2))
        self.assertEqual(item["slides"][0]["label"], "John 3:16")
        s = live.apply({"action": "goto", "item_id": item["id"], "index": 1})
        self.assertEqual((s["song"]["id"], s["song"]["kind"], s["index"]), (f"scripture-{item['id']}", "scripture", 1))

    def test_scripture_needs_reference(self):
        res = self.client.post(f"/api/setlists/{self.setlist.id}/items/", {"kind": "scripture", "text": "x"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_long_passage_is_split(self):
        long_text = "16 " + " ".join(["a verse without punctuation"] * 24) + "\n17 The next verse."
        item = self.add_scripture(long_text).data["items"][1]
        self.assertGreater(len(item["slides"]), 2)
        self.assertTrue(all(len(sl["text"]) <= 260 for sl in item["slides"]))
        self.assertEqual(item["slides"][-1]["text"], "17 The next verse.")
        preview = self.client.post("/api/format/", {
            "kind": "scripture", "title": item["title"], "text": long_text,
        }, format="json")
        self.assertEqual(preview.data["slides"], item["slides"])

    def test_reorder_keeps_ids_and_live_scripture_follows_edits(self):
        items = self.add_scripture().data["items"]
        scripture = items[1]
        live.apply({"action": "goto", "item_id": scripture["id"], "index": 0})
        new_order = [
            {"id": scripture["id"], "kind": "scripture", "title": "John 3:16-17", "text": "Edited."},
            {"id": items[0]["id"], "song": self.song.id},
        ]
        res = self.client.patch(f"/api/setlists/{self.setlist.id}/", {"items": new_order}, format="json")
        self.assertEqual([i["id"] for i in res.data["items"]], [scripture["id"], items[0]["id"]])
        s = live.snapshot()
        self.assertEqual((s["song"]["title"], s["song"]["slides"][0]["text"]), ("John 3:16-17", "Edited."))
        self.client.patch(f"/api/setlists/{self.setlist.id}/", {"items": [{"song": self.song.id}]}, format="json")
        s = live.snapshot()
        self.assertEqual((s["song"], s["mode"]), (None, "clear"))

    def test_add_song_item(self):
        other = Song.objects.create(title="Other")
        res = self.client.post(f"/api/setlists/{self.setlist.id}/items/", {"song": other.id}, format="json")
        self.assertEqual([i["title"] for i in res.data["items"]], ["Song", "Other"])


@override_settings(LIVE_STATE_SHARED=True)
class SavedTextTests(TestCase):
    def test_text_design_is_saved_for_reusable_entries_and_service_copies(self):
        client = APIClient()
        for kind in ("scripture", "points"):
            with self.subTest(kind=kind):
                service = Setlist.objects.create(name=kind)
                url = f"/api/setlists/{service.id}/"
                data = {"kind": kind, "title": kind, "text": "First line\nSecond line", "points_on_one_slide": kind == "points"}
                saved = client.post("/api/saved-text/", data, format="json").data
                saved_url = f"/api/saved-text/{saved['id']}/"
                design = {"background": "custom", "custom": {"type": "solid", "from": "#123456"}, "align": "left"}
                res = client.patch(saved_url, {"background": design}, format="json")
                self.assertEqual(res.status_code, 200)
                background = res.data["background"]
                shown = live.apply({"action": "goto", "saved_text_id": saved["id"]})
                self.assertEqual((shown["look"]["custom"]["from"], shown["look"]["align"]), ("#123456", "left"))

                item = client.post(f"{url}items/", {**data, "background": background}, format="json").data["added_item"]
                item_design_url = f"{url}items/{item['id']}/design/"
                self.assertEqual(item["background"], background)
                self.assertEqual(client.patch(item_design_url, {"background": {"background": "forest"}}, format="json").status_code, 200)
                # Text edits and list updates can omit the saved design.
                client.put(saved_url, {**data, "text": "Revised"}, format="json")
                client.patch(url, {"items": [{**data, "id": item["id"]}]}, format="json")
                self.assertEqual(client.get(saved_url).data["background"], background)
                shown = live.apply({"action": "goto", "item_id": item["id"], "item_kind": kind})
                self.assertEqual(shown["look"]["background"], "forest")
                self.assertEqual(shown["song"]["slides"], item["slides"])
                cleared = client.patch(item_design_url, {"background": None}, format="json")
                self.assertIsNone(cleared.data["items"][0]["background"])

    def test_key_points_layout_is_preserved_in_preview_saved_text_and_service(self):
        client = APIClient()
        service = Setlist.objects.create(name="Sunday")
        points = "1. Listen first\n2. Ask questions\n3. Put it into practice"
        data = {"kind": "points", "title": "Sunday message", "text": points, "points_on_one_slide": True}
        slides = client.post("/api/format/", data, format="json").data["slides"]
        self.assertEqual([slide["text"] for slide in slides], [points])

        saved = client.post("/api/saved-text/", data, format="json").data
        self.assertEqual(saved["slides"], slides)
        item = client.post(f"/api/setlists/{service.id}/items/", data, format="json").data["added_item"]
        self.assertEqual(item["slides"], slides)
        projected = live.apply({"action": "goto", "item_id": item["id"], "item_kind": "points", "index": 0})
        self.assertEqual(projected["song"]["slides"], slides)

        legacy_item = {**data, "id": item["id"]}
        del legacy_item["points_on_one_slide"]
        res = client.patch(f"/api/setlists/{service.id}/", {"items": [legacy_item]}, format="json")
        self.assertEqual(res.data["items"][0]["slides"], slides)
        legacy_item["points_on_one_slide"] = False
        client.patch(f"/api/setlists/{service.id}/", {"items": [legacy_item]}, format="json")
        self.assertEqual([slide["text"] for slide in live.snapshot()["song"]["slides"]], points.splitlines())
        self.assertEqual(client.get(f"/api/saved-text/{saved['id']}/").data["slides"], slides)

    def test_scripture_can_be_saved_and_presented_without_a_service(self):
        data = {"kind": "scripture", "title": "John 3:16", "text": "16 For God so loved the world."}
        res = self.client.post("/api/saved-text/", data, content_type="application/json")
        self.assertEqual(res.status_code, 201)
        entry = res.json()
        self.assertEqual(self.client.get("/api/saved-text/?kind=scripture&q=John").json(), [
            {"id": entry["id"], "kind": "scripture", "title": data["title"]},
        ])
        self.assertEqual(self.client.get("/api/saved-text/?kind=points").json(), [])
        shown = live.apply({"action": "goto", "saved_text_id": entry["id"], "index": 0})
        self.assertEqual(shown["song"]["slides"], entry["slides"])

    def test_key_points_preview_saved_and_service_slides_match(self):
        client = APIClient()
        service = Setlist.objects.create(name="Sunday")
        data = {"kind": "points", "title": "Sunday message", "text": "Listen first\nPut it into practice"}
        preview = client.post("/api/format/", data, format="json").data["slides"]
        entry = client.post("/api/saved-text/", data, format="json").data
        self.assertEqual([slide["text"] for slide in preview], ["Listen first", "Put it into practice"])
        self.assertEqual(entry["slides"], preview)
        item = client.post(f"/api/setlists/{service.id}/items/", data, format="json").data["added_item"]
        self.assertEqual(item["slides"], preview)
        self.assertEqual(live.apply({"action": "next", "item_id": item["id"], "item_kind": "points"})["index"], 0)
        self.assertEqual(live.apply({"action": "next", "item_id": item["id"], "item_kind": "points"})["index"], 1)

        live.apply({"action": "goto", "saved_text_id": entry["id"], "index": 1})
        updated = {**data, "text": "Updated point"}
        self.assertEqual(client.put(f"/api/saved-text/{entry['id']}/", updated, format="json").status_code, 200)
        projected = live.snapshot()
        self.assertEqual(projected["index"], 0)
        self.assertEqual(projected["song"]["slides"][0]["text"], "Updated point")
        self.assertEqual(service.items.get(pk=item["id"]).text, data["text"])
        self.assertEqual(client.delete(f"/api/saved-text/{entry['id']}/").status_code, 204)
        self.assertIsNone(live.snapshot()["song"])


class SongBackgroundTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.a = Song.objects.create(title="A", lyrics="one\n\ntwo")
        self.b = Song.objects.create(title="B", lyrics="three")
        # Start on B: the live state outlives each test, and ids are reused, so an earlier test
        # may have left a song with A's id on screen and going to A wouldn't count as switching.
        live.apply({"action": "goto", "song_id": self.b.id})
        live.apply({"action": "look", "look": {"background": "black", "dim": 0}})

    def test_saved_look_goes_live_with_its_song(self):
        res = self.client.patch(f"/api/songs/{self.a.id}/", {"background": {
            "background": "custom", "custom": {"type": "solid", "from": "#123456"}, "dim": 0.2,
            "fontSize": 99, "textColor": "#FFEE00", "fontWeight": 800, "align": "left", "mediaPaused": True,
        }}, format="json")
        self.assertEqual(res.status_code, 200)
        saved = res.data["background"]
        backgrounds = {song["id"]: song["background"] for song in self.client.get("/api/songs/").data}
        self.assertEqual(backgrounds[self.a.id], saved)
        self.assertIsNone(backgrounds[self.b.id])
        self.assertEqual((saved["fontSize"], saved["textColor"], saved["align"]), (20, "#ffee00", "left"))  # cleaned
        self.assertNotIn("mediaPaused", saved)  # pausing a video is not part of a song's look
        s = live.apply({"action": "goto", "song_id": self.a.id, "index": 0})
        self.assertEqual((s["look"]["background"], s["look"]["custom"]["from"], s["look"]["dim"]), ("custom", "#123456", 0.2))
        self.assertEqual((s["look"]["textColor"], s["look"]["fontWeight"], s["look"]["align"]), ("#ffee00", 800, "left"))
        # Changing it by hand while the song is up sticks until the song is started again.
        live.apply({"action": "look", "look": {"background": "forest"}})
        self.assertEqual(live.apply({"action": "next"})["look"]["background"], "forest")
        # A song without a saved background leaves the current one alone.
        self.assertEqual(live.apply({"action": "goto", "song_id": self.b.id})["look"]["background"], "forest")
        self.assertEqual(live.apply({"action": "cue", "song_id": self.a.id})["look"]["background"], "custom")

    def test_look_saved_with_background_only_still_works(self):
        Song.objects.filter(pk=self.a.id).update(background={"background": "ocean", "dim": 0.1})
        live.apply({"action": "look", "look": {"textColor": "#00ff00"}})
        s = live.apply({"action": "goto", "song_id": self.a.id, "index": 0})
        self.assertEqual((s["look"]["background"], s["look"]["textColor"]), ("ocean", "#00ff00"))

    def test_clear_saved_background(self):
        self.client.patch(f"/api/songs/{self.a.id}/", {"background": {"background": "ocean"}}, format="json")
        res = self.client.patch(f"/api/songs/{self.a.id}/", {"background": None}, format="json")
        self.assertIsNone(res.data["background"])

    def test_editor_save_keeps_background(self):
        self.client.patch(f"/api/songs/{self.a.id}/", {"background": {"background": "ocean"}}, format="json")
        self.client.put(f"/api/songs/{self.a.id}/", {"title": "A2", "artist": "", "lyrics": "x"}, format="json")
        self.assertEqual(Song.objects.get(pk=self.a.id).background["background"], "ocean")
