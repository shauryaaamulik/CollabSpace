# ADR-0001: Use CRDT (Yjs) over Operational Transformation (OT)

## Status
Accepted

## Context
CollabSpace requires multiple users to edit the same rich-text document concurrently, go offline, make edits locally, and merge cleanly on reconnect without losing work.

## Decision
Use a state/operation-based CRDT via **Yjs** (bound to TipTap/ProseMirror on the client), with binary updates persisted in PostgreSQL (`doc_update`) and periodically compacted into snapshots (`doc_snapshot`).

## Alternatives Considered
- **Operational Transformation (OT):** Requires a central authority to order and transform concurrent operations. Offline support and multi-gateway horizontal scaling are significantly harder to get right.

## Consequences
- Concurrent and offline edits commute and converge without central transformation.
- Document metadata (tombstones) grows over time, requiring background compaction into `doc_snapshot`.
- The backend stays simpler: it validates permissions, persists binary Yjs updates, and fans them out.
