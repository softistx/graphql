# Client

How to create a client, run queries and mutations, and what each option does.

```ts
import { createGraphQLClient } from '@softistx/graphql-client';
import { graphql } from './gql';

const client = createGraphQLClient({ url: 'https://api.example.com/graphql' });

const Hello = graphql(`query Hello { hello }`);
const { hello } = await client.query(Hello);
```

## Documents

`query`, `mutate`, `execute` and `subscribe` (see [Subscriptions](subscriptions.md)) take
what the client preset writes: a `TypedDocumentNode`
(`documentMode: 'documentNode'`, the default) or a `TypedDocumentString`
(`documentMode: 'string'`). Both carry the result and variables types.

```ts
import type { GraphQLDocument } from '@softistx/graphql-client';

// GraphQLDocument<TResult, TVariables> = DocumentTypeDecoration<TResult, TVariables>
```

A document node is printed once, a string is sent as written; both are read
once and cached. A document with no operation throws a `TypeError`
(see [troubleshooting](../troubleshooting.md)).

## Creating a client

Two shapes, never both.

### With `url`

The client builds its own `@nxgt/httpyz` client, and accepts its options.

```ts
import { createGraphQLClient } from '@softistx/graphql-client';

let token = 'abc';

const client = createGraphQLClient({
  url: 'https://api.example.com/graphql',
  headers: { 'x-client': 'web' },
  timeout: 10_000,
  auth: {
    token: () => token,
    refresh: async () => {
      token = await fetchNewToken();
    },
  },
});

declare function fetchNewToken(): Promise<string>;
```

