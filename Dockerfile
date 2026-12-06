# syntax=docker/dockerfile:1.7

FROM oven/bun:1.4.5-alpine AS build
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM oven/bun:1.4.5-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV SESSION_DB_PATH=/data/sessions.sqlite

RUN addgroup -S app && adduser -S -G app app

COPY --from=build --chown=app:app /app/package.json ./package.json
COPY --from=build --chown=app:app /app/build ./build

RUN mkdir -p /data && chown -R app:app /data

USER app
EXPOSE 3000
VOLUME ["/data"]

CMD ["bun", "./build/index.js"]
