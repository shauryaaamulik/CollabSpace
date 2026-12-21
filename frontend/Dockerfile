FROM node:24-alpine AS builder
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM nginx:1.29-alpine
COPY --from=builder /app/out /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Writes config.js from API_URL each time the container starts.
COPY --chmod=755 write-config.sh /docker-entrypoint.d/40-write-config.sh
ENV API_URL=http://localhost:8080
EXPOSE 3000
