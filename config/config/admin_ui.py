from django.conf import settings
from django.contrib.admin import AdminSite
from django.contrib.admin.forms import AdminAuthenticationForm
from django.http import HttpResponseBadRequest, HttpResponseRedirect
from django.urls import path, reverse
from django.utils import translation
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_POST


ADMIN_LANGUAGE_COOKIE = "teamboard_admin_language"
ADMIN_LANGUAGES = ("en", "fa")

PERSIAN_APPS = {
    "accounts": "حساب‌های کاربری",
    "auth": "دسترسی‌ها",
    "comments": "نظرها",
    "projects": "پروژه‌ها",
    "tasks": "کارها",
    "token_blacklist": "توکن‌ها",
    "website": "وب‌سایت",
    "workspaces": "فضاهای کاری",
}
PERSIAN_MODELS = {
    "User": "کاربران",
    "Profile": "نمایه‌ها",
    "UserSession": "نشست‌ها",
    "Group": "گروه‌ها",
    "BlacklistedToken": "توکن‌های مسدودشده",
    "OutstandingToken": "توکن‌های ثبت‌شده",
    "Comment": "نظرهای کارها",
    "Project": "پروژه‌ها",
    "ProjectMembership": "اعضای پروژه",
    "Task": "کارها",
    "BlogPost": "مطالب وبلاگ",
    "BlogComment": "نظرهای وبلاگ",
    "ContactMessage": "پیام‌های تماس",
    "Workspace": "فضاهای کاری",
    "WorkspaceMembership": "اعضای فضای کاری",
    "WorkspaceInvitation": "دعوت‌نامه‌ها",
}


class AdminLanguageMiddleware:
    """Keep the admin language independent of the public pages and API."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not request.path_info.startswith("/admin/"):
            return self.get_response(request)
        language = request.COOKIES.get(ADMIN_LANGUAGE_COOKIE)
        request.LANGUAGE_CODE = language if language in ADMIN_LANGUAGES else "en"
        with translation.override(request.LANGUAGE_CODE):
            response = self.get_response(request)
            response.headers["Content-Language"] = request.LANGUAGE_CODE
            return response


@require_POST
@csrf_protect
def change_language(request):
    language = request.POST.get("language")
    if language not in ADMIN_LANGUAGES:
        return HttpResponseBadRequest()
    index = reverse("admin:index")
    target = request.POST.get("next", "")
    if not target.startswith(index) or not url_has_allowed_host_and_scheme(
        target, allowed_hosts=set(), require_https=request.is_secure(),
    ):
        target = index
    response = HttpResponseRedirect(target)
    response.set_cookie(
        ADMIN_LANGUAGE_COOKIE, language, path=index, max_age=365 * 86400,
        secure=request.is_secure() or settings.SESSION_COOKIE_SECURE,
        httponly=True, samesite="Lax",
    )
    return response


class TeamBoardLoginForm(AdminAuthenticationForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        email = self.fields["username"]
        email.label = "نشانی ایمیل" if translation.get_language() == "fa" else "Email address"
        email.widget.attrs.update(dir="ltr", inputmode="email")
        self.fields["password"].widget.attrs["dir"] = "ltr"


class TeamBoardAdminSite(AdminSite):
    site_title = "TeamBoard"
    site_header = "TeamBoard"
    login_form = TeamBoardLoginForm

    def get_urls(self):
        return [path("language/", change_language, name="language")] + super().get_urls()

    def get_app_list(self, request, app_label=None):
        apps = super().get_app_list(request, app_label)
        if translation.get_language() == "fa":
            for app in apps:
                app["name"] = PERSIAN_APPS.get(app["app_label"], app["name"])
                for model in app["models"]:
                    model["name"] = PERSIAN_MODELS.get(model["object_name"], model["name"])
        return apps
