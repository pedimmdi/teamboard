from django.apps import AppConfig


class TeamBoardMcpConfig(AppConfig):
    name = "teamboard_mcp"
    # Keep installed migration records, content types, and table names intact.
    label = "ai_integrations"
    verbose_name = "MCP"
