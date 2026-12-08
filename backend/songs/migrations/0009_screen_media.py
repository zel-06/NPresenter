from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("songs", "0008_text_design")]

    operations = [
        migrations.AddField(
            model_name="media", name="purpose",
            field=models.CharField(default="library", max_length=10),
        ),
        migrations.AddConstraint(
            model_name="media",
            constraint=models.UniqueConstraint(fields=["purpose"], condition=models.Q(purpose="screen"),
                                               name="one_current_screen_media"),
        ),
    ]
