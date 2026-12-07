#!/bin/sh
set -eu

if [ "${TEAMBOARD_ENABLE_MCP:-0}" = 1 ]; then
  export DJANGO_SETTINGS_MODULE=config.mcp_settings
  application=config.mcp_local_asgi:application
else
  export DJANGO_SETTINGS_MODULE=config.production_settings
  application=config.asgi:application
fi

if [ "$#" -gt 0 ]; then
  exec "$@"
fi
exec uvicorn "$application" --host 0.0.0.0 --port 8000 --ws wsproto \
  --proxy-headers --forwarded-allow-ips "${TEAMBOARD_PROXY_CIDR:?Set the gateway network CIDR}" --no-access-log
