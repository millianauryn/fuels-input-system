# Dashboard web: build Vite lalu sajikan statis lewat nginx.
FROM oven/bun:1.4.4 AS build
WORKDIR /app

# Manifest semua workspace dulu supaya layer install tidak diulang.
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile

COPY packages/shared packages/shared
COPY apps/web apps/web
WORKDIR /app/apps/web

# URL API ditanam saat build (browser yang memanggilnya).
ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL
RUN bun run build

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
