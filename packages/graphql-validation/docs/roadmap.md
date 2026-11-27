# Roadmap

What `@softistx/graphql-validation` is heading for, phrased as what you get.

## Now

Nothing in progress.

## Next

Nothing planned yet.

## Later

- **Emit the invalid-input shape directly.** An option for `withValidation`
  and `validated` to raise the `invalidInputError` shape in place of
  `BAD_USER_INPUT`, so an API using it needs no mapping of its own. Today
  `invalidInputOf` converts the refusal after the fact.

## Shipped

- **`@listSize(assumedSize)`** — `maxListCost` counts a list declaring it, with
  no size argument given, as that size.
- **Constraint refusals as invalid input** — `invalidInputOf` converts a
  `@constraint` `BAD_USER_INPUT` refusal into `invalidInputError`, with the
  declared value as `params`.
- **Relay connection sizing** — `maxListCost` sizes the `edges` and `nodes` of
  a connection from the connection field's size argument (`items(first: 100)
  { edges { … } }`), not `defaultFirst`.
- **Variable sizes counted at their bound** — `maxListCost` counts a size sent
  as a variable (or an unusable literal) at the argument's declared bound
  (`@constraint(max)` or `exclusiveMax`) and the new `variableSize` option. The
  bound wins only when every definition declares one, and never counts below the
  SDL default or `defaultFirst`, so a query cannot hide a large page behind a
  variable.
- **Query depth, cost and breadth limits** — `maxDepth`, `maxListCost` and
  `maxFields` are graphql-js validation rules (also for graphql-yoga's
  `addValidationRule`) that refuse a query nested too deep, too costly for a
  schema with list cycles, or selecting too many fields (aliases of a cheap
  field), with the stable codes `QUERY_TOO_DEEP`, `QUERY_TOO_COSTLY` and
  `QUERY_TOO_WIDE`.
- **Schemas that read the context** — 0.5.0. `validated((context, info) =>
  schema, resolver)` builds the schema on each call from the request's context
  and the field's `info`, for checks that need the request (a uniqueness query
  in the request's database, a rule depending on the viewer). Its result is
  parsed like a fixed schema; what it throws reaches the client as it is. The
  function does not receive the arguments: the schema it returns checks them,
  and a `refine` sees them. A shape's arguments are now typed in the resolver (they
  were `unknown`).
- **Answering invalid input as one error** — 0.4.0.
  `invalidInputError(issues, { translate })` builds one 400 error whose
  `extensions.fields` lists every field at fault with your own codes,
  translated; `fieldsError` does the same for a refusal such as a 409
  conflict; `fieldIssueOf` maps a Zod issue to a field and a code
  (`too-short`, `invalid-format`, …), the mapping
  [`@softistx/graphql-codegen-msw`](https://www.npmjs.com/package/@softistx/graphql-codegen-msw)'s
  mocks apply; `inputPath` turns a GraphQL or Zod path into `person.firstName`.
- **Your own formats** — 0.3.0. Name a Zod string schema in
  `@constraint(format: "...")`: `withValidation(schema, { formats })`, one
  record your module exports, checked at startup, its refusals named
  `format`. `@softistx/graphql-codegen-zod` 0.3 reads the same record, so the
  client refuses what the server refuses, with the same messages. From
  0.3.1 they run through Zod's public API only.
- **Declarations resolve under `nodenext`** — 0.2.1. `moduleResolution`
  `nodenext` and `node16` find every export, as `bundler` does.
- **A Zod codegen plugin** — 0.2.0. [`@softistx/graphql-codegen-zod`](https://www.npmjs.com/package/@softistx/graphql-codegen-zod)
  writes the same schemas as source, from the same rules, so the types your
  resolvers receive and the variables a client sends come from your SDL. This
  package gains `@softistx/graphql-validation/codegen` for it.
- **`@constraint` on arguments and input fields** — 0.1.0.
  `constraintTypeDefs` for your SDL, then `withValidation(schema)`: every
  constrained argument is checked by a Zod schema built from its directives,
  through nested input types and lists, before your resolver runs. The
  resolver receives the parsed value.
- **One error a form can use** — 0.1.0. An invalid input is one
  `GraphQLError` with `extensions.code` `BAD_USER_INPUT` and an `issues`
  list, each with the path of the offending field inside the arguments.
- **`validated(schema, resolver)`** — 0.1.0. For what a directive cannot
  say: rules across fields, business refinements, with the same error.
- **Formats** — 0.1.0. `byte`, `date-time`, `date`, `email`, `ipv4`, `ipv6`,
  `uri`, `uuid`.
