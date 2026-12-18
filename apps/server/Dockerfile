# Server Catat BBM: satu image Bun untuk API Elysia + Drizzle.
FROM oven/bun:1.4.4
WORKDIR /app

# Manifest semua workspace dulu supaya layer install tidak diulang tiap kode berubah.
COPY package.json bun.lock ./
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile

# Hanya kode yang dipakai server saat runtime (migrasi ikut: apps/server/drizzle).
COPY packages/shared packages/shared
COPY apps/server apps/server

WORKDIR /app/apps/server
EXPOSE 3000
USER bun
CMD ["bun", "run", "start"]
