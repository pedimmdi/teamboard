import hashlib
from datetime import timedelta
from django.contrib.auth import get_user_model
from django.conf import settings
from background.email_templates import enqueue_branded_email
from accounts.email_codes import code_digest, make_code
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import Workspace, WorkspaceInvitation, WorkspaceMembership, generate_workspace_slug
from notifications.events import notify_workspace_invited


INVITATION_EXPIRY_DAYS = 7
INVITATION_CODE_LIFETIME = timedelta(minutes=30)


def create_workspace(*, actor, **fields):
    for _ in range(5):
        slug = generate_workspace_slug()
        try:
            with transaction.atomic():
                workspace = Workspace.objects.create(slug=slug, **fields)
                WorkspaceMembership.objects.create(workspace=workspace, user=actor, role=WorkspaceMembership.Role.OWNER)
            return workspace
        except IntegrityError:
            if not Workspace.objects.filter(slug=slug).exists():
                raise
    raise ValidationError({"name": "Could not create an workspace. Please try again."})


def hash_invitation_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_invitation_code(email):
    for _ in range(10):
        code = make_code()
        digest = code_digest(email, "invitation", code)
        if not WorkspaceInvitation.objects.filter(token_hash=digest).exists():
            return code, digest
    raise ValidationError({"email": "Unable to issue an invitation code. Try again."})


def send_workspace_invitation_email(
    *,
    email,
    workspace_name,
    code,
    invitation_id=None,
    token_hash=None,
):
    subject_name = " ".join(workspace_name.splitlines())
    enqueue_branded_email(
        f"Invitation to join {subject_name} on TeamBoard", settings.DEFAULT_FROM_EMAIL, [email], code=code,
        en=(
            "You're invited to a workspace",
            f"You've been invited to join {workspace_name}. Sign in to TeamBoard with this email, then choose Accept an invitation in Workspaces. The code expires in 30 minutes.",
        ),
        fa=(
            "به یک فضای کاری دعوت شده‌اید",
            f"برای عضویت در «{workspace_name}» با همین ایمیل وارد تیم بورد شوید و در فهرست فضاهای کاری «پذیرش دعوت» را انتخاب کنید. کد تا ۳۰ دقیقه معتبر است.",
        ),
        guard={"kind": "invitation", "invitation_id": str(invitation_id), "token_hash": token_hash} if invitation_id else None,
    )


def create_workspace_invitation(
    *,
    workspace,
    invited_by,
    email,
):
    email = email.strip().lower()

    try:
        with transaction.atomic():
            now = timezone.now()

            # Expired pending invitations must not block a new invitation.
            WorkspaceInvitation.objects.filter(
                workspace=workspace,
                email=email,
                status=WorkspaceInvitation.Status.PENDING,
                expires_at__lte=now,
            ).update(
                status=WorkspaceInvitation.Status.EXPIRED
            )

            if workspace.memberships.filter(
                user__email__iexact=email,
            ).exists():
                raise ValidationError({
                    "email": (
                        "This user is already a member of the workspace."
                    )
                })

            if WorkspaceInvitation.objects.filter(
                workspace=workspace,
                email=email,
                status=WorkspaceInvitation.Status.PENDING,
                expires_at__gt=now,
            ).exists():
                raise ValidationError({
                    "email": (
                        "An active invitation already exists "
                        "for this email."
                    )
                })

            code, token_hash = new_invitation_code(email)

            invitation = WorkspaceInvitation.objects.create(
                workspace=workspace,
                email=email,
                invited_by=invited_by,
                token_hash=token_hash,
                code_expires_at=now + INVITATION_CODE_LIFETIME,
                expires_at=now + timedelta(
                    days=INVITATION_EXPIRY_DAYS
                ),
            )

            User = get_user_model()

            recipient = User.objects.filter(
                email__iexact=email,
                is_active=True,
            ).first()

            if recipient is not None:
                notify_workspace_invited(
                    invitation=invitation,
                    recipient=recipient,
                )

            send_workspace_invitation_email(
                email=email,
                workspace_name=workspace.name,
                code=code,
                invitation_id=invitation.pk,
                token_hash=invitation.token_hash,
            )

            return invitation

    except IntegrityError as exc:
        # Convert only the known duplicate-pending-invitation
        # constraint into a client-facing validation error.
        constraint_name = getattr(
            getattr(exc.__cause__, "diag", None),
            "constraint_name",
            None,
        )

        if constraint_name != "unique_pending_ws_invitation_email":
            raise

        raise ValidationError({
            "email": (
                "An active invitation already exists for this email."
            )
        }) from exc


