from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("songs", "0005_livepresentation")]

    operations = [
        migrations.CreateModel(
            name="SavedText",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("kind", models.CharField(choices=[("scripture", "Scripture"), ("points", "Speaker key points")], max_length=10)),
                ("title", models.CharField(max_length=200)),
                ("text", models.TextField(max_length=20000)),
            ],
            options={"ordering": ["title", "id"]},
        ),
        migrations.AlterField(
            model_name="setlistitem",
            name="kind",
            field=models.CharField(
                choices=[("song", "Song"), ("scripture", "Scripture"), ("points", "Speaker key points")],
                default="song",
                max_length=10,
            ),
        ),
    ]
