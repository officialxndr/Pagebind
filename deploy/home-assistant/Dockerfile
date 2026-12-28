FROM node:24-alpine
RUN apk add --no-cache tzdata
COPY app /app
ENV PAGEBIND_DATA=/data/pagebind PAGEBIND_OPTIONS=/data/options.json PAGEBIND_PANEL_PORT=8099 NODE_ENV=production
LABEL io.hass.version="0.24.0" io.hass.type="app" io.hass.arch="aarch64|amd64"
CMD ["node", "/app/server/server.mjs"]
