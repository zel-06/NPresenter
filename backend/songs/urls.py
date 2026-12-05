from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("songs", views.SongViewSet, basename="song")
router.register("saved-text", views.SavedTextViewSet, basename="saved-text")
router.register("setlists", views.SetlistViewSet, basename="setlist")
router.register("media", views.MediaViewSet, basename="media")

urlpatterns = [
    path("live/state/", views.live_state, name="live-state"),
    path("network/", views.network),
    # Listed before the router so "media/uploads/" isn't read as a media id.
    path("media/uploads/", views.upload_start),
    path("media/uploads/<str:upload_id>/", views.upload_chunk),
    path("media/uploads/<str:upload_id>/finish/", views.upload_finish),
    path("format/", views.format_lyrics),
    path("online/search/", views.online_search),
    path("online/track/", views.online_track),
    path("online/import/", views.online_import),
] + router.urls
