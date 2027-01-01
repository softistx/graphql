# The client

## @softistx/graphql-client

A typed GraphQL client over `@nxgt/httpyz`: the documents' types set the
variables and the data, and every failure is a typed error.

### Layout

```
packages/graphql-client/src/
  index.ts       the public barrel
  client.ts      createGraphQLClient (three overloads: with a cache, without, either): the
                 ClientContext built once, query, mutate, execute and subscribe over it,
                 the hook, the transport choice
  run.ts         run (a query through the cache, a mutation then its write, the hook on
                 failure), sendQuery (dedupe, then batch), operationFor (the kind check) and
                 executedKind (execute's choice, a subscription refused): plain functions
                 over the data-only ClientContext
  report.ts      logError (the default onError: console.error) and writeToCache (a
                 result written, a throw to the cache's onError, never the caller's)
  options.ts     the option and client types (url or http shape, QueryRetry, NoInfer variables,
                 GraphQLClient<TCache>)
  send.ts        one operation sent (APQ's register resend included), and post: one POST of a
                 body or a batch's array, its headers, signal, timeout, retry; errors mapped
  response.ts    dataOf (errors, status, data), replyError (a whole reply), statusTextOf (a
                 reply's reason phrase, read by shape), refusedError (a
                 non-2xx stream reply, its body read: JSON, or an event stream through
                 httpyz's createSseParser), transportError (timeout, network,
                 unparsable body) and isHttpyzError (httpyz's errors by name, any copy)
  persisted.ts   the body for each persisted mode, the documentId check, the APQ hash (SHA-256,
                 cached per Operation) and the PersistedQueryNotFound test
  subscribe.ts   EventSubscription: one subscription over SSE (graphql-sse distinct
                 connections mode), each `next`'s data yielded, closed on every exit
  batch.ts       the Batcher: queries with the same call options posted as one array
  dedupe.ts      the Deduplicator: identical queries in flight share one request
  share.ts       Party: callers on one request, each with its own signal (dedupe and batch)
  keys.ts        callKey (headers, timeout, retry) and dedupeKey (text, variables as
                 stableJson, callKey)
  document.ts    operationOf: a TypedDocumentNode or TypedDocumentString read once, cached,
                 with the preset's __meta__.hash and the parsed node; fragmentNodeOf: a
                 fragment document's node (no operation needed); the only place that
                 reads the preset's documents (the cache walks the DocumentNode they return)
  errors.ts      ApiError, ApiErrorExtensions (an interface: apps merge into it),
                 ApiStatusError, ApiUnavailableError, isApiError, CacheMissError
  watch-query.ts watchQuery: the observable query over queryCall (subscribe, getCurrentResult,
                 refetch), one shared request per WatchedQuery
  incremental/   `@defer` and `@stream` over multipart/mixed
    detect.ts      isIncremental: a document selecting @defer or @stream, cached per DocumentNode
    multipart.ts   readParts: a streaming multipart/mixed reader (boundary, chunk cuts, parts handed
                   over when the next delimiter starts), the body cancelled on every exit
    merge.ts       merge: pure, both formats (graphql-js 17 pending/incremental/completed, 2022
                   path), copy-on-write, errors and extensions accumulated
    call.ts        Call: the Promise-and-AsyncIterable `client.query` returns, over one Flight; the
                   promise follower starts at the first `then`, an iterator at its first `next`
    stream.ts      snapshots: one operation posted, the multipart reply captured, each merged state;
                   a plain JSON reply is one state; APQ's not-found resend
    flights.ts     IncrementalFlights: identical queries share one stream, each caller its own signal
    query.ts       incrementalStates (cache, dedupe; with @stream only the last state is written), finalOf
    result.ts      IncrementalResult (StreamingResult | CompleteResult on `dataState`, `data` typed as the
                   document in both), DeepPartial (an opt-in helper, not used by the types)
  fetch-policy.ts  FetchPolicy and queryThrough: a query through the cache as its policy says,
                 an aborted signal checked before the cache is read
  cache/
    types.ts            the public cache types: GraphQLCache, NormalizedCacheOptions,
                        PossibleTypes, CacheKeys, EntityRef, FieldModifier, FragmentOptions,
                        VariablesThen
    normalized-cache.ts class NormalizedCache implements GraphQLCache over one store and its
                        watchers; each public method is one batch, flushed to the watchers at
                        its end; a watch keeps a copy of its last result to compare with
    typename.ts         withTypename (a copy with __typename, cached per DocumentNode) and
                        cachedOperation (what a client with a cache sends; documentId check)
    selection.ts        cacheDocumentOf (operation, fragments, root key), fragmentDocumentOf
                        (the fragment named, else the first), variablesOf (defaults),
                        collectFields (@skip/@include, fragments, response keys)
    type-match.ts       typeMatcher: a type condition against a __typename, by possibleTypes
    identity.ts         identify: `<__typename>:<id | _id | keys[type]()>`, or none
    field-key.ts        fieldKey: the name and its sorted arguments; stableJson
    write.ts            writeResult: normalizes a result into the store
    read.ts             readResult and readEntity (an operation's root, a fragment's entity):
                        denormalize a result and record its dependencies
    store.ts            EntityStore: entities by key, merge, evict, modify (every next computed
                        and checked, then applied), clear, takeChanges; StagedWrites: a write
                        held aside, then committed whole
    changes.ts          Changes (what a batch changed) and Dependencies (what a read used)
    watchers.ts         Watchers: each watch refreshed once per batch that touched it, a throw
                        to onError and the next watch still run; a batch made by a callback
                        queued until the current one is over
    values.ts           Reference, StoreObject, isPlainObject (prototype Object.prototype or
                        null), assertJson, equal, deepMerge
  react/                the `./react` subpath (entry point `react/index.ts`, in `nxgt.entrypoints`)
    index.ts            its barrel
    context.ts          GraphQLProvider, useClient (throws `noProvider` outside one)
    stable.ts           useStable (useMemo on the key: no ref written in a render), variablesKey,
                        headersKey
    watched.ts          useWatched: a cache read and its watch through useSyncExternalStore,
                        the snapshot the object the watch last delivered
    query-run.ts        startQuery (the effect: clear `disposed`, run; the cleanup sets it
                        and aborts), refetchQuery, stateFor: plain functions over one
                        QueryRequest
    use-query.ts        useQuery: the QueryRequest memoized by value, the cache read, the state
    use-mutation.ts     useMutation: the last call recorded, nothing after unmount or reset
    use-subscription.ts useSubscription: one connection per effect, closed in its cleanup
    use-fragment.ts     useFragment: readFragment and watchFragment through useWatched
packages/graphql-client/test/
  declarations/         client.ts, react.ts and extensions.ts (an app's ApiErrorExtensions
                        augmentation): the consumer fixtures verify:artifacts emits
  dom.ts                happy-dom for the React specs only: registered while one runs, the
                        runtime's fetch, Request, AbortSignal, streams and timers kept
  react.ts              the React specs' fetch doubles (a held answer, an event stream) and wrapper
```

