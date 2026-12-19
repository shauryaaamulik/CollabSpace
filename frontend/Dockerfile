FROM node:22-alpine AS base
RUN corepack enable pnpm
WORKDIR /app

COPY package.json ./
RUN pnpm install --no-frozen-lockfile

COPY . .
EXPOSE 3000
CMD ["pnpm", "dev"]
