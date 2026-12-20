from datetime import timedelta
from secrets import randbelow

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import ValidationError

from accounts.models import EmailCode, User
from background.email_templates import enqueue_branded_email

CODE_LIFETIME = timedelta(minutes=10)
INVALID_CODE = "Invalid or expired code. Request a new code and try again."


def make_code():
    return f"{randbelow(100_000):05d}"


def code_digest(subject, purpose, code):
    return salted_hmac("teamboard.email-code", f"{purpose}:{subject}:{code}", algorithm="sha256").hexdigest()


def account_digest(user, purpose, code):
    subject = f"{user.pk}:{user.password}" if purpose == "password_reset" else user.pk
    return code_digest(subject, purpose, code)


@transaction.atomic
def issue_email_code(user, purpose):
    user = User.objects.select_for_update().get(pk=user.pk)
    if not user.is_active or (purpose == "verification" and user.is_email_verified):
        return
    code = make_code()
    current, _ = EmailCode.objects.update_or_create(user=user, purpose=purpose, defaults={
        "digest": account_digest(user, purpose, code),
        "expires_at": timezone.now() + CODE_LIFETIME,
        "attempts_left": 5,
    })
    verify = purpose == "verification"
    subject = "TeamBoard email verification code" if verify else "TeamBoard password reset code"
    title_en, title_fa = ("Verify your email", "ایمیل‌تان را تأیید کنید") if verify else ("Reset your password", "گذرواژه‌تان را بازنشانی کنید")
    enqueue_branded_email(
        subject, settings.DEFAULT_FROM_EMAIL, [user.email], code=code,
        en=(title_en, "Enter this code on the TeamBoard screen within 10 minutes. If you did not request it, you can ignore this email."),
        fa=(title_fa, "این کد را تا ۱۰ دقیقه در صفحهٔ مربوط در تیم بورد وارد کنید. اگر درخواستی نداده‌اید، این ایمیل را نادیده بگیرید."),
        guard={"kind": "email_code", "id": current.pk, "digest": current.digest},
    )


def check_email_code(user, purpose, code):
    """Called while the account row is locked inside a transaction."""
    if user is None:
        return None
    record = EmailCode.objects.select_for_update().filter(user=user, purpose=purpose).first()
    if record is None or record.expires_at <= timezone.now() or record.attempts_left == 0:
        return None
    if not constant_time_compare(record.digest, account_digest(user, purpose, code)):
        record.attempts_left -= 1
        record.save(update_fields=["attempts_left"])
        return None
    return record


def validate_new_password(user, password):
    if user.check_password(password):
        raise ValidationError({"new_password": "Choose a different password."})
    try:
        password_validation.validate_password(password, user=user)
    except DjangoValidationError as error:
        raise ValidationError({"new_password": error.messages}) from error


def redeem_account_code(email, code, *, purpose, password=None):
    from accounts.api.v1.views import invalidate_user_sessions

    with transaction.atomic():
        user = User.objects.select_for_update().filter(email__iexact=email, is_active=True).first()
        record = check_email_code(user, purpose, code) if user and not (purpose == "verification" and user.is_email_verified) else None
        if record:
            if purpose == "verification":
                user.is_email_verified = True
                user.save(update_fields=["is_email_verified"])
            else:
                validate_new_password(user, password)
                user.set_password(password)
                user.save(update_fields=["password"])
                invalidate_user_sessions(user)
            record.delete()
            return
    raise ValidationError({"code": INVALID_CODE})