| Option | Type | Default | Effect |
| --- | --- | --- | --- |
| `url` | `string \| URL` | required | the GraphQL endpoint, sent as the base URL |
| `fetch` | `(request: Request) => Response \| Promise<Response>` | `globalThis.fetch` | sends each request; takes a `Request`, so a Hono `app.fetch` fits and is the mock hook in tests |
| `headers` | `HeadersInit \| () => HeadersInit \| Promise<HeadersInit>` | none | sent with every request |
| `timeout` | `number` | none | milliseconds before the call fails (`ApiUnavailableError`, reason `timeout`), reading the body included |
| `auth` | `{ token, refresh?, scheme? }` | none | a bearer token on every request, refreshed once on a 401 |
| `init` | fetch options | none | `credentials`, `mode`, `cache`… |
| `use` | httpyz middleware | none | around every request |
| `retry` | `number \| Omit<RetryOptions, 'methods'> \| false` | none | retries of a query |
| `dedupe` | `boolean` | `true` | identical in-flight queries share one request |
| `persisted` | `false \| { mode: 'documentId' } \| { mode: 'apq' }` | `false` | operations sent by a hash instead of their text; see [Persisted queries](#persisted-queries) |
| `batch` | `false \| { max?: number; wait?: number }` | `false` | queries issued together posted as one array; see [Batching](#batching) |
| `cache` | `GraphQLCache` | none | `normalizedCache()`: results kept entity by entity, for the browser; see [Normalized cache](cache.md) |
| `onUnauthenticated` | `(error) => void \| Promise<void>` | none | see [Errors](errors.md#onunauthenticated) |

Mocking in a test:

```ts
const client = createGraphQLClient({
  url: 'http://test/graphql',
  fetch: async (request) => {
    const { query } = (await request.json()) as { query: string };
    return Response.json({ data: { hello: `got ${query.length} chars` } });
  },
});
```

### Over an existing httpyz client

```ts
import { createGraphQLClient } from '@softistx/graphql-client';
import { createHttpClient } from '@nxgt/httpyz';

const http = createHttpClient({ baseUrl: 'https://api.example.com' });

const client = createGraphQLClient({ http, path: '/graphql' });
```

`path` defaults to `/graphql`. The transport is on `client.http` for what is
not GraphQL. `url`-only options (`headers`, `timeout`, `auth`…) belong to the
client you pass; `retry`, `dedupe`, `persisted`, `batch`, `cache` and
`onUnauthenticated` stay available.

Your httpyz client may come from another copy of `@nxgt/httpyz` than the one
this package installs (another version in `node_modules`): its errors are
recognised by name, never by class, so a timeout or a network failure is
still an `ApiUnavailableError`.

```ts
import type { GraphQLClient, GraphQLClientOptions } from '@softistx/graphql-client';
```

### The client's type follows `cache`

`createGraphQLClient` types `client.cache` from its options. Given a
`cache`, it is a `GraphQLCache`, read without a `!`; given none, it is
`undefined`, as it is at runtime. Nothing else changes, and nothing changes at
runtime.

```ts
const cached = createGraphQLClient({ url, cache: normalizedCache() });
cached.cache.evict('User:42'); // GraphQLClient<GraphQLCache>: no `!`

const plain = createGraphQLClient({ url });
plain.cache; // GraphQLClient<undefined>: `undefined`
```

`GraphQLClient` with no argument is either kind, its `cache` a `GraphQLCache |
undefined`: type a parameter, a context or a field with it, and check
`cache` there. Options typed `GraphQLClientOptions`, whose `cache` the types
cannot tell, give that same `GraphQLClient`, as `ReturnType<typeof
createGraphQLClient>` does.

```ts
function forget(client: GraphQLClient, id: string) {
  client.cache?.evict(`User:${id}`); // either kind of client
}
forget(cached, '42');
forget(plain, '42');
```

`createGraphQLClient` is overloaded for this, so an option it does not take
is reported as `No overload matches this call`, followed by the option's
name.

## Query and mutate

```ts
interface GraphQLClient<
  TCache extends GraphQLCache | undefined = GraphQLCache | undefined,
> {
  query<TResult, TVariables>(
    document: GraphQLDocument<TResult, TVariables>,
    // NoInfer: the document alone sets the variables' type
    ...args: VariablesArgs<NoInfer<TVariables>, QueryOptions>
  ): Promise<TResult>;
  watchQuery<TResult, TVariables>(
    document: GraphQLDocument<TResult, TVariables>,
    ...args: VariablesArgs<NoInfer<TVariables>, QueryOptions>
  ): ObservableQuery<TResult, TVariables>; // see watchQuery, below
  mutate<TResult, TVariables>(
    document: GraphQLDocument<TResult, TVariables>,
    ...args: VariablesArgs<NoInfer<TVariables>, CallOptions>
  ): Promise<TResult>;
  execute<TResult, TVariables>( // see Execute, below
    document: GraphQLDocument<TResult, TVariables>,
    ...args: VariablesArgs<NoInfer<TVariables>, CallOptions>
  ): Promise<TResult>;
  readonly http: HttpClient;
  readonly cache: TCache; // see The client's type follows `cache`
}
```

Both return the response's `data`; any GraphQL error throws. Variables are
required when the operation has a required one, optional otherwise. The
document alone sets their type, so a key the operation does not declare is a
type error.

```ts
const { user } = await client.query(UserQuery, { id: '42' }); // variables required
const { hello } = await client.query(Hello);                  // none needed

const { renameUser } = await client.mutate(RenameUser, { id: '42', name: 'Ada' });
```

Per-call options:

| Option | Type | Applies to | Effect |
| --- | --- | --- | --- |
| `signal` | `AbortSignal` | both | aborts the call: it rejects with the signal's reason |
| `headers` | `HeadersInit` | both | over the client's headers, for this call |
| `timeout` | `number` | both | milliseconds, instead of the client's |
| `onResponse` | `(response: Response) => void` | both | receives this call's HTTP response, its headers included; see [Response headers](#response-headers) |
| `retry` | `number \| Omit<RetryOptions, 'methods'> \| false` | `query` only | instead of the client's |
| `fetchPolicy` | `'cache-first' \| 'network-only' \| 'cache-only' \| 'no-cache'` | `query` only | whether the cache answers; see [Fetch policies](cache.md#fetch-policies) |

```ts
const controller = new AbortController();
await client.query(UserQuery, { id: '42' }, {
  signal: controller.signal,
  headers: { 'x-request-id': 'r1' },
  timeout: 2_000,
});
```

`query()` refuses a mutation document and `mutate()` a query, with a
`TypeError` (`query() was given a mutation`).

A query that selects `@defer` or `@stream` is sent asking for
`multipart/mixed`: `query()` is a promise of the merged result once the last
part arrived, and an async iterable of each state as it arrives (`for await`,
`dataState` `'streaming'` then `'complete'`), over one request. See
[Incremental delivery](incremental.md).

## watchQuery

`client.watchQuery(document, variables?, options?)` returns an observable
query: the way to show each part of a `@defer` or `@stream` query as it
arrives without a `for await` loop (see
[Incremental delivery](incremental.md#without-a-loop)). The options are
`query`'s.

```ts
interface ObservableQuery<TResult, TVariables> {
  subscribe(
    observer:
      | QueryObserver<TResult>
      | ((result: IncrementalResult<TResult>) => void),
  ): QuerySubscription; // { unsubscribe(): void }
  getCurrentResult(): IncrementalResult<TResult> | undefined;
  refetch(
    variables?: Partial<TVariables>,
  ): Promise<IncrementalResult<TResult> | undefined>;
}

interface QueryObserver<TResult> {
  next?: (result: IncrementalResult<TResult>) => void;
  error?: (error: unknown) => void;
  complete?: () => void;
}
```

```ts
const watched = client.watchQuery(UserQuery, { id: '42' });
const subscription = watched.subscribe((state) => console.log(state.data));
```

- `subscribe` emits each `IncrementalResult`; a plain query emits one
  `'complete'` state, then `complete` is called. A function is a `next`.
- Nothing is sent until the first `subscribe`; every subscriber shares one
  request, and the last `unsubscribe` or the `signal` aborts it.
- `error` receives what `client.query` would throw (`ApiError`,
  `ApiStatusError`, `ApiUnavailableError`, the signal's reason).
- `getCurrentResult()` is the last state, `undefined` before the first part
  and again once the last subscriber has left.
- `error` and `complete` end the current run; `refetch` starts another, whose
  states reach the same listeners. A listener joining after a GraphQL error
  answer gets `error` alone, and `getCurrentResult()` keeps that state.
- A listener that throws is logged (`console.error`), never ending the
  process or the other listeners.
- `refetch(variables?)` sends the request again to the network, `variables`
  merged over the current ones, and resolves with its last state (`undefined` when another run
  or the last `unsubscribe` replaced it).

## Execute

`execute` runs a query or a mutation, whichever the document holds, for code
that forwards documents it does not choose: a server-side route passing any
typed document on. It is `query` for a query and `mutate` for a mutation,
the same request, retries, deduplication, batching, cache and errors.

```ts
export function run<TResult, TVariables>(
  document: GraphQLDocument<TResult, TVariables>,
  ...args: VariablesArgs<NoInfer<TVariables>, CallOptions>
): Promise<TResult> {
  return client.execute(document, ...args);
}

await client.execute(UserQuery, { id: '42' });                    // a query
await client.execute(RenameUser, { id: '42', name: 'Ada' }, {     // a mutation
  headers: { 'x-request-id': 'r1' },
});
```

Its options are what `query` and `mutate` both take: `signal`, `headers`,
`timeout` and `onResponse` (see [Response headers](#response-headers)). A
document's types carry its result and variables, not whether it is a query, so `retry` and `fetchPolicy`, a query's only, are not
accepted; a query through `execute` gets the client's `retry` and the default
fetch policy. Call `query` when you need them.

On a query, `execute` returns a plain `Promise`, not the `QueryCall` of `query`: to iterate
@defer or @stream states, call `query`.

A subscription document rejects with a `TypeError`, `execute() was given a
subscription: use subscribe()`, before anything is sent. Like `query` and
`mutate`, `execute` never throws: every refusal is a rejected promise.

## Response headers

A server-side caller often needs a header of the answer: `Set-Cookie` to relay,
`Retry-After` of a throttled call, a request id. The `onResponse` call option
receives the HTTP `Response` of that call (`query`, `mutate` and `execute`),
so nothing is shared between concurrent calls.

```ts
let requestId: string | null = null;
const data = await client.execute(UserQuery, { id: '42' }, {
  onResponse: (response) => {
    requestId = response.headers.get('x-request-id');
  },
});
```

- It runs for every answered call, a failed one included: it runs before the
  `ApiError` or `ApiStatusError` is thrown, so `Retry-After` is readable.
- It does not run when nothing was answered (a network failure, a timeout, an
  abort) nor for a result served from the cache.
- The body is already read: take the result from `data`, not from
  `response.json()`.
- A call with `onResponse` is sent on its own: it never shares a request with
  an identical query in flight and is never batched, so its response is its own.
- With `persisted: { mode: 'apq' }`, it runs for each answer, the one that
  asked for the query text included.
- With `retry`, it runs once per call, with the final response, not once per
  attempt.
- An error it throws rejects the call.

## Retry

Only a query retries, and always over POST, which is how GraphQL is sent. A
mutation is never sent twice, with one exception that is not a retry: in
`apq` mode, a mutation the server answered `PersistedQueryNotFound` is sent once
more with its text, because the server did not run it (see
[Persisted queries](#persisted-queries)). `retry` is a number of attempts, or httpyz's
`RetryOptions` without `methods`; `false` turns it off for the call.

```ts
const client = createGraphQLClient({ url, retry: 2 });

await client.query(UserQuery, { id: '42' }, { retry: { attempts: 4, statuses: [503] } });
await client.query(UserQuery, { id: '42' }, { retry: false });
```

## Deduplication

Identical queries in flight share one request. "Identical" means the same
text, variables, headers, timeout and retry. A `retry.delay` function is not
compared: two queries differing only in it share one request, sent with the
first one's.

```ts
const [a, b] = await Promise.all([
  client.query(UserQuery, { id: '42' }),
  client.query(UserQuery, { id: '42' }), // one request on the wire
]);
```

- Each caller's `signal` aborts only that caller, which rejects with the
  signal's reason.
- The shared request is aborted when every caller has left.
- Mutations are never shared.
- `dedupe: false` on the client turns it off.

## Persisted queries

Off by default. Each mode sends a hash in place of the operation's text, so
the server must be set up for it. The options are typed by two exports:

```ts
import type { BatchOptions, PersistedQueries } from '@softistx/graphql-client';
```

### `documentId`: the client preset's hashes

The client preset's `persistedDocuments` writes a hash on each document
(`__meta__.hash`) and a `persisted-documents.json` mapping each hash to its
text, which the server loads.

```ts
// codegen.ts
const config = {
  generates: {
    'src/gql/': {
      preset: 'client',
      presetConfig: { persistedDocuments: true },
    },
  },
};
```

```ts
const client = createGraphQLClient({
  url: 'https://api.example.com/graphql',
  persisted: { mode: 'documentId' },
});

await client.query(UserQuery, { id: '42' });
// posts { "documentId": "<hash>", "variables": { "id": "42" }, "operationName": "User" }
```

- No text is sent. On the server, graphql-yoga's `usePersistedOperations`
  (`@graphql-yoga/plugin-persisted-operations`) looks the hash up in the
  preset's `persisted-documents.json`. With its defaults it reads only
  `extensions.persistedQuery.sha256Hash`, whereas the client sends the
  GraphQL-over-HTTP `documentId` field, so tell it where to read:

  ```ts
  usePersistedOperations({
    getPersistedOperation: (id) => persistedDocuments[id] ?? null,
    extractPersistedOperationId: (params) =>
      (params as { documentId?: string }).documentId ?? null,
  });
  ```
- Both document modes work: the hash is read from the `DocumentNode` or from
  the `TypedDocumentString`.
- Keep the preset's defaults `hashPropertyName: 'hash'` and
  `mode: 'embedHashInDocument'`: the client reads `__meta__.hash`, and a
  `replaceDocumentWithHash` document holds no operation to read
  ([troubleshooting](../troubleshooting.md#the-document-holds-no-operation)).
- A document with no hash throws a `TypeError` before anything is sent
  ([troubleshooting](../troubleshooting.md#the-document-carries-no-persisted-hash-enable-persisteddocuments-in-the-client-preset)).

### `apq`: Automatic Persisted Queries

```ts
const client = createGraphQLClient({
  url: 'https://api.example.com/graphql',
  persisted: { mode: 'apq' },
});
```

- The first post carries only the SHA-256 of the exact text the client sends,
  in hex, computed once per operation:
  `{ "variables": …, "operationName": …, "extensions": { "persistedQuery": { "version": 1, "sha256Hash": "<hex>" } } }`.
- When the server answers that it does not hold the hash (an error with
  `extensions.code` `PERSISTED_QUERY_NOT_FOUND`, or the message
  `PersistedQueryNotFound`), the client posts once more with the `query` and the
  same `extensions`, and the server registers it. Later calls send the hash
  alone.
- **This resend applies to mutations too.** The server did not run the
  operation, so nothing is done twice. It is the only case where a mutation is
  posted twice.
- No codegen setup is needed. On the server, enable an APQ plugin, such as
  graphql-yoga's `useAPQ` from `@graphql-yoga/plugin-apq`, whose defaults
  work for subscriptions too (see
  [Persisted subscriptions](subscriptions.md#persisted-subscriptions)).
- **The hash needs `crypto.subtle`**, which browsers expose only in secure
  contexts (https or localhost). Without it the call throws a `TypeError` before
  anything is sent
  ([troubleshooting](../troubleshooting.md#apq-needs-cryptosubtle-serve-the-page-over-https-or-localhost)).

## Batching

Off by default. Queries issued together are posted as one JSON array, and the
reply, an array in the same order, gives each query its own result.

```ts
const client = createGraphQLClient({
  url: 'https://api.example.com/graphql',
  batch: { max: 10, wait: 0 },
});

const [user, settings] = await Promise.all([
  client.query(UserQuery, { id: '42' }),
  client.query(SettingsQuery),
]); // one request: [{ "query": …User… }, { "query": …Settings… }]
```

| Option | Default | Effect |
| --- | --- | --- |
| `max` | `10` | the most queries in one request; a full batch leaves at once, the next query starts another. Rounded down, at least `1`; a non-finite value (`NaN`) is the default |
| `wait` | `0` | milliseconds a batch waits for more queries; `0` collects what is issued in the same macrotask |

- **The server must accept batches**: graphql-yoga's `batching: true`, which
  allows 10 queries per request; `batching: { limit }` sets another. `max` must
  not exceed the server's limit, or a full batch is refused.
- **Queries only.** A mutation is always posted alone.
- **Only queries with the same per-call `headers`, `timeout` and `retry` share
  a batch**; the others go in batches of their own.
- **A batch of one is posted as a plain body**, as without batching.
- **Each query gets its own result or error.** An entry with `errors` rejects
  that query alone, with an `ApiError` carrying the reply's HTTP status. A
  reply that is not an array of the batch's length rejects every query with
  the error the whole reply stands for: its `ApiError` (any status) when the
  body carries `errors`, an `ApiStatusError` on a non-2xx, else an
  `ApiUnavailableError('invalid-response')`.
- **Each query keeps its own `signal`.** Aborted before the batch leaves, it
  rejects with its reason and is dropped from the batch; once the batch is
  sent, the request is aborted only when every query in it has left.
- **Deduplication comes first**: identical queries share one entry.
- **With persisted queries**, each entry carries its own `documentId` or
  `persistedQuery` hash; in `apq` mode, an entry the server does not hold yet
  is posted again alone, with its text.

## On a server

Create one client per incoming request, and never share it between users: the
headers carry that user's token, and identical queries from two users must not
meet. Leave `cache` off there: the cache is for a browser, where one client
lives as long as the page.

```ts
import { Hono } from 'hono';
import { createGraphQLClient } from '@softistx/graphql-client';

const app = new Hono();

app.get('/me', async (c) => {
  const client = createGraphQLClient({
    url: 'https://api.example.com/graphql',
    headers: { authorization: c.req.header('authorization') ?? '' },
    timeout: 5_000,
  });
  const { me } = await client.query(MeQuery, undefined, { signal: c.req.raw.signal });
  return c.json(me);
});
```

Next: [Errors](errors.md).
