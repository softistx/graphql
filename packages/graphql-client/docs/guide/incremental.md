# Incremental delivery: `@defer` and `@stream`

A query with `@defer` or `@stream` is sent asking for `multipart/mixed`: the
server answers the fast fields first and the rest as they resolve, and the
client merges each part into one result.

```ts
import { createGraphQLClient } from '@softistx/graphql-client';
import { graphql } from './gql';

const client = createGraphQLClient({ url: 'https://api.example.com/graphql' });

const ProfileQuery = graphql(`
  query Profile {
    me {
      id
      ... @defer { posts { id title } }
    }
  }
`);

// The final, whole result, as for any query.
const { me } = await client.query(ProfileQuery);
```

## Without a loop

`client.watchQuery` is Apollo Client's observable query: you subscribe a
callback and render each state, with no `for await`.

```ts
const watched = client.watchQuery(ProfileQuery);

const subscription = watched.subscribe({
  next: (state) => {
    // Called once per part: 'streaming' until the last, then 'complete'.
    console.log(state.dataState, state.data);
  },
  error: (error) => console.error(error), // what `client.query` rejects with
  complete: () => console.log('all parts received'),
});

watched.getCurrentResult(); // the last state, undefined before the first part
await watched.refetch(); // send the request again; its states reach `next`
subscription.unsubscribe(); // the last one to leave aborts the request
```

- **It emits each `IncrementalResult`** as its part arrives: `data`, `errors`
  and `dataState`, `'streaming'` until the last state, which is `'complete'`.
  A query without `@defer` or `@stream` emits one `'complete'` state, then
  `complete` is called.
- **The request starts lazily and is shared.** Nothing is sent before the
  first `subscribe`. Every subscriber reads the same request: one joining
  while it runs gets the current state at once, then the next ones. The last
  `unsubscribe` aborts the request, and so does a `signal` in the options
  (`error` then receives its reason).
- **Errors are `query`'s.** A failure of the request (HTTP, network, a first
  part without data) and a GraphQL error answer reach `error` as an
  `ApiError`, as `await client.query(...)` would throw them. The errors of a
  part that is not the last stay in the state's `errors`.
- **`refetch(variables?)`** aborts the running request and sends it again to
  the network (`network-only`; `no-cache` stays), `variables` merged over the
  current ones. Its states go to the current
  subscribers, and the returned promise resolves with its last state or
  rejects with its error. Subscribers stay after `complete` or `error`, so a
  refetch reaches them; once the last one has left, the next `subscribe`
  sends the request again.
- **`getCurrentResult()`** returns the last state, `undefined` before the
  first part and again once the last subscriber has left.

The options are `query`'s (`signal`, `headers`, `timeout`, `onResponse`,
`retry`, `fetchPolicy`), and persisted queries, batching and the cache follow
the same rules. `ObservableQuery`, `QueryObserver` and `QuerySubscription`
are exported.

`client.query` also returns one value that is both a `Promise` and an
`AsyncIterable`, as Apollo Client's does: `await` it for the final result,
or iterate it for each state on the way ([below](#each-part-as-it-arrives-in-a-loop)).
There is no second method: `queryIncremental` was removed.

Only an operation that selects `@defer` or `@stream` changes: its `Accept`
header is `multipart/mixed;deferSpec=20220824,
application/graphql-response+json;q=0.9, application/json;q=0.8`. Every other
request keeps its headers and code path. A server that answers plain JSON
anyway (it does not support incremental delivery, or the response had nothing
to defer) is read as any query's answer.

## Each part as it arrives, in a loop

Iterating `client.query` (`for await`) yields the states the parts make:
`{ data, errors, dataState }`. `dataState` is `'streaming'` while more parts
are coming, and `'complete'` on the last state. `data` is typed `T` in both, as
in Apollo Client 4: while streaming, a deferred or streamed field may still be
missing at run time, so read it defensively. The type is a union on
`dataState`.

```ts
for await (const state of client.query(ProfileQuery)) {
  if (state.dataState === 'streaming') {
    // state.data.me.posts may be missing until its part arrives
    console.log(state.data.me.posts?.length ?? 'loading');
  } else {
    console.log(state.data.me.posts.length);
  }
}
```

The state types are exported, and `DeepPartial` stays as an opt-in helper for a
hand-typed document that wants its streaming `data` typed as partial
(`DeepPartial<Profile>`):

```ts
import type {
  DeepPartial,
  IncrementalResult, // the union a state is
  QueryCall, // what client.query returns: Promise<T> & AsyncIterable<state>
} from '@softistx/graphql-client';
```

### One request, awaited and iterated

The request starts when `client.query` is called, once, however the call is
consumed: the promise and every iterator share it.

```ts
const call = client.query(ProfileQuery);
const states: unknown[] = [];
const [data] = await Promise.all([
  call,
  (async () => {
    for await (const state of call) states.push(state);
  })(),
]);
// one request; states.at(-1)?.data equals data
```

An iterator that starts late begins at the newest state and gets every one
after it (a state holds the result so far, so nothing is lost); one opened
after the end yields the complete state. A `break` closes the
request unless the call is also awaited, which keeps it going to the last part
(an await started after a `break` rejects with `AbortError`). A `signal`
always aborts the request, and both the awaited and the iterated consumer
reject with `AbortError`.

- **Errors are in the states, not thrown.** A GraphQL error in any part
  accumulates in `errors`; the request's own failures (HTTP status, network,
  timeout, a body cut off) throw, as `query` does.
- **Awaited, `query` throws what the stream collected**: when the last state
  holds errors, the promise rejects with an `ApiError` (`httpStatus` 200)
  whose `data` is the merged result so far.
- **`break` or an abort stops the reading** and cancels the response body
  (a `break` only when the call is not also awaited; a `signal` always, both
  consumers rejecting with `AbortError`). A
  `signal` already aborted rejects before anything is sent.
- A document without `@defer` or `@stream` works too: it goes through the
  regular path (its normal `Accept`, batching, deduplication and cache) and
  yields one `'complete'` state, its GraphQL errors in that state.
- **`onUnauthenticated`** runs once, on the first state whose errors hold a
  401 (`extensions.http.status`), before you get that state; the stream goes
  on.
- A client whose `http` has no `group()` method cannot keep a multipart
  reply: it sends the plain `Accept` and reads the JSON answer, one state.

## Formats

Both wire formats are read, so any server works:

- the 2022 `deferSpec=20220824` format (`incremental` entries with a `path`,
  `data` or `items`; a streamed list's path ends with the index of its first
  item), as graphql-yoga and Apollo Router send it;
- graphql-js 17's format (`pending` with an `id` and a `path`, `incremental`
  entries naming their `id` and an optional `subPath`, `completed` with
  optional `errors`).

