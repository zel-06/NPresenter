"""Serves the built React app (frontend/dist) so one server hosts the pages, API and WebSocket.

In development Vite serves the pages instead. Files that exist in dist are sent as-is; any
other path gets index.html, because the app picks its page from window.location.pathname.
"""
from django.conf import settings
from django.http import Http404
from django.views.static import serve


def frontend(request, path=""):
    try:
        return serve(request, path, document_root=settings.FRONTEND_DIST)
    except Http404:
        return serve(request, "index.html", document_root=settings.FRONTEND_DIST)
