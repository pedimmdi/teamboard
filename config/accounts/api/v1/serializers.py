from datetime import datetime, timezone as dt_timezone
from django.conf import settings
from django.contrib.auth import (
    authenticate,
    get_user_model,
    password_validation,
)
from django.contrib.auth.tokens import (
    PasswordResetTokenGenerator,
    default_token_generator,
)
from django.core.exceptions import ValidationError as DjangoValidationError
from accounts.email_codes import issue_email_code
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import (
    TokenObtainPairSerializer,
    TokenRefreshSerializer,
)
from rest_framework_simplejwt.tokens import RefreshToken
from accounts.models import Profile, User, UserSession
from accounts.validators import validate_avatar

User = get_user_model()


def send_verification_email(user):
    issue_email_code(user, "verification")


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True,
        validators=[password_validation.validate_password],
        trim_whitespace=False,
    )
    password_confirm = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    class Meta:
        model = User
        fields = ("email", "password", "password_confirm")

    def validate_email(self, value):
        value = User.objects.normalize_email(value)

        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError(
                "A user with this email already exists."
            )

        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError(
                {"password_confirm": "Passwords do not match."}
            )

        return attrs

    def create(self, validated_data):
        validated_data.pop("password_confirm")

        try:
            with transaction.atomic():
                user = User.objects.create_user(**validated_data)

                send_verification_email(user)
        except IntegrityError:
            raise serializers.ValidationError({
                "email": "A user with this email already exists."
            })

        return user


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        request = self.context.get("request")

        user = authenticate(
            request=request,
            **{
                User.USERNAME_FIELD: attrs.get(User.USERNAME_FIELD),
                "password": attrs.get("password"),
            },
        )

        if user is None:
            raise AuthenticationFailed(
                "No active account found with the given credentials."
            )

        if not user.is_email_verified:
            raise PermissionDenied("Email address is not verified.")

        return issue_session_tokens(user, request)


@transaction.atomic
def issue_session_tokens(user, request):
    refresh = RefreshToken.for_user(user)
    meta = request.META if request is not None else {}
    session = UserSession.objects.create(
        user=user, expires_at=datetime.fromtimestamp(refresh["exp"], tz=dt_timezone.utc),
        ip_address=meta.get("REMOTE_ADDR"), user_agent=meta.get("HTTP_USER_AGENT", "")[:512],
        refresh_token_jti=str(refresh["jti"]),
    )
    refresh["session_id"] = str(session.id)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}


class SessionRefreshTokenSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        try:
            refresh = RefreshToken(attrs["refresh"])
        except TokenError as exc:
            raise InvalidToken(
                "Refresh token is invalid, expired, or revoked."
            ) from exc

        session_id = refresh.get("session_id")

        if not session_id:
            raise AuthenticationFailed(
                "Session is no longer valid."
            )

        with transaction.atomic():
            try:
                session = UserSession.objects.select_for_update().get(
                    id=session_id,
                    user_id=refresh.get("user_id"),
                )
            except UserSession.DoesNotExist:
                raise AuthenticationFailed(
                    "Session is no longer valid."
                )

            if (
                not session.is_active
                or session.refresh_token_jti != str(refresh["jti"])
            ):
                raise AuthenticationFailed(
                    "Session is no longer valid."
                )

            data = super().validate(attrs)

            session.last_seen_at = timezone.now()

            new_refresh = data.get("refresh")

            if new_refresh:
                rotated_refresh = RefreshToken(new_refresh)

                session.refresh_token_jti = str(
                    rotated_refresh["jti"]
                )

                session.expires_at = datetime.fromtimestamp(
                    rotated_refresh["exp"],
                    tz=dt_timezone.utc,
                )

            session.save(
                update_fields=[
                    "last_seen_at",
                    "refresh_token_jti",
                    "expires_at",
                ]
            )

        return data


class CurrentUserSerializer(serializers.ModelSerializer):
    calendar_system = serializers.ChoiceField(
        source="profile.calendar_system", choices=Profile.CalendarSystem.choices, required=False,
    )
    time_zone = serializers.ChoiceField(
        source="profile.time_zone", choices=Profile.TimeZone.choices, required=False,
    )
    avatar = serializers.ImageField(
        source="profile.avatar",
        required=False,
        allow_null=True,
        validators=[validate_avatar],
    )
    first_name = serializers.CharField(
        source="profile.first_name",
        required=False,
        allow_blank=True,
        max_length=150,
    )
    last_name = serializers.CharField(
        source="profile.last_name",
        required=False,
        allow_blank=True,
        max_length=150,
    )

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "first_name",
            "last_name",
            "avatar",
            "date_joined",
            "is_email_verified",
            "calendar_system",
            "time_zone",
        )
        read_only_fields = ("id", "email", "date_joined", "is_email_verified")

    def update(self, instance, validated_data):
        profile_data = validated_data.pop("profile", {})

        if profile_data:
            with transaction.atomic():
                profile = Profile.objects.select_for_update().get(user=instance)
                for field, value in profile_data.items():
                    setattr(profile, field, value)
                profile.save()
                instance.profile = profile

        return instance


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )
    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )
    password_confirm = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate_current_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError(
                "Current password is incorrect."
            )
        return value

    def validate(self, attrs):
        if attrs["new_password"] != attrs["password_confirm"]:
            raise serializers.ValidationError(
                {"password_confirm": "Passwords do not match."}
            )

        user = self.context["request"].user

        if user.check_password(attrs["new_password"]):
            raise serializers.ValidationError(
                {"new_password": "Choose a different password."}
            )

        try:
            password_validation.validate_password(
                attrs["new_password"],
                user=user,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                {"new_password": list(exc.messages)}
            )

        return attrs

    def save(self, **kwargs):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password"])
        return user


