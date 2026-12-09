# Two build targets from one file:
#   dev  - `next dev` with hot reload. Used by docker-compose.yml.
#   prod - `next build` with a standalone server, non-root.
FROM node:22-alpine AS base

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./


FROM base AS dev

RUN npm ci

COPY . .

EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0", "--port", "3000"]


FROM base AS build

RUN npm ci

COPY . .

# next.config.ts bakes the /api rewrite destination in at build time, so the backend's address
# must be known here (the Kubernetes Service name, or `backend` in docker-compose.prod.yml).
ARG BACKEND_URL=http://backend:8000
ENV BACKEND_URL=$BACKEND_URL

RUN npm run build


FROM node:22-alpine AS prod

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static

USER node

EXPOSE 3000
CMD ["node", "server.js"]
