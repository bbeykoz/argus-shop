# syntax=docker/dockerfile:1.7
# Argus API imajı. Bağlam: repo kökü.  docker build -f infra/docker/api.Dockerfile .

FROM node:26-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
# Node 25+ corepack içermez; pnpm sürümü package.json'daki packageManager ile aynı tutulur.
RUN npm install -g pnpm@10.34.9 && pnpm --version
WORKDIR /repo

# Yalnızca API ve bağımlı workspace paketlerini içeren budanmış monorepo.
FROM base AS prune
COPY . .
RUN pnpm dlx turbo@2.11.14 prune @argus/api --docker

FROM base AS build
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /repo/out/full/ .
# turbo prune kök yapılandırmaları kopyalamaz.
COPY --from=prune /repo/tsconfig.base.json ./
RUN pnpm turbo run build --filter=@argus/api
# Yalnızca üretim bağımlılıklarıyla taşınabilir klasör.
RUN pnpm --filter=@argus/api deploy --prod --legacy /prod/api

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
# Güvenlik (ADR-0079): Alpine yamaları; çalışma anında gereksiz paket yöneticileri kaldırılır
# (npm'e gömülü bağımlılıklar imaj taramasında açık veriyordu ve saldırı yüzeyi büyütür).
# ffmpeg: ilan videosu dönüştürme (ADR-0123).
RUN apk upgrade --no-cache \
  && apk add --no-cache ffmpeg \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && addgroup -S argus && adduser -S argus -G argus
COPY --from=build --chown=argus:argus /prod/api ./
USER argus
EXPOSE 4000
CMD ["node", "dist/main.js"]
