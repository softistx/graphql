# AGENTS.md

Instructions for any coding agent working in `graphql`.

This file holds what every task needs. The rest is in `docs/agents/`, one file
per topic (table at the end): read the file a row names before the work it
covers.

## The repository

GraphQL building blocks, published to npmjs as public packages
(`publishConfig.access: "public"`), Bun-first: ESM, tested with `bun test`, no
Bun-only API in the libraries.

- `packages/graphql-scalars`: scalars checked by one Zod schema each; the
  schemas are `@nxgt/zod`'s.
- `packages/graphql-validation`: `@constraint`, query limits, the error shapes.
- `packages/graphql-codegen-zod`: codegen plugin writing Zod schemas and types.
- `packages/graphql-client`: typed client, cache, React bindings.
- `packages/graphql-codegen-msw`: codegen plugin writing typed msw handlers.
- `plugins/`: the app-facing Claude Code plugin. `scripts/`: repository scripts.

What each package exposes: `docs/agents/packages.md`, one table row per package.

## Layering

`@softistx/graphql-scalars` depends at runtime on `@nxgt/zod` only, by an npm
range (`^0.1.3`: another repository, so never `workspace:`), for its schemas;
`@nxgt/zod` peers the same `zod` range, so an application holds one `zod`.
`@softistx/graphql-validation` depends on nothing at runtime. Neither depends on
the other. `@softistx/graphql-codegen-zod` depends on
`@softistx/graphql-validation` (its `./codegen` subpath) and `change-case` (the
typescript plugins' PascalCase), never on scalars: it imports a scalar record
by the module name its config gives; `graphql` and `zod` are peers, each pinned
exactly as a devDependency at the oldest end of its range
(`graphql` `16.11.0`, `zod` `4.6.5`). `zod`'s range, `>=4.6.5 <5`, is
nxgt-data's (`@nxgt/mongo`, `@nxgt/redis`): one range is one zod in an
application's tree. Siblings, when there are some, depend on each other by
`workspace:^`. `@softistx/graphql-client` sits on `@nxgt/httpyz` and depends on no
sibling package. `@softistx/graphql-codegen-msw` depends on `@softistx/graphql-validation` (its
root: the refusals the generated file answers with) and `change-case`; `msw`
is a peer, pinned as a devDependency at the oldest end of its range (`3.0.3`),
and `@softistx/graphql-codegen-zod` a devDependency only: the generated file
imports codegen-zod's output by the path its config gives, never the plugin.
`@softistx/graphql-client` and `@graphql-typed-document-node/core` are
devDependencies of it too, for `mock-incremental.spec.ts` alone (a handler read
by `client.query`); nothing ships them.

## The green bar

```sh
bun install
bunx biome ci
bun run build            # before typecheck: every `exports` points at dist/
bun run typecheck        # packages and scripts
bun run test
bun run verify:artifacts # packs, installs and imports every declared subpath
bun run changeset:status # on a branch cut from develop
```

## Rules every change follows

- The invariants of each package are public promises, each proved by a spec: a
  change that weakens one is a breaking change, even when every spec stays
  green. Read them (table below) before changing behaviour.
- A refusal never names the value.
- `packages/graphql-scalars/graphql/scalars.graphqls` is generated
  (`typedefs:write`), and so is `test/generated.ts` in `graphql-codegen-zod`;
  neither is edited.
- A rule of a scalar is changed in softistx/nxgt-zod (`@nxgt/zod`), published,
  then bumped here.
- The shared root files and `scripts/` are copies of nxgt-data's: a drift is
  fixed there first (`docs/agents/duplication.md`).

## Traps

- **graphql 17 types `parseLiteral` with two parameters.** A spec that calls
  `scalar.parseLiteral(node)` typechecks on 16 and fails `tsc` on 17; pass
  `undefined` for the variables. Only the "Newest peers" job sees it.
- **Source imports carry no extension** (`'./scalars'`, never
  `'./scalars.js'`). `build.ts` adds the `.js` to the emitted `.d.ts`, so a
  consumer under `bundler` and one under `nodenext` both resolve them; a
  failure only under `nodenext` (TS2305) is a bug, which `verify:artifacts`
  catches.
- `tsc` typechecks and emits, through `bun run typecheck`. `bun check` at the
  root or in `scripts/` runs the `check` script (Biome), not the type checker.
- A build that exits 0 is not evidence the artifact loads:
  `bun run verify:artifacts` is.
- A source folder is never named `build`, `dist`, `coverage` or `node_modules`:
  `tsc` excludes it silently.
- Specs run without a server. msw's `setupServer` intercepts nothing under Bun.

## Releasing

- Changesets. `release.yml` opens the Version PR and publishes nothing;
  `publish.yml` publishes to npmjs from a tag or a release.
- A new scalar name or a renamed one also changes `@nxgt/zod` and
  `@nxgt/typespec`.

## You touch X, read Y

| You touch | Read in `docs/agents/` |
| --- | --- |
| a package's public surface or purpose, a new package | `packages.md` |
| `graphql-scalars`: a scalar, a category, its registry or behaviour | `scalars.md` |
| `graphql-validation`: a rule, a format, an error shape, a query limit, its bin | `validation.md` |
| `graphql-codegen-zod`: what the plugin writes, its config or naming | `codegen-zod.md` |
| `graphql-client`: requests, retries, batching, persisted queries, errors, subscriptions, httpyz | `client.md` |
| the client's normalized cache, `watchQuery`, `client.cache` | `client-cache.md` |
| `graphql-client/src/react/`, a hook, a React spec | `client-react.md` |
| `graphql-codegen-msw`: handlers, coercion, refusals, incremental answers | `codegen-msw.md` |
| `.github/`, the "Newest peers" job, a zod or graphql upgrade | `ci.md` |
| `build.ts`, declarations, `verify:artifacts`, a tsconfig, publishing a new package | `build-and-artifacts.md` |
| a file copied from another repository or package, `scripts/`, a divergence from nxgt-data | `duplication.md` |
