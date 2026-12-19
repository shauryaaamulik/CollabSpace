.PHONY: up down status db-stop test lint

up:
	docker compose up --build -d

down:
	docker compose down -v

status:
	docker compose ps

db-stop:
	docker compose stop postgres redis

test:
	cd backend && go test ./... -race -cover
	cd frontend && pnpm test

lint:
	cd backend && go vet ./...
	cd frontend && pnpm lint
