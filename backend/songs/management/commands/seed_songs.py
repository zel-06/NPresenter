from django.core.management.base import BaseCommand

from songs.models import Song

SAMPLES = [
    {
        "title": "Amazing Grace",
        "artist": "John Newton (public domain)",
        "lyrics": """[Verse 1]
Amazing grace! How sweet the sound
That saved a wretch like me!

I once was lost, but now am found;
Was blind, but now I see.

[Verse 2]
'Twas grace that taught my heart to fear,
And grace my fears relieved;

How precious did that grace appear
The hour I first believed.

[Verse 3]
Through many dangers, toils and snares,
I have already come;

'Tis grace hath brought me safe thus far,
And grace will lead me home.""",
    },
    {
        "title": "Doxology",
        "artist": "Thomas Ken, 1674 (public domain)",
        "lyrics": """[Doxology]
Praise God, from whom all blessings flow;
Praise Him, all creatures here below;

Praise Him above, ye heavenly host;
Praise Father, Son, and Holy Ghost.

[Ending]
Amen.""",
    },
    {
        "title": "Holy, Holy, Holy",
        "artist": "Reginald Heber, 1826 (public domain)",
        "lyrics": """[Verse 1]
Holy, holy, holy! Lord God Almighty!
Early in the morning our song shall rise to Thee;

Holy, holy, holy! Merciful and mighty!
God in three Persons, blessed Trinity!

[Verse 2]
Holy, holy, holy! All the saints adore Thee,
Casting down their golden crowns around the glassy sea;

Cherubim and seraphim falling down before Thee,
Which wert, and art, and evermore shalt be.""",
    },
    {
        "title": "It Is Well with My Soul",
        "artist": "Horatio Spafford, 1873 (public domain)",
        "lyrics": """[Verse 1]
When peace like a river attendeth my way,
When sorrows like sea billows roll;

Whatever my lot, Thou hast taught me to say,
It is well, it is well with my soul.

[Chorus]
It is well with my soul,
It is well, it is well with my soul.""",
    },
    {
        "title": "Blessed Assurance",
        "artist": "Fanny Crosby, 1873 (public domain)",
        "lyrics": """[Verse 1]
Blessed assurance, Jesus is mine!
O what a foretaste of glory divine!

Heir of salvation, purchase of God,
Born of His Spirit, washed in His blood.

[Chorus]
This is my story, this is my song,
Praising my Savior all the day long;

This is my story, this is my song,
Praising my Savior all the day long.""",
    },
    {
        "title": "Morning Light (demo)",
        "artist": "Sample song",
        "lyrics": """[Verse 1]
The sun comes up across the field
A quiet song begins

[Pre-Chorus]
And every step I take today
Is held in steady hands

[Chorus]
Morning light, morning light
Fill this room and make it bright

Morning light, morning light
Lead us on into the night

[Bridge]
We will sing, we will sing
Lift our voices, everything

[Tag]
Morning light""",
    },
]


class Command(BaseCommand):
    help = "Add sample songs (skips titles that already exist)."

    def handle(self, *args, **options):
        for data in SAMPLES:
            _, created = Song.objects.get_or_create(title=data["title"], defaults=data)
            self.stdout.write(("added " if created else "exists ") + data["title"])
