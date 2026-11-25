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

Only an operation that selects `@defer` or `@stream` changes: its `Accept`
header is `multipart/mixed;deferSpec=20220824,
application/graphql-response+json;q=0.9, application/json;q=0.8`. Every other
request keeps its headers and code path. A server that answers plain JSON
anyway (it does not support incremental delivery, or the response had nothing
to defer) is read as any query's answer.

## Each part as it arrives

`client.queryIncremental` returns an async iterable of the states the parts
make: `{ data, errors, hasNext }`. `data` is partial while `hasNext` is
`true`, and the whole result on the last state.

```ts
for await (const { data, errors, hasNext } of client.queryIncremental(
  ProfileQuery,
)) {
  // data.me.posts is missing until its part arrives
  console.log(data.me.posts?.length ?? 'loading', hasNext);
}
```

`data` is typed as the document's result, as the client preset types a
document with `@defer` (its deferred fields optional until they arrive), so
test them for `undefined` while `hasNext` is `true`. For a document typed by
hand, wrap its result in `DeepPartial`, which the package exports:

```ts
import type { DeepPartial, IncrementalResult } from '@softistx/graphql-client';

type ProfileResult = {
  me: { id: string; posts: { id: string; title: string }[] };
};

type Progress = IncrementalResult<DeepPartial<ProfileResult>>;
```

- **Errors are in the states, not thrown.** A GraphQL error in any part
  accumulates in `errors`; the request's own failures (HTTP status, network,
  timeout, a body cut off) throw, as `query` does.
- **`query` throws what the stream collected**: when the last state holds
  errors, `query` rejects with an `ApiError` (`httpStatus` 200) whose `data`
  is the merged result so far.
- **`break` or an abort stops the reading** and cancels the response body. A
  `signal` already aborted rejects before anything is sent.
- A document without `@defer` or `@stream` works too: it goes through the
  regular path (its normal `Accept`, batching, deduplication and cache) and
  yields one state with `hasNext: false`, its GraphQL errors in that state.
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

`useQuery` renders again on every part and returns `hasNext`: `data` is
partial and `loading` is `false` from the first part until `hasNext` turns
`false`.

```tsx
import { useQuery } from '@softistx/graphql-client/react';

function Profile() {
  const { data, loading, hasNext } = useQuery(ProfileQuery);
  if (loading) return <p>Loading…</p>;
  return (
    <>
      <h1>{data?.me.id}</h1>
      <p>
        {data?.me.posts
          ? `${data.me.posts.length} posts`
          : hasNext && 'Loading posts…'}
      </p>
    </>
  );
}
```

`data` is typed as the whole result: test the deferred fields for
`undefined` while `hasNext` is `true`. An error in a later part sets `error`
beside the data received so far. `refetch` reads the parts again.
