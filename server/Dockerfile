# syntax=docker/dockerfile:1
# JarvisAI API image. Built by docker-compose.yml for development; the same image runs in production.
FROM node:24-alpine AS build
# Prisma's migration engine needs OpenSSL, which Alpine leaves out
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
# packages are kept in a build cache, so later builds don't download them again
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --no-audit --no-fund
COPY . .
# Prisma needs a DATABASE_URL to load its config, but generating the client doesn't connect
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate && npm run build

FROM node:24-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma7.config.ts ./
USER node
EXPOSE 4000
# apply any new database migrations, then start the API
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node dist/index.js"]
