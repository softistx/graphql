# Migrate to riva

`normalizedCache` and the `@softistx/graphql-client/react` subpath are
**deprecated**. Nothing is removed and nothing changes at runtime: both keep
working, and are removed in the next major.

## Why

[riva](https://github.com/softistx/riva) takes over the two layers that sit on
top of the transport:

- the **cache** (query state, staleness, invalidation and the normalized
  entity cache) moves to `@softistx/riva-graphql`;
- the **React bindings** move to `@softistx/riva-react`.

`@softistx/graphql-client` stays the **transport**: `createGraphQLClient`,
`query`, `mutate`, typed errors, persisted queries, batching, `subscribe` and
`@defer`/`@stream`. riva runs on top of it through `graphqlClientTransport`.

## Set riva up on your client

Keep your client, drop its `cache` option, and give it to riva as the
transport:

```ts
// before
import { createGraphQLClient, normalizedCache } from '@softistx/graphql-client';

export const gql = createGraphQLClient({
  url: 'https://api.example.com/graphql',
  cache: normalizedCache({ possibleTypes }),
});

// after
import { createGraphQLClient } from '@softistx/graphql-client';
import { createRiva } from '@softistx/riva';
import { graphqlClientTransport, provideGraphQL } from '@softistx/riva-graphql';

const gql = createGraphQLClient({ url: 'https://api.example.com/graphql' });

export const riva = createRiva();
provideGraphQL(riva, graphqlClientTransport(gql));
```

```sh
bun add @softistx/riva @softistx/riva-graphql @softistx/riva-react
```

On a server, build both clients inside the request handler.

## `normalizedCache` to riva-graphql

riva-graphql defines each operation once, from the same typed document, and
the cache is a policy you give it.

```ts
// before: the cache is on the client; every client.query reads and writes it
await gql.query(BookQuery, { id: '1' });
await gql.query(BookQuery, { id: '1' }, { fetchPolicy: 'network-only' });
await gql.mutate(RenameBook, { id: '1', title: 'Dune' });
```

```ts
// after: definitions, with the cache policy as an option
import { mutation, query } from '@softistx/riva-graphql';
import { normalized } from '@softistx/riva-graphql/cache';

const cache = normalized({ possibleTypes: { Node: ['User', 'Book'] } });

export const book = query(BOOK_QUERY, { cache, staleTime: '30s' });
export const renameBook = mutation(RENAME_BOOK_MUTATION, {
  cache, // the result updates every entity it returns
  invalidates: [book],
});

await book.ensure(riva, { id: '1' });
await renameBook.mutate(riva, { id: '1', title: 'Dune' });
```

| graphql-client | riva-graphql |
| --- | --- |
| `normalizedCache({ possibleTypes })` | `normalized({ possibleTypes })` from `@softistx/riva-graphql/cache` |
| `normalizedCache({ keys })` | `normalized({ keys })` (`{ Type: (obj) => string }`), or `identify` to replace the identity rule |
| `createGraphQLClient({ cache })` | `query(DOC, { cache })` and `mutation(DOC, { cache })`: the policy is per definition; share one `normalized()` between them |
| `client.query(DOC, vars)` | `def.ensure(riva, vars)`, read with `riva.get(def, vars)` |
| `client.mutate(DOC, vars)` | `def.mutate(riva, vars)` |
| `fetchPolicy: 'cache-first'` (the default) | approximately `staleTime`: fresh data is served without a request |
| `fetchPolicy: 'network-only'` | `def.invalidate(riva, vars)` then `def.ensure(riva, vars)` |
| `fetchPolicy: 'cache-only'`, `'no-cache'` | no documented riva equivalent |
| `client.mutate(...)` updating cached queries | `mutation(DOC, { cache })`, `invalidates`, `updates(tx, data, vars)` or `optimistic(vars, tx)` |
| `client.cache.read(...)`, `write(...)`, `evict(...)` | `readEntity(riva, 'Type:id')`, `writeEntity` and `evict` from `@softistx/riva/entities` |
| `client.cache.evict(...)` marking data stale | `invalidateEntity` from `@softistx/riva/entities` |
| `client.cache.watchFragment(...)` | `useFragment<T>('Type:id')` from `@softistx/riva-react/entities` |
| `client.cache.watch(...)`, `modify(...)`, `reset()`, `readFragment(...)` | no documented riva equivalent |

Traps, as riva documents them:

- selections must include `__typename` below the operation's root (the client
  preset's `addTypenameSelectionDocumentTransform` adds it);
- a cache miss is a miss: the data is `undefined` and an observed query
  refetches (there is no `cache-only` / `CacheMissError` equivalent in riva's
  documented API);
- two definitions must not share an `id` on a server.

See riva-graphql's
[queries](https://github.com/softistx/riva/blob/develop/packages/riva-graphql/docs/guide/queries.md),
[mutations](https://github.com/softistx/riva/blob/develop/packages/riva-graphql/docs/guide/mutations.md)
and
[cache](https://github.com/softistx/riva/blob/develop/packages/riva-graphql/docs/guide/cache.md)
guides.

## `./react` to riva-react

```tsx
// before
import { GraphQLProvider, useMutation, useQuery } from '@softistx/graphql-client/react';

<GraphQLProvider client={gql}><Book id="1" /></GraphQLProvider>;

function Book({ id }: { id: string }) {
  const { data, error, loading, refetch } = useQuery(BookQuery, { id });
  const [rename, { loading: saving }] = useMutation(RenameBook);
  // ...
}
```

```tsx
// after
import { RivaProvider, useMutation, useQuery } from '@softistx/riva-react';
import { book, renameBook } from './definitions';

<RivaProvider riva={riva}><Book id="1" /></RivaProvider>;

function Book({ id }: { id: string }) {
  const { data, status, error, isFetching, refetch } = useQuery(book, { id });
  const { mutate, status: saving } = useMutation(renameBook);
  // mutate({ id, title }).catch(() => {}); pending while saving === 'loading'
}
```

| graphql-client/react | riva-react |
| --- | --- |
| `GraphQLProvider client={gql}` | `RivaProvider riva={riva}` (a `Riva`) |
| `useClient()` (a `GraphQLClient`) | `useRiva()` (a `Riva`), for `def.invalidate(riva, vars)` or `def.ensure(riva, vars)` |
| `useQuery(DOC, vars)`: `{ data, error, loading, refetch }` | `useQuery(def, vars, opts?)`: `{ status, data, error, isFetching, updatedAt, refetch }`; `loading` is `status` (and `isFetching`); `opts`: `enabled`, `suspense` |
| `useMutation(DOC)`: `[mutate, { loading }]` | `useMutation(def)`: `{ mutate, status, data, error, reset }` (no `isPending`: pending is `status === 'loading'`); `mutate` rejects, so catch it |
| `useFragment(DOC, ref)` | `useFragment<T>('Type:id')` from `@softistx/riva-react/entities` (needs a query with `cache: normalized()`) |
| `useSubscription(DOC, vars)` | no equivalent in riva's documented API: keep `client.subscribe` from graphql-client, which is not deprecated |

Differences worth knowing, from riva-react's docs: a hook never starts a fetch
during a server render, except with `suspense: true`; load data in a loader or
`ensure` it before rendering. `refetch()` never rejects: the error is in the
state. Variables are compared by value.

See riva-react's
[provider](https://github.com/softistx/riva/blob/develop/packages/riva-react/docs/guide/provider.md),
[queries](https://github.com/softistx/riva/blob/develop/packages/riva-react/docs/guide/queries.md),
[mutations](https://github.com/softistx/riva/blob/develop/packages/riva-react/docs/guide/mutations.md)
and
[entities](https://github.com/softistx/riva/blob/develop/packages/riva-react/docs/guide/entities.md)
guides.
