from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("songs", "0007_points_on_one_slide")]

    operations = [
        migrations.AddField(
            model_name="savedtext",
            name="background",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="setlistitem",
            name="background",
            field=models.JSONField(blank=True, null=True),
        ),
    ]
