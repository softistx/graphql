---
'@softistx/graphql-client': minor
---

Add `client.watchQuery(document, variables?, options?)`, an observable query like Apollo Client's: `subscribe` a callback (or `{ next, error, complete }`) and render each `@defer` / `@stream` state as its part arrives, with no `for await` loop. It emits each `IncrementalResult` (a plain query emits one `'complete'` state), `getCurrentResult()` reads the last state, and `refetch(variables?)` sends the request again. The request starts at the first subscriber and is shared by all of them; the last `unsubscribe`, or a `signal`, aborts it. Its errors are `query`'s. `ObservableQuery`, `QueryObserver` and `QuerySubscription` are exported.
