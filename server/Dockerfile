# JarvisAI API image. Built by docker-compose.yml for development; the same image runs in production.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Prisma needs a DATABASE_URL to load its config, but generating the client doesn't connect
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate && npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma7.config.ts ./
USER node
EXPOSE 4000
# apply any new database migrations, then start the API
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
