---
'@softistx/graphql-client': minor
---

One API for `@defer` and `@stream`, as Apollo Client's. `client.query` now returns a value that is both a `Promise` (the whole, final result, as before) and an `AsyncIterable` of the merged states `{ data, errors, dataState }`. The request is sent once however it is consumed, and a plain JSON answer yields one `'complete'` state. `useQuery` stays `loading` until the result is complete and returns `dataState` (`'empty'`, `'streaming'`, `'complete'`), a discriminated type: `data` is typed `T` in both states; a refetch keeps the previous whole result until the new one is whole. The cache writes (a quiet refetch over a whole result writes the cache once, with the whole new result), shared identical streams, the absence of batching for incremental operations and persisted queries are unchanged. New exported types: `QueryCall`, `StreamingResult`, `CompleteResult`; `IncrementalResult<T>` is now the union of the last two.

**Breaking** (a pre-1.0 minor): `client.queryIncremental` and `hasNext` are removed.

Migration:

- `client.queryIncremental(q)` becomes `client.query(q)`, iterated with `for await`.
- `state.hasNext` becomes `state.dataState !== 'complete'` (`'streaming'` or `'complete'`).
- `state.data` is typed `T` in both states, as in Apollo Client 4: while `'streaming'` a deferred field may be missing at run time. `DeepPartial` stays exported as an opt-in helper for a hand-typed document.
- Leaving the loop: a `break` closes the request unless the call is also awaited; a `signal` always aborts it, and both consumers reject with `AbortError`.
- `execute` on a query returns a plain `Promise`, not the iterable `QueryCall` of `query`.
- A plain `client.query` that fails and is never awaited no longer raises an `unhandledRejection`.
- `useQuery(...).hasNext` becomes `useQuery(...).dataState`; `loading` now stays `true` until the last part, where it used to turn `false` on the first.