`errors` and `extensions` accumulate across parts (`extensions` merge key by
key, a later part winning). An empty `{}` part is a heartbeat and is ignored.

## Cache, dedupe, persisted queries, batching

- **Cache.** With `cache: normalizedCache()`, every merged state is written
  as it arrives, so a `cache.watch` is called when a part changes what it
  reads. A query's whole result reads back (`cache.read`, `cache-first`) once
  the last part is in; a cached whole result answers without a request. A
  part that fails late leaves the earlier `@defer` parts in the cache. With
  `@stream`, only the last state is written: a list cut short by an abort or
  a failure is never served as complete.
- **Dedupe.** Identical queries in flight share one stream, each caller
  reading every state; one caller leaving does not stop the others, and the
  last one leaving aborts the request. A caller that joins late starts at
  the newest state. Calls that write the cache and calls that do not
  (`fetchPolicy: 'no-cache'`) are not shared.
- **Persisted queries.** `documentId` and `apq` work as for any query; in
  `apq` mode a `PersistedQueryNotFound` reply is followed by one resend with
  the text.
- **Batching.** An incremental operation is never batched: it is sent on its
  own, whatever the `batch` option.
- **Mutations.** Only queries are read incrementally; a mutation with
  `@defer` is sent and read as before.

## Timeout and retry

`timeout` covers the whole stream: the request is aborted, and the loop
rejects with `ApiUnavailableError('timeout')`, if the last part has not
arrived in time. Raise it for a slow `@defer`:

```ts
await client.query(ProfileQuery, undefined, { timeout: 60_000 });
```

A stream is not resumed: a body that ends before its last part rejects with
`ApiUnavailableError('unreachable')`, and a part that is not valid JSON or
names an unknown `pending` id with `invalid-response`.

## React

`useQuery` renders again on every part and follows Apollo's `dataState`:

- `'empty'`: no data yet (loading, skipped, or the request failed before any
  part);
- `'streaming'`: the first part arrived, `data` is typed `T`, deferred fields may be missing;
- `'complete'`: the last part arrived, `data` is the whole `T`.

`loading` stays `true` until the result is complete, so a screen that shows
a spinner while `loading` waits for the whole result and one that wants the
parts reads `dataState`.

```tsx
import { useQuery } from '@softistx/graphql-client/react';

function Profile() {
  const result = useQuery(ProfileQuery);
  if (result.dataState === 'empty') return <p>Loading…</p>;
  const { data } = result; // deferred fields may be missing while streaming
  return (
    <>
      <h1>{data.me.id}</h1>
      <p>
        {data.me.posts
          ? `${data.me.posts.length} posts`
          : result.loading && 'Loading posts…'}
      </p>
    </>
  );
}
```

An error in a later part sets `error` beside the data received so far, and
`loading` ends. A `refetch` with the same variables keeps the previous whole
result on screen (`dataState: 'complete'`, `loading: true`) until the new one
is whole, without showing its parts, and writes the cache once, with the whole
new result; new variables start again at `'empty'`.

## Migrating from `queryIncremental`

| Before | Now |
| --- | --- |
| `client.queryIncremental(q)` | `client.query(q)`, iterated with `for await` |
| `state.hasNext` | `state.dataState !== 'complete'` (`'streaming'` / `'complete'`) |
| `IncrementalResult<T>` with `data: T` | a union on `dataState`; `data` is `T` in both (deferred fields may be missing while `'streaming'`) |
| `useQuery(...).hasNext` | `useQuery(...).dataState`, `'empty'`, `'streaming'` or `'complete'` |
| `loading` false from the first part | `loading` true until the last part |
