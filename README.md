# graphql

GraphQL building blocks for applications built on the nxgt packages.

| Package | |
| --- | --- |
| [`@softistx/graphql-scalars`](packages/graphql-scalars) | 65 GraphQL scalars checked by Zod schemas, both ways, by category (date and time, identifiers, network, numbers, strings, locale, geo, finance, encoding, color, values), with `pickScalars` for some of them and `zodScalar` for your own. graphql 16 and 17. Published on npm |
| [`@softistx/graphql-validation`](packages/graphql-validation) | `@constraint` on arguments and input fields, checked by Zod schemas built from the directives, with one `BAD_USER_INPUT` error a form can map field by field. graphql 16 and 17. Published on npm |
| [`@softistx/graphql-codegen-zod`](packages/graphql-codegen-zod) | A graphql-codegen plugin that writes Zod schemas and types from your SDL — inputs, enums, field arguments, operation variables — with the `@constraint` rules of `@softistx/graphql-validation`, so a client refuses what the server refuses. Published on npm |
| [`@softistx/graphql-client`](packages/graphql-client) | A typed GraphQL client for the client preset's `TypedDocumentNode` or `TypedDocumentString`, built on `@nxgt/httpyz`. Published on npm |
| [`@softistx/graphql-codegen-msw`](packages/graphql-codegen-msw) | A graphql-codegen plugin that writes one typed msw 3 handler per named query and mutation, its variables checked by the Zod schemas of `@softistx/graphql-codegen-zod`, an invalid input answered as one 400 error with a list of fields, as `BAD_USER_INPUT`, or as your API answers it. Published on npm |

## Claude Code plugin

[`plugins/graphql`](plugins/graphql) holds the `use-graphql` skill and the
`graphql-upgrade-assistant` agent, listed in the
[softistx/plugins](https://github.com/softistx/plugins) marketplace
(`claude plugin install graphql@softistx`). Its package index is generated:
run `bun run plugins:index` after changing a package's manifest or `docs/`.

## Develop

```sh
bun install
bun run build && bun run typecheck && bun run test
bunx biome ci
bun run verify:artifacts
```

[AGENTS.md](AGENTS.md) has the rules.
