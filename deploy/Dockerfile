# Zona za klijente – Kundenpanel. Baut und startet das Next.js-Panel.
# Läuft auf dem Root-Server mit network_mode: host und hört nur auf 127.0.0.1:3020 (davor nginx + TLS).
FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund \
  && node -e "require('better-sqlite3')(':memory:').close(); require('@node-rs/argon2')" \
  && echo "native Module ok"
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORTAL_DB_PATH=/data/portal.db
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3020
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3020/prijava').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node_modules/.bin/next", "start", "-p", "3020", "-H", "127.0.0.1"]
