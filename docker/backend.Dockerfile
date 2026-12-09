FROM python:3.14-slim@sha256:38252129834048ebaf378a26f982717f92dc6328708291e8638eb3d9c5940e58 AS dependencies

WORKDIR /build
COPY requirements.txt requirements-mcp.txt ./
RUN --mount=type=cache,target=/root/.cache/pip python -m venv /opt/venv \
    && /opt/venv/bin/pip install -r requirements-mcp.txt

FROM python:3.14-slim@sha256:38252129834048ebaf378a26f982717f92dc6328708291e8638eb3d9c5940e58 AS app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PATH="/opt/venv/bin:$PATH"

WORKDIR /app

COPY --from=dependencies /opt/venv /opt/venv

COPY config/ .
COPY docker/production-backend.sh /usr/local/bin/teamboard-production

RUN SECRET_KEY=collectstatic-build-only POSTGRES_PASSWORD=collectstatic-build-only \
    python manage.py collectstatic --noinput \
    && sed -i 's/\r$//' /usr/local/bin/teamboard-production \
    && chmod +x /usr/local/bin/teamboard-production

RUN groupadd --gid 10001 teamboard \
    && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin teamboard \
    && mkdir -p /app/media /app/private_attachments /app/private_chat_attachments \
    && chown -R 10001:10001 /app

USER 10001:10001

EXPOSE 8000

CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS gateway
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=app /app/staticfiles /srv/static

FROM app AS backend