### Invariants

- **Only an operation selecting `@defer` or `@stream` changes headers or path**
  (`isIncremental`). Its multipart reply is taken from a per-call httpyz group
  middleware (a body-less stand-in goes back to `post`); any other reply, an
  error status included, passes through as for every query. An incremental
  operation is never batched, a mutation is never read incrementally, and the
  `timeout` covers the whole stream. Without `group()` on the client passed as
  `http`, the plain `accept` goes out and the reply is read as JSON. A reply
  body that stalls past the timeout is `ApiUnavailableError('timeout')` whose
  `cause` is the runtime's own timeout error, not httpyz's `TimeoutError` (the
  incremental path reads the body itself). `client.query` on a document
  with neither directive takes the regular path and yields one state.
  **One request whatever the consumer** (`client.spec.ts`, "one call"): awaiting,
  iterating or both sends one request; it aborts once every follower has left; a
  `break` aborts it unless the call is awaited; a `signal` rejects both consumers
  with `AbortError`. A failing call nobody consumes raises no `unhandledRejection`
  (`plainCall` catches its own promise), and the promise follower is lazy, so a
  never-awaited call costs nothing but the request.
- **A mutation is never retried, deduplicated or batched, and never sent
  twice, except APQ's register resend**: in `apq` mode, after the server
  answered `PersistedQueryNotFound` (nothing ran), it is posted once more with
  its text. Exactly once.
