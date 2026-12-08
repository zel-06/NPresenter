from django.contrib import admin

from .models import Media, Setlist, SetlistItem, Song


@admin.register(Song)
class SongAdmin(admin.ModelAdmin):
    list_display = ["title", "artist", "updated_at"]
    search_fields = ["title", "artist", "lyrics"]


class SetlistItemInline(admin.TabularInline):
    model = SetlistItem
    extra = 0
    autocomplete_fields = ["song"]


@admin.register(Setlist)
class SetlistAdmin(admin.ModelAdmin):
    list_display = ["name", "date", "updated_at"]
    inlines = [SetlistItemInline]


@admin.register(Media)
class MediaAdmin(admin.ModelAdmin):
    list_display = ["name", "kind", "size", "created_at"]
    list_filter = ["kind"]
    exclude = ["purpose"]

    def get_queryset(self, request):
        return super().get_queryset(request).filter(purpose="library")
