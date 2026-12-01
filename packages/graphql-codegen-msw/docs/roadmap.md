# Roadmap

What `@softistx/graphql-codegen-msw` is heading for, phrased as what you get.

## Now

Nothing in progress.

## Next

Candidates, not commitments.

- **A `setupServer` that works under Bun**, once msw's own does, or a helper
  for the web `fetch` interceptor network the specs build today.

## Later

- **msw WebSocket subscriptions** (`graphql-transport-ws`), with a resolver
  that publishes rather than answers; SSE subscriptions are shipped.
- **Persisted queries**: matching a request that carries a hash and no query
  text (`documentId`, APQ).
- **Batched requests**: answering an array of operations posted at once.

## Not planned

- **Generator resolvers.** msw would answer from the iterator without calling
  the handler, so the variables of every request after the first would go
  unchecked. One handler per answer with `{ once: true }` does the same.

## Shipped

- **A string's limit in the default refusal** — `invalidInputRefusal` carries
  `{ max }` / `{ min }` as `params` on a string length field, as an API built on
  `@softistx/graphql-validation` reshapes it; no wrap needed.
- **Incremental delivery** — a query or mutation handler answers `@defer` and
  `@stream` over `multipart/mixed` (graphql 17's incremental format, as
  `@softistx/graphql-client`'s iterated `query` reads it) when given
  `incremental: { execute: incrementalExecutorOf(schema), delay }`; JSON stays
  the answer under graphql 16 and for any other request.
- **Subscription handlers** — `mock<Name>Subscription(execute)` streams a
  subscription sent with `Accept: text/event-stream` through
  `@nxgt/msw-graphql`'s executor, from the schema's `Subscription` resolvers.
- **The first release** — 0.1.0. One typed msw 3 handler per named query
  and mutation, its variables checked with `@softistx/graphql-codegen-zod`'s
  schemas, a value the API cannot coerce answered as graphql-yoga answers it
  (every type named from the schema, graphql's suggestions included), and a
  constraint answered as one 400 error with a list of fields (the mapping of
  `@softistx/graphql-validation`'s `fieldIssueOf`), as `BAD_USER_INPUT`, or by a
  function of yours.