def accept_workspace_invitation(*, user, token=None, invitation_id=None):
    lookup = {"pk": invitation_id, "email__iexact": user.email.strip()}
    if token is not None:
        if len(token) == 5 and token.isascii() and token.isdecimal():
            lookup = {"token_hash": code_digest(user.email.strip().lower(), "invitation", token), "code_expires_at__gt": timezone.now()}
        else:
            lookup = {"token_hash": hash_invitation_token(token)}
    expired = False

    with transaction.atomic():
        invitation = (
            WorkspaceInvitation.objects
            .select_for_update()
            .select_related("workspace")
            .filter(**lookup)
            .first()
        )

        if invitation is None:
            raise ValidationError({
                "token": "This invitation is invalid."
            })

        if invitation.status != WorkspaceInvitation.Status.PENDING:
            raise ValidationError({
                "token": "This invitation is no longer available."
            })

        now = timezone.now()

        if invitation.expires_at <= now:
            invitation.status = WorkspaceInvitation.Status.EXPIRED
            invitation.save(update_fields=["status"])
            expired = True
        else:
            if not user.is_active:
                raise ValidationError({
                    "detail": "Your account is not active."
                })

            if not getattr(user, "is_email_verified", False):
                raise ValidationError({
                    "email": "You must verify your email before accepting an invitation."
                })

            if user.email.strip().lower() != invitation.email.strip().lower():
                raise ValidationError({
                    "email": "Your verified account email does not match the invitation."
                })

            if WorkspaceMembership.objects.filter(
                workspace=invitation.workspace,
                user=user,
            ).exists():
                raise ValidationError({
                    "detail": "You are already a member of this workspace."
                })

            WorkspaceMembership.objects.create(
                workspace=invitation.workspace,
                user=user,
                role=WorkspaceMembership.Role.MEMBER,
            )

            invitation.status = WorkspaceInvitation.Status.ACCEPTED
            invitation.accepted_at = now
            invitation.save(update_fields=["status", "accepted_at"])

    if expired:
        raise ValidationError({
            "token": "This invitation has expired."
        })

    return invitation


@transaction.atomic
def resend_workspace_invitation(
    *,
    workspace,
    invitation_id,
    invited_by,
):
    now = timezone.now()

    try:
        invitation = (
            WorkspaceInvitation.objects
            .select_for_update()
            .select_related("workspace")
            .get(
                id=invitation_id,
                workspace=workspace,
            )
        )
    except WorkspaceInvitation.DoesNotExist:
        from rest_framework.exceptions import NotFound

        raise NotFound("Invitation not found.")

    if invitation.status in (
        WorkspaceInvitation.Status.ACCEPTED,
        WorkspaceInvitation.Status.REVOKED,
    ):
        raise ValidationError({
            "status": (
                "Accepted or revoked invitations cannot be resent."
            )
        })

    # An existing member does not need another invitation.
    if workspace.memberships.filter(
        user__email__iexact=invitation.email,
    ).exists():
        raise ValidationError({
            "email": "This user is already a member of the workspace."
        })

    # Clear stale pending records for this email before reactivating
    # this invitation, so the database uniqueness constraint is respected.
    WorkspaceInvitation.objects.filter(
        workspace=workspace,
        email=invitation.email,
        status=WorkspaceInvitation.Status.PENDING,
        expires_at__lte=now,
    ).exclude(
        pk=invitation.pk,
    ).update(
        status=WorkspaceInvitation.Status.EXPIRED,
    )

    # Do not create multiple active invitations for the same email.
    active_invitation_exists = (
        WorkspaceInvitation.objects.filter(
            workspace=workspace,
            email=invitation.email,
            status=WorkspaceInvitation.Status.PENDING,
            expires_at__gt=now,
        )
        .exclude(pk=invitation.pk)
        .exists()
    )

    if active_invitation_exists:
        raise ValidationError({
            "status": (
                "Another active invitation already exists for this email."
            )
        })

    code, invitation.token_hash = new_invitation_code(invitation.email)
    invitation.code_expires_at = now + INVITATION_CODE_LIFETIME
    invitation.status = WorkspaceInvitation.Status.PENDING
    invitation.expires_at = now + timedelta(
        days=INVITATION_EXPIRY_DAYS,
    )
    invitation.invited_by = invited_by

    invitation.save(
        update_fields=[
            "token_hash",
            "code_expires_at",
            "status",
            "expires_at",
            "invited_by",
        ]
    )

    send_workspace_invitation_email(
        email=invitation.email,
        workspace_name=workspace.name,
        code=code,
        invitation_id=invitation.pk,
        token_hash=invitation.token_hash,
    )

    return invitation
