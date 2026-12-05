from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("songs", "0006_savedtext")]

    operations = [
        migrations.AddField(
            model_name="savedtext",
            name="points_on_one_slide",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="setlistitem",
            name="points_on_one_slide",
            field=models.BooleanField(default=False),
        ),
    ]
