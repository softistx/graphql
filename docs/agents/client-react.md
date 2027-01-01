# React bindings and specs

- **A React spec imports `../../test/dom` first, as a side-effect import**
  (Biome does not move those), then calls `useDom(cleanup)` with
  `@testing-library/react/pure`'s `cleanup`. react-dom reads `window` as it
  loads, and `useDom` unregisters happy-dom after the file, so every other
  spec keeps the bare runtime. Nothing goes in `bunfig.toml`: it is
  nxgt-data's byte copy, and a preload would give every spec a DOM.
- **`react-dom` and `@types/react-dom` are devDependencies by range
  (`^19.0.0`)**, not pinned as `react` is: the lockfile holds 19.0.0, and
  the "Newest peers" job, which raises `react` to its newest, resolves
  `react-dom` to the same version (react-dom refuses another `react`).

- **The root entry never imports `react`.** Only `src/react/` does, and
  nothing outside it imports from it: `react/boundary.spec.ts` walks the
  root's import graph and fails on `react`, `react-dom` or a module of
  `src/react/`. `react` and `@types/react` are optional peers; the second is
  declared so `verify:artifacts`' types check finds it (react ships no
  types).
- **A hook never sends during a render.** `useQuery` and `useSubscription`
  start in `useEffect`, so a server render sends nothing; the cache is read
  during a render through `useSyncExternalStore`, which sends nothing.
  `server-render.spec.ts` renders with `renderToString` and counts zero
  requests.
- **The server snapshot is `undefined`** (`useWatched`): a server render and
  hydration show nothing from the cache (`useQuery` `loading` with no data,
  `useFragment` `undefined`), since the server's cache is not the browser's
  and hydration must match the server's HTML; React renders again with
  `getSnapshot` right after hydrating. Never return the cache's read there.
  `server-render.spec.ts` pins it.
- **A hook aborts what it started.** Each effect's cleanup aborts its
  `AbortController` (a query, its refetches) or closes its subscription: an
  unmount, new variables, and StrictMode's second effect leave no request
  behind; the specs assert on the signal `fetch` received. An abort is never
  recorded as `error`, and nothing is recorded after a cleanup.
- **A stale `refetch` changes nothing.** Each `QueryRequest` carries
  `disposed`, `false` when the request is created, set by the cleanup of a
  `useLayoutEffect` placed before the query's `useEffect`, and cleared when
  that layout effect runs. It is a layout effect because StrictMode's
  development replay runs every layout effect again before any passive one:
  `disposed` is clear again before a child's `useEffect` replays and calls
  `refetch`; with the flag in the passive effect, that replayed refetch was
  refused and its answer lost. `refetchQuery` on a disposed request rejects
  at once with a `DOMException` `AbortError`, sends nothing and sets nothing;
  `settle` records only while the request is not disposed. A refetch is
  refused only once its query is no longer shown (unmounted or variables
  changed), so a child's mount effect or a `useLayoutEffect` may call it
  before the hook's effect runs: it is in `request.refetches`, and
  `startQuery`'s cleanup aborts it. A `refetch` kept past new variables or an
  unmount cannot overwrite what the current request shows. **Known limit:** a
  child's `useLayoutEffect` calling the parent's `refetch` is refused on
  StrictMode's replay (children's layout effects reappear before the
  parent's), development only; the spec pins it.
- **StrictMode specs pass RTL's `reactStrictMode: true`**, never a
  `<StrictMode>` inside the `wrapper`: React double-invokes effects only from
  a root that is strict, so a `<StrictMode>` below RTL's wrapper runs each
  effect once and proves nothing.
- **`refetch()` while `skip` is true rejects at once** with an `Error`
  (`skipRefetch`, a troubleshooting entry headed by it) and sends nothing:
  `skip` means no request.
- **`useMutation` tracks unmount only**: a `disposed` flag set in its effect's
  cleanup and cleared when the effect runs (StrictMode), never a "mounted"
  flag, so a `mutate` from a child's mount effect, which runs before the
  parent's, records `loading`.
- **Variables and headers are compared by value** (`stableJson`, the
  cache's own field-key JSON, and the headers' entries): a new object
  literal each render sends nothing again. A document is compared by
  identity, as the client preset's module constants allow.
- **`stableJson` keys what goes on the wire**: it honours `toJSON` as
  `JSON.stringify` does (a `Date` is its ISO string, a value JSON drops is
  dropped), keys sorted. Two `Date` variables are two requests in `useQuery`
  and two field keys in the cache; reading a `Date` as a plain object would
  key every one as `{}`.
