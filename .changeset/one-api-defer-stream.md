---
'@softistx/graphql-client': minor
---

One API for `@defer` and `@stream`, as Apollo Client's. `client.query` now returns a value that is both a `Promise` (the whole, final result, as before) and an `AsyncIterable` of the merged states `{ data, errors, dataState }`. The request is sent once however it is consumed, and a plain JSON answer yields one `'complete'` state. `useQuery` stays `loading` until the result is complete and returns `dataState` (`'empty'`, `'streaming'`, `'complete'`), a discriminated type: `data` is `DeepPartial<T>` while streaming and `T` when complete; a refetch keeps the previous whole result until the new one is whole. The cache writes, shared identical streams, the absence of batching for incremental operations and persisted queries are unchanged. New exported types: `QueryCall`, `StreamingResult`, `CompleteResult`; `IncrementalResult<T>` is now the union of the last two.

**Breaking** (a pre-1.0 minor): `client.queryIncremental` and `hasNext` are removed.

Migration:

- `client.queryIncremental(q)` becomes `client.query(q)`, iterated with `for await`.
- `state.hasNext` becomes `state.dataState !== 'complete'` (`'streaming'` or `'complete'`).
- `state.data` is `DeepPartial<T>` while `dataState` is `'streaming'`: narrow on `dataState` to read it as `T`.
- `useQuery(...).hasNext` becomes `useQuery(...).dataState`; `loading` now stays `true` until the last part, where it used to turn `false` on the first.
