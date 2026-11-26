# Troubleshooting

One entry per error you can hit, headed by the message you will search for.

- [`query() was given a mutation`](#query-was-given-a-mutation)
- [`mutate() was given a query`](#mutate-was-given-a-query)
- [`query() was given a subscription`, `mutate() was given a subscription`](#query-was-given-a-subscription-mutate-was-given-a-subscription)
- [`execute() was given a subscription: use subscribe()`](#execute-was-given-a-subscription-use-subscribe)
- [`subscribe() was given a query`, `subscribe() was given a mutation`](#subscribe-was-given-a-query-subscribe-was-given-a-mutation)
- [`A subscription is read once`](#a-subscription-is-read-once)
- [A subscription that yields nothing](#a-subscription-that-yields-nothing)
- [`The document holds no operation`](#the-document-holds-no-operation)
- [`The document carries no persisted hash: enable persistedDocuments in the client preset`](#the-document-carries-no-persisted-hash-enable-persisteddocuments-in-the-client-preset)
- [`APQ needs crypto.subtle: serve the page over https or localhost`](#apq-needs-cryptosubtle-serve-the-page-over-https-or-localhost)
- [`PersistedQueryNotFound`](#persistedquerynotfound)
- [A batch reply that is not an array of the batch's length](#a-batch-reply-that-is-not-an-array-of-the-batchs-length)
- [`The API answered <status> with no GraphQL response`](#the-api-answered-status-with-no-graphql-response)
- [An `ApiError` whose `status` is 400 on an HTTP 200](#an-apierror-whose-status-is-400-on-an-http-200)
- [`client.cache` is `undefined`, or `'cache' is possibly 'undefined'`](#clientcache-is-undefined-or-cache-is-possibly-undefined)
- [`No overload matches this call`](#no-overload-matches-this-call)
- [`The API could not be reached`](#the-api-could-not-be-reached)
- [`The API did not answer in time`](#the-api-did-not-answer-in-time)
- [A `@defer` query that arrives whole, or never streams](#a-defer-query-that-arrives-whole-or-never-streams)
- [A `@defer` query that ends with `The API could not be reached`](#a-defer-query-that-ends-with-the-api-could-not-be-reached)
- [A `@defer` query that fails with `The API answered with neither data nor errors`](#a-defer-query-that-fails-with-the-api-answered-with-neither-data-nor-errors)
- [`The API answered with neither data nor errors`](#the-api-answered-with-neither-data-nor-errors)
- [`cache-only: the cache does not hold the whole result of <operation>`](#cache-only-the-cache-does-not-hold-the-whole-result-of-operation)
- [`fetchPolicy 'cache-only' needs a cache: pass cache: normalizedCache() to createGraphQLClient`](#fetchpolicy-cache-only-needs-a-cache-pass-cache-normalizedcache-to-creategraphqlclient)
- [`With a cache, a persisted document needs __typename in every selection set: add the client preset's addTypenameSelectionDocumentTransform to its documentTransforms`](#with-a-cache-a-persisted-document-needs-__typename-in-every-selection-set-add-the-client-presets-addtypenameselectiondocumenttransform-to-its-documenttransforms)
- [`The cache stores an operation's data: an object`](#the-cache-stores-an-operations-data-an-object)
- [`The cache holds JSON: field <field> holds a <type>`](#the-cache-holds-json-field-field-holds-a-type)
- [`The document has no fragment <name>`](#the-document-has-no-fragment-name)
- [`The document holds no fragment`](#the-document-holds-no-fragment)
- [A `cache-first` query that always goes to the network](#a-cache-first-query-that-always-goes-to-the-network)
- [`Watch callbacks kept writing: stopped after 100 rounds`](#watch-callbacks-kept-writing-stopped-after-100-rounds)
- [`No GraphQL client: render this component inside <GraphQLProvider client={client}>`](#no-graphql-client-render-this-component-inside-graphqlprovider-clientclient)
- [`useFragment() reads the cache: pass cache: normalizedCache() to createGraphQLClient`](#usefragment-reads-the-cache-pass-cache-normalizedcache-to-creategraphqlclient)
- [A `useQuery` that sends its query again on every render](#a-usequery-that-sends-its-query-again-on-every-render)
- [`refetch() was called while skip is true: set skip to false to send the query`](#refetch-was-called-while-skip-is-true-set-skip-to-false-to-send-the-query)

## `query() was given a mutation`

**When:** calling `client.query(...)` with a mutation document. A `TypeError`.
**Why:** a mutation is never retried or shared, so it has its own method.
**Fix:**

```ts
await client.mutate(RenameUser, { id: '42', name: 'Ada' });
```

## `mutate() was given a query`

**When:** calling `client.mutate(...)` with a query document. A `TypeError`.
**Why:** queries retry and are deduplicated; a mutation does neither.
**Fix:**

```ts
await client.query(UserQuery, { id: '42' });
```

## `query() was given a subscription`, `mutate() was given a subscription`

**When:** calling `client.query(...)` or `client.mutate(...)` with a
subscription document. A `TypeError`.
**Why:** a subscription yields many results over an event stream; it has its
own method.
**Fix:**

```ts
for await (const { message } of client.subscribe(OnMessage, { room: 'r1' })) {
  console.log(message);
}
```

## `execute() was given a subscription: use subscribe()`

**When:** calling `client.execute(...)` with a subscription document. The
call rejects with a `TypeError`, before anything is sent.
**Why:** `execute` runs a query or a mutation, whichever the document holds,
and returns one result; a subscription yields many over an event stream.
**Fix:** subscribe, or keep subscriptions out of what you forward:

```ts
for await (const { message } of client.subscribe(OnMessage, { room: 'r1' })) {
  console.log(message);
}
```

## `subscribe() was given a query`, `subscribe() was given a mutation`

**When:** calling `client.subscribe(...)` with a query or a mutation document.
A `TypeError`, thrown by `subscribe` itself, before anything is sent.
**Why:** a query or a mutation has one result; `subscribe` opens an event
stream for a subscription only.
**Fix:**

```ts
await client.query(UserQuery, { id: '42' });
await client.mutate(RenameUser, { id: '42', name: 'Ada' });
```

## `A subscription is read once`

**When:** a second `for await` (or `[Symbol.asyncIterator]()`) over the same
`Subscription`. A `TypeError`.
**Why:** each subscription is one connection; once read, it is spent.
**Fix:** call `subscribe` again for a new connection:

```ts
const watch = () => client.subscribe(OnMessage, { room: 'r1' });
for await (const event of watch()) handle(event);
for await (const event of watch()) handle(event); // a fresh connection
```

## A subscription that yields nothing

**When:** the loop over `client.subscribe(...)` ends at once, or never yields,
with no error.
**Why:** the server answers an event stream whose events are not named `next`
(an older or custom server sending unnamed `data:` events, which the client
ignores), or ends the stream before any result.
**Fix:** serve the GraphQL over SSE protocol's distinct connections mode:
graphql-yoga does it by default; elsewhere, mount graphql-sse's handler and
point the client at its route (see
[Subscriptions](guide/subscriptions.md#the-server)).
To tell a quiet open stream from one that never connected, pass `onOpen` (to `subscribe`, or to React's `useSubscription`): it
is called as soon as the server answers 2xx, before any event (see
[Knowing it is open](guide/subscriptions.md#knowing-it-is-open)).

## `The document holds no operation`

**When:** a `TypedDocumentNode` (or a string) holds only fragments or
definitions, no `query` or `mutation`; or the document is the client preset's
hash-only object (`persistedDocuments: { mode: 'replaceDocumentWithHash' }`).
A `TypeError`.
**Why:** the client has nothing to send. Often a fragment was passed instead of
the operation that uses it. A hash-only document holds no text to read the
operation's name and kind from.
**Fix:**

```ts
await client.query(UserQuery, { id: '42' }); // the operation, not UserFragment
```

For persisted documents, keep the preset's default mode, which embeds the
hash in the full document:

```ts
presetConfig: { persistedDocuments: true } // mode: 'embedHashInDocument'
```

## `The document carries no persisted hash: enable persistedDocuments in the client preset`

**When:** the client has `persisted: { mode: 'documentId' }` and a call is
given a document with no `__meta__.hash`. A `TypeError`, thrown before
anything is sent.
**Why:** `documentId` mode sends the hash the client preset's
`persistedDocuments` writes on each document, never the text. Without that
option, or with another `hashPropertyName` than `hash`, there is no hash to
send.
**Fix:** enable it in the client preset, keep `hashPropertyName` at its
default, and regenerate:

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

Or use `persisted: { mode: 'apq' }`, which needs no codegen setup.

## `APQ needs crypto.subtle: serve the page over https or localhost`

**When:** the client has `persisted: { mode: 'apq' }` and runs where
`globalThis.crypto.subtle` is missing. A `TypeError`, thrown before anything is
sent.
**Why:** APQ hashes the operation's text with SHA-256, and browsers expose
`crypto.subtle` only in secure contexts.
**Fix:** serve the page over https or from localhost, or use
`persisted: { mode: 'documentId' }`, which hashes nothing at runtime:

```ts
const client = createGraphQLClient({
  url,
  persisted: { mode: 'documentId' },
});
```

## `PersistedQueryNotFound`

**When:** an `ApiError` (`code` `PERSISTED_QUERY_NOT_FOUND`) reaches the caller
although the client resends the text once on `persisted: { mode: 'apq' }`.
Or, in `documentId` mode, the same error for a hash the server does not know.
On `subscribe` it comes the same way when graphql-yoga answers with its
default 404 event stream (since 0.4.0; before, that was an
`ApiStatusError(404)` and the text was never resent).
**Why:** in `apq` mode the resend was answered `PersistedQueryNotFound` again:
the server has no APQ plugin, so it never registers the text. In `documentId`
mode the server's `persisted-documents.json` lacks the hash, or it does not read
the `documentId` field.
**Fix:** enable an APQ plugin on the server, or, for `documentId`, load the
preset's `persisted-documents.json` and tell the plugin to read the field:

```ts
import { useAPQ } from '@graphql-yoga/plugin-apq';

useAPQ(); // apq mode

usePersistedOperations({
  getPersistedOperation: (id) => persistedDocuments[id] ?? null,
  extractPersistedOperationId: (params) =>
    (params as { documentId?: string }).documentId ?? null,
}); // documentId mode
```

## A batch reply that is not an array of the batch's length

**When:** `batch` is on and every query of a batch rejects with the same
error: an `ApiUnavailableError('invalid-response')`, an `ApiStatusError`, or an
`ApiError` such as `Batching is not enabled`.
**Why:** the server answered the posted array with an object or an array of
another length, usually because it does not accept batches, or because `max` is
above its limit.
**Fix:** enable batching on the server, and keep `max` at or under its limit
(graphql-yoga's `batching: true` allows 10):

```ts
createYoga({ batching: { limit: 20 } }); // server
createGraphQLClient({ url, batch: { max: 20 } }); // client
```

## `The API answered <status> with no GraphQL response`

**When:** the API answers a non-2xx status whose body has no GraphQL `errors`
(a 401, 403, 404, or a gateway's 503), or whose reply is labelled JSON but does
not parse (a gateway's HTML page, a body that arrived whole but is not valid
JSON). An `ApiStatusError`, with `status` and `body` (undefined when the body
did not parse). On a query or a mutation, a body cut off mid-read is
`ApiUnavailableError('unreachable')` instead, whatever the status; a refused
subscription stays an `ApiStatusError` even when its body cannot be read
(`body` undefined, the read error as `cause`).
On `subscribe`, a server answering an error status with an event stream gives
it only when no `next` event in the stream carries GraphQL `errors`; `body` is
then the stream's raw text. Since 0.4.0, a stream that carries them (as
graphql-yoga sends for a missing variable, an error with
`extensions.http.status`, or APQ's `PersistedQueryNotFound`) is an `ApiError`
instead, and APQ resends the text.
**Why:** a proxy, a gateway or an auth layer answered before GraphQL ran.
**Fix:** read `error.status`, `error.statusText` (the reason phrase, `''`
when the response had none) and `error.body`; for a 401, set
`onUnauthenticated` (see [Errors](guide/errors.md#onunauthenticated)).

```ts
if (error instanceof ApiStatusError) console.log(error.status, error.body);
```

## An `ApiError` whose `status` is 400 on an HTTP 200

**When:** the API refused on HTTP 200, with GraphQL `errors` that name no
`extensions.http.status` (graphql-yoga does it for an error thrown in a
resolver). `error.status` is `400`, `error.httpStatus` is `200`.
**Why:** since 0.2.0, `status` is always a failure status: the extension's
status, else the HTTP status when it is 400 or above, else 400. A server that
answers its own caller with `error.status` then never answers a refusal with
200. Before 0.2.0 it was `200`.
**Fix:** nothing, if you answered with `status`. Code that told a refusal on
200 apart by its `status` reads `httpStatus`; a server that means another
status names it in `extensions.http.status`:

```ts
if (isApiError(error) && error.httpStatus === 200) console.log('refused on 200');
```

```ts
throw new GraphQLError('Forbidden', { extensions: { http: { status: 403 } } }); // server
```

## `client.cache` is `undefined`, or `'cache' is possibly 'undefined'`

**When:** at compile time, using `client.cache` on a client created without
`cache`: `'client.cache' is possibly 'undefined'`, or `Property 'evict' does
not exist on type 'never'` after a `!`, a `?.` or an `if (client.cache)`. At
runtime, `client.cache` is `undefined` there.
**Why:** since 0.2.0, the client's type follows its options: created with a
`cache`, `client.cache` is a `GraphQLCache`; created without one, it is
`undefined`, which it always was at runtime. A client typed `GraphQLClient`
(a parameter, `useClient()`) may be either, so its `cache` is `GraphQLCache |
undefined`.
**Fix:** give the client a cache where you read it; where the client could
be either, type it `GraphQLClient` and check:

```ts
const client = createGraphQLClient({ url, cache: normalizedCache() });
client.cache.evict('User:42'); // a GraphQLCache: no `!`
```

```ts
function forget(client: GraphQLClient, id: string) {
  client.cache?.evict(`User:${id}`);
}
```

## `No overload matches this call`

**When:** at compile time, calling `createGraphQLClient` with an option of the
wrong type.
**Why:** `createGraphQLClient` is overloaded to type `client.cache` from its
options, so TypeScript reports the failure as `No overload matches this call`
rather than naming the option first.
**Fix:** read the option named in the error's last overload, and give it the
type it expects:

```ts
// error: No overload matches this call ... Type 'string' is not assignable to type 'QueryRetry'
// in the last overload: the option is `retry`
createGraphQLClient({ url, retry: 'twice' });
createGraphQLClient({ url, retry: 2 }); // fixed
```

## `The API could not be reached`

**When:** the request never got an answer: DNS, refused connection, offline;
a subscription's connection dropped while it was read; or a reply's body was
cut off mid-read (`error.cause.message` ends `reply body cut off`). An
`ApiUnavailableError`, `reason: 'unreachable'`.
**Why:** the network failed; `error.cause` holds the transport's error. A cut
body is not retried, since the reply came: query again yourself.
**Fix:** check the `url` (and `baseUrl` of an httpyz client), then retry the
query; set `retry` to do it for you. A subscription is never retried nor
reconnected: subscribe again.

```ts
const client = createGraphQLClient({ url, retry: 2 });
```

## `The API did not answer in time`

**When:** the `timeout` passed before an answer, or while the body was read. An `ApiUnavailableError`,
`reason: 'timeout'`. Its `cause` is `@nxgt/httpyz`'s `TimeoutError`, whose
message ends with which: `no reply within 10000 ms` or
`reply body not read within 10000 ms` (after the call, such as
`POST /graphql: `). With an httpyz client of your own from before 0.4 passed
as `http`, a body-read timeout's `cause` is the signal's `DOMException`.
**Why:** the API is slow, or the timeout is shorter than the operation needs.
**Fix:**

```ts
await client.query(SlowReport, undefined, { timeout: 30_000 });
```

## A `@defer` query that arrives whole, or never streams

**When:** a query with `@defer` or `@stream` resolves only once everything is
ready, or `useQuery`'s `dataState` is never `'streaming'`.
**Why:** the server answered plain JSON (it does not support incremental
delivery, or a proxy buffers the response or strips `Accept:
multipart/mixed`), so there is one part.
**Fix:** serve the operation from a server with incremental delivery on
(graphql-yoga supports `@defer` and `@stream` out of the box) and make the
proxy stream the body (no response buffering, no compression that waits for
the end). `curl -N -H 'accept: multipart/mixed;deferSpec=20220824'` shows the
parts as they come.

## A `@defer` query that ends with `The API could not be reached`

**When:** a query with `@defer` or `@stream` rejects with
`ApiUnavailableError('unreachable')` after some parts arrived.
**Why:** the connection ended before the last part (`hasNext: false` on the wire) (a
proxy closed the idle stream, the server stopped). A stream is not resumed.
A `timeout` that elapsed is another error: see [`The API did not answer in
time`](#the-api-did-not-answer-in-time), whose `timeout` covers the whole
stream, not the first part.
**Fix:** raise the idle timeout of the proxy; when you iterate `client.query`, the
states received before the failure are already yours.

## A `@defer` query that fails with `The API answered with neither data nor errors`

**When:** `ApiUnavailableError('invalid-response')`, whose message is `The API
answered with neither data nor errors` and `cause` `Incremental delivery:
...`, on a query with `@defer` or `@stream`. The same message for a reply
that is no GraphQL response at all is [its own entry](#the-api-answered-with-neither-data-nor-errors).
**Why:** a part is not valid JSON, is not an object, names a `pending` id the
client never received, or a `@stream` path ends with no index: the server
speaks neither the 2022 format nor graphql-js 17's.
A `multipart/mixed` reply with no `boundary` parameter is the same error.
**Fix:** read the `cause`'s message, and check the server's version of
incremental delivery.

## `The API answered with neither data nor errors`

**When:** a 2xx response whose body holds no `data` and no `errors`, or is
labelled JSON but does not parse; on `subscribe`, a 2xx that is not an event
stream, or a `next` event whose data is not JSON. An
`ApiUnavailableError`, `reason: 'invalid-response'`.
**Why:** the `url` points at something that is not a GraphQL endpoint (an HTML
page, an empty 200), or a proxy rewrote the body.
**Fix:** open the URL with a plain request and check it answers
`{ "data": ... }`; with an httpyz client, check `path` (default `/graphql`).

```ts
const client = createGraphQLClient({ http, path: '/graphql' });
```

## `cache-only: the cache does not hold the whole result of <operation>`

**When:** a query with `fetchPolicy: 'cache-only'` whose result the cache does
not hold whole. A `CacheMissError`, whose `operationName` names the operation;
nothing is sent.
**Why:** some field the document selects, for these variables, was never
written, or the entity holding it was evicted or reset.
**Fix:** fall back to the network, or query with `cache-first`, which does it
for you:

```ts
import { CacheMissError } from '@softistx/graphql-client';

try {
  return await client.query(BookQuery, { id }, { fetchPolicy: 'cache-only' });
} catch (error) {
  if (!(error instanceof CacheMissError)) throw error;
  return client.query(BookQuery, { id }, { fetchPolicy: 'network-only' });
}
```

## `fetchPolicy 'cache-only' needs a cache: pass cache: normalizedCache() to createGraphQLClient`

**When:** a query with `fetchPolicy: 'cache-only'` on a client created without
`cache`. A `TypeError`, thrown before anything is sent.
**Why:** without a cache there is nothing to answer from. The other policies
are ignored without a cache: every query goes to the network.
**Fix:**

```ts
import { createGraphQLClient, normalizedCache } from '@softistx/graphql-client';

const client = createGraphQLClient({ url, cache: normalizedCache() });
```

## `With a cache, a persisted document needs __typename in every selection set: add the client preset's addTypenameSelectionDocumentTransform to its documentTransforms`

**When:** the client has both `cache` and `persisted: { mode: 'documentId' }`,
and a query or a mutation is given a document with a selection set (other than
the operation's own) that has no `__typename`. A `TypeError`, thrown before
anything is sent.
**Why:** the cache needs each object's `__typename`. In other modes the client
adds it to the text it sends; in `documentId` mode it sends only the hash, and
the server runs the text it holds, so the document must carry `__typename`
already. The client preset does not add it by default.
**Fix:** add the preset's transform, and regenerate (the hashes and
`persisted-documents.json` change, so deploy them to the server too):

```ts
// codegen.ts
import { addTypenameSelectionDocumentTransform } from '@graphql-codegen/client-preset';

const config = {
  generates: {
    'src/gql/': {
      preset: 'client',
      presetConfig: { persistedDocuments: true },
      documentTransforms: [addTypenameSelectionDocumentTransform],
    },
  },
};
```

## `The cache stores an operation's data: an object`

**When:** `cache.write(document, variables, data)` with `data` that is not an
object (`null`, a list, a string). A `TypeError`.
**Why:** `data` is the operation's whole result, the object `query()` returns.
**Fix:**

```ts
cache.write(BookQuery, { id: '1' }, { book: { __typename: 'Book', id: '1', title: 'Dune' } });
```

## `The cache holds JSON: field <field> holds a <type>`

**When:** `cache.write` (or `cache.modify`, through a modifier's return
value) is given a value that is not null, a boolean, a number, a string, a
plain object or an array: `holds a Date`, `holds a Map`, `holds undefined`,
`holds a Book` for a class instance, `holds NaN` or `holds Infinity` for a
number JSON cannot write, `holds a cycle` for an object that contains itself.
A selected field given `undefined` is not an error: it is stored as `null`
(inside a list or an object, `undefined` is refused). `<field>` is the stored field it was given
for. A `TypeError`, and the cache is left as it was. When the client itself
writes a result, the error goes to the cache's `onError` and the call still
returns its data.
**Why:** the cache holds JSON as the network sends it, and compares values as
JSON: two `Date`s, or two `Map`s, could not be told equal or different. A
custom scalar arrives from the network as a string, and is stored as one.
**Fix:** write the value as the server sends it, and convert it where you show
it:

```ts
cache.write(BookQuery, { id: '1' }, {
  book: { __typename: 'Book', id: '1', published: date.toISOString() },
});
const published = new Date(cache.read(BookQuery, { id: '1' })!.book.published);
```

## `The document has no fragment <name>`

**When:** with a cache, a document spreads `...<name>` but does not define that
fragment; or `readFragment`/`watchFragment` is given a `fragmentName` the
document does not define. A `TypeError` from the cache.
**Why:** a document built by hand, or a fragment left out of a hand-written
string. The client preset always includes the fragments a document spreads. A
`fragmentName` must name one of the document's own fragments.
**Fix:** use the preset's document, or append the fragment's definition to the
document; check the `fragmentName`:

```ts
cache.readFragment(BookCard, 'Book:1', { fragmentName: 'BookCard' });
```

## `The document holds no fragment`

**When:** `cache.readFragment` or `cache.watchFragment` is given a document
that defines no fragment: an operation (`BookQuery`), or the client preset's
hash-only object. A `TypeError`.
**Why:** these read one entity through a fragment's selection set; an
operation reads from the root instead.
**Fix:** pass the fragment's document, or read the operation with `read`:

```ts
const BookCard = graphql(`fragment BookCard on Book { title }`);
cache.readFragment(BookCard, 'Book:1');
cache.read(BookQuery, { id: '1' }); // an operation
```

## A `cache-first` query that always goes to the network

**When:** with a cache, the same query sends a request every time.
**Why:** one of these makes every read a miss:

- the queries that ran before used `no-cache`, which writes nothing;
- different variables: each set of arguments is its own field;
- a fragment on an interface or a union with no `possibleTypes`, whose fields
  the cache cannot tell are whole;
- an entity it refers to was evicted.

**Fix:** pass `possibleTypes` from the `fragment-matcher` plugin, and check
what the cache holds:

```ts
console.log(client.cache?.read(BookQuery, { id: '1' })); // undefined: a miss
```

## `Watch callbacks kept writing: stopped after 100 rounds`

**When:** the cache's `onError` (default `console.error`) gets an `Error`
with this message after a write. The watch call-backs still pending are
dropped, not the writes: the cache keeps every write, but some watches may not
have been called with the newest data. The call that made the first write is
not affected.
**Why:** a watch callback writes to the cache, that write wakes a watch whose
callback writes again, and so on: each round is called back after the one
before, and one write is allowed 100 rounds. Usually a callback writes a value
that differs every time (a timestamp, a new id, a counter), or two watches
write each other's data.
**Fix:** write from a callback only when the value changed, or move the write
out of the callback (into the code that triggered it):

```ts
client.cache!.watch(BookQuery, { id: '1' }, (data) => {
  const title = data?.book.title.trim();
  if (!data || title === data.book.title) return; // nothing to write: no new round
  client.cache!.write(BookQuery, { id: '1' }, { book: { ...data.book, title } });
});
```

## `No GraphQL client: render this component inside <GraphQLProvider client={client}>`

**When:** a component calls `useClient`, `useQuery`, `useMutation`,
`useSubscription` or `useFragment` (from `@softistx/graphql-client/react`) with no
`GraphQLProvider` above it. An `Error` thrown during the render.
**Why:** the hooks take their client from the nearest provider; there is no
default client. A test rendering a component alone, or a portal or a second
React root outside the provider, hits it too.
**Fix:** wrap the tree, or the component under test, in a provider:

```tsx
<GraphQLProvider client={client}>
  <App />
</GraphQLProvider>

// a test
renderHook(() => useQuery(BookQuery, { id: '1' }), {
  wrapper: ({ children }) => <GraphQLProvider client={client}>{children}</GraphQLProvider>,
});
```

## `useFragment() reads the cache: pass cache: normalizedCache() to createGraphQLClient`

**When:** `useFragment` runs under a provider whose client was created
without `cache`. An `Error` thrown during the render.
**Why:** `useFragment` reads an entity from the normalized cache and never
sends a request; without a cache there is nothing to read.
**Fix:** give the client a cache, or read the fields from the query's data:

```ts
const client = createGraphQLClient({ url: '/graphql', cache: normalizedCache() });
```

## A `useQuery` that sends its query again on every render

**When:** a component using `useQuery` sends a request at each render, or
renders without end.
**Why:** something the hook compares changed at each render. The variables
and `headers` are compared by value, so a new object literal is not the cause;
a new **document** is: a document built inside the component
(`parse(...)`, `graphql(...)` called in the render) is a new object each time.
A value that changes in the variables (`new Date().toISOString()`, a random
id) does it too.
**Fix:** declare documents at module level, as the client preset's
`graphql()` calls are, and keep changing values out of the variables:

```tsx
const BookQuery = graphql(`query Book($id: ID!) { book(id: $id) { id title } }`);

function Book({ id }: { id: string }) {
  const { data } = useQuery(BookQuery, { id }); // one request per id
}
```

## `refetch() was called while skip is true: set skip to false to send the query`

**When:** `refetch()` from `useQuery` is called while the hook's `skip`
option is `true`. Its promise rejects at once with an `Error`; nothing is
sent and the hook's state does not change.
**Why:** `skip` means the query sends nothing and holds no data; a refetch
would send it anyway, behind the option's back.
**Fix:** drive the request with `skip` itself; setting it to `false` sends
the query. Call `refetch()` only once it is `false`:

```tsx
const { data, refetch } = useQuery(BookQuery, { id }, { skip: !id });

<button disabled={!id} onClick={() => refetch().catch(() => {})}>Reload</button>
```
