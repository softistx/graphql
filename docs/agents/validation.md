# Validation

## @softistx/graphql-validation

`scalars.md` covers `@softistx/graphql-scalars`; this one is the validation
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
                           (and their params)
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
  (anything else, a `startsWith`, `endsWith` or `includes` included). A bound
  or multiple is written as `params` under `invalidInputOf`'s keys; a format
  has none (Zod's name for it is not the `@constraint` one). `FIELD_CODES`
  holds them. Changing a code, a param key, or the issue a code is given for,
  is a breaking change here and in `@softistx/graphql-codegen-msw`, whose
  default refusal applies it; adding a param later is an addition.
  `inputPath` takes any `PropertyKey[]` (a Zod path as it is), a symbol
  written as `String(key)`.
- **The bin exits 0 done, 1 the file could not be written, 2 a usage error**,
  nxgt-mongo-backup's convention, and runs under Node and Bun. Its flags read
  as `nxgt-graphql-scalars typedefs`' do (owner): `--out` alone writes
  `generated/graphql/constraint.graphqls`, `--help`/`-h` anywhere wins, and
  `typedefs:write` is the package script that regenerates the shipped file.
