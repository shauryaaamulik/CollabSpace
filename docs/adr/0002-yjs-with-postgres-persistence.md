# ADR-0002: Persist Yjs Updates in PostgreSQL with Periodic Snapshots

## Status
Accepted

## Context
Yjs updates arrive as small binary deltas over WebSocket. Storing only a single mutable blob causes write contention and risks data loss; storing an unbounded append-only log slows down document cold starts.

## Decision
Append each incoming update to `doc_update (document_id, seq, update, created_at)` before acknowledging or broadcasting, and run a background compaction job that merges updates into `doc_snapshot (document_id, up_to_seq, state)` and prunes compacted rows.

## Consequences
- Persist-first guarantees no acknowledged edit is lost if a gateway crashes.
- Cold-start load time remains bounded because clients only replay updates after `up_to_seq`.
