# @nxgt/graphql-codegen-msw

## 0.7.0

### Minor Changes

- [#207](https://github.com/softistx/graphql/pull/207) [`058829b`](https://github.com/softistx/graphql/commit/058829b7fd611ef352bbcee6bf21584dcbae4f06) Thanks [@SteveGT96](https://github.com/SteveGT96)! - `fieldIssueOf` now writes a refused bound or multiple as `params`, under
  `invalidInputOf`'s keys (`{ min }`, `{ max }`, `{ exclusiveMin }`,
  `{ exclusiveMax }`, `{ multipleOf }`), and codegen-msw's default refusal
  answers them, so a UI built on the mocks sees them. A format still has no
  params.

### Patch Changes

- Updated dependencies [[`058829b`](https://github.com/softistx/graphql/commit/058829b7fd611ef352bbcee6bf21584dcbae4f06)]:
  - @softistx/graphql-validation@0.12.0

## 0.6.2

### Patch Changes

- [#204](https://github.com/softistx/graphql/pull/204) [`169fc63`](https://github.com/softistx/graphql/commit/169fc63bf615eea19345404a8107a14a62cf8ca3) Thanks [@SteveGT96](https://github.com/SteveGT96)! - Raise the `@graphql-typed-document-node/core` range to `^3.3.0`.

## 0.6.1

### Patch Changes

- [#199](https://github.com/softistx/graphql/pull/199) [`ae96f1f`](https://github.com/softistx/graphql/commit/ae96f1fe5c29baa697a501cc72db72ce3be9239a) Thanks [@SteveGT96](https://github.com/SteveGT96)! - publish publicly on npmjs
- Updated dependencies [[`ae96f1f`](https://github.com/softistx/graphql/commit/ae96f1fe5c29baa697a501cc72db72ce3be9239a)]:
  - @softistx/graphql-validation@0.11.1

## 0.6.0

### Minor Changes

- [#197](https://github.com/softistx/graphql/pull/197) [`5c1ccc8`](https://github.com/softistx/graphql/commit/5c1ccc8df4f3e8583744445c66c87af6cbf780bf) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The default `invalidInput` refusal (`invalidInputRefusal`) now carries a string's declared length as `params` on the field: `{ max }` for `too-long` and `{ min }` for `too-short`, as an API built on `@softistx/graphql-validation` reshapes it, and `translate(code, params)` receives them. Other fields are unchanged. A mock that copied `issue.maximum` / `issue.minimum` into `params` by hand can drop its wrap.

## 0.5.1

### Patch Changes

- Updated dependencies [[`c3d77a2`](https://github.com/softistx/graphql/commit/c3d77a2a56226046071a6ab7727d26cebb868e02)]:
  - @softistx/graphql-validation@0.11.0

## 0.5.0

### Minor Changes

- [#175](https://github.com/softistx/graphql/pull/175) [`3402b89`](https://github.com/softistx/graphql/commit/3402b89372bc9807adcc8b23945bd64499c553d4) Thanks [@SteveGT96](https://github.com/SteveGT96)! - A query or mutation handler answers `@defer` and `@stream` over `multipart/mixed`: `mock<Operation>(resolver, { incremental: { execute, delay } })` splits the resolver's data into graphql 17's incremental parts when the request accepts `multipart/mixed` and the operation selects the directives, with `incrementalExecutorOf(schema)` (graphql 17's `experimentalExecuteIncrementally`) from the `./runtime` subpath. Every other request, and graphql 16, keep the JSON answer.

## 0.4.0

### Minor Changes

- [#163](https://github.com/softistx/nxgt-graphql/pull/163) [`1949e77`](https://github.com/softistx/nxgt-graphql/commit/1949e77c492d6326285a317fc5f725b65d708707) Thanks [@SteveGT96](https://github.com/SteveGT96)! - Renamed from `@nxgt/graphql-client`, `@nxgt/graphql-scalars`, `@nxgt/graphql-validation`, `@nxgt/graphql-codegen-zod` and `@nxgt/graphql-codegen-msw`. Change the scope in your imports and `package.json`; nothing else changes. The `@nxgt` names are no longer published.

### Patch Changes

- Updated dependencies [[`1949e77`](https://github.com/softistx/nxgt-graphql/commit/1949e77c492d6326285a317fc5f725b65d708707)]:
  - @softistx/graphql-validation@0.10.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`80fc651`](https://github.com/softistx/nxgt-graphql/commit/80fc651b82e8bda0f9a344ffb421c205f8fec0f3)]:
  - @nxgt/graphql-validation@0.9.0

## 0.3.0

### Minor Changes

- [#140](https://github.com/softistx/nxgt-graphql/pull/140) [`eae563a`](https://github.com/softistx/nxgt-graphql/commit/eae563a4d6822909d85122a2cd415aaef4e94bc0) Thanks [@SteveGT96](https://github.com/SteveGT96)! - Generate `mock<Name>Subscription(execute, options?)` for each named subscription: an msw handler that streams a POST with `Accept: text/event-stream` through an executor such as `@nxgt/msw-graphql`'s `createExecutor({ schema })`, with no wrapper around `fetch`. Adds `mockSubscription` and the `SubscriptionExecutor` type to `./runtime`.

## 0.2.2

### Patch Changes

- Updated dependencies [[`72943cb`](https://github.com/softistx/nxgt-graphql/commit/72943cba630faefa6c7fbace9a8e4c02f9a7b5a9)]:
  - @nxgt/graphql-validation@0.8.0

## 0.2.1

### Patch Changes

- Updated dependencies [[`412dfa4`](https://github.com/softistx/nxgt-graphql/commit/412dfa45a9e0612b6b8bf58c2843a7b69eaf9469), [`f45b07a`](https://github.com/softistx/nxgt-graphql/commit/f45b07a6102465bcc1444826ac6b645f0649f7a3)]:
  - @nxgt/graphql-validation@0.7.0

## 0.2.0

### Minor Changes

- [#112](https://github.com/softistx/nxgt-graphql/pull/112) [`7581507`](https://github.com/softistx/nxgt-graphql/commit/7581507aac713991b9536b5374f0696cbcf54fc2) Thanks [@SteveGT96](https://github.com/SteveGT96)! - An input a `zodScalar` refuses now carries `extensions: { code: 'INVALID_SCALAR', scalar, reason }` (type `InvalidScalarExtensions`, `reason` being Zod's first issue code), on a variable's error too, so a server maps it without parsing the message; `@nxgt/graphql-codegen-msw` gives a custom scalar's coercion refusal the same extensions.

### Patch Changes

- Updated dependencies [[`8172670`](https://github.com/softistx/nxgt-graphql/commit/8172670a96fad501ba506ac2a748a7e69c3106bc), [`12f78d1`](https://github.com/softistx/nxgt-graphql/commit/12f78d128cb3d69efe0577b77aa5646432a9f12a)]:
  - @nxgt/graphql-validation@0.6.0

## 0.1.2

### Patch Changes

- Updated dependencies [[`4f8b990`](https://github.com/softistx/nxgt-graphql/commit/4f8b9906c9f519c37f89ed2d03a90515127a7508)]:
  - @nxgt/graphql-validation@0.5.0

## 0.1.1

### Patch Changes

- [#99](https://github.com/softistx/nxgt-graphql/pull/99) [`cd7e615`](https://github.com/softistx/nxgt-graphql/commit/cd7e6157b7ae7dfebef718772a984826ebaccf66) Thanks [@SteveGT96](https://github.com/SteveGT96)! - Docs: a known difference with graphql-yoga. From zod 4.6.6, a list of a custom scalar longer than `maxItems` is answered `too-many` even when an item is one the scalar refuses, since zod stops an oversized array before its items; graphql-yoga answers the scalar's coercion error.
- Updated dependencies [[`f04d08c`](https://github.com/softistx/nxgt-graphql/commit/f04d08c9fc179efd259ab38cfe7dc8c5ca84f254)]:
  - @nxgt/graphql-validation@0.4.1

## 0.1.0

### Minor Changes

- [#91](https://github.com/softistx/nxgt-graphql/pull/91) [`55c1ea2`](https://github.com/softistx/nxgt-graphql/commit/55c1ea2cc4d3f32afbf9468daf71d516d4704ea6) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The first release: a graphql-codegen plugin that writes one typed msw 3 handler per named query and mutation, `mockUserQuery(resolver, options?)`, built on msw's `graphql.link(endpoint)`. The resolver is msw's own, its `variables` typed with the operation's variables type and its `data` with the result type, both imported from `typesImport` (the client preset's `graphql.ts`, or `typescript-operations`' file). Each handler checks its variables with `@nxgt/graphql-codegen-zod`'s `z<Operation>Variables` (`schemasImport`) before the resolver runs, and answers an invalid input without calling it. A value the API refuses while coercing the variables (a missing or `null` value for a non-null type, a wrong type, an unknown enum value or input field, an Int beyond 32 bits, a value a custom scalar refuses) is answered first, as graphql-yoga 5.24 on graphql 17 answers it, whatever `invalidInput` is: status 400, one plain `{ message, locations }` error per problem in graphql 17's wording and order, every type named and graphql's "Did you mean …?" included, no `extensions`. The plugin reads the schema for it: the generated file carries the input types the variables reach and each variable's type (`inputTypes`, `variableTypes`, an internal shape), and the handler walks the variables as graphql does, a custom scalar refusing where its Zod schema does. Checked against a graphql-yoga server over 75 requests, 74 answered identically, values printed as graphql and the executor each print them; the known differences, listed in the handlers guide, are an `ID` given an integer (the probe's one difference), a custom scalar not built with `zodScalar`, an application format's code, and an API on graphql 16. A handler written by hand with `mockOperation` may leave out `variableTypes` and `inputTypes`: every refusal then goes to `invalidInput`. Any other invalid input, a constraint, is answered by default as one 400 error with a list of fields (`invalidInputError` from `@nxgt/graphql-validation`, a field per Zod issue through its `fieldIssueOf`, its path starting at the variable's name, its code `validation.errors.too-short`, `too-long`, `out-of-range`, `too-few`, `too-many`, `invalid-format` (a format or a pattern) or `invalid` (anything else, a prefix, suffix or substring included), no params; `translate: '<module>#<export>'` for the messages), with `invalidInput: 'bad-user-input'` as the `BAD_USER_INPUT` error `withValidation` raises, or with `invalidInput: '<module>#<export>'`, a function of yours returning `{ error, status }`. A `GraphQLError` the resolver throws is answered at its `extensions.http.status`; `errorResponse(error, { status })` builds the same answer. As graphql-yoga does, every body leaves out `extensions.http` and `extensions.unexpected`, several errors answer at the highest status among them, and a status no response can carry (outside 200–599, or 204, 205, 304), from an error or from `invalidInput`, is ignored. `endpoint` is required and overridable per handler (`options.endpoint`), beside msw's `once`. The generated file's runtime is the `./runtime` subpath: `mockOperation`, `invalidInputRefusal`, `badUserInputRefusal`, `errorResponse`, `isGraphQLError`, and the internal `InputTypes` and `InputType` types the generated file annotates with; it re-exports `@nxgt/graphql-validation`'s `invalidInputError`, `fieldsError`, `fieldIssueOf`, `inputPath` and the types `Translate`, `FieldIssue`, `FieldError`, so a function of your own imports them from `@nxgt/graphql-codegen-msw/runtime`. Depends on `@nxgt/graphql-validation` `^0.4.0`: an application that imports it itself needs `^0.4.0` too. The coercion code ported from graphql-js and graphql-tools is MIT-licensed, its notices in `THIRD-PARTY-NOTICES.md`. Peers: `msw` `^3.0.3`, `graphql`, `zod`, `typescript`. Subscriptions, persisted queries and batching are on the roadmap.

### Patch Changes

- Updated dependencies [[`3e30d35`](https://github.com/softistx/nxgt-graphql/commit/3e30d35534c3ff8c74437ec2c8dfc527e3be3f86)]:
  - @nxgt/graphql-validation@0.4.0
