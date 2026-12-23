from functools import partial
from unittest.mock import patch

import pytest
from django.contrib import admin
from django.forms import modelform_factory
from PIL import Image
from rest_framework.exceptions import ValidationError

from accounts.admin import ProfileInline
from accounts.api.v1.serializers import CurrentUserSerializer
from accounts.images import normalize_avatar
from accounts.models import Profile, User
from accounts.tests.test_avatars import image_file
from config.attachment_validation import validate_attachment_content
from projects.api.v1.serializers import ProjectUpdateSerializer
from workspaces.api.v1.serializers import WorkspaceSerializer
from workspaces.models import Workspace


@pytest.fixture
def avatar_decoders():
    with patch.object(Image, "open", wraps=Image.open) as opened:
        yield
    assert opened.called
    for call in opened.call_args_list:
        assert set(call.kwargs["formats"]) == {"JPEG", "PNG", "WEBP"}


@pytest.mark.parametrize("serializer", [CurrentUserSerializer, ProjectUpdateSerializer, WorkspaceSerializer])
def test_avatar_upload_rejects_disguised_tiff_before_decoding(serializer, avatar_decoders):
    form = serializer(data={"avatar": image_file("photo.png", image_format="TIFF")}, partial=True)
    assert not form.is_valid()
    assert form.errors["avatar"][0].code == "invalid_image"


@pytest.mark.parametrize("editor", [
    admin.site.get_model_admin(Profile),
    ProfileInline(User, admin.site),
    admin.site.get_model_admin(Workspace),
])
def test_admin_avatar_uses_restricted_model_validator(editor, avatar_decoders):
    form = modelform_factory(
        editor.model, fields=["avatar"],
        formfield_callback=partial(editor.formfield_for_dbfield, request=None),
    )
    assert form.base_fields["avatar"].widget.attrs["accept"] == "image/*"
    assert form(files={"avatar": image_file()}).is_valid()
    invalid = form(files={"avatar": image_file("photo.png", image_format="TIFF")})
    assert invalid.has_error("avatar", "invalid_image")


def test_avatar_normalization_limits_every_open(avatar_decoders):
    assert normalize_avatar(image_file()).name == "photo.webp"


@pytest.mark.parametrize("name, expected", [("image.png", "PNG"), ("image.jpg", "JPEG"), ("image.jpeg", "JPEG")])
def test_attachment_only_uses_expected_decoder(name, expected):
    disguised = image_file(name, image_format="TIFF")
    with patch.object(Image, "open", wraps=Image.open) as opened:
        with pytest.raises(ValidationError):
            validate_attachment_content(disguised, "attachment")
        opened.assert_called_once_with(disguised, formats=(expected,))
    assert disguised.tell() == 0
    validate_attachment_content(image_file(name, image_format=expected), "attachment")
