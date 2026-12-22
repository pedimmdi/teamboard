import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("website", "0004_blog_images_seo_and_discussion"),
    ]

    operations = [
        migrations.AddField(
            model_name="blogcomment",
            name="reply_to",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                related_name="replies", to="website.blogcomment",
            ),
        ),
    ]