class LogoutSerializer(serializers.Serializer):
    def validate(self, attrs):
        request = self.context["request"]

        refresh_value = request.COOKIES.get(
            settings.REFRESH_TOKEN_COOKIE_NAME
        )

        if not refresh_value:
            raise serializers.ValidationError(
                "Refresh token cookie is missing."
            )

        try:
            token = RefreshToken(refresh_value)
        except TokenError:
            raise serializers.ValidationError(
                "Invalid or revoked refresh token."
            )

        if str(token["user_id"]) != str(request.user.pk):
            raise serializers.ValidationError(
                "This token does not belong to this user."
            )

        attrs["token"] = token
        return attrs

    def save(self, **kwargs):
        token = self.validated_data["token"]
        request = self.context["request"]

        token.blacklist()

        session_id = token.get("session_id")

        if session_id:
            session = UserSession.objects.filter(
                id=session_id,
                user=request.user,
            ).first()

            if session and session.revoked_at is None:
                session.revoked_at = timezone.now()
                session.save(
                    update_fields=["revoked_at"]
                )

        return token


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def save(self, **kwargs):
        email = self.validated_data["email"]

        user = User.objects.filter(
            email__iexact=email,
            is_active=True,
        ).first()

        if user is None:
            return

        issue_email_code(user, "password_reset")


class AccountCodeInput(serializers.Serializer):
    email = serializers.EmailField(required=False)
    code = serializers.RegexField(r"\A[0-9]{5}\Z", required=False, write_only=True)
    uid = serializers.CharField(required=False)
    token = serializers.CharField(required=False, write_only=True)

    def use_code(self, attrs):
        if "email" in attrs or "code" in attrs:
            if {"email", "code"} <= attrs.keys() and not {"uid", "token"} & attrs.keys():
                return True
        elif {"uid", "token"} <= attrs.keys():
            return False
        raise serializers.ValidationError({"code": "Enter your email and five-digit code."})


class PasswordResetConfirmSerializer(AccountCodeInput):
    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )
    password_confirm = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate(self, attrs):
        if attrs["new_password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({
                "password_confirm": "Passwords do not match."
            })

        if self.use_code(attrs):
            return attrs

        try:
            user_id = force_str(
                urlsafe_base64_decode(attrs["uid"])
            )
            user = User.objects.get(pk=user_id, is_active=True)
        except (
            ValueError,
            TypeError,
            OverflowError,
            DjangoValidationError,
            User.DoesNotExist,
        ):
            raise serializers.ValidationError({
                "uid": "Invalid password reset link."
            })

        if not PasswordResetTokenGenerator().check_token(
            user,
            attrs["token"],
        ):
            raise serializers.ValidationError({
                "token": "Invalid or expired password reset link."
            })

        if user.check_password(attrs["new_password"]):
            raise serializers.ValidationError({
                "new_password": "Choose a different password."
            })

        try:
            password_validation.validate_password(
                attrs["new_password"],
                user=user,
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError({
                "new_password": list(exc.messages)
            })

        attrs["user"] = user
        return attrs

    def save(self, **kwargs):
        user = self.validated_data["user"]
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password"])
        return user


class EmailVerificationSerializer(AccountCodeInput):
    def validate(self, attrs):
        if self.use_code(attrs):
            return attrs
        try:
            user_id = force_str(urlsafe_base64_decode(attrs["uid"]))
            user = User.objects.get(pk=user_id, is_active=True)
        except (
            ValueError,
            TypeError,
            OverflowError,
            DjangoValidationError,
            User.DoesNotExist,
        ):
            raise serializers.ValidationError(
                {"uid": "Invalid verification link."}
            )

        if user.is_email_verified:
            raise serializers.ValidationError(
                {"detail": "Email address is already verified."}
            )

        if not default_token_generator.check_token(user, attrs["token"]):
            raise serializers.ValidationError(
                {"token": "Invalid or expired verification link."}
            )

        attrs["user"] = user
        return attrs

    def save(self, **kwargs):
        user = self.validated_data["user"]
        user.is_email_verified = True
        user.save(update_fields=["is_email_verified"])
        return user


class ResendVerificationEmailSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def save(self, **kwargs):
        email = self.validated_data["email"]

        user = User.objects.filter(
            email__iexact=email,
            is_active=True,
            is_email_verified=False,
        ).first()

        if user is None:
            return

        send_verification_email(user)


class UserSessionSerializer(serializers.ModelSerializer):
    is_active = serializers.BooleanField(read_only=True)
    is_current = serializers.SerializerMethodField()

    class Meta:
        model = UserSession
        fields = (
            "id",
            "created_at",
            "last_seen_at",
            "expires_at",
            "ip_address",
            "user_agent",
            "is_active",
            "is_current",
        )
        read_only_fields = fields

    def get_is_current(self, obj) -> bool:
        current_session_id = self.context.get("current_session_id")
        return str(obj.id) == str(current_session_id)
