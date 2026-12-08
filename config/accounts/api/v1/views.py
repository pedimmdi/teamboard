from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from accounts.models import EmailCode, UserSession
from accounts.email_codes import redeem_account_code
from accounts.throttling import AccountRateThrottle, AvatarUploadThrottle
from rest_framework import generics, permissions, status, serializers
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)
from drf_spectacular.utils import (
    extend_schema,
    extend_schema_view,
    OpenApiParameter,
    OpenApiResponse,
    inline_serializer,
)
from config.api_pagination import LegacyArrayPagination
from .serializers import (
    LoginSerializer,
    SessionRefreshTokenSerializer,
    ChangePasswordSerializer,
    CurrentUserSerializer,
    LogoutSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    EmailVerificationSerializer,
    ResendVerificationEmailSerializer,
    UserSessionSerializer,
)
from django.contrib.auth import get_user_model

User = get_user_model()


def invalidate_user_sessions(user):
    now = timezone.now()
    EmailCode.objects.filter(user=user, purpose="password_reset").delete()

    UserSession.objects.filter(
        user=user,
        revoked_at__isnull=True,
    ).update(revoked_at=now)

    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "register"

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)

        return Response(
            {"detail": "Registration successful."},
            status=status.HTTP_201_CREATED,
        )


class LoginView(TokenObtainPairView):
    serializer_class = LoginSerializer
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "login"

    def post(self, request, *args, **kwargs):
        response = super().post(
            request,
            *args,
            **kwargs,
        )

        refresh_token = response.data.pop("refresh", None)

        if refresh_token:
            response.set_cookie(
                key=settings.REFRESH_TOKEN_COOKIE_NAME,
                value=refresh_token,
                max_age=int(
                    settings.SIMPLE_JWT[
                        "REFRESH_TOKEN_LIFETIME"
                    ].total_seconds()
                ),
                path=settings.REFRESH_TOKEN_COOKIE_PATH,
                secure=settings.REFRESH_TOKEN_COOKIE_SECURE,
                httponly=True,
                samesite=settings.REFRESH_TOKEN_COOKIE_SAMESITE,
            )

        return response


