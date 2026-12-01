# AGENTS.md

Instructions for any coding agent working in `graphql`.

Worktrees, integration branches, merges and releases, and questions to the
owner follow the owner's global rules in `~/.claude/CLAUDE.md`; this file
states only what is this repository's own.

## What this repository is

GraphQL building blocks for applications built on the nxgt packages,
published to npmjs as restricted (private) packages (owner, 2026-11-20,
softistx/plugins#233): `publishConfig.access` is `"restricted"`.

| package | what it is |
| --- | --- |
| `@softistx/graphql-scalars` | GraphQL scalars whose every crossing is checked by one Zod schema: `zodScalar(schema, { name })` and the scalars built on it, by category (one page each under `docs/guide/scalars/`), with `scalarTypeDefs` and `scalarResolvers` for a schema-first server, `pickScalars(...names)` for some of them, `graphql/scalars.graphqls` and the `nxgt-graphql-scalars typedefs` bin for IDEs and servers that scan `.graphql(s)` files, each schema (`dateTimeSchema`, `schemas.dateTime`, or `scalarSchemas.DateTime` by GraphQL name, read by `@softistx/graphql-codegen-zod`) for use outside GraphQL, an input refusal carrying `extensions` `{ code: 'INVALID_SCALAR', scalar, reason }` (type `InvalidScalarExtensions`; output refusals none), and graphql-codegen's `scalars` config (`codegenScalars` for a server, `clientCodegenScalars` for a client). Depends on `@nxgt/zod`, which holds every schema; peers: `graphql`, `zod`, `typescript` |
| `@softistx/graphql-validation` | `@constraint` on arguments and input fields (graphql-constraint-directive's arguments minus `uniqueTypeName`), each checked by a Zod schema built from the directives: `constraintTypeDefs`, `withValidation(schema, { formats? })` (the application's own formats, a record of Zod string schemas), `validated(schema | (context, info) => schema, resolver)` for what a directive cannot say, `badUserInput(where, zodError)`. One `BAD_USER_INPUT` error whose `extensions.issues` carry the path, the refusing rule and its declared value. For an API that answers invalid input as one 400 error with a list of fields, `invalidInputError(issues, { translate })`, `fieldsError(code, issues, { status, params })` and `inputPath(path)` build that shape by hand, `fieldIssueOf(zodIssue)` maps a Zod issue to one of its fields (a code from `FIELD_CODES`, no params), and `invalidInputOf(error, { translate })` converts a `BAD_USER_INPUT` refusal (direct or wrapped) into `invalidInputError`, with the declared bound as `params`. `maxDepth({ depth, ignoreIntrospection? })` and `maxListCost({ budget, defaultFirst, sizeArguments?, ignoreIntrospection? })` and `maxFields({ limit, ignoreIntrospection? })` are graphql-js validation rules (also graphql-yoga's `addValidationRule`) refusing a query nested too deep, whose list-weighted cost is over a budget, or that selects too many fields (`QUERY_TOO_DEEP`, `QUERY_TOO_COSTLY`, `QUERY_TOO_WIDE`). Ships `graphql/constraint.graphqls` and the bin `nxgt-graphql-validation typedefs [--out [<file>]]` for IDEs. Peers: `graphql`, `zod`, `typescript` |
| `@softistx/graphql-codegen-zod` | A graphql-codegen plugin writing Zod schemas and their types from the SDL: enums, input types, each field's arguments (`z.output`, what the resolver receives), each named operation's variables (`z.input`, what a client sends), each object type, interface and union (`z.output`, what a resolver returns), and each named operation's result and fragment (`z.output`, what the response holds), with every `@constraint` through `@softistx/graphql-validation/codegen`. Schemas `zSignUpInput`, types named as the typescript plugins name them. Custom scalars from a `scalarSchemas` record or `zodScalars`; the application's own formats from a `formatSchemas` record or `zodFormats`, imported and chained on (`formatSchemas.slug.max(40)`). The `./naming` subpath exports only `variablesSchemaName(config, operationName, operationKind)` (and the types `NamingConfig`, `OperationKind`): the name the plugin writes for an operation's variables schema, for a companion plugin. Depends on `@softistx/graphql-validation`; peers `graphql`, `zod`, `typescript` |
| `@softistx/graphql-client` | A typed GraphQL client for the client preset's documents (`TypedDocumentNode` or `TypedDocumentString`), built on `@nxgt/httpyz`: `createGraphQLClient({ url, …httpyz options } \| { http, path })`, `query` and `mutate` returning `data`, `watchQuery` (an observable query: `subscribe`, `getCurrentResult`, `refetch`, each `@defer`/`@stream` state without a `for await` loop), `execute` (either, from the document), a per-call `onResponse(response)` to read the HTTP response headers, typed errors (`ApiError` with the first error's whole `extensions`, its `ApiErrorExtensions` augmentable, and a failure `status`; `ApiStatusError` with `statusText`; `ApiUnavailableError`), an awaitable `onUnauthenticated` hook (after httpyz's refresh for an HTTP 401, directly for a GraphQL-level 401, once per caller), identical queries in flight shared, persisted queries (`persisted: { mode: 'documentId' \| 'apq' }`), query batching (`batch: { max, wait }`), `subscribe` over SSE (graphql-sse distinct connections mode, never retried nor reconnected) and an optional browser-side normalized cache (`cache: normalizedCache({ possibleTypes, keys, onError })`, `fetchPolicy`, `client.cache`, typed `GraphQLCache` or `undefined` from the options, with `read`, `write`, `watch`, `readFragment`, `watchFragment`, `evict`, `modify`, `reset`). A mutation is never retried. React 19 bindings on the `./react` subpath (`GraphQLProvider`, `useClient`, `useQuery`, `useMutation`, `useSubscription`, `useFragment`). Published on npm. Depends on `@nxgt/httpyz`, `@graphql-typed-document-node/core`; peers `graphql`, `typescript`, optional `react` and `@types/react` (`^19.0.0`) |
| `@softistx/graphql-codegen-msw` | A graphql-codegen plugin writing one typed msw 3 handler per named query and mutation, `mock<Operation>(resolver, options?)` on `graphql.link(endpoint)`, and per named subscription `mock<Name>Subscription(execute, options?)`, an `http.post` handler that hands a POST with `Accept: text/event-stream` to an executor (`SubscriptionExecutor`, `@nxgt/msw-graphql`'s `createExecutor`), variables checked the same way: msw's own resolver, `variables` and `data` typed from `typesImport` (the client preset's or typescript-operations' types), the variables checked first with codegen-zod's `z<Operation>Variables` (`schemasImport`). An invalid input is answered without calling the resolver: a value graphql-yoga refuses while coercing the variables as graphql-yoga answers it (400, plain errors in graphql 17's words, from the input types the plugin reads in the schema), whatever `invalidInput` is; a constraint by default for an API that answers invalid input as one 400 error with a list of fields (`invalidInputError`, `translate` optional), `invalidInput: 'bad-user-input'` as `withValidation`'s `BAD_USER_INPUT`, or `'<module>#<export>'`. The generated file's runtime is the `./runtime` subpath (`mockOperation`, `mockSubscription`, `incrementalExecutorOf`, `invalidInputRefusal`, `badUserInputRefusal`, `errorResponse`, `isGraphQLError`, the internal `InputTypes` and `InputType`), which re-exports graphql-validation's `invalidInputError`, `fieldsError`, `fieldIssueOf`, `inputPath` and the types `Translate`, `FieldIssue`, `FieldError`. A query or mutation handler also takes `options.incremental: { execute, delay }` (`MockOperationOptions`; a subscription's `MockOptions` has none) and then answers `@defer`/`@stream` over `multipart/mixed; boundary="-"` in graphql 17's incremental format (`incrementalExecutorOf(schema)`; JSON otherwise). Published on npm. Depends on `@softistx/graphql-validation`, `change-case`; peers `msw` (`^3.0.3`), `graphql`, `zod`, `typescript` |

A package here is named `@softistx/graphql-<what>`: the `@softistx` scope is shared
by every in-house package (the legacy `@nxgt` names are no longer published),
and `scalars` alone would not say what it is for.

It is **Bun-first**: ESM, tested with `bun test`, no Bun-only API in the
library.

## Layout

The package is laid out for a hundred scalars, not seven: adding one touches
one category and nothing else.

```
packages/graphql-scalars/src/
  zod-scalar.ts            the factory
  codegen-scalars.ts       graphql-codegen's `scalars` config, read from the schemas
  type-defs.ts             the SDL of a set of scalars
  pick-scalars.ts          pickScalars(...names)
  cli.ts                   the `nxgt-graphql-scalars` bin (shebang kept by the build)
  typedefs-command.ts      its `typedefs [<Name>...] [--out [<file>]]` command
                           (0 done, 1 write failed, 2 usage); .spec.ts beside it
  scalars/
    all.ts                 one `export *` line per category
    index.ts               derives scalarResolvers, scalarSchemas, schemas, scalarTypeDefs from all.ts
    registry.spec.ts       the guards below
    <category>/            date-time, identifier, network, number, string, ...
      index.ts             one `export *` line per scalar
      <name>.ts            one scalar: `<name>Schema` re-exported from
                           `@nxgt/zod/scalars`, then `<Name>Scalar` (its
                           name, description, specifiedByURL, literals)
      <name>.spec.ts       its cases, through test/scalar-cases.ts
                           (scalarCases; integerCases for an integer one)
```

The rules themselves are not here: each schema, and the building blocks
several share (`src/rules/` there: offset, hostname, big-integer, integer,
json, ...), live in `@nxgt/zod` (softistx/nxgt-zod, `packages/zod`).

- **`packages/graphql-scalars/graphql/scalars.graphqls` is generated**: the
  SDL of every scalar, shipped by path (`graphql` is in `files`, not in
  `exports`), exactly what `nxgt-graphql-scalars typedefs` prints with no
  names. Never edit it: `bun run --cwd packages/graphql-scalars
  typedefs:write` regenerates it, and `typedefs-command.spec.ts` fails, naming
  that command, when a scalar was added and the file was not.
- **A new scalar is a file, its spec, and one line** in its category's
  `index.ts`, once its schema is published in `@nxgt/zod`. A new category is a
  folder and one line in `all.ts`. Nothing is listed by hand anywhere else:
  `scalarResolvers`, `scalarSchemas`, `schemas`, `scalarTypeDefs`,
  `codegenScalars` and `clientCodegenScalars` are derived
  from what `all.ts` exports, in the code-unit order of a module namespace
  (`IBAN` before `IP`, `HSLA` before `HSL`; `schemas` by the `…Schema` names,
  `hsl` before `hsla`).
- **`registry.spec.ts` fails when one is forgotten**: a file that is not
  registered, has no spec beside it, exports anything but one scalar and one
  schema (a helper would reach the package root), is not named after its
  scalar, or has no `## \`<Name>\`` section in its category's page,
  `docs/guide/scalars/<category>.md` (a category with no page, or a page
  with no category, fails too). The name
  rule: the file is the GraphQL name's letters, lowercase, hyphens at word
  breaks (`DateTime` in `date-time.ts`, `IPv4` in `ipv4.ts`); the exports are
  `<Name>Scalar` and the same letters camelCased plus `Schema`
  (`dateTimeSchema`, `ipv4Schema`). Two categories exporting the same name
  fail `tsc` (TS2308, an ambiguous `export *`); two files with the same
  GraphQL name fail the count. A type-only export is invisible at runtime, so
  the guard does not see it. A file whose options say `literals: 'integer'`
  fails unless its spec calls `integerCases`; `src/index.spec.ts` fails when
  the package root exports anything but a `*Scalar`, a `*Schema`,
  `zodScalar`, `pickScalars`, `scalarResolvers`, `scalarSchemas`, `schemas`,
  `scalarTypeDefs`, `codegenScalars` or `clientCodegenScalars`. Those two are
  derived from `scalarSchemas` (`src/codegen-scalars.ts` reads each schema's
  Zod definition), never written per scalar: on a server `z.output` in and
  `z.output | z.input` out (serialize takes both), on a client `z.input` out
  and in, plus `Date` where the scalar takes a `Date`'s JSON form.
  `codegen-scalars.spec.ts` asks tsc for `z.input`/`z.output` of every
  `ScalarName` and holds each entry to that text, so a scalar whose type the
  reader cannot name fails there.
- **The schema export ends in `Schema`.** `export *` lifts it to the package
  root, where a bare `url` or `date` would read as something else.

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

## Invariants

Each of these is a promise in the public API, and a spec proves it. A change
that weakens one is a breaking change, even when every spec stays green.

- **`scalarSchemas` is a contract with code generators.** Its name, its keys
  (the GraphQL names, as `scalarResolvers`'), and each entry being the very
  schema the scalar checks, typed exactly, are read by
  `@softistx/graphql-codegen-zod`'s generated code (`typeof scalarSchemas.X`).
  It is derived from each scalar's `.schema`, so a new scalar joins it with
  no step of its own; `scalar-schemas.spec.ts` pins all three, and that it is
  `@nxgt/zod`'s `scalarSchemas` entry for entry (`===`, same keys, same
  order), so a schema there with no scalar here, or the reverse, fails.

- **graphql 16 and 17 both work.** `zodScalar` passes the legacy
  `serialize`/`parseValue`/`parseLiteral` (all graphql 16 calls) and the
  `coerceOutputValue`/`coerceInputValue`/`coerceInputLiteral` graphql 17
  calls in their place. The config is built in a variable, not passed as a
  literal, so graphql 16's config type does not refuse the names it lacks.
  The main CI job proves 16 (the lockfile), the "Newest peers" job 17.
- **One schema checks both ways.** An input is decoded (`z.safeDecode`), a
  resolver's result is encoded (`z.safeEncode`). A result the encoding refuses
  is decoded first, as a client's value would be, then encoded: a resolver may
  return the wire form (an ISO string for `DateTime`, a safe number for
  `Long`), and what goes out is canonical either way. A value neither way takes
  is refused with the encoding's issue, never written to the wire as it is. A schema that changes a value
  must be a `z.codec`; a `.transform()` has no way back.
- **A refusal never names the value.** `<Name> cannot represent this input:
  <issue>` and `<Name> cannot serialize this value: <issue>`, with Zod's first
  issue only; no issue of a built-in schema contains the value (Zod's `received
  NaN` or `received Infinity` names a kind of number, not the input). A refused
  literal carries its node, so the client gets its location. What Zod throws
  rather than fails on (a `.transform()` on the way out, an async check, a
  codec's own error) is a `GraphQLError` too, the original as its
  `originalError`. A user schema's own issue can hold input (a custom message,
  `Unrecognized key`), and graphql 16 — not 17 — adds a bad variable's value to
  its own message: neither is ours to remove. Our own messages read `Invalid
  <format>[: hint]` (`Invalid URL: write the scheme lowercase`), the hint saying
  what to send, never what was sent.
- **An input is taken in its canonical form only.** A scalar refuses a
  variant spelling rather than rewriting it (`007`, `-0`, `-00:00`, a URL
  with a tab), so the value a resolver receives is the one the client sent.
  Zod's own rewrites are refused before they happen (`URL` refuses the
  white space `z.url()` would trim or drop). Hex digits, and the letters of
  these formats, are taken in any case, mixed included, and kept as sent:
  `UUID`, `UUIDv4`, `UUIDv7`, `GUID`, `ULID`, `ObjectID`, `SHA256`,
  `SHA512`, `Hexadecimal`, `HexColorCode` (its short forms too), `IPv6`,
  `CIDRv6` and `MAC` (Zod's `z.mac()` takes one case per address; ours any,
  `:` its only separator as Zod's). `IPv6`'s compressed and full forms are
  both taken, unchanged. Where the format's own reference reads one case
  only (rs/xid's `XID`), the scalar takes that case only.
- **`DateTime` is an instant, `Date` is not.** `DateTime` requires an offset,
  not `-00:00` (`@nxgt/zod`'s `src/rules/offset.ts`, shared with `Time` and
  `UtcOffset`), resolves to a `Date` and serializes a `Date` (or a valid RFC 3339 string),
  in UTC. The
  fraction is cut to three digits before `new Date` reads it, so no engine's own
  parser is involved, and an instant outside 0000-01-01 to 9999-12-31 UTC (what
  `toISOString()` writes as RFC 3339) is refused both ways. `Date` stays a
  `YYYY-MM-DD` string on both sides: a `Date` would shift it by a day in half
  the time zones.
- **`URL` is `http:` or `https:` only.** Zod's `z.url()` alone accepts
  `javascript:` (measured on zod 4.6.5), and a client is likely to put the value
  in an `href`. The pattern must stay exactly `/^https?$/`: Zod reads that
  source to also refuse `https:example.com`; the refines below refuse it too, so
  a spec reads the check's `protocol` source and pins it. On top of Zod: the
  scheme lowercase, then `//` and a host as written that is a `Hostname`
  (`@nxgt/zod`'s `src/rules/hostname.ts`), a canonical IPv4 or a bracketed IPv6
  — never what only a URL parser reads as one (`https://123`, `https://0x7f.1`,
  `a_b.com`) — and an optional port with no leading zero; no user info
  (credentials in an `href` leak); no white space, control or invisible format
  character (`\p{Cf}`) anywhere. What a parser rewrites to an equivalent is kept
  as sent: an uppercase host, a default port (`:443`), dot segments,
  percent-escapes in the path. That check runs before `z.url()`, as a check of
  the same `z.string()` rather than a pipe, so it sees the value Zod would trim.
- **`PositiveInt`, `NegativeInt`, `NonNegativeInt` and `NonPositiveInt`
  are 32 bits**, as GraphQL's `Int` is. `SafeInt` (±(2⁵³ − 1)), `Long`
  (64 bits) and `BigInt` (unbounded) are not, and say so in their name.
- **`Long` and `BigInt` are a string on the wire, always.** A `bigint` in the
  resolvers; as input a canonical decimal string or a safe-integer number. A
  number past 2⁵³ is refused, never rounded, from a client or a resolver
  (`@nxgt/zod`'s `src/rules/big-integer.ts`).
- **An integer scalar reads literals as GraphQL's `Int` does**: a float
  literal (`1.0`, `1e3`) is refused, through `zodScalar`'s
  `literals: 'integer'`, and so is `-0`: by the bound for `PositiveInt` and
  `NegativeInt`, by `@nxgt/zod`'s `src/rules/big-integer.ts` for `Long` and
  `BigInt`, by its `src/rules/integer.ts` for the rest. `integerCases()` in
  `test/scalar-cases.ts` proves both for each one.
- **`TimeZone` is what the runtime's `Intl` knows, aliases included.** Node and
  Bun disagree on which name of a zone is canonical (Node turns `Asia/Kolkata`
  into `Asia/Calcutta`), so an alias is not refused, and the value is kept as
  sent. The case must be the zone's own; for an alias Node rewrites, that is a
  heuristic over each word's shape (`@nxgt/zod`'s `time-zone.ts`): it refuses no
  tzdata name, measured on Bun and Node, and on Node lets through a miscasing
  whose words still look like IANA words (`ASIA/Kolkata`, `ZULU`, `Prc`). Bun
  lets none through. An offset is `UtcOffset`'s, never a `TimeZone`.
- **`JSON` and `JSONObject` read every literal** (`literals: 'any'`), and refuse
  both ways what JSON cannot write back as it is: a cycle, `undefined`, a hole,
  a `Date`, `NaN`, `-0` (JSON writes it `0`), nesting past 1000 levels
  (`@nxgt/zod`'s `src/rules/json.ts`). A variable inside a literal is read as
  graphql 17's `replaceVariables` reads it, on 16 too (`untypedValue` in
  `zod-scalar.ts`, not graphql 16's `valueFromASTUntyped`): left out, it drops
  an object field and makes a list item `null`; validation sees every variable
  left out, on both. Two graphql 16 limits a scalar cannot fix: a variable of a
  custom scalar inside the literal arrives as its resolver value (a `Date`, so
  `JSON` refuses it; 17 passes its wire value), and an object or list *default*
  for a `JSON` argument makes introspection and `printSchema` throw (`Cannot
  convert value to AST`).
- **`Void` is `null` only.** GraphQL writes `null` without calling the
  scalar, so a resolver that returns nothing answers `null`; one that
  returns a value is refused, not silently dropped.
- **`Locale`'s canonical form is checked here, not taken from `Intl`.** V8
  rewrites every CLDR alias (`tl` → `fil`, `en-UK` → `en-GB`, and inside `-t-`:
  `en-t-iw` → `en-t-he`), JavaScriptCore only some, so comparing a tag, or its
  extensions, with `Intl.getCanonicalLocales` answered differently on Node and
  Bun. `Intl` only says whether the tag is well-formed, which both engines agree
  on; `@nxgt/zod`'s `locale.ts` checks the rest: the case before the first
  extension, then extensions all lowercase, singletons ascending (`-x-` ends the
  tag: what follows is private use), `-u-` attributes sorted before keywords
  sorted by key, each key once and never `-true`, `-t-` fields sorted by key. An
  alias is kept as sent, a value's alias too (`en-u-ca-islamicc`,
  `en-u-kb-yes`). Measured identical on Node and Bun over 118 tags.

## @softistx/graphql-validation

The sections above are `@softistx/graphql-scalars`'; this one is the validation
package's, laid out the same way for growth: a new rule or format is a file.

### Layout

```
packages/graphql-validation/src/
  constraint-directive.ts  constraintTypeDefs (written from the rules), assertOwnConstraint
  with-validation.ts       wraps each constrained field's resolve (or subscribe) in place
  validated.ts             a resolver checked by a hand-written schema
  bad-user-input.ts        the one error, and parseArgs
  invalid-input.ts         invalidInputError, fieldsError, inputPath: the other error shape,
                           one 400 with a list of fields, built by hand; never raised by
                           withValidation or validated
  field-issue-of.ts        fieldIssueOf, FIELD_CODES: a Zod issue as one of those fields,
                           the codes codegen-msw's default refusal applies
                           (it adds a string length's {max}/{min} params itself)
  invalid-input-of.ts      invalidInputOf: a @constraint BAD_USER_INPUT refusal as
                           invalidInputError, same codes as fieldIssueOf plus params
  limits/                  maxDepth, maxListCost and maxFields, one validation rule per file, a spec
                           beside each; helpers, no rule: describe.ts (what the rules share),
                           introspection.ts (sizes of __schema/__type), list-size.ts (how a
                           list field is sized), size-reading.ts (a size from a literal, a default
                           or a `@constraint` bound), max-list-cost-options.ts (maxListCost's
                           options), fragments.ts (the fragment walk the three
                           rules share: cache, cycle guard), cost-context.ts (maxListCost's
                           state and helpers), pending-size.ts (a connection's size handed to its
                           lists). variable-size.spec.ts covers maxListCost's variable sizing and
                           variable-size-abstract.spec.ts its abstract parents, kept
                           apart because max-list-cost.spec.ts is 700+ lines. Never a constraint
                           rule: registry.spec.ts only scans
                           rules/ and formats/
  typedefs-command.ts      the bin's `typedefs` command; cli.ts is the bin itself
  codegen.ts               the `./codegen` subpath, for @softistx/graphql-codegen-zod
  registry.spec.ts         the guards below
  rules/                   one @constraint argument per file: `<argument>Rule`
    rule.ts                Rule, defineRule, literal
    all.ts                 one `export *` line per rule
    index.ts               `rules` keyed by argument, applyRule, constraintOf
  formats/                 one format per file, `<name>Format`; format.ts, all.ts, index.ts alike;
                           registry.ts, FormatRegistry: the built-in formats plus the
                           application's, one Map, handed to every rule as RuleContext;
                           marked.ts, how an application's format runs (zod's public API)
  builder/                 GraphQL types to Zod: InputSchemas, argsSchemaOf, leaf, constraints;
                           check-constraints.ts, every startup check;
                           input-code.ts, the same walk written as source
packages/graphql-validation/graphql/constraint.graphqls   shipped, generated: `bun run typedefs:write`
```

- **A new rule or format is a file, its spec, and one line in its `all.ts`.**
  The directive's SDL, the registry, `constraintOf` and the list of known
  formats follow. `registry.spec.ts` fails a file that is unregistered, has no
  spec, exports anything else (a helper would reach the registry), or is not
  named after its argument (`minLength` in `min-length.ts`, `minLengthRule`);
  `rule.ts`, `format.ts`, `formats/registry.ts` and `formats/marked.ts` are
  its helpers, the only files it skips.
  Then regenerate `graphql/constraint.graphqls`: a spec fails until you do.
- **No module-global format lookup.** A rule's `toZod`/`toCode` take a third
  argument, `RuleContext` (`{ formats: FormatRegistry }`), threaded from
  `InputSchemas`, `leafSchema`, `checkConstraints` and `inputCode`;
  `registryOf(record)` builds and checks a registry once per record (a
  `WeakMap`), `registryOf()` is the built-in one.
- **Every rule and built-in format is written twice:** `toZod`, applied at startup, and
  `toCode`, the same schema as source for a code generator, `z` a free
  identifier. Each spec goes through `test/rule-cases.ts`, which evaluates the
  source and requires both to accept and refuse the same inputs, and every
  refusal to be owned (`owns`) by that rule and no other.
- Rules, formats and the builder are internal. `./codegen` exports only what
  the codegen plugin needs (`checkConstraints`, `constraintsOn`, `inputCode`,
  the types `Constraint` and `InputCodeOptions`). Of a `Constraint`'s `rule`,
  `argument`, `target` and `base` are public (the plugin merges a variable's
  constraints with them); the rest of the rule is not;
  widening it is a public-API decision. `withValidation` runs its startup
  checks through `checkConstraints`, so the generator refuses the same
  schemas.
- **`inputCode` mirrors `InputSchemas`:** both refuse a constraint that cannot
  apply through `assertLeafTargets`/`assertObjectTargets` (one message), and
  `input-code.spec.ts` requires the generated source to accept and refuse what
  the runtime does. A change to one walk changes the other.
- `graphql/constraint.graphqls` is in `files` but not in `exports`:
  `verify:artifacts` imports every `exports` key, and a `.graphqls` is no
  module. Consumers reference it by path.

### Invariants

- **graphql 16 and 17 both work**, proved as for scalars.
- **Every shipped SDL element is described.** The directive and each argument carry a description (a rule's `description`); `described.spec.ts` fails on one without. The SDL is the only documentation an agent reading the schema gets.
- **`@constraint` is never a silent promise.** It is declared on
  `ARGUMENT_DEFINITION | INPUT_FIELD_DEFINITION` only. `withValidation` throws,
  naming the place, on a constraint that cannot apply (wrong kind, custom
  scalar, enum, input object, list rule off a list, unknown format, bad
  pattern), in every input type whether an argument reaches it or not; on a
  `@constraint` declared otherwise than `constraintTypeDefs` (repeatable
  included); on a `@constraint` on a directive's argument; on a default value
  that breaks its own constraint, coerced as graphql coerces it; and on an
  object field that drops or changes the `@constraint` its interface writes on
  an argument.
- **The resolver receives the parsed arguments, and nothing else changes.** An
  absent argument or input field stays absent, a `@oneOf` input keeps its one
  key, a field with nothing to check is not wrapped, wrapping twice wraps
  nothing, and a subscription is checked once, in `subscribe` (graphql's default
  one when the field has none).
- **One error shape.** `Invalid arguments for <Type>.<field>. <path>: <first
  message>`, `extensions.code` `BAD_USER_INPUT`, `extensions.issues` each with
  its path relative to the arguments, Zod's `code`, and `constraint` (the
  refusing `@constraint` argument) when a directive refused. `validated` and
  `badUserInput` raise the same, without `constraint`.
- **An application's format is a Zod string schema, and changes nothing.**
  `withValidation(schema, { formats })` and the two `./codegen` exports take
  the same record. Its keys match `/^[a-z][a-z0-9-]*$/` and never name a
  built-in format (typed `never` by `OwnFormats`, refused at startup too); each
  value's definition is `type: 'string'` (`z.string()` or a string format,
  never a pipe, so no transform or codec), read from `_zod.def` so another zod
  copy passes, and nothing in it rewrites the value though it keeps
  `type: 'string'` (`rewrites`, from an audit of zod 4.6.5's string schemas):
  no `coerce` (`z.coerce.string()`), no `format: 'url'` on the schema or a
  check (`z.url()`, `z.httpUrl()`, `.url()` trim, drop tabs and newlines, or
  normalise), no `check: 'overwrite'` (`.trim()`, `.toLowerCase()`,
  `.toUpperCase()`, `.normalize()`, `.slugify()`, `.overwrite()`). A client
  chaining rules on such a schema would check the rewritten value in place of
  what was sent. What no definition shows (a `.check()` setting `ctx.value`)
  `marked` catches as it runs: a parse whose output differs from its input
  throws a plain `Error` naming the format, a programming error like a
  resolver's bug, never a `BAD_USER_INPUT`. A zod upgrade re-runs the audit. An unknown format lists the
  application's after the built-in ones. Its entry has no `toCode`: the generator writes it, through
  `InputCodeOptions.format(name)` (threaded to the rule as
  `RuleContext.formatCode`), the other rules chained on that source; without
  the option `inputCode` throws. Wrapping a schema again with other formats, or
  none after some, throws (the record is kept on the schema under a
  `Symbol.for` key); with the same names and the very same schemas it is the
  usual no-op. A string definition without `safeParseAsync`, `check`,
  `refine` and `catch` (an object shaped like a schema, a `zod/mini` one) is refused
  at startup too, since every request calls them.
- **An application format runs through zod's public API only** (owner: a zod
  4 release must not break it, and a user's format must never crash the
  server). `formats/marked.ts` calls the schema's `safeParseAsync`, derives
  probes with `check` (pushing to `ctx.issues`), `refine` (with `when`) and
  `catch`, and reads the issues they return: never `_zod.run`,
  `z.core.util.finalizeIssue`, `z.core.config`, a raw issue's `continue`,
  nor a synchronous `safeParse` (which starts an async check and drops its
  promise). Startup reads `_zod.def` (zod's introspection) only to refuse a
  schema; what `rewrites` misses is caught at run time. `marked.spec.ts`
  runs the matrix (sync, async, abort, raw push, rewriting, default value,
  a throwing check) on schemas reached through their public API only,
  `_zod.run` gone or throwing, and on schemas whose `_zod.run` returns
  issues without `continue` (`test/public-only.ts`); `another-zod.spec.ts`
  does it on another copy. Never reach into zod internals again.
- **An application format's issue is `format`'s, whatever its code, and the
  rules after it run inside it.** `leafSchema` hands the rules written after
  an application's format to `Format.narrowed`: the leaf is one
  `z.string().check` that runs the format, then replays its issues, marked
  `params.nxgtConstraint: 'format'` (`RULE_PARAM`), through a `z.string()`
  narrowed by those rules, so zod itself decides which rules run after them,
  exactly as on the client where they are chained on the schema.
  `constraintOf` reads the mark before any `owns`: a `.regex()` or
  `.refine()` inside the format is not `pattern`'s or `notContains`'. The
  abort is read from two refinements chained after the format's checks: a
  plain one, skipped after any issue that does not continue (`abort: true`,
  a raw push), and one with a `when`, skipped only after `continue: false`;
  each marks a refused run's issues (`nxgtSentinel`), and the issues are
  replayed with that `continue` (true, absent, false). Once the format has
  gone async, the client has run the rules before its issues arrive: the
  replay runs them too, the format's issues first. `toZod()` (no rules) is
  for a caller that chains rules itself, which then run eagerly.
- **An async check runs once per value, from the first, and never leaves a
  promise unhandled.** `marked` runs the format with `safeParseAsync` only;
  a `.catch()` then a `.refine()` chained last tell, when the call returns,
  whether the run finished synchronously (zod runs a schema's checks within
  the call until one returns a promise): then the result is used at once,
  so a default value's synchronous check still works. Otherwise the promise
  goes to the enclosing parse, with a handler; a synchronous parse throws
  zod's async error, and `checkDefaults` throws naming the field and the
  format (`FormatRegistry.takeAsync`). A check that throws ends the run's
  promise too: in a request the operation fails with its error, at startup
  it reads as async (documented). Should a zod release run no check within
  `safeParseAsync`'s call, every format would read as async at startup (a
  loud refusal of its default values, never a crash): the newest-peers run
  catches it. Cost measured on Bun 1.4.2 against 0.3.0: about 0.1 µs per
  accepted value, 1.5 µs per refused one.
- **`uri` is http, https or ftp, scheme required; `date-time` is canonical RFC
  3339 with `Z` or an offset.** Both stricter than graphql-constraint-directive,
  on purpose, each pinned by a spec.
- **`uri` is the one documented exception to "the resolver receives what was
  sent"** (owner): `z.url()` trims surrounding white space, so for
  `" https://a.com "` the resolver receives `"https://a.com"` and a `maxLength`
  after it counts the trimmed value. The generated client runs the same
  schema, so server and client agree. An application's format may not do this
  (`rewrites` refuses it).
- **`invalidInputOf` keeps its promise per `@constraint` argument**: code and
  param key are public once released: `minLength` `too-short` `{ min }`,
  `maxLength` `too-long` `{ max }`, `min` / `max` `out-of-range` `{ min }` /
  `{ max }`, `exclusiveMin` / `exclusiveMax` `out-of-range` `{ exclusiveMin }` /
  `{ exclusiveMax }` (never `min` / `max`: a refused 0 is not "at least 0"),
  `multipleOf` `out-of-range` `{ multipleOf }`, `minItems` / `maxItems`
  `too-few` / `too-many` `{ min }` / `{ max }`, `format` `invalid-format`
  `{ format }`, `pattern` `invalid-format` with no params (the regex never
  reaches a client), an issue with no `constraint` `invalid`. An error that is
  no `BAD_USER_INPUT` refusal comes back as the same object. Proved by
  `invalid-input-of.spec.ts` (one case per argument, the pattern and no-constraint
  cases, the pass-through test, the end-to-end `withValidation` test).
  Changing a code or a key is breaking.
- **`fieldIssueOf` answers the codes agreed with the API, never Zod's own**:
  a path through `inputPath(issue.path)` and, under `validation.errors.`,
  `too-short` / `too-long` (a string's length), `out-of-range` (a number's or
  bigint's bound, a multiple), `too-few` / `too-many` (a list's or set's
  size), `invalid-format` (a named format or a pattern only), `invalid`
  (anything else, a `startsWith`, `endsWith` or `includes` included). No
  params. `FIELD_CODES` holds them. Changing a code, or the issue a code is
  given for, is a breaking change here and in `@softistx/graphql-codegen-msw`,
  whose default refusal applies it; adding params later is an addition.
  `inputPath` takes any `PropertyKey[]` (a Zod path as it is), a symbol
  written as `String(key)`.
- **The bin exits 0 done, 1 the file could not be written, 2 a usage error**,
  nxgt-mongo-backup's convention, and runs under Node and Bun. Its flags read
  as `nxgt-graphql-scalars typedefs`' do (owner): `--out` alone writes
  `generated/graphql/constraint.graphqls`, `--help`/`-h` anywhere wins, and
  `typedefs:write` is the package script that regenerates the shipped file.

## @softistx/graphql-codegen-zod

The Zod codegen plugin: it writes, as source, the schemas `withValidation`
builds at runtime, so it shares their rules instead of copying them.

### Layout

```
packages/graphql-codegen-zod/src/
  index.ts                 plugin(schema, documents, config, info): checkConstraints, then the blocks
  config.ts                CodegenZodConfig
  variables-name.ts        the `./naming` subpath, the only public file besides index.ts: `variablesSchemaName`, built on `Naming.variablesSchema`, which the plugin writes its variables schemas with too; `Naming` itself stays internal
  naming.ts                the typescript plugins' names, behind schemaPrefix for schemas
  scalars.ts               ScalarSources: `zodScalars` entries (never `scalars`, the typescript plugins' option a root config shares), then the scalarSchemas record
  formats.ts               FormatSources: `zodFormats` entries, then the formatSchemas record, loaded (never trusted) and handed to checkConstraints and inputCode
  modules.ts               importModule (relative to the generated file, or a package) and `<module>#<export>` parsing, shared by both
  imports.ts               the generated file's imports, zod first, aliases on a clash
  writer.ts                one value's schema: inputCode, .prefault, the single-or-list union
  defaults.ts              defaultLiteral, parsedDefault (exact integers), coerced
  source.ts                declare, docComment, objectMembers (getters)
  schema-output.ts         enums, input types (@oneOf as a union), field arguments
  objects-output.ts        object types, then interfaces and unions as z.union (option `objects`)
  results-output.ts        each fragment's and named operation's result (option `operations`), deep selections declared apart
  results-selections.ts    a selection as z.object, a union of members on __typename, the optional and nullable rules
  collect-fields.ts        graphql's CollectFields: inline fragments and spreads, @skip/@include/@defer, merged keys
  output-types.ts          an object type in a cycle, its types written out
  cycles.ts                inputCycles, outputCycles: the types that reach themselves
  type-code.ts             declareCyclic: a cyclic input type's Filter / FilterInput types
  variables-output.ts      each named operation's variables, constraints from their usages
  plugin.spec.ts           the guards below
packages/graphql-codegen-zod/test/
  fixture.ts               the SDL and operations the specs generate from
  formats.ts, sku.ts       the application's formats: a formatSchemas record (one hyphenated key) and one zodFormats export (plus the rewriting ones generation refuses: .trim(), z.url(), z.coerce.string())
  generated.ts             generated, typechecked: `bun run generated:write`
  real-scalars.ts          every @softistx/graphql-scalars scalar, alone and in a list
  generated-scalars.ts     generated against the real scalarSchemas record, typechecked
  types.ts                 what the generated types say, checked by typecheck
```

### Invariants

- **The client refuses what the server refuses.** `plugin.spec.ts` serves
  the fixture behind `withValidation` and runs each case both ways, operation
  by operation. A change to how a value is written is proved there, not
  argued.
- **The plugin refuses what `withValidation` refuses**, with its message:
  it runs `checkConstraints` before writing anything, with the application's
  formats loaded from `formatSchemas`/`zodFormats`. It also fails, rather
  than write a weaker schema, on a custom scalar with no mapping (never
  `z.unknown()`), a variable passed to two different `format`s, and a schema
  that declares `@constraint` without SDL (introspected: no directive to read).
- **An application's format is loaded, never trusted** (owner): unlike a
  `scalarSchemas` record (whose unloadable module is trusted), a format
  module that cannot be imported fails generation, naming the option and
  what to do, since `checkConstraints` needs the real schemas to check
  defaults. The generated file imports the user's schema and chains the
  other rules on it (`formatSchemas.slug.max(12)`, `formatSchemas["country-code"]`
  for a key that is no identifier); built-in formats stay inline. The client's
  issues carry no `constraint`, as for a built-in format. `plugin.spec.ts`
  serves the fixture behind `withValidation(schema, { formats })` with the
  same record, and `formats.spec.ts` pins messages and the config errors.
- **Input types are `z.strictObject`**, as graphql refuses an unknown field;
  variables and args objects stay `z.object`. Defaults are coerced as graphql
  coerces them, through lists and nested input literals.
- **Every list takes a single value, as graphql does** (owner: uniform),
  through `inputCode`'s `list` option, which hands the list's named type: the
  union only shapes the value, parsing nothing — `z.array(z.custom<In>())`
  for a list, `z.custom<In>(…)` wrapped for a single value — then pipes it
  into the list's own schema, the server's (`z.array(item).max(n)`), so the
  client's issue is the server's (path, message) and items are parsed once.
  Nothing that can fail sits inside an option: zod 4.6.6 aborts an
  oversized array before its items (`capSize`), and a union with every
  option aborted reports `invalid_union`, not `too_big` (the "Newest peers"
  job caught it). `In`, the item's input type, is written from the GraphQL
  type (`singleInput`, `itemInput` in `writer.ts`), so `z.input` is what it
  was. An Int
  for an ID stays refused (owner: « on garde seulement id comme string »).
  The parity spec pins it, with a codec `DateTime` on both sides and a cycle
  through a `@oneOf`.
- **Output types are what a resolver returns** (owner): `z.object`, so an
  unknown field is dropped; `__typename` optional; custom scalars decoded;
  interfaces and unions a plain `z.union`, declared after every object type; an
  object type in a cycle has its types written out (`outputCycles`,
  `output-types.ts`), as an input type in a cycle does (TS2589 past a loop of
  ten); objects reaching each other through getters. `objects: false` writes
  none.
- **Operation results are what the response holds** (owner): `z.output`, so
  custom scalars are decoded (`joined` is a `Date`); `z.object`, so an unknown
  field is dropped; a fragment spread is inlined; a selection on an abstract
  type is a `z.discriminatedUnion` on `__typename` only when its possible
  types select different fields (owner), and then `__typename` must be
  selected under one key for every member (aliased, it is the discriminator
  under its alias; `__typename` preferred), else generation fails; when they
  all select the same fields it is one plain object, no `__typename` needed;
  past 5 nested levels a selection is declared apart (`zX$1$` and a
  `z.ZodType<output, input>` const, shared when identical) so TypeScript
  infers any depth (owner; TS2589 at 14); fragment names follow
  `omitOperationSuffix`/`dedupeOperationSuffix`;
  possible types selecting the same fields share one member,
  `__typename: z.enum([...])`, and one group is a plain object; a field under
  `@skip`/`@include`/`@defer` is `.optional()`, and so is a sub-field only a
  conditional node selects, unless that node is the field's only one (its
  presence implies the condition); a nullable field is `.nullable()`, a
  response holding null, not undefined; an introspection field is
  `z.unknown()`. Fragments come before operations. `operations: false` writes
  none and keeps the variables.
- **An input type in a cycle has its types written out** (`Filter`,
  `FilterInput`, `zFilter: z.ZodType<Filter, FilterInput>`), owner's call: a
  transform around a type inside its own getter defeats TypeScript's inference.
  Types outside a cycle stay derived (`z.output<typeof zX>`). `type-code.ts`
  mirrors `Writer.value`'s optionality. The generated file's typecheck proves
  the schema fits inside the written types, not the reverse: test/types.ts pins
  them field by field with `Equal`. One name declared twice, per kind, fails
  generation.
- **`test/generated.ts` is generated and typechecked.** Never edit it: `bun
  run --cwd packages/graphql-codegen-zod generated:write` regenerates it, and
  a spec fails, naming that command, when it is stale. Biome skips it.
- **The real scalar record is a parity target too.** `@softistx/graphql-scalars`
  is a devDependency only (`workspace:^`), never a dependency: the plugin
  reads it by name at generation. `test/generated-scalars.ts` covers each of
  its scalars, alone and in a list; `real-scalars.spec.ts` checks every key
  is mapped and that the client takes, refuses and decodes what a server with
  `scalarResolvers` does (codecs to `Date` and `bigint` included).
- **`@nxgt/zod` is the client's record, at parity.** A devDependency only,
  never a dependency. `nxgt-zod.spec.ts` checks its `scalarSchemas` has the
  keys of `@softistx/graphql-scalars`', in order; that each scalar takes, refuses
  and decodes every probe as the scalars package does (each scalar takes at
  least one probe, so none is only refused); and that `scalarSchemas:
  '@nxgt/zod'` generates the same file with only the import changed.
- **A default is `.prefault(v)` then `.nullable()`:** optional on the way in
  (`z.input`), present on the way out (`z.output`); `test/types.ts` pins it.
  `.default` would not run a nested input's own defaults, and `.nullish()`
  before `.prefault` would keep `undefined` in the output type.
- **Names follow the typescript plugins**
  (`@graphql-codegen/visitor-plugin-common`'s `convertFactory`): `Args` is
  `convert(parent + convert(field) + 'Args')`, variables `convert(name + suffix
  + 'Variables')`, a result `convert(name + suffix)`, a fragment `convert(name +
  fragment suffix)`, the suffix following
  `omitOperationSuffix`/`dedupeOperationSuffix`. Read that code before changing
  a name.

## @softistx/graphql-client

A typed GraphQL client over `@nxgt/httpyz`: the documents' types set the
variables and the data, and every failure is a typed error.

### Layout

```
packages/graphql-client/src/
  index.ts       the public barrel
  client.ts      createGraphQLClient (three overloads: with a cache, without, either): the
                 ClientContext built once, query, mutate, execute and subscribe over it,
                 the hook, the transport choice
  run.ts         run (a query through the cache, a mutation then its write, the hook on
                 failure), sendQuery (dedupe, then batch), operationFor (the kind check) and
                 executedKind (execute's choice, a subscription refused): plain functions
                 over the data-only ClientContext
  report.ts      logError (the default onError: console.error) and writeToCache (a
                 result written, a throw to the cache's onError, never the caller's)
  options.ts     the option and client types (url or http shape, QueryRetry, NoInfer variables,
                 GraphQLClient<TCache>)
  send.ts        one operation sent (APQ's register resend included), and post: one POST of a
                 body or a batch's array, its headers, signal, timeout, retry; errors mapped
  response.ts    dataOf (errors, status, data), replyError (a whole reply), statusTextOf (a
                 reply's reason phrase, read by shape), refusedError (a
                 non-2xx stream reply, its body read: JSON, or an event stream through
                 httpyz's createSseParser), transportError (timeout, network,
                 unparsable body) and isHttpyzError (httpyz's errors by name, any copy)
  persisted.ts   the body for each persisted mode, the documentId check, the APQ hash (SHA-256,
                 cached per Operation) and the PersistedQueryNotFound test
  subscribe.ts   EventSubscription: one subscription over SSE (graphql-sse distinct
                 connections mode), each `next`'s data yielded, closed on every exit
  batch.ts       the Batcher: queries with the same call options posted as one array
  dedupe.ts      the Deduplicator: identical queries in flight share one request
  share.ts       Party: callers on one request, each with its own signal (dedupe and batch)
  keys.ts        callKey (headers, timeout, retry) and dedupeKey (text, variables as
                 stableJson, callKey)
  document.ts    operationOf: a TypedDocumentNode or TypedDocumentString read once, cached,
                 with the preset's __meta__.hash and the parsed node; fragmentNodeOf: a
                 fragment document's node (no operation needed); the only place that
                 reads the preset's documents (the cache walks the DocumentNode they return)
  errors.ts      ApiError, ApiErrorExtensions (an interface: apps merge into it),
                 ApiStatusError, ApiUnavailableError, isApiError, CacheMissError
  watch-query.ts watchQuery: the observable query over queryCall (subscribe, getCurrentResult,
                 refetch), one shared request per WatchedQuery
  incremental/   `@defer` and `@stream` over multipart/mixed
    detect.ts      isIncremental: a document selecting @defer or @stream, cached per DocumentNode
    multipart.ts   readParts: a streaming multipart/mixed reader (boundary, chunk cuts, parts handed
                   over when the next delimiter starts), the body cancelled on every exit
    merge.ts       merge: pure, both formats (graphql-js 17 pending/incremental/completed, 2022
                   path), copy-on-write, errors and extensions accumulated
    call.ts        Call: the Promise-and-AsyncIterable `client.query` returns, over one Flight; the
                   promise follower starts at the first `then`, an iterator at its first `next`
    stream.ts      snapshots: one operation posted, the multipart reply captured, each merged state;
                   a plain JSON reply is one state; APQ's not-found resend
    flights.ts     IncrementalFlights: identical queries share one stream, each caller its own signal
    query.ts       incrementalStates (cache, dedupe; with @stream only the last state is written), finalOf
    result.ts      IncrementalResult (StreamingResult | CompleteResult on `dataState`, `data` typed as the
                   document in both), DeepPartial (an opt-in helper, not used by the types)
  fetch-policy.ts  FetchPolicy and queryThrough: a query through the cache as its policy says,
                 an aborted signal checked before the cache is read
  cache/
    types.ts            the public cache types: GraphQLCache, NormalizedCacheOptions,
                        PossibleTypes, CacheKeys, EntityRef, FieldModifier, FragmentOptions,
                        VariablesThen
    normalized-cache.ts class NormalizedCache implements GraphQLCache over one store and its
                        watchers; each public method is one batch, flushed to the watchers at
                        its end; a watch keeps a copy of its last result to compare with
    typename.ts         withTypename (a copy with __typename, cached per DocumentNode) and
                        cachedOperation (what a client with a cache sends; documentId check)
    selection.ts        cacheDocumentOf (operation, fragments, root key), fragmentDocumentOf
                        (the fragment named, else the first), variablesOf (defaults),
                        collectFields (@skip/@include, fragments, response keys)
    type-match.ts       typeMatcher: a type condition against a __typename, by possibleTypes
    identity.ts         identify: `<__typename>:<id | _id | keys[type]()>`, or none
    field-key.ts        fieldKey: the name and its sorted arguments; stableJson
    write.ts            writeResult: normalizes a result into the store
    read.ts             readResult and readEntity (an operation's root, a fragment's entity):
                        denormalize a result and record its dependencies
    store.ts            EntityStore: entities by key, merge, evict, modify (every next computed
                        and checked, then applied), clear, takeChanges; StagedWrites: a write
                        held aside, then committed whole
    changes.ts          Changes (what a batch changed) and Dependencies (what a read used)
    watchers.ts         Watchers: each watch refreshed once per batch that touched it, a throw
                        to onError and the next watch still run; a batch made by a callback
                        queued until the current one is over
    values.ts           Reference, StoreObject, isPlainObject (prototype Object.prototype or
                        null), assertJson, equal, deepMerge
  react/                the `./react` subpath (entry point `react/index.ts`, in `nxgt.entrypoints`)
    index.ts            its barrel
    context.ts          GraphQLProvider, useClient (throws `noProvider` outside one)
    stable.ts           useStable (useMemo on the key: no ref written in a render), variablesKey,
                        headersKey
    watched.ts          useWatched: a cache read and its watch through useSyncExternalStore,
                        the snapshot the object the watch last delivered
    query-run.ts        startQuery (the effect: clear `disposed`, run; the cleanup sets it
                        and aborts), refetchQuery, stateFor: plain functions over one
                        QueryRequest
    use-query.ts        useQuery: the QueryRequest memoized by value, the cache read, the state
    use-mutation.ts     useMutation: the last call recorded, nothing after unmount or reset
    use-subscription.ts useSubscription: one connection per effect, closed in its cleanup
    use-fragment.ts     useFragment: readFragment and watchFragment through useWatched
packages/graphql-client/test/
  declarations/         client.ts, react.ts and extensions.ts (an app's ApiErrorExtensions
                        augmentation): the consumer fixtures verify:artifacts emits
  dom.ts                happy-dom for the React specs only: registered while one runs, the
                        runtime's fetch, Request, AbortSignal, streams and timers kept
  react.ts              the React specs' fetch doubles (a held answer, an event stream) and wrapper
```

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

### Invariants

- **Only an operation selecting `@defer` or `@stream` changes headers or path**
  (`isIncremental`). Its multipart reply is taken from a per-call httpyz group
  middleware (a body-less stand-in goes back to `post`); any other reply, an
  error status included, passes through as for every query. An incremental
  operation is never batched, a mutation is never read incrementally, and the
  `timeout` covers the whole stream. Without `group()` on the client passed as
  `http`, the plain `accept` goes out and the reply is read as JSON. A reply
  body that stalls past the timeout is `ApiUnavailableError('timeout')` whose
  `cause` is the runtime's own timeout error, not httpyz's `TimeoutError` (the
  incremental path reads the body itself). `client.query` on a document
  with neither directive takes the regular path and yields one state.
  **One request whatever the consumer** (`client.spec.ts`, "one call"): awaiting,
  iterating or both sends one request; it aborts once every follower has left; a
  `break` aborts it unless the call is awaited; a `signal` rejects both consumers
  with `AbortError`. A failing call nobody consumes raises no `unhandledRejection`
  (`plainCall` catches its own promise), and the promise follower is lazy, so a
  never-awaited call costs nothing but the request.
- **A mutation is never retried, deduplicated or batched, and never sent
  twice, except APQ's register resend**: in `apq` mode, after the server
  answered `PersistedQueryNotFound` (nothing ran), it is posted once more with
  its text. Exactly once.
- **Deduplication sits above batching**: identical queries share one batch
  entry. A batch holds only calls with the same `callKey` (headers, timeout,
  retry); a batch of one is posted as a plain body. Each entry keeps its own
  signal through `Party`: aborted before the batch leaves, it is dropped; a sent
  batch is aborted only when every entry has left.
- **A batch reply that is not an array of the batch's length** rejects every
  entry with `replyError`: its `ApiError` (any status) when the body carries
  errors, `ApiStatusError` on a non-2xx, else
  `ApiUnavailableError('invalid-response')`. Each array entry goes
  through `dataOf` with the reply's HTTP status.
- **A subscription is never retried, reconnected, deduplicated or batched**:
  `retry: false` and `reconnect: false` on httpyz's `events()`, whatever the
  client's `retry`. Its one second connection is APQ's register resend, after
  `PersistedQueryNotFound` in a refused connection's body (JSON or an event
  stream) or as the first event (nothing ran). Exactly once.
- **An error status's event stream is read for its GraphQL errors** (since
  0.4.0): `refusedError` parses a body labelled `text/event-stream` with
  `createSseParser` from `@nxgt/httpyz/integration` (`push` the text, then
  `end()`, which flushes a last event with no blank line after it). Never
  hand-parse SSE here. The first `next` event whose data is a result with
  non-empty `errors` goes through `dataOf`, so it is the same `ApiError` a
  refused JSON body gives (`status` by the usual rule, `httpStatus` the raw
  status), and `isPersistedQueryNotFound` sees it: graphql-yoga's default APQ
  answer, a 404 event stream, is resent with the text, no
  `forceStatusCodeOk` needed. A stream with no such event (no `next`, a
  result without errors, data that is not JSON) stays
  `ApiStatusError(status)` with the raw text as `body`; only a body labelled
  `text/event-stream` is parsed. The parser comes from this package's own
  httpyz dependency: it reads text and never touches the caller's `http`
  copy. `subscribe.spec.ts`'s `yoga` bodies are graphql-yoga 5's exact output,
  captured from a probe server.
- **A failure is mapped before the stream closes**: `#results` catches and
  throws `failureOf(error)` before its `finally` closes the stream, since
  closing aborts the request and a refused connection's body is read after.
  The fetch doubles in `subscribe.spec.ts` error their body on abort as real
  fetch does, and `subscribe.server.spec.ts` runs the same paths over
  `Bun.serve`.
- **A subscription always asks for `accept: text/event-stream`**, over a
  client-level `accept`; only its own `headers` can change it.
- **A subscription's connection is closed on every exit path**: `complete`,
  the stream's end, `close()`, `break`/`return`, an error (a `next` carrying
  errors throws its `ApiError` and ends it, as a query does), and an abort,
  which rejects with the signal's reason. `subscribe()` checks the kind and the
  persisted hash at once; it connects only on the first iteration.
- **`documentId` mode refuses a document with no hash before anything is
  sent** (`checkPersistable` in `run`), so one bad document never fails a batch.
- **`retry.delay`, a function, is not part of a key**: calls differing only in
  it share a request (a comment on `callKey` says so).
- **`onUnauthenticated` runs after httpyz's `auth.refresh` for an HTTP 401,
  and directly for a GraphQL error carrying `extensions.http.status` 401 on any
  HTTP status** (httpyz replays only on an HTTP 401). It runs once per caller,
  deduplicated callers included, and is awaited; what it throws is what the
  caller gets.
- **An `ApiError`'s `status` is a failure status unless `extensions.http.status` names another**:
  `extensions.http.status`, else the HTTP status when it is ≥ 400, else 400.
  `httpStatus` is the HTTP status as it came. A refusal on HTTP 200 reads 400
  (`errors.spec.ts`, `client.spec.ts`: 200 gives 400 and `httpStatus` 200, 502
  gives 502, an extension's status wins on any HTTP status). Breaking in 0.2.0;
  a change to it is breaking again. `isUnauthenticated` reads `status`, so a
  401 hook never runs for a 200 or a 400.
- **`ApiStatusError(status, body, options?)` keeps its two- and three-argument
  forms**: `statusText` is an option beside `cause` (`ApiStatusErrorOptions`),
  default `''`, never a fourth positional argument. It comes from the
  `Response` (`statusTextOf` reads httpyz's `reply.response` by shape: an
  application's own httpyz copy may lack it); httpyz's `ValidationError`
  carries no `Response`, so a non-2xx that did not parse has `''`.
- **`ApiErrorExtensions` is an interface with an index signature**, never a
  type alias: an application merges its keys into it
  (`declare module '@softistx/graphql-client'`), through the re-export of the
  published `.d.ts`, under `bundler` and `nodenext`
  (`test/declarations/extensions.ts`). A key the package declares must keep a
  type an augmentation can repeat.
- **`execute` is `query` or `mutate`, nothing of its own**: `executedKind`
  reads the operation, refuses a subscription with `TypeError: execute() was
  given a subscription: use subscribe()`, and `run` does the rest, so the
  retries, deduplication, batching, cache, hook and errors are theirs. It is
  `async`, so every refusal is a rejection, as `query`'s. Its options are
  `CallOptions`: a `TypedDocumentNode` does not carry its operation type, so
  `retry` and `fetchPolicy` are not accepted (a cast still reaches `run`,
  which a query honours).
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
- **Source imports carry no extension.**
- **A deadline firing while the body is read is httpyz's `TimeoutError`**
  (from 0.4, message `reply body not read within <n> ms`), so
  `ApiUnavailableError('timeout')` with it as `cause`; `transport.spec.ts`
  checks it over a stalling body. `isBodyTimeout` in `response.ts` still maps
  the signal's `DOMException` named `TimeoutError`: that is what an
  application's own httpyz copy before 0.4, passed as `http`, rejects with,
  and the client guide promises another copy's timeout is an
  `ApiUnavailableError`. A caller's own deadline never reaches it: `post` and
  `#results` rethrow an aborted `signal`'s reason first.
- **A reply body cut off mid-read is httpyz's `NetworkError`** (from 0.4.1:
  its message ends `reply body cut off`, httpyz's body stage, which is not a
  field; the runtime's `TypeError` is its `cause`), so
  `ApiUnavailableError('unreachable')`; it is not retried. `transport.spec.ts`
  checks it over a stream that errors mid-read.
  Only a body that arrived whole but is not JSON is `invalid-response`. A
  refused subscription is the exception: `refusedError` keeps an
  `ApiStatusError` (its status is known), `body` undefined and the read error
  as `cause`.
- **httpyz's errors are matched by `name`, never `instanceof`**
  (`isHttpyzError` in `response.ts`: `TimeoutError`, `NetworkError`,
  `ValidationError`, `UndeclaredStatusError`), each field they need checked
  before it is read, as `isApiError` is cross-copy: an application may pass
  its own httpyz copy as `http`, whose classes are not this package's. A
  `DOMException` never matches; an older copy's body-read timeout is
  `isBodyTimeout`'s own check.
  `transport.spec.ts` throws look-alike plain errors from an httpyz middleware (`use`).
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

## @softistx/graphql-codegen-msw

The msw codegen plugin: it writes, per operation, a handler that checks the
variables as the client's codegen-zod schema does, then hands msw's resolver
info to the application's resolver.

### Layout

```
packages/graphql-codegen-msw/src/
  index.ts                 plugin(schema, documents, config): checked options, then the file
  config.ts                CodegenMswConfig
  options.ts               checkedOptions: the required options and invalidInput/translate, read once
  naming.ts                codegen-zod's naming.ts, kept as a copy (not imported from `@softistx/graphql-codegen-zod/naming`: that package is only a devDependency here), plus handler(): `mock<Name><Suffix>`
  operations.ts            the named queries and mutations (no subscription, no anonymous)
  input-types.ts           from the schema: each operation's `variableTypes`, the file's `inputTypes`
  imports.ts               the generated file's imports, `import type` for a types-only module, aliases on a clash
  runtime/                 the `./runtime` subpath, what the generated file calls
    mock-operation.ts      mockOperation: graphql.link(endpoint)[type](name), variables checked, GraphQLError caught; MockOptions, MockOperationOptions
    mock-subscription.ts   mockSubscription: the http.post handler for Accept: text/event-stream, variables checked, then the executor
    mock-incremental.ts    incrementalAnswer, incrementalExecutorOf: @defer/@stream as multipart/mixed from the resolver's data
    refusals.ts            InvalidInput, invalidInputRefusal (the 400 with fields), badUserInputRefusal
    response.ts            errorResponse, formatted (http and unexpected stripped), isGraphQLError, statusOf
    coercion/              graphql-yoga's answer to a variable graphql cannot coerce
      index.ts             coercionErrors, COERCION_STATUS: each variable walked, each error located
      validate.ts          @graphql-tools/executor 2.0.3's validateInputValue, walked over the generated input types
      document.ts          InputTypes (internal), the type strings read, the variables' definitions in the query sent
      issues.ts            the Zod issues with their whole paths, a union's branches included; issueAt
      messages.ts          graphql 17's wording: built-in scalars, enums, input objects, the variable's prefix
      suggestions.ts       graphql's suggestionList, didYouMean, naturalCompare, ported line for line
      inspect.ts           graphql-js's inspect: what graphql's own messages print (scalars, enums)
      cross-inspect.ts     cross-inspect: what the executor's messages print (input objects, the prefix)
packages/graphql-codegen-msw/test/
  fixture.ts               the SDL and operations the specs generate from
  write-generated.ts       writes zod.ts (codegen-zod), graphql.ts (typescript-operations) and msw*.ts
                           (one per invalidInput choice): `bun run generated:write`
  zod.ts                   generated: codegen-zod's schemas, the variables checked
  graphql.ts               generated: typescript-operations' result and variables types
  msw.ts                   generated: the handlers with the default invalidInput
  msw-translate.ts         generated: the default with `translate: './i18n#translate'`
  msw-bad-user-input.ts    generated: `invalidInput: 'bad-user-input'`
  msw-own.ts               generated: `invalidInput: './invalid-input#invalidInput'`
  scalars.ts               the DateTime schema zod.ts imports (zodScalars)
  i18n.ts                  the translator msw-translate.ts names
  invalid-input.ts         an application's own InvalidInput, which msw-own.ts names
  iterator-message.ts      the iterator refusal's message, shared by msw.spec.ts and options.spec.ts
  network.ts               msw's network on the web fetch interceptor, for the specs under Bun
  node-scenario.ts         setupServer under Node, bundled and run by src/setup-server.spec.ts
  types.ts                 what the handlers' types say, checked by typecheck
  declarations/            the consumer fixture verify:artifacts emits (codegen-msw.ts)
```

### Invariants

- **The resolver runs only on variables the operation's schema takes.** The
  handler parses `info.variables` with `z<Operation>Variables`
  (`safeParseAsync`); on a refusal it answers `{ errors: [error] }` at
  `invalidInput`'s status and never calls the resolver. `msw.spec.ts` counts
  the calls.
- **The resolver receives the variables as sent**, msw's own info, never the
  parsed output: its type is the wire type `typesImport` gives.
- **A generator resolver is refused**, by `GraphQLMockResolver`'s type and at
  run time (`assertNotIterator`): msw keeps the iterator and stops calling
  the handler, so later requests would go unchecked.
- **A coercion problem is answered first, as graphql-yoga answers it,
  whatever `invalidInput` is.** graphql-yoga refuses a missing or `null`
  value for a non-null type, a wrong type, an unknown enum value, an unknown
  input field, an Int beyond 32 bits and a value a custom scalar refuses
  while it coerces the variables, before the API's validation runs (measured
  on graphql-yoga 5.24.2 with `@graphql-tools/executor` 2.0.3 and graphql
  17.0.2: `execute` sets `extensions.http.status` 400 on those errors, the
  response strips it, the Accept header changes nothing). So when the
  variables fail their Zod schema and `coercionErrors` finds a problem,
  `mockOperation` answers status 400 and one `{ message, locations }` error
  per problem, no extensions, in graphql 17's wording and order (types named,
  "Did you mean …?" included), and never calls `invalidInput`, which
  therefore only sees the issues graphql lets through. Making this answer
  depend on `invalidInput`, or adding `extensions` to it, is a breaking
  change.
- **How coercion is decided: from the declared GraphQL type, never from a
  Zod issue's code.** The plugin reads the schema and writes, per operation,
  `variableTypes` (`{ first: "Int = 10" }`) and, once per file, `inputTypes`:
  every type the variables reach, each a built-in scalar, a custom scalar, an
  enum with its values, or an input object with each field's type (a default
  after ` = `, `oneOf` when `@oneOf`), sorted by name. `coercion/validate.ts`
  walks the variables sent as graphql 17's `validateInputValue` does (as
  `@graphql-tools/executor`'s `getVariableValues` calls it): a built-in
  scalar, an enum, an input object, a list and a non-null type are judged
  from the declared type and the value (an `Int` past 32 bits refused, an
  `@constraint(max: 50)` exceeded not), and a custom scalar refuses exactly
  where the Zod schema has an issue at its position (`issueAt`, the Zod path
  taking a `0` where a single value stands for a list), worded as `zodScalar`
  words it: `<Name> cannot represent this input: <first issue>`. A Zod issue
  graphql would not raise (an `ID` given an integer) goes to `invalidInput`.
  `inputTypes` and `variableTypes` are an internal shape, typed `InputTypes`
  and documented so: the generated file and the runtime change together, and
  a `kind` the runtime does not know throws `the generated file was written by another
  version than the runtime; regenerate it`. Both are optional on `MockedOperation`
  (default `{}`): a hand-written handler without them walks no variable, and
  every refusal goes to `invalidInput`. graphql's own messages (the built-in
  scalars', an enum's, and the value an enum suggestion is read from) print
  values with graphql-js's `inspect` (two levels, ten items); the executor's
  (input objects, the variable's prefix) with `cross-inspect` (three levels,
  every item). The probe (a graphql-yoga server on the versions above, 75
  requests) answered 74 identically. The known differences, the same list as
  the changeset and the handlers guide's Known differences: an `ID` given an
  integer (the probe's one difference), a custom scalar not built with
  `zodScalar`, an application format's code, a list of a custom scalar longer
  than `maxItems` (from zod 4.6.6 answered `too-many` even when an item is one
  the scalar refuses, where graphql-yoga answers the scalar's coercion
  error), and an API on graphql 16.
- **The default refusal is `invalidInputError`'s shape, status 400**, one
  field per Zod issue in Zod's order, each through `@softistx/graphql-validation`'s
  `fieldIssueOf`: the codes are that package's invariant, never written here
  again, so a server mapping its own Zod parses with it answers the same
  codes. The default adds a string length's limit as `params` (`{ max }` for
  `too-long`, `{ min }` for `too-short`, as `invalidInputOf` does for
  `@constraint`) in `fieldOf` (`refusals.ts`), an addition: `fieldIssueOf`
  itself stays without params. A field's path starts at the variable's name (the handler parses
  the variables), so it matches the server's only for a variable named
  `input` after the argument. `'bad-user-input'` is
  `badUserInput(operationName, zodError)`, status 200; a change to it is a
  breaking change.
- **`./runtime` re-exports what an `invalidInput` of one's own builds with**:
  `invalidInputError`, `fieldsError`, `fieldIssueOf`, `inputPath` and the
  types `Translate`, `FieldIssue`, `FieldError`, from
  `@softistx/graphql-validation` as they are (`runtime.spec.ts` checks identity).
  The README and the guides import them from
  `@softistx/graphql-codegen-msw/runtime`, never from a transitive dependency;
  dropping one is a breaking change.
- **A handler answers JSON unless every incremental condition holds.** The
  resolver's own answer is sent unchanged when `incremental.execute` is unset
  (`incrementalExecutorOf` is `undefined` under graphql 16), the request does
  not accept `multipart/mixed`, the query selects no `@defer` or `@stream` (or
  does not parse), the answer has `errors` or no `data`, or the executor
  returns no `initialResult`; and variables are checked before any of it.
  `mock-incremental.spec.ts` proves each case. The multipart answer is
  `multipart/mixed; boundary="-"` with the resolver's other headers (no
  `content-length`), and a cancel or an aborted request stops the executor's
  iterator and any pending delay. Only `MockOperationOptions` carries
  `incremental`, never a subscription's `MockOptions` (`test/types.ts`).
- **A thrown `GraphQLError` is a GraphQL answer, anything else msw's 500.**
  Matched by name and `toJSON`, never `instanceof`.
- **The status and the body follow graphql-yoga's `error.js` and
  `stringify.js`.** A status is used only when a response can carry it: an
  integer from 200 to 599 other than 204, 205 and 304 (`statusOf`); one
  outside that, from an error's `extensions.http.status`, from
  `errorResponse`'s `init.status` or from an `invalidInput` answer, is
  ignored. `errorResponse` answers at `init.status`, else the highest valid
  `extensions.http.status` among the errors (yoga's
  `getResponseInitByRespectingErrors`), else 200. Every error in a body
  leaves out `extensions.http` and `extensions.unexpected`, and an
  `extensions` left empty goes too (`formatted`), as yoga's
  `omitInternalsFromError` does.
- **The plugin loads no module.** `schemasImport`, `typesImport`,
  `invalidInput` and `translate` are written as given; the generated file's
  typecheck reports a wrong path or export, and `invalidInput` is annotated
  `InvalidInput` so a misfit function fails there.
- **The root entry never imports msw.** graphql-codegen loads `.`; only
  `src/runtime/` imports `msw`, `zod` at run time, `graphql` (`parse`,
  `visit`, `Kind`, `GraphQLError`, and `import * as` for graphql 17's optional
  `experimentalExecuteIncrementally`, absent from 16) and
  `@softistx/graphql-validation`. The coercion wording is the runtime's own,
  never graphql's coercion functions: the application's `graphql` may be
  16, the reference is 17.
- **`naming.ts` names as codegen-zod's does.** The specs generate both files
  and the msw file imports codegen-zod's schemas, so a drift fails
  typecheck; a naming change in one is made in the other. The copy stays even though codegen-zod now exports `variablesSchemaName`: a runtime dependency for one helper is not worth it.
- **msw/node's `setupServer` intercepts nothing under Bun** (msw 3.0.3, Bun
  1.4.2: its fetch interceptor works through Node's sockets). `msw.spec.ts`
  runs on `test/network.ts` (msw's `defineNetwork` with the web fetch
  interceptor, `@mswjs/interceptors` pinned at msw's version as a
  devDependency); `setup-server.spec.ts` bundles `test/node-scenario.ts` into
  the package's `.cache/` (ignored by git, so Node resolves the package's
  dependencies) and runs `setupServer` under Node 22.12 or later. Locally it is
  skipped, saying so, without one on the PATH; when `CI` is set, a missing or
  too-old Node fails it. The CI image currently provides Node 22.x.
- **The generated files are typechecked and never edited**: `bun run --cwd
  packages/graphql-codegen-msw generated:write` regenerates them, and
  `plugin.spec.ts` fails, naming that command, when one is stale. Biome skips
  them.
- **Each config error has a troubleshooting entry headed by its message**:
  `options.spec.ts` reads `docs/troubleshooting.md` for every message the
  plugin and the runtime throw.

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

CI runs the same, in this order, with no service container. Its "Newest
peers" job runs `scripts/newest-peers.ts`, deletes `bun.lock`, installs and
runs build, typecheck, test and `verify:artifacts` again against the newest
end of every peer range: graphql 17, the latest zod 4 and TypeScript 7. A spec
that drives TypeScript's compiler API imports TypeScript 6 as `typescript-api`
(TypeScript 7 has no compiler API). It resolves without
a lockfile, so an upstream release can turn it red with no change here: read
it, do not make it a required check. `.github/workflows/newest-peers.yml` runs
the same job weekly (Mondays 06:00 UTC) and on demand (`workflow_dispatch`),
so an upstream release is seen without waiting for a pull request.

**Before a release, or when a new zod 4.x (or graphql 17, TypeScript 7)
appears, the newest-peers run must pass**, `another-zod.spec.ts` and
`marked.spec.ts` included: run the workflow from the Actions tab, or locally
`bun scripts/newest-peers.ts && rm bun.lock && bun install`, then build,
typecheck, test and `verify:artifacts`, and restore with `git checkout -- .
&& bun install`. A zod upgrade also re-runs the `rewrites` audit.

## Traps

- **A rule of a scalar is changed in softistx/nxgt-zod, not here.** The
  schemas are `@nxgt/zod`'s: a fix is a PR there, a publish, then bumping
  the `@nxgt/zod` range in `packages/graphql-scalars/package.json` (and
  `bun install`). A spec here that expects the new behaviour stays red until
  the bump; the scalar's options (name, description, `specifiedByURL`,
  `literals`) and `zodScalar` stay here.