- **Deduplication sits above batching**: identical queries share one batch
  entry. A batch holds only calls with the same `callKey` (headers, timeout,
  retry); a batch of one is posted as a plain body. Each entry keeps its own
  signal through `Party`: aborted before the batch leaves, it is dropped; a sent
  batch is aborted only when every entry has left.
- **A batch reply that is not an array of the batch's length** rejects every
  entry with `replyError`: its `ApiError` (any status) when the body carries
  errors, `ApiStatusError` on a non-2xx, else
  `ApiUnavailableError('invalid-response')`. Each array entry goes
  through `dataOf` with the reply's HTTP status.
- **A subscription is never retried, reconnected, deduplicated or batched**:
  `retry: false` and `reconnect: false` on httpyz's `events()`, whatever the
  client's `retry`. Its one second connection is APQ's register resend, after
  `PersistedQueryNotFound` in a refused connection's body (JSON or an event
  stream) or as the first event (nothing ran). Exactly once.
- **An error status's event stream is read for its GraphQL errors** (since
  0.4.0): `refusedError` parses a body labelled `text/event-stream` with
  `createSseParser` from `@nxgt/httpyz/integration` (`push` the text, then
  `end()`, which flushes a last event with no blank line after it). Never
  hand-parse SSE here. The first `next` event whose data is a result with
  non-empty `errors` goes through `dataOf`, so it is the same `ApiError` a
  refused JSON body gives (`status` by the usual rule, `httpStatus` the raw
  status), and `isPersistedQueryNotFound` sees it: graphql-yoga's default APQ
  answer, a 404 event stream, is resent with the text, no
  `forceStatusCodeOk` needed. A stream with no such event (no `next`, a
  result without errors, data that is not JSON) stays
  `ApiStatusError(status)` with the raw text as `body`; only a body labelled
  `text/event-stream` is parsed. The parser comes from this package's own
  httpyz dependency: it reads text and never touches the caller's `http`
  copy. `subscribe.spec.ts`'s `yoga` bodies are graphql-yoga 5's exact output,
  captured from a probe server.
- **A failure is mapped before the stream closes**: `#results` catches and
  throws `failureOf(error)` before its `finally` closes the stream, since
  closing aborts the request and a refused connection's body is read after.
  The fetch doubles in `subscribe.spec.ts` error their body on abort as real
  fetch does, and `subscribe.server.spec.ts` runs the same paths over
  `Bun.serve`.
- **A subscription always asks for `accept: text/event-stream`**, over a
  client-level `accept`; only its own `headers` can change it.
- **A subscription's connection is closed on every exit path**: `complete`,
  the stream's end, `close()`, `break`/`return`, an error (a `next` carrying
  errors throws its `ApiError` and ends it, as a query does), and an abort,
  which rejects with the signal's reason. `subscribe()` checks the kind and the
  persisted hash at once; it connects only on the first iteration.
- **`documentId` mode refuses a document with no hash before anything is
  sent** (`checkPersistable` in `run`), so one bad document never fails a batch.
- **`retry.delay`, a function, is not part of a key**: calls differing only in
  it share a request (a comment on `callKey` says so).
