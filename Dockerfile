# The whole app (web pages + API) in one container. Only PostgreSQL is external.
#   docker build -t collabspace .
#   docker run -p 8080:8080 -e DATABASE_URL=postgres://... -e FRONTEND_URL=http://localhost:8080 collabspace
FROM node:24-alpine AS web
RUN corepack enable
WORKDIR /app
COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ .
RUN pnpm build

FROM golang:1.26-alpine AS api
WORKDIR /app
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /bin/server ./cmd/server

FROM alpine:3.22
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 app
COPY --from=api /bin/server /usr/local/bin/server
COPY --from=web /app/out /srv/web
ENV STATIC_DIR=/srv/web
USER app
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/server"]
