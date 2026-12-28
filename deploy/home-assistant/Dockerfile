FROM node:24-alpine
RUN apk add --no-cache tzdata
# The server as it was built for this release. `npm run addon` makes a folder that brings its own instead.
ARG BUILD_VERSION="0.25.0"
RUN mkdir /app && wget -qO /tmp/app.tgz "https://github.com/officialxndr/Pagebind/releases/download/v$BUILD_VERSION/pagebind-server.tar.gz" && tar xzf /tmp/app.tgz -C /app && rm /tmp/app.tgz
ENV PAGEBIND_DATA=/data/pagebind PAGEBIND_OPTIONS=/data/options.json PAGEBIND_PANEL_PORT=8099 NODE_ENV=production
LABEL io.hass.version="0.25.0" io.hass.type="app" io.hass.arch="aarch64|amd64"
CMD ["node", "/app/server/server.mjs"]
