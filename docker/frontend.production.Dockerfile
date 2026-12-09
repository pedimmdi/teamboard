FROM node:22-alpine@sha256:9b3daf9d7e9859e656fbee474011092d9235b866b0f845f6da7134b799d05518 AS build
WORKDIR /app
COPY client/package.json client/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY client/ ./
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN node -e 'for (const name of ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_SITE_URL"]) { const raw = process.env[name]; const url = new URL(raw); if (url.protocol !== "https:" || url.origin !== raw || !url.hostname.includes(".") || url.port) throw Error(`${name} must be an HTTPS origin`); }' \
    && npm run build

FROM node:22-alpine@sha256:9b3daf9d7e9859e656fbee474011092d9235b866b0f845f6da7134b799d05518
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SITE_URL
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# The standalone server only needs Node. Keep package managers in the build stage.
RUN rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    && mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]
