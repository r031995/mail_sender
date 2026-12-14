# --- сборка интерфейса ---
FROM node:24-slim AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# --- сервер ---
FROM node:24-slim
ENV NODE_ENV=production TZ=Europe/Minsk DATA_DIR=/data WEB_DIR=/app/web PORT=8780 LEGACY_DB=/legacy/mailer.db
RUN apt-get update && apt-get install -y --no-install-recommends tzdata ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/ ./
COPY --from=web /web/dist /app/web
VOLUME /data
EXPOSE 8780 8781
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8780/api/setup/status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.js"]
