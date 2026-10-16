from django.contrib import admin
from django.urls import include, path, re_path

from songs.media import serve_media

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("songs.urls")),
    re_path(r"^media/(?P<path>.+)$", serve_media),
]
