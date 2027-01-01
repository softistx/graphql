# @softistx/graphql-scalars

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
