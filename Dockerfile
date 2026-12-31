# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.json
COPY src src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8787 \
    NODE_OPTIONS=--disable-proto=throw

RUN addgroup -S eravyo && adduser -S -G eravyo -H -s /sbin/nologin eravyo

COPY --from=build --chown=eravyo:eravyo /app/package.json /app/package.json
COPY --from=build --chown=eravyo:eravyo /app/node_modules /app/node_modules
COPY --from=build --chown=eravyo:eravyo /app/dist /app/dist

USER eravyo
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
