# Benchmarks

Load tests live in `loadtest/` and use [k6](https://k6.io/).

## Running Load Tests

1. Start the stack locally:
   ```bash
   docker compose up --build -d
   ```
2. Run the WebSocket sync scenario:
   ```bash
   k6 run loadtest/ws-sync.js
   ```

## Recorded Results

> Populate these tables with measured runs from `k6` and `go test -cover ./...`.

| Metric | Result | Conditions |
|---|---|---|
| Concurrent WebSocket connections per instance | _TBD_ | _instance size, k6 VUs_ |
| p50 / p95 / p99 edit-propagation latency | _TBD ms_ | _N clients, same region_ |
| Convergence after 60 s offline edit | _TBD_ | _property-based tests_ |
| Backend test coverage | _TBD %_ | `go test ./... -race -cover` |
