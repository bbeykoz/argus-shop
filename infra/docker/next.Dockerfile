# syntax=docker/dockerfile:1.7
# Argus Next.js imajı (web veya admin). Bağlam: repo kökü.
#   docker build -f infra/docker/next.Dockerfile --build-arg APP=web .

FROM node:26-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@10.34.9 && pnpm --version
WORKDIR /repo

FROM base AS prune
ARG APP
COPY . .
RUN pnpm dlx turbo@2.11.14 prune @argus/${APP} --docker

FROM base AS build
ARG APP
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /repo/out/full/ .
# turbo prune kök yapılandırmaları kopyalamaz.
COPY --from=prune /repo/tsconfig.base.json ./
RUN pnpm turbo run build --filter=@argus/${APP}

FROM node:26-alpine AS runtime
ARG APP
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 APP=${APP}
WORKDIR /app
# Güvenlik (ADR-0079): Alpine yamaları; çalışma anında gereksiz paket yöneticileri kaldırılır
# (npm'e gömülü bağımlılıklar imaj taramasında açık veriyordu ve saldırı yüzeyi büyütür).
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && addgroup -S argus && adduser -S argus -G argus
COPY --from=build --chown=argus:argus /repo/apps/${APP}/.next/standalone ./
COPY --from=build --chown=argus:argus /repo/apps/${APP}/.next/static ./apps/${APP}/.next/static
USER argus
EXPOSE 3000
CMD ["sh", "-c", "exec node apps/${APP}/server.js"]
