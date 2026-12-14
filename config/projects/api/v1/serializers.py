from rest_framework import serializers
from drf_spectacular.utils import extend_schema_field, extend_schema_serializer

from accounts.validators import validate_avatar
from projects.models import (
    AIIdentity,
    Project,
    ProjectAIMembership,
    ProjectMembership,
)


class ProjectSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = (
            "id",
            "name",
            "description",
            "avatar",
            "role",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    @extend_schema_field(
        serializers.ChoiceField(
            choices=ProjectMembership.Role.choices,
            allow_null=True,
        )
    )
    def get_role(self, obj):
        memberships = getattr(
            obj,
            "current_user_memberships",
            None,
        )

        if memberships is not None:
            return memberships[0].role if memberships else None

        request = self.context.get("request")

        if request is None or not request.user.is_authenticated:
            return None

        return (
            ProjectMembership.objects
            .filter(project=obj, user=request.user)
            .values_list("role", flat=True)
            .first()
        )


class ProjectCreateSerializer(serializers.Serializer):
    name = serializers.CharField(
        max_length=150,
        trim_whitespace=True,
        allow_blank=False,
    )
    description = serializers.CharField(
        max_length=5000,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )


@extend_schema_serializer(many=False)
class PaginatedProjectSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = ProjectSerializer(many=True)


class ProjectUpdateSerializer(serializers.Serializer):
    avatar = serializers.ImageField(required=False, allow_null=True, validators=[validate_avatar])
    name = serializers.CharField(
        max_length=150,
        trim_whitespace=True,
        allow_blank=False,
        required=False,
    )
    description = serializers.CharField(
        max_length=5000,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                "At least one field must be provided."
            )
        return attrs


class ProjectMembershipSerializer(serializers.ModelSerializer):
    avatar = serializers.ImageField(source="user.profile.avatar", read_only=True, allow_null=True)
    user_id = serializers.IntegerField(
        source="user.pk",
        read_only=True,
    )
    user_email = serializers.EmailField(
        source="user.email",
        read_only=True,
    )
    is_current_user = serializers.SerializerMethodField()

    class Meta:
        model = ProjectMembership
        fields = (
            "id",
            "user_id",
            "user_email",
            "avatar",
            "role",
            "is_current_user",
            "joined_at",
        )
        read_only_fields = fields

    @extend_schema_field(serializers.BooleanField())
    def get_is_current_user(self, obj):
        request = self.context.get("request")
        return (
            request is not None
            and request.user.is_authenticated
            and obj.user_id == request.user.pk
        )


class ProjectMemberAddSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1)
    role = serializers.ChoiceField(
        choices=ProjectMembership.Role.choices,
        default=ProjectMembership.Role.MEMBER,
    )


class ProjectMemberRoleUpdateSerializer(serializers.Serializer):
    role = serializers.ChoiceField(
        choices=ProjectMembership.Role.choices,
    )


@extend_schema_serializer(many=False)
class PaginatedProjectMembershipSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = ProjectMembershipSerializer(many=True)

class AIIdentitySerializer(serializers.ModelSerializer):
    class Meta:
        model = AIIdentity
        fields = ("id", "name", "description", "created_at", "updated_at")
        read_only_fields = fields


class AIIdentityCreateSerializer(serializers.Serializer):
    name = serializers.CharField(
        max_length=150,
        trim_whitespace=True,
        allow_blank=False,
    )
    description = serializers.CharField(
        max_length=5000,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )


class ProjectAIMembershipSerializer(serializers.ModelSerializer):
    ai_identity_id = serializers.UUIDField(read_only=True)
    ai_name = serializers.CharField(source="ai_identity.name", read_only=True)
    ai_description = serializers.CharField(
        source="ai_identity.description",
        read_only=True,
    )

    class Meta:
        model = ProjectAIMembership
        fields = (
            "id",
            "ai_identity_id",
            "ai_name",
            "ai_description",
            "joined_at",
        )
        read_only_fields = fields


class ProjectAIAddSerializer(serializers.Serializer):
    ai_identity_id = serializers.UUIDField()


@extend_schema_serializer(many=False)
class PaginatedAIIdentitySerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = AIIdentitySerializer(many=True)


@extend_schema_serializer(many=False)
class PaginatedProjectAIMembershipSerializer(serializers.Serializer):
    count = serializers.IntegerField()
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = ProjectAIMembershipSerializer(many=True)