class RefreshTokenView(TokenRefreshView):
    serializer_class = SessionRefreshTokenSerializer
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "token_refresh"

    def post(self, request, *args, **kwargs):
        origin = request.headers.get("Origin")
        if origin is not None and origin != settings.FRONTEND_URL:
            return Response({"detail": "Request origin is not allowed."}, status=status.HTTP_403_FORBIDDEN)
        refresh_token = request.COOKIES.get(
            settings.REFRESH_TOKEN_COOKIE_NAME
        )

        if not refresh_token:
            return Response(
                {"detail": "Refresh token cookie is missing."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        serializer = self.get_serializer(
            data={"refresh": refresh_token}
        )
        serializer.is_valid(raise_exception=True)

        response = Response(
            serializer.validated_data,
            status=status.HTTP_200_OK,
        )

        new_refresh_token = response.data.pop(
            "refresh",
            None,
        )

        if new_refresh_token:
            response.set_cookie(
                key=settings.REFRESH_TOKEN_COOKIE_NAME,
                value=new_refresh_token,
                max_age=int(
                    settings.SIMPLE_JWT[
                        "REFRESH_TOKEN_LIFETIME"
                    ].total_seconds()
                ),
                path=settings.REFRESH_TOKEN_COOKIE_PATH,
                secure=settings.REFRESH_TOKEN_COOKIE_SECURE,
                httponly=True,
                samesite=settings.REFRESH_TOKEN_COOKIE_SAMESITE,
            )

        return response


@extend_schema_view(
    patch=extend_schema(responses={
        200: CurrentUserSerializer,
        429: OpenApiResponse(description="Profile image upload rate exceeded."),
    }),
)
class CurrentUserView(generics.RetrieveUpdateAPIView):
    serializer_class = CurrentUserSerializer
    throttle_classes = [AvatarUploadThrottle]
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    def get_queryset(self):
        return User.objects.select_related("profile")

    def get_object(self):
        return self.request.user


class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "password_change"

    @extend_schema(
        summary="Change password",
        description=(
            "Changes the authenticated user's password. "
            "Existing sessions are invalidated after a successful change."
        ),
        request=ChangePasswordSerializer,
        responses={
            200: inline_serializer(
                name="ChangePasswordResponse",
                fields={
                    "detail": serializers.CharField(),
                },
            ),
            400: OpenApiResponse(
                description="Invalid request data or current password."
            ),
            401: OpenApiResponse(
                description="Authentication credentials are missing or invalid."
            ),
        },
    )
    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        user = request.user

        with transaction.atomic():
            serializer.save()
            invalidate_user_sessions(user)

        return Response(
            {
                "detail": "Password changed successfully. Please log in again."
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "logout"

    @extend_schema(
        summary="Log out",
        description="Logs out the authenticated session.",
        request=None,
        responses={
            200: inline_serializer(
                name="LogoutResponse",
                fields={
                    "detail": serializers.CharField(),
                },
            ),
            400: OpenApiResponse(
                description="Invalid logout request."
            ),
            401: OpenApiResponse(
                description=(
                    "Authentication credentials are missing "
                    "or invalid."
                )
            ),
        },
    )
    def post(self, request):
        serializer = LogoutSerializer(
            data={},
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            serializer.save()

        response = Response(
            {"detail": "Logout successful."},
            status=status.HTTP_200_OK,
        )

        response.delete_cookie(
            key=settings.REFRESH_TOKEN_COOKIE_NAME,
            path=settings.REFRESH_TOKEN_COOKIE_PATH,
        )

        return response


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "password_reset"

    @extend_schema(
        summary="Request password reset",
        description=(
            "Requests password reset instructions. "
            "The response does not reveal whether the email exists."
        ),
        request=PasswordResetRequestSerializer,
        responses={
            200: inline_serializer(
                name="PasswordResetRequestResponse",
                fields={
                    "detail": serializers.CharField(),
                },
            ),
            400: OpenApiResponse(
                description="Invalid request data."
            ),
            429: OpenApiResponse(
                description="Too many requests."
            ),
        },
    )
    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            {
                "detail": (
                    "If an account exists for this email, "
                    "password reset instructions have been sent."
                )
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "password_reset_confirm"

    @extend_schema(
        summary="Confirm password reset",
        description=(
            "Resets the password using a valid password-reset token "
            "and invalidates the user's existing sessions."
        ),
        request=PasswordResetConfirmSerializer,
        responses={
            200: inline_serializer(
                name="PasswordResetConfirmResponse",
                fields={
                    "detail": serializers.CharField(),
                },
            ),
            400: OpenApiResponse(
                description="Invalid, expired, or incomplete reset data."
            ),
            429: OpenApiResponse(
                description="Too many requests."
            ),
        },
    )
    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        if "code" in data:
            redeem_account_code(data["email"], data["code"], purpose="password_reset", password=data["new_password"])
        else:
            with transaction.atomic():
                serializer.save()
                invalidate_user_sessions(data["user"])

        return Response(
            {
                "detail": "Password has been reset successfully."
            },
            status=status.HTTP_200_OK,
        )


class EmailVerificationView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "email_verification"

    @extend_schema(
        summary="Verify email address",
        description=(
            "Verifies an email address using the supplied verification token. "
            "Verification requires an explicit POST request."
        ),
        request=EmailVerificationSerializer,
        responses={
            200: inline_serializer(
                name="EmailVerificationResponse",
                fields={
                    "detail": serializers.CharField(),
                },
            ),
            400: OpenApiResponse(
                description="Invalid, expired, or already used verification data."
            ),
            429: OpenApiResponse(
                description="Too many requests."
            ),
        },
    )
    def post(self, request):
        serializer = EmailVerificationSerializer(
            data=request.data,
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if "code" in data:
            redeem_account_code(data["email"], data["code"], purpose="verification")
        else:
            serializer.save()

        return Response(
            {"detail": "Email address verified successfully."},
            status=status.HTTP_200_OK,
        )


class ResendVerificationEmailView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AccountRateThrottle]
    throttle_scope = "email_resend"

    @extend_schema(
        summary="Resend email verification",
        description=(
            "Requests a new verification email without revealing "
            "whether the email address is registered or already verified."
        ),
        request=ResendVerificationEmailSerializer,
        responses={
            200: inline_serializer(
                name="ResendVerificationEmailResponse",
                fields={
                    "detail": serializers.CharField(),
                },
            ),
            400: OpenApiResponse(
                description="Invalid request data."
            ),
            429: OpenApiResponse(
                description="Too many requests."
            ),
        },
    )
    def post(self, request):
        serializer = ResendVerificationEmailSerializer(
            data=request.data
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            {
                "detail": (
                    "If the email address requires verification, "
                    "a verification email has been sent."
                )
            },
            status=status.HTTP_200_OK,
        )


@extend_schema_view(
    get=extend_schema(
        description=(
            "Lists the authenticated user's active sessions newest first. "
            "Pass page or page_size for the paginated object. Requests without those parameters "
            "return a legacy array of up to 100 sessions, X-Total-Count, and a Link to page 2 "
            "when more results exist. The Link preserves the 100-session page size."
        ),
    ),
)
class SessionListView(generics.ListAPIView):
    serializer_class = UserSessionSerializer
    pagination_class = LegacyArrayPagination
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return UserSession.objects.select_related("user").filter(
            user=self.request.user,
            revoked_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).only(
            "id", "created_at", "last_seen_at", "expires_at", "revoked_at",
            "ip_address", "user_agent", "user__is_active",
        ).order_by("-last_seen_at", "-pk")

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["current_session_id"] = self.request.auth.get(
            "session_id"
        )
        return context


class SessionRevokeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        summary="Revoke a session",
        description="Revokes a session belonging to the authenticated user.",
        parameters=[
            OpenApiParameter(
                name="session_id",
                type=str,
                location=OpenApiParameter.PATH,
                required=True,
                description="ID of the session to revoke.",
            ),
        ],
        responses={
            200: inline_serializer(
                name="SessionRevokeResponse",
                fields={
                    "detail": serializers.CharField(),
                },
            ),
            401: OpenApiResponse(
                description="Authentication credentials are missing or invalid."
            ),
            404: OpenApiResponse(
                description="The session does not exist or does not belong to the user."
            ),
        },
    )
    @transaction.atomic
    def delete(self, request, session_id):
        session = UserSession.objects.filter(
            id=session_id,
            user=request.user,
        ).first()

        if session is None:
            return Response(
                {"detail": "Session not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        self._revoke_session(session)

        return Response(
            {"detail": "Session revoked successfully."},
            status=status.HTTP_200_OK,
        )

    @staticmethod
    def _revoke_session(session):
        if session.revoked_at is None:
            session.revoked_at = timezone.now()
            session.save(update_fields=["revoked_at"])

        outstanding_token = OutstandingToken.objects.filter(
            jti=session.refresh_token_jti,
            user=session.user,
        ).first()

        if outstanding_token is not None:
            BlacklistedToken.objects.get_or_create(
                token=outstanding_token
            )


class RevokeOtherSessionsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        summary="Revoke other sessions",
        description=(
            "Revokes the authenticated user's other active sessions "
            "while keeping the current session active."
        ),
        request=None,
        responses={
            200: inline_serializer(
                name="RevokeOtherSessionsResponse",
                fields={
                    "detail": serializers.CharField(),
                    "revoked_count": serializers.IntegerField(),
                },
            ),
            400: OpenApiResponse(
                description="The current token is not associated with a session."
            ),
            401: OpenApiResponse(
                description="Authentication credentials are missing or invalid."
            ),
        },
    )
    @transaction.atomic
    def post(self, request):
        current_session_id = request.auth.get("session_id")

        if not current_session_id:
            raise ValidationError(
                "The current token is not associated with a session."
            )

        other_sessions = UserSession.objects.filter(
            user=request.user,
            revoked_at__isnull=True,
            expires_at__gt=timezone.now(),
            user__is_active=True,
        ).exclude(id=current_session_id)

        revoked_count = 0

        for session in other_sessions:
            SessionRevokeView._revoke_session(session)
            revoked_count += 1

        return Response(
            {
                "detail": "Other sessions revoked successfully.",
                "revoked_count": revoked_count,
            },
            status=status.HTTP_200_OK,
        )
