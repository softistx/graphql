# The client cache and watchQuery

- **`client.cache` is typed from the options, by overloads, never by a type
  parameter inferred from `cache`**: `createGraphQLClient` returns
  `GraphQLClient<GraphQLCache>` with a `cache`, `GraphQLClient<undefined>`
  with none, and `GraphQLClient` (its parameter defaulting to `GraphQLCache |
  undefined`) for options typed `GraphQLClientOptions`. An inferred
  `TCache` read `GraphQLCache` from an optional `cache?: GraphQLCache` without
  `exactOptionalPropertyTypes`, which lies for options typed
  `GraphQLClientOptions`. The wide overload stays last: `ReturnType` and
  `Parameters` read it, as before 0.2.0. A cacheless client keeps a `cache`
  property typed `undefined`, not absent, so it stays assignable to
  `GraphQLClient`, `GraphQLProvider`'s `client` and `useClient()`'s type
  unchanged, and matches the runtime object (`'cache' in client`). The cost:
  an unknown option reads `No overload matches this call` (the fixture's
  `@ts-expect-error` sits on the call, not the option). No runtime change.
- **Errors surface, never swallowed**: without a hook, the error reaches the
  caller unchanged. A reply labelled JSON that does not parse is an
  `ApiStatusError` (its `cause` the parse error) on a non-2xx and an
  `ApiUnavailableError('invalid-response')` on a 2xx.
- **The cache never changes what the network returns to a caller**: with
  `network-only`, `no-cache`, a `cache-first` miss and a mutation, the caller
  gets the very object parsed from the response, and the cache keeps its own
  copy (`fetch-policy.spec.ts`: the object written is the one returned, and
  changing it leaves the cache as it was). A failed call writes nothing.
- **Documents are never mutated.** With a cache, `__typename` is added to a
  copy (`withTypename`, cached per `DocumentNode`, `typename.spec.ts` freezes
  the document); without one, the operation is sent exactly as before. The
  operation's own selection set and a subscription are left as they are.
- **`documentId` mode with a cache refuses a document missing `__typename`
  before anything is sent**: its hash names the server's text, which the client
  cannot change. The client preset adds `__typename` only through
  `addTypenameSelectionDocumentTransform`; the docs say so. `apq` hashes the
  text sent, `__typename` included.
- **A watch is called back once per batch, never per field, and only when its
  result changed**: each public cache method, and each result the client
  writes, is one batch; a write that leaves a value equal records no change,
  and a refresh whose result is `equal` to the last one calls nothing. A
  subscription's `next` is not written.
- **A call that succeeded on the network never rejects because of the cache,
  and a cache error never ends the process**: a watch callback that throws
  goes to the cache's `onError` (`normalizedCache({ onError })`, default
  `console.error`), never thrown into the write, and the other watches still
  run; a write the client makes that throws (a `keys` function, a non-JSON
  value) goes to `cache.onError` (`logError` for a cache without one) and the
  caller gets the network's data. Never `globalThis.reportError` nor a
  microtask's throw: Bun and Node end on those. Specs stub through the
  `onError` option, never through globals. A `write` is atomic: staged in
  `StagedWrites`, committed whole, so one that throws changes nothing and
  notifies nobody. `modify` is atomic too: every modifier runs and every next
  is checked before a field changes; what a modifier throws is thrown from
  `modify` (a direct call), and the next is stored as a copy.
- **The cache holds JSON only**: a value that is not null, a boolean, a
  number, a string, a plain object or an array is refused at `write` and
  `modify` with `The cache holds JSON: field <field> holds a <type>`.
  A number must be finite (`holds NaN`, `holds Infinity`) and a cycle throws
  `holds a cycle` (a `WeakSet` of the ancestors), never a `RangeError`. A
  selected field given `undefined` is stored as `null` (`writeValue`), kept on
  purpose; `undefined` inside a list or object is refused.
  `equal` compares by content only arrays and objects whose prototype is
  `Object.prototype` or `null`; anything else by `Object.is`.
- **Watch callbacks never nest**: a batch made from a callback is queued by
  `Watchers.notify` and run once the current one is over, so callbacks run
  in order, each whole, and every watch ends on the newest data. One notify
  runs at most 100 rounds: past that `#pending` (call-backs, not writes: the cache keeps every write) is
  cleared and `onError` gets
  `Watch callbacks kept writing: stopped after 100 rounds`. `onError` is
  called guarded (`try`/`catch` to `logError`) in `Watchers` and `report.ts`.
- **An aborted signal wins over a cache hit**: `queryThrough` calls
  `signal.throwIfAborted()` before reading the cache, for `cache-first` and
  `cache-only` (hit or miss), so the call rejects with the signal's reason.
- **A mutation's root fields are not kept** (`ROOT_MUTATION` is never stored):
  their arguments may hold secrets. Its entities are.
- **A server-side client should not use a cache**: one client per request.
  Documented, not enforced.
- **`graphql` is a peer used at runtime** (`parse`, `print`, `Kind`, `visit`,
  `valueFromASTUntyped`), not only for types. The cache takes no schema and no
  other dependency.

- **`watchQuery`'s promises** (`watch-query.ts`), each pinned by a spec in
  `watch-query.spec.ts`:
  - **Lazy and shared**: nothing is sent before the first `subscribe`; the
    subscribers share one request, and one joining a running or ended run is
    replayed its state, never a second request. A listener-less `refetch`
    followed by `subscribe` is replayed too.
  - **Aborted by the last unsubscribe**: an earlier one aborts nothing; once
    everyone has left, a later `subscribe` sends again.
  - **Listeners are kept after the end**: `complete` and `error` end a run,
    not the listeners, so `refetch` reaches them. A refetch goes to the
    network (`network-only`, `no-cache` kept), the running run being stale.
  - **`error` is what `client.query` rejects with**: taken from the call's own
    rejection (`ApiError` with its status and `httpStatus`,
    `ApiStatusError`, `ApiUnavailableError('invalid-response')` for an empty
    stream, a signal's reason), never rebuilt. A refused state reaches
    `error` alone and stays in `getCurrentResult()`.
  - **A listener's throw never ends the process**: it goes to `logError`,
    inside a try/catch, and the other listeners still run. Never a throw
    from `queueMicrotask`.
