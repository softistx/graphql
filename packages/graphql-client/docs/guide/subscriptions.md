# Subscriptions

`client.subscribe` runs a subscription over server-sent events and yields each
result's `data`, typed from the document.

```ts
import { createGraphQLClient } from '@softistx/graphql-client';
import { graphql } from './gql';

const client = createGraphQLClient({ url: 'https://api.example.com/graphql' });

const OnMessage = graphql(`
  subscription OnMessage($room: ID!) {
    message(room: $room) { id text }
  }
`);

for await (const { message } of client.subscribe(OnMessage, { room: 'r1' })) {
  console.log(message.text);
}
```

## The server

The client speaks the
[GraphQL over SSE](https://github.com/enisdenjo/graphql-sse/blob/master/PROTOCOL.md)
protocol's **distinct connections mode**: one HTTP connection per
subscription. It posts the operation to the GraphQL endpoint with
`accept: text/event-stream`, and reads a `next` event per result and a
`complete` event at the end.

- **graphql-yoga** serves it out of the box: a subscription posted with that
  `accept` header is answered as an event stream. Nothing to set up.
- **Other servers**: mount
  [graphql-sse](https://github.com/enisdenjo/graphql-sse)'s handler on the
  GraphQL path, or point an httpyz client's `baseUrl` and `path` at the route
  that serves it.

```ts
// graphql-sse on another route: over an httpyz client of your own.
import { createHttpClient } from '@nxgt/httpyz';

const sse = createGraphQLClient({
  http: createHttpClient({ baseUrl: 'https://api.example.com' }),
  path: '/graphql/stream',
});
```

The single connection mode (one connection carrying several subscriptions,
with a reservation token) is not supported.

## Reading it

`subscribe(document, variables?, options?)` returns a `Subscription<TResult>`:
an `AsyncIterable<TResult>` with a `close()` method.

| Option | Effect |
| --- | --- |
| `signal` | Ends the subscription: the loop rejects with the signal's reason |
| `headers` | Over the client's headers, for this subscription |
| `onOpen` | Called once the server accepted the connection, once per connection (see below) |

`SubscribeOptions` takes no `retry` nor `timeout`. The request always asks for
`accept: text/event-stream`, whatever `accept` the client's headers set; only
the subscription's own `headers` can change it.

- **It connects when the loop starts**, not when `subscribe` is called. Create
  it, hand it around, and the request leaves on the first iteration.
- **It is read once.** A second `for await` over the same subscription throws
  `TypeError: A subscription is read once`; call `subscribe` again instead.
- **`subscribe` refuses a query or a mutation** with a `TypeError`, at once and
  before anything is sent; `query` and `mutate` refuse a subscription.
- **Variables are typed** as for a query: required when the operation requires
  some, an extra key refused.

## Knowing it is open

A subscription yields nothing until the server sends a result, which on a
quiet stream may be never. `onOpen` says the connection itself was accepted, so
a "connecting" state can be cleared without a timer:

```ts
const messages = client.subscribe(
  OnMessage,
  { room: 'r1' },
  {
    onOpen: () => setStatus('live'), // before the first message, if any
  },
);
setStatus('connecting');

for await (const { message } of messages) {
  render(message);
}

declare function setStatus(status: 'connecting' | 'live'): void;
declare function render(message: { id: string; text: string }): void;
```

- **When it is called**: once the response is a 2xx, before any event is read.
  It is never called for a refused connection (the loop rejects instead).
- **Once per connection**: the client does not reconnect (see
  [below](#never-retried-never-shared)), so it is called once per
  subscription, except that an `apq` retry opens a second connection after the
  first was refused with `PersistedQueryNotFound`: `onOpen` is called for the
  one the server accepted, not for the refused one.
- **In React**, `useSubscription` takes the same `onOpen` in its options
  (`useSubscription(OnMessage, { room }, { onOpen })`). It is kept in a ref:
  a new function on a render does not close and reopen the connection, and the
  latest one is called.
- **Also in React**, `useSubscription` takes `onComplete`, `onError` and
  `onUnauthenticated` (a 401 or an `UNAUTHENTICATED` error), and returns
  `restart()` to open the stream again; see
  [React](react.md#usesubscription).
- **Requires `@nxgt/httpyz` 0.5**, which reports the accepted response.
- **An error it throws** is logged with `console.error` and does not end the
  subscription.

## How it ends

The connection is closed on every way out of the loop:

| What happens | The loop |
| --- | --- |
| the server sends `complete` | ends |
| the server ends the stream without `complete` | ends |
| `subscription.close()`, from anywhere | ends |
| `break`, `return` or a `throw` inside the loop | ends |
| the `signal` aborts | rejects with the signal's reason |
| a `next` event carries `errors` | rejects with an `ApiError` |
| the connection fails or drops | rejects (see below) |

```ts
const messages = client.subscribe(OnMessage, { room: 'r1' });
setTimeout(() => messages.close(), 60_000);

for await (const { message } of messages) {
  if (message.text === 'bye') break; // closes the connection too
}
```

Events other than `next` and `complete`, and the server's keep-alive comments,
are ignored.

## Errors

Every failure is one of the errors queries throw (see [Errors](errors.md)):

- **A `next` carrying `errors`** throws an `ApiError`, with the event's `data`
  on `error.data`, and ends the subscription. Partial data is never yielded
  silently, as for a query.
- **A refused connection** (a non-2xx) throws the `ApiError` its body
  carries, else an `ApiStatusError` with its `status` and its body (text, or
  JSON when labelled so). The body is read by its media type: a JSON body's
  `errors`, or, for a body labelled `text/event-stream`, the first `next`
  event whose data carries GraphQL `errors` (since 0.4.0). graphql-yoga
  answers that way for a variable missing or of the wrong type (a 400), for an
  error carrying `extensions.http.status` thrown before the subscription
  starts (that status), and for APQ's `PersistedQueryNotFound` (a 404). The
  `ApiError`'s `status` follows the usual rule (`extensions.http.status`, else
  the HTTP status), and `httpStatus` is the response's. An error status's
  event stream with no GraphQL errors in it (no `next`, a `next` without
  `errors`, data that is not JSON) stays an `ApiStatusError` whose `body` is
  the stream's raw text. A refused connection whose body cannot be read (cut
  off mid-read) is still an `ApiStatusError` with its status, `body` undefined
  and the read error as `cause`.
- **A connection that fails or drops**: `ApiUnavailableError('unreachable')`;
  the client's `timeout` passing before the server answers:
  `ApiUnavailableError('timeout')`. The timeout bounds the connection until its
  headers arrive, never the subscription.
- **A 2xx that is not an event stream** (the server answered JSON):
  `ApiUnavailableError('invalid-response')`.
- **A 401**, as the HTTP status or as a GraphQL error's
  `extensions.http.status`, runs `onUnauthenticated` first, awaited; what it
  throws is what the loop gets. `@nxgt/httpyz`'s `auth.refresh` is tried for an
  HTTP 401 on connect.

```ts
import { isApiError } from '@softistx/graphql-client';

try {
  for await (const { message } of client.subscribe(OnMessage, { room: 'r1' })) {
    render(message);
  }
} catch (error) {
  if (isApiError(error)) console.log(error.code);
  else throw error;
}

declare function render(message: { id: string; text: string }): void;
```

## Never retried, never shared

- **A subscription is never retried**: the client's and the call's `retry` do
  not apply to it, whatever the status or failure.
- **It does not reconnect** after a dropped connection: the loop rejects with
  `ApiUnavailableError('unreachable')`, and subscribing again is yours to do.
  Resuming where it stopped is on the [roadmap](../roadmap.md).
- **It is never deduplicated or batched**: two identical subscriptions open two
  connections.

## Persisted subscriptions

`persisted` applies as it does to queries (see
[Persisted queries](client.md#persisted-queries)):

- **`documentId`** posts the document's hash instead of its text; a document
  with no hash throws a `TypeError` from `subscribe`, before anything is sent.
- **`apq`** posts the text's SHA-256. When the server answers
  `PersistedQueryNotFound`, in a refused connection's body (JSON, or an event
  stream) or as the first event, nothing ran: the client connects once more
  with the text, exactly once. After a result was yielded, it is never sent
  again.

**graphql-yoga's `useAPQ()` works as it is** (since 0.4.0). By default
`@graphql-yoga/plugin-apq` answers `PersistedQueryNotFound` with HTTP 404, and
graphql-yoga sends it as a 404 event stream; the client reads its `next`
event and resends the text. `forceStatusCodeOk`, which 0.3 needed, is no
longer required, and works too:

```ts
import { useAPQ } from '@graphql-yoga/plugin-apq';
import { createYoga } from 'graphql-yoga';

const yoga = createYoga({
  schema, // your executable schema
  plugins: [useAPQ()],
});
```
