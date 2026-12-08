import uuid
from pathlib import PurePath

from django.db import models


TEXT_KINDS = [("scripture", "Scripture"), ("points", "Speaker key points")]
TEXT_KIND_VALUES = tuple(kind for kind, _ in TEXT_KINDS)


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
    """One song or text presentation in a service."""

    KINDS = [("song", "Song"), *TEXT_KINDS]

    setlist = models.ForeignKey(Setlist, related_name="items", on_delete=models.CASCADE)
    kind = models.CharField(max_length=10, choices=KINDS, default="song")
    song = models.ForeignKey(Song, related_name="+", on_delete=models.CASCADE, null=True, blank=True)
    title = models.CharField(max_length=200, blank=True)
    text = models.TextField(blank=True)
    points_on_one_slide = models.BooleanField(default=False)
    background = models.JSONField(null=True, blank=True)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.setlist} #{self.position + 1}: {self.song if self.kind == 'song' else self.title}"


class SavedText(models.Model):
    """A scripture passage or set of key points available across services."""

    kind = models.CharField(max_length=10, choices=TEXT_KINDS)
    title = models.CharField(max_length=200)
    text = models.TextField(max_length=20000)
    points_on_one_slide = models.BooleanField(default=False)
    background = models.JSONField(null=True, blank=True)

    class Meta:
        ordering = ["title", "id"]

    def __str__(self):
        return self.title


def _media_path(instance, filename):
    # A random prefix keeps every URL unique, so browsers can cache files forever.
    folder = "fonts" if instance.kind == "font" else "backgrounds"
    if instance.purpose == "screen":
        folder = "screen"
    return f"{folder}/{uuid.uuid4().hex[:12]}-{PurePath(filename).name[-150:]}"


class Media(models.Model):
    """An uploaded background, lyric font, or full-screen media file."""

    KINDS = [("image", "Image"), ("video", "Video"), ("font", "Font")]

    name = models.CharField(max_length=255)
    kind = models.CharField(max_length=10, choices=KINDS)
    purpose = models.CharField(max_length=10, default="library")
    file = models.FileField(upload_to=_media_path, max_length=500)
    content_type = models.CharField(max_length=120, blank=True)
    size = models.BigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "media"
        constraints = [
            models.UniqueConstraint(fields=["purpose"], condition=models.Q(purpose="screen"),
                                    name="one_current_screen_media"),
        ]

    def __str__(self):
        return self.name
