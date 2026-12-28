from zoneinfo import ZoneInfo

from django.utils import timezone


def account_day(user, instant=None):
    """Resolve today's civil date in the account's time zone."""
    profile = getattr(user, "profile", None)
    zone = ZoneInfo(profile.time_zone) if profile else ZoneInfo("UTC")
    return timezone.localdate(instant, zone)
