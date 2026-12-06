# syntax=docker/dockerfile:1

# ---- deps: install all workspaces from the lockfile ----
FROM oven/bun:1.3 AS deps
WORKDIR /app
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile

# ---- build: typecheck + bundle the SPA ----
FROM deps AS build
COPY . .
RUN bun run --cwd apps/web build

# ---- runtime: one Elysia process serves /api/* and the SPA ----
FROM oven/bun:1.3 AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/data/loanshark.db \
    WEB_DIST=/app/apps/web/dist
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --production
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir -p /data && chown bun:bun /data
USER bun
VOLUME /data
EXPOSE 3000
CMD ["bun", "apps/api/src/server.ts"]
