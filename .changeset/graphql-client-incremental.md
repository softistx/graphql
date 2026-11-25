---
'@softistx/graphql-client': minor
---

Add `@defer` and `@stream` support over `multipart/mixed`. A query that selects either is sent with an `Accept` header asking for incremental delivery, and its parts (the 2022 format and graphql-js 17's) are merged: `client.query` resolves with the final result, the new `client.queryIncremental` yields each `{ data, errors, hasNext }` state as a part arrives, the cache is written per part (a `@stream` list only once whole), and `useQuery` renders per part and returns `hasNext`. Identical queries in flight share one stream, an incremental operation is never batched, and persisted queries still work. Every other operation is unchanged. Fixes [#168](https://github.com/softistx/graphql/issues/168).
