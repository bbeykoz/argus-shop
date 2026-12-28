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
# Görsel modelin çalıştırıcısı tarayıcılar için on ayrı derleme taşır (150 MB); Node üç dosya okur.
RUN find /prod/api/node_modules/.pnpm/onnxruntime-web@*/node_modules/onnxruntime-web/dist -type f \
  ! -name 'ort.node.min.mjs' ! -name 'ort-wasm-simd-threaded.mjs' \
  ! -name 'ort-wasm-simd-threaded.wasm' -delete

# Fotoğrafla aramanın görsel modeli (ADR-0124): Meta DINOv2-small, Apache-2.0. Sürüm ve özet sabit.
FROM scratch AS image-model
ADD --checksum=sha256:c179f8f7f592449c4c1bca4cd124a7538021428c5ffb89afde9503935b197efb \
  https://huggingface.co/onnx-community/dinov2-small/resolve/8b1f705a3a7f6f062f6bdd21986c1583d3ef105d/onnx/model_quantized.onnx \
  /dinov2-small.onnx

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
COPY --from=image-model --chown=argus:argus /dinov2-small.onnx ./models/
COPY infra/docker/dinov2-small.NOTICE.txt ./models/
ENV IMAGE_MODEL_PATH=/app/models/dinov2-small.onnx
USER argus
EXPOSE 4000
CMD ["node", "dist/main.js"]