- **`onUnauthenticated` runs after httpyz's `auth.refresh` for an HTTP 401,
  and directly for a GraphQL error carrying `extensions.http.status` 401 on any
  HTTP status** (httpyz replays only on an HTTP 401). It runs once per caller,
  deduplicated callers included, and is awaited; what it throws is what the
  caller gets.
- **An `ApiError`'s `status` is a failure status unless `extensions.http.status` names another**:
  `extensions.http.status`, else the HTTP status when it is ≥ 400, else 400.
  `httpStatus` is the HTTP status as it came. A refusal on HTTP 200 reads 400
  (`errors.spec.ts`, `client.spec.ts`: 200 gives 400 and `httpStatus` 200, 502
  gives 502, an extension's status wins on any HTTP status). Breaking in 0.2.0;
  a change to it is breaking again. `isUnauthenticated` reads `status`, so a
  401 hook never runs for a 200 or a 400.
- **`ApiStatusError(status, body, options?)` keeps its two- and three-argument
  forms**: `statusText` is an option beside `cause` (`ApiStatusErrorOptions`),
  default `''`, never a fourth positional argument. It comes from the
  `Response` (`statusTextOf` reads httpyz's `reply.response` by shape: an
  application's own httpyz copy may lack it); httpyz's `ValidationError`
  carries no `Response`, so a non-2xx that did not parse has `''`.
- **`ApiErrorExtensions` is an interface with an index signature**, never a
  type alias: an application merges its keys into it
  (`declare module '@softistx/graphql-client'`), through the re-export of the
  published `.d.ts`, under `bundler` and `nodenext`
  (`test/declarations/extensions.ts`). A key the package declares must keep a
  type an augmentation can repeat.
- **`execute` is `query` or `mutate`, nothing of its own**: `executedKind`
  reads the operation, refuses a subscription with `TypeError: execute() was
  given a subscription: use subscribe()`, and `run` does the rest, so the
  retries, deduplication, batching, cache, hook and errors are theirs. It is
  `async`, so every refusal is a rejection, as `query`'s. Its options are
  `CallOptions`: a `TypedDocumentNode` does not carry its operation type, so
  `retry` and `fetchPolicy` are not accepted (a cast still reaches `run`,
  which a query honours).

- **Source imports carry no extension.**
- **A deadline firing while the body is read is httpyz's `TimeoutError`**
  (from 0.4, message `reply body not read within <n> ms`), so
  `ApiUnavailableError('timeout')` with it as `cause`; `transport.spec.ts`
  checks it over a stalling body. `isBodyTimeout` in `response.ts` still maps
  the signal's `DOMException` named `TimeoutError`: that is what an
  application's own httpyz copy before 0.4, passed as `http`, rejects with,
  and the client guide promises another copy's timeout is an
  `ApiUnavailableError`. A caller's own deadline never reaches it: `post` and
  `#results` rethrow an aborted `signal`'s reason first.
- **A reply body cut off mid-read is httpyz's `NetworkError`** (from 0.4.1:
  its message ends `reply body cut off`, httpyz's body stage, which is not a
  field; the runtime's `TypeError` is its `cause`), so
  `ApiUnavailableError('unreachable')`; it is not retried. `transport.spec.ts`
  checks it over a stream that errors mid-read.
  Only a body that arrived whole but is not JSON is `invalid-response`. A
  refused subscription is the exception: `refusedError` keeps an
  `ApiStatusError` (its status is known), `body` undefined and the read error
  as `cause`.
- **httpyz's errors are matched by `name`, never `instanceof`**
  (`isHttpyzError` in `response.ts`: `TimeoutError`, `NetworkError`,
  `ValidationError`, `UndeclaredStatusError`), each field they need checked
  before it is read, as `isApiError` is cross-copy: an application may pass
  its own httpyz copy as `http`, whose classes are not this package's. A
  `DOMException` never matches; an older copy's body-read timeout is
  `isBodyTimeout`'s own check.
  `transport.spec.ts` throws look-alike plain errors from an httpyz middleware (`use`).
