import uuid
from pathlib import PurePath

from django.db import models


class LivePresentation(models.Model):
    """The live snapshot shared by workers using the same database."""

    state = models.JSONField()


class Song(models.Model):
    title = models.CharField(max_length=200)
    artist = models.CharField(max_length=200, blank=True)
    lyrics = models.TextField(
        blank=True,
        help_text="Blank line separates slides. A line like [Verse 1] labels the slides after it.",
    )
    # The look saved for this song (background, picture or video, and text style); it goes live
    # with the song. Named for when it held only the background. See live.SONG_LOOK_KEYS.
    background = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["title"]

    def __str__(self):
        return self.title


class Setlist(models.Model):
    """The songs for one service, in the order they will be sung."""

    name = models.CharField(max_length=200)
    date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-created_at"]

    def __str__(self):
        return self.name


class SetlistItem(models.Model):
    """One entry in a service: a song from the library, or a scripture passage that lives only here."""

    KINDS = [("song", "Song"), ("scripture", "Scripture")]

    setlist = models.ForeignKey(Setlist, related_name="items", on_delete=models.CASCADE)
    kind = models.CharField(max_length=10, choices=KINDS, default="song")
    song = models.ForeignKey(Song, related_name="+", on_delete=models.CASCADE, null=True, blank=True)
    title = models.CharField(max_length=200, blank=True)  # scripture reference, e.g. "John 3:16-17"
    text = models.TextField(blank=True)  # scripture text; a blank line starts a new slide
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.setlist} #{self.position + 1}: {self.song if self.kind == 'song' else self.title}"


def _media_path(instance, filename):
    # A random prefix keeps every URL unique, so browsers can cache files forever.
    folder = "fonts" if instance.kind == "font" else "backgrounds"
    return f"{folder}/{uuid.uuid4().hex[:12]}-{PurePath(filename).name[-150:]}"


class Media(models.Model):
    """An uploaded background image or video, or a font for the lyrics."""

    KINDS = [("image", "Image"), ("video", "Video"), ("font", "Font")]

    name = models.CharField(max_length=255)
    kind = models.CharField(max_length=10, choices=KINDS)
    file = models.FileField(upload_to=_media_path, max_length=500)
    content_type = models.CharField(max_length=120, blank=True)
    size = models.BigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "media"

    def __str__(self):
        return self.name
