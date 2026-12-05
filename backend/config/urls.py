from django.contrib import admin
from django.contrib.staticfiles.views import serve as serve_static
from django.urls import include, path, re_path

from songs.media import serve_media

from .frontend import frontend

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("songs.urls")),
    # The Vercel CDN serves collected assets in production. Its local ASGI runner
    # calls Django directly, bypassing runserver's static-file handler.
    path("static/<path:path>", serve_static, {"insecure": True}),
    re_path(r"^media/(?P<path>.+)$", serve_media),
    # Everything else is the React app. api/ and admin/ are left out so a missing trailing
    # slash still gets Django's redirect instead of the app's page.
    re_path(r"^(?!api/|api$|admin/|admin$|media/)(?P<path>.*)$", frontend),
]