- **graphql 17 types `parseLiteral` with two parameters.** A spec that calls
  `scalar.parseLiteral(node)` typechecks on 16 and fails `tsc` on 17; pass
  `undefined` for the variables. Only the "Newest peers" job sees it.
- **Source imports carry no extension** (`'./scalars'`, never
  `'./scalars.js'`). `build.ts` adds the `.js` to the emitted `.d.ts`, so a
  consumer under `bundler` and one under `nodenext` both resolve them; a
  failure only under `nodenext` (TS2305) is a bug, which `verify:artifacts`
  catches.
- **Every package is restricted on npm** (`publishConfig.access: "restricted"`, plugins#233). No package carries `"private": true`, not
  even before its first release; see the divergences below. What publishes
  is the merge of a "Version packages" pull request on `develop`, and a
  package with no changeset is not in it.
- **The skeleton is nxgt-data's.** The shared root files are byte-for-byte
  copies; fix a drift in nxgt-data first. The `diff` loop is in the
  `nxgt-monorepo:lay-out-a-library-monorepo` skill.
- **A build that exits 0 is not evidence the artifact loads.**
  `bun run verify:artifacts` packs every package, installs the tarballs as a
  consumer does, and runs the stages of `scripts/artifacts/`, stopping at the
  first that fails. nxgt-data's AGENTS.md describes each stage; an unbuilt
  package stops at the first with `<package>: no dist/`, and a stale one with
  `src/ is <n>s newer than dist/`. `test/declarations/<package>.ts`
  (`scalars.ts`, `validation.ts`) is what `emit.ts` emits under a consumer's
  strict settings: an exported value whose
  inferred type names something the entry does not export fails there with
  TS2883. Each fixture is checked twice, under `bundler` and under
  `nodenext`: `build.ts` gives every relative import of an emitted `.d.ts`
  its `.js` (or `/index.js`), since tsc keeps the sources' extensionless
  `./scalars`, and a consumer resolving as Node does then loses every name
  re-exported through it (TS2305), while `bundler` sees nothing wrong.
  `dts-imports.ts` skips an import written in a comment (a JSDoc example),
  and `build.ts` then checks each declaration with `declarationSpecifiers`,
  failing on a relative import still without an extension. Both came back
  from nxgt-data (softistx/nxgt-data#197), which holds the same three files.

- **A source folder named `build`, `dist`, `coverage` or `node_modules` is out
  of `bun run typecheck`.** `tsconfig.base.json` excludes `**/build` and the
  rest, and a package's `tsconfig.json` has no `include`: such a folder's files
  are checked only when something imports them, and a spec there by nothing
  (the declaration build excludes specs). Only the build then sees a type
  error. Do not name a source folder after them (`src/builder/`, not
  `src/build/`); the cure, dropping `**/build` from the base, starts in
  nxgt-data, whose file this is.
- **`tsc`, not `bun check`, typechecks and emits** (measured on Bun 1.4.3).
  `bun check` reports the same errors at the same positions (TS2578 and the
  strict options included) about 20 times faster, but it checks with the
  TypeScript bundled in Bun (6.0.3), not the one installed: the "Newest
  peers" job would go on checking 6 while it means to check TypeScript 7.
  It emits nothing either (`--emitDeclarationOnly` is accepted and writes no
  file), so `build.ts` and `verify:artifacts` need tsc anyway. And `bun
  check` at the root, or in `scripts/`, runs the root's `check` script
  (Biome), not the type checker. `bun tsc` is no built-in either: it only
  runs `node_modules/.bin/tsc`, the same tsc as `bun run typecheck`.

## Deliberate duplication: do not "clean this up"

| Kept twice | Why |
| --- | --- |
| `LICENSE`, at the root and in each `packages/*/` | npm ships only the `LICENSE` in the package's own directory. `verify:artifacts` fails a tarball without one. Change them all together |
| `bunfig.toml`, `.gitignore`, `LICENSE`, `tsconfig.base.json`, `tsconfig.json`, `scripts/tsconfig.json`, `build.ts`, `biome.json` | byte copies of nxgt-data's: each repository releases on its own. Fix a drift in nxgt-data first, then carry it here |
| `scripts/artifacts/` (every module and spec), `scripts/verify-artifacts.ts` | nxgt-data's, byte for byte except two lines (see below). A check added to one copy belongs in the others; nxgt-data's AGENTS.md lists where each copy stands |
| `scripts/workspace.ts`, `scripts/publish.ts` and their specs | copies of nxgt-data's (alxia's originally); `publish.ts` also tracks `@softistx/` dependencies for the order and sends `NPM_TOKEN` when it checks the registry |
| `scripts/close-released-issues.ts`, `close-released-issues-lib.ts`, `close-released-issues-git.ts`, `close-released-issues.spec.ts` | byte copies of nxgt-core's (`plugins/nxgt-issues/scripts/release/`, nxgt-core 816d626): re-copy on change, never edit. They read the `published-packages` output of the release job and close the issues a release fixed |
| `scripts/newest-peers.ts`, its spec, and the "Newest peers" job in `ci.yml` | byte copies of nxgt-data's script and spec; the job is nxgt-data's without its four server caches and `REDISMS_DISABLE_POSTINSTALL`, and its comment names TypeScript 7, which these peers accept. The script reads `examples/*` too, which matches nothing here |
| The "Newest peers" job, in `ci.yml` and in `.github/workflows/newest-peers.yml` | this repository's own: the second file runs the job weekly and on `workflow_dispatch` and adds a step listing the resolved peers; it is a separate workflow so `ci.yml` stays nxgt-data's job and the `ci` job never runs on a schedule. A step changed in one is changed in the other. nxgt-data has no scheduled run |
| `.github/actions/setup/action.yml`, `.github/workflows/release.yml`, `.github/workflows/deprecate.yml`, the `ci` job of `ci.yml` | nxgt-di's, which are nxgt-data's without its servers (`deprecate.yml` is nxgt-telemetry's). `release.yml` departs on purpose: it only opens the changesets Version PR and publishes nothing (owner, 2026-11-11: npm publishes in CI from a tag or a release, `.github/workflows/publish.yml`, org secret `NPM_TOKEN`, no `environment: npm`). The former `close-issues` job went with the publish step it depended on; `scripts/close-released-issues.ts` stays, to be run by hand until a job after `publish.yml` takes it over |
| `CLAUDE.md`, `.claude/settings.json` | nxgt-di's, byte for byte |
| `src/cli.ts` and `src/typedefs-command.ts` in `graphql-scalars` and `graphql-validation` | each package ships its own `typedefs` bin and no package depends on the other. `cli.ts` is the same file apart from its doc comment; `typedefs-command.ts` shares `--out` and `--help`, the usage layout, the exit codes and `--help`. A change to one bin's flags or exit codes is made in the other |
| `naming.ts` in `graphql-codegen-zod` and `graphql-codegen-msw` | the msw plugin must name every type and schema exactly as codegen-zod does, and codegen-zod's public API stays `plugin` plus `variablesSchemaName` (`./naming`); its `Naming` class stays internal. msw keeps its own copy on purpose (decision, 2026-10-27): it has codegen-zod only as a devDependency, and a runtime dependency for one helper is not worth it. The msw copy drops what it does not name (args, fragments, input types) and adds `handler()`. A naming change is made in both |
| `imports.ts` in `graphql-codegen-zod` and `graphql-codegen-msw` | codegen-zod's public API does not include its `Imports`, so the msw plugin cannot reuse it. The msw copy has drifted on purpose: it drops the `zod` import codegen-zod puts first (the msw file imports no `zod`), keeps the modules in the order they were first asked for, replaces `add()` with `value()` and `type()`, and writes `import type` for a module whose every name is a type (`type` before a type name in a mixed one). The aliasing (`<name>2`, `<name>3` past a taken name, the declared names reserved) is the same: an aliasing fix is made in both |
| graphql 17's coercion in `graphql-codegen-msw/src/runtime/coercion/` (`validate.ts`, `messages.ts`, `suggestions.ts`, `inspect.ts`, `cross-inspect.ts`) | the mock words a refused variable exactly as graphql-yoga on graphql 17 does, and the application's own `graphql` may be 16, whose functions word it otherwise; so they are ported, not called: `validate.ts` from `@graphql-tools/executor` 2.0.3's copy of `validateInputValue` (the one the executor runs on each variable), the scalars' and enums' messages and `suggestionList`/`didYouMean`/`naturalCompare` from graphql 17.0.2, graphql-js 17.0.2's `inspect` for graphql's own messages and `cross-inspect` 1.0.1 for the executor's. Each file carries a `/*! … @license MIT */` header naming its source, version and copyright holder, and `THIRD-PARTY-NOTICES.md` (shipped) holds the full MIT texts. A graphql or `@graphql-tools/executor` release that rewords them is followed here, checked with a probe yoga server |
| The 65 scalar names (GraphQL names and `<name>Schema` exports) | copied outside this repository: `@nxgt/typespec` (softistx/nxgt-http) declares each as a TypeSpec scalar and OpenAPI component of the same name, with `x-nxgt-scalar: <Name>`, and pins the list in its `test/scalars/index.ts` (`GRAPHQL_SCALARS`); the rules are no longer copied: they live in `@nxgt/zod` (softistx/nxgt-zod), whose schemas this package re-exports, the same instances. Adding or renaming a scalar means a PR in `@nxgt/zod` first and the same change in `@nxgt/typespec`: tell the session or open the PR in each |

## Declared divergences from nxgt-data

- **Packages are public from the start**: no `"private": true`, against the
  skill's rule that a new package starts private. The owner decided that the
  repository and its packages are public; the first release still waits for
  the owner's go-ahead, since it is the merge of a Version PR.
- `ci.yml` has no service caches and does not run on `push` to `develop`
  (nothing is cached). The timeouts are 15 minutes, against nxgt-data's 25.
- `.github/workflows/newest-peers.yml`, the "Newest peers" job on a weekly
  schedule and `workflow_dispatch`, which nxgt-data does not have.
- No `check-nxgt-versions`, `meilisearch`, `redis` or `seaweedfs` scripts, and
  no `nxgt-versions.yml`: they serve nxgt-data's servers and packages.
- No `examples/` workspace.
- The artifact probe and the verify temp folder are named `nxgt-graphql-*`
  (`scripts/artifacts/install.ts`, `scripts/verify-artifacts.ts`), not
  `nxgt-data-*`, as nxgt-di and nxgt-telemetry do. These are the only two
  lines in `scripts/` that differ from nxgt-data's (`cmp`).
