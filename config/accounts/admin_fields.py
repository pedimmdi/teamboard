from django import forms
from django.contrib.admin.widgets import AdminFileWidget
from django.db import models


# Let the model's validate_avatar restrict Pillow's first decode. The default
# forms.ImageField opens the upload before model validation runs.
AVATAR_FORMFIELD_OVERRIDES = {
    models.ImageField: {
        "form_class": forms.FileField,
        "widget": AdminFileWidget(attrs={"accept": "image/*"}),
    },
}
