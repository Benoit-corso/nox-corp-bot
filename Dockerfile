# syntax=docker/dockerfile:1
FROM denoland/deno:2.9.10 AS base

WORKDIR /app

# 1. Cache workspace dependencies first for optimal Docker layer caching
COPY deno.json deno.lock ./
COPY packages/shared/deno.json ./packages/shared/deno.json
COPY apps/portal/deno.json ./apps/portal/deno.json
COPY apps/bot/deno.json ./apps/bot/deno.json

RUN deno install

# 2. Copy workspace source code & pre-compile TypeScript cache
COPY packages ./packages
COPY apps ./apps
COPY OAuth ./OAuth

RUN deno cache packages/shared/mod.ts apps/portal/src/main.ts apps/bot/src/main.ts

# Drop root privileges for security
USER deno

# Target: OAuth & Incoming News Webhook Web Portal
FROM base AS portal
EXPOSE 8000
CMD ["run", "--allow-env", "--allow-net", "--allow-read", "apps/portal/src/main.ts"]

# Target: Discord Gateway Bot + News/RSS Scheduler
FROM base AS bot
CMD ["run", "--allow-env", "--allow-net", "--allow-read", "apps/bot/src/main.ts"]
