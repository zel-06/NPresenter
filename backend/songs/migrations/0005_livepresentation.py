from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("songs", "0004_scripture_and_song_backgrounds")]

    operations = [
        migrations.CreateModel(
            name="LivePresentation",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("state", models.JSONField()),
            ],
        ),
    ]
