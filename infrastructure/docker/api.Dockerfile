# syntax=docker/dockerfile:1
# Build context: repository root.  docker build -f infrastructure/docker/api.Dockerfile .
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/ui-tokens/package.json packages/ui-tokens/
COPY packages/api-client/package.json packages/api-client/
# Only the API workspace and its shared packages are installed (no mobile toolchain).
RUN npm ci -w @estatex/api -w @estatex/shared --include-workspace-root --ignore-scripts

FROM deps AS build
COPY packages/tsconfig.base.json packages/
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @estatex/shared \
 && npx -w @estatex/api prisma generate \
 && npm run build -w @estatex/api

# Production dependencies only (the `build` stage keeps dev tools for migrations/seeding).
FROM build AS prod-deps
RUN npm prune --omit=dev -w @estatex/api -w @estatex/shared --include-workspace-root

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN useradd --system --uid 1001 estatex
COPY --from=prod-deps --chown=estatex /app/node_modules ./node_modules
COPY --from=build --chown=estatex /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build --chown=estatex /app/packages/shared/dist ./packages/shared/dist
COPY --from=build --chown=estatex /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=estatex /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=estatex /app/apps/api/prisma ./apps/api/prisma
COPY --from=build --chown=estatex /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
USER estatex
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://localhost:4000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Migrations run as a separate one-off step (see docs/deployment/README.md).
CMD ["node", "dist/main.js"]
