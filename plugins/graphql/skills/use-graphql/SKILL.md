---
name: use-graphql
description: >-
  Wire and use the @softistx/graphql-* packages in an application: pick the
  package by need (scalars, @constraint validation and query limits, Zod and
  msw code generation, the typed client), install the right peers and avoid
  the known traps. This is the index: the packages ship the detail. Use when
  an app depends on @softistx/graphql-client, graphql-scalars,
  graphql-validation, graphql-codegen-zod or graphql-codegen-msw; when it adds
  a custom scalar, an argument rule, a codegen plugin, a GraphQL mock or a
  GraphQL call; or when an error mentions one of them, BAD_USER_INPUT,
  INVALID_SCALAR, QUERY_TOO_DEEP or QUERY_TOO_COSTLY.
---

# Use the graphql packages

This skill is the index. The detail ships inside each package, matching the
installed version:

- `node_modules/@softistx/<package>/README.md`: usage, exports, traps;
- `node_modules/@softistx/<package>/docs/README.md`: the guides;
- `node_modules/@softistx/<package>/docs/troubleshooting.md`: one entry per
  error message;
- `node_modules/@softistx/<package>/docs/roadmap.md`: what is not there yet.

[references/packages.md](references/packages.md) lists every package with its
entry points, peers and pages. Read the page for the task before writing code.

## Pick the package

| Need | Package | Start at |
| --- | --- | --- |
| a ready-made scalar, or one from a Zod schema (`zodScalar`) | `graphql-scalars` | `docs/guide/scalars.md`, `docs/guide/custom-scalars.md` |
| rules on arguments and input fields (`@constraint`), one error a form can map | `graphql-validation` | `docs/guide/constraints.md`, `docs/guide/errors.md` |
| depth, breadth and list-cost limits on a query | `graphql-validation` (`maxDepth`, `maxFields`, `maxListCost`) | `docs/guide/query-limits.md` |
| Zod schemas and types generated from the SDL | `graphql-codegen-zod` | `docs/guide/output.md` |
| typed msw 3 handlers that refuse what the server refuses | `graphql-codegen-msw` (with `graphql-codegen-zod`) | `docs/guide/handlers.md` |
| calling a GraphQL API with typed documents | `graphql-client` | `docs/guide/client.md`, `docs/guide/errors.md` |
| a browser cache or React hooks | `@softistx/riva-graphql` and `@softistx/riva-react`, not the client's deprecated `cache` and `./react` | `graphql-client` `docs/guide/migrate-to-riva.md` |

## The path

1. **Server.** Declare the scalars (`scalarTypeDefs` and `scalarResolvers`, or
   `pickScalars(...names)`), add `constraintTypeDefs`, write rules such as
   `@constraint(format: "email", maxLength: 254)`, then call
   `withValidation(schema)` **last**, after every resolver is set. Add the
   limit rules to the server's validation.
2. **Code generation.** Write the SDL files with the two bins
   (`bunx nxgt-graphql-validation typedefs --out`,
   `bunx nxgt-graphql-scalars typedefs --out`), list them in `schema`, and give
   each plugin its own output file with
   `scalarSchemas: '@softistx/graphql-scalars'`.
3. **Mocks.** `graphql-codegen-msw` needs `endpoint`, `schemasImport` (the
   codegen-zod file) and `typesImport` (the client preset's or
   typescript-operations' types, never the codegen-zod file).
4. **Client.** `createGraphQLClient({ url })` or `({ http, path })`, then
   `query`, `mutate`, `subscribe`. Branch on `isApiError(error)` for a refusal;
   `ApiStatusError` and `ApiUnavailableError` are the transport failures.

## Traps

- Peers are real: `graphql` 16.11 or later or 17, `zod` 4.6.5 or later,
  `typescript` 6.0.3 or later or 7. Check `references/packages.md` per package.
- `@constraint` is read from the SDL: a code-first schema is not checked.
- A format of your own must be the very record the server hands
  `withValidation` and codegen loads, or client and server check different
  things.
- A custom scalar with no schema fails generation, by design.
- On a server, never share one client between users: build it per request
  with that user's headers.
- A mutation is never retried by the client; a subscription is never retried
  nor batched.
- Under Bun, msw 3's `setupServer` intercepts no `fetch`: see
  `graphql-codegen-msw` `docs/guide/handlers.md`.

## Upgrading

Use the `graphql-upgrade-assistant` agent: it reads the versions, the
CHANGELOG entries in between and applies what concerns the app.
