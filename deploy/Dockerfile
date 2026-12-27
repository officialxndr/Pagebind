# Build from the project folder: docker build -f deploy/Dockerfile -t pagebind .
FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
RUN apk add --no-cache tzdata && mkdir /data && chown node /data
COPY --from=build /src/dist /app
ENV PAGEBIND_DATA=/data NODE_ENV=production
USER node
VOLUME /data
EXPOSE 8420
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8420/api/info || wget --no-check-certificate -qO- https://127.0.0.1:8420/api/info || exit 1
CMD ["node", "/app/server/server.mjs"]
