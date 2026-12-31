from django.contrib.admin.apps import AdminConfig


class TeamBoardAdminConfig(AdminConfig):
    default_site = "config.admin_ui.TeamBoardAdminSite"
