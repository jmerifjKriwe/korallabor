# syntax=docker/dockerfile:1

# Build-Stage: alle Abhängigkeiten installieren und die Web-App bauen.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Runtime-Stage: nur Produktions-Abhängigkeiten, Server und gebaute Web-App.
FROM node:24-alpine AS runtime
ENV NODE_ENV=production
# Zeitzone bestimmt, welcher Kalendertag zu einem Messzeitpunkt gehört
# (Kalibrierung, Erinnerungen); per TZ-Env überschreibbar.
RUN apk add --no-cache tzdata
ENV TZ=Europe/Berlin
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
# Datenverzeichnis (SQLite-Datenbank, VAPID-Schlüssel) – als Volume mounten.
RUN mkdir -p /app/data && chown -R node:node /app
USER node
ENV PORT=3001
EXPOSE 3001
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3001/ > /dev/null || exit 1
CMD ["node", "server/index.js"]