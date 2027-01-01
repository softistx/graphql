# Codegen for msw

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
  codes and params. A field's path starts at the variable's name (the handler parses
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
