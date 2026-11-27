# Troubleshooting

One entry per error you can hit, headed by the message you will search for.
`withValidation` and `buildSchema` errors happen at startup; the last section
is the one a client sees.

- [Install](#install)
- [Startup](#startup)
- [Silent traps](#silent-traps)
- [Runtime](#runtime)
- [Query limits](#query-limits)
- [The bin](#the-bin)

## Install

### `TS2307: Cannot find module '@softistx/graphql-validation'` (or its types)

**When:** type-checking an import of the package.
**Why:** the package is ESM with an `exports` map, which `moduleResolution`
`node`/`node10` ignores.
**Fix:** use `bundler`, or `nodenext` / `node16` (from 0.2.1).

```jsonc
{ "compilerOptions": { "moduleResolution": "bundler" } }
```

### `TS2305: Module '"@softistx/graphql-validation"' has no exported member 'constraintTypeDefs'`

**When:** type-checking an import of the package under `moduleResolution`
`nodenext` or `node16`, with a version before 0.2.1.
**Why:** the declarations of those versions imported each other without an
extension, which `nodenext` does not resolve, so no export was found.
**Fix:** upgrade, or use `bundler` until you can.

```bash
bun add @softistx/graphql-validation@latest
```

## Startup

### `@constraint(minLength) on Query.check(age:) needs a String or an ID, not Int.`

**When:** calling `withValidation`.
**Why:** a rule narrows one kind of type. `format`, `minLength`, `maxLength`,
`startsWith`, `endsWith`, `contains`, `notContains` and `pattern` need a
`String` or an `ID`; `min`, `max`, `exclusiveMin`, `exclusiveMax` and
`multipleOf` need an `Int` or a `Float`. The same message, with `an Int or a
Float`, appears for a number rule on a `String`.
**Fix:** use a rule that fits the type.

```graphql
check(age: Int @constraint(min: 18)): Boolean
```

### `@constraint(minItems) on Query.check(name:) needs a list, not String.`

**When:** calling `withValidation`.
**Why:** `minItems` and `maxItems` apply to a list.
**Fix:** put them on a list argument, or use `minLength`/`maxLength` for a string.

```graphql
check(tags: [String!] @constraint(minItems: 1)): Boolean
```

### `@constraint(maxLength) on In.at needs a String or an ID, not DateTime.`

**When:** calling `withValidation`.
**Why:** a rule on a custom scalar, an enum or an input object (`..., not In.`)
has nothing to narrow: only `String`, `ID`, `Int`, `Float` and lists take
rules. The message names the place (`In.at`, `Query.check(input:)`) and the
type. This is checked in every input type, even one no argument reaches.
**Fix:** remove the directive; check a custom scalar in its own definition (for
example with `@softistx/graphql-scalars`), or on a field with [`validated`](guide/errors.md#validated).

### `Unknown @constraint format "siret". Known formats: byte, date, date-time, email, ipv4, ipv6, uri, uuid.`

**When:** calling `withValidation` (or a code generator running
`checkConstraints`).
**Why:** `format` takes a built-in name or one of the formats handed to
`withValidation`; the message lists them all, yours after the built-in ones.
**Fix:** use a listed name, or declare the format and hand it over (see
[Your own formats](guide/constraints.md#your-own-formats)):

```ts
withValidation(schema, {
  formats: { siret: z.string().regex(/^\d{14}$/) },
});
```

### `Invalid format name "Siret": write it in lowercase letters, digits and hyphens, starting with a letter.`

**When:** calling `withValidation` with `formats` (or `checkConstraints` /
`inputCode` with them).
**Why:** a format's name must match `/^[a-z][a-z0-9-]*$/`, as the built-in
ones do (`date-time`).
**Fix:** rename the key, and the `@constraint(format: "...")` that names it:
`siret`, `work-email`, `iso-6346`.

### `The format "email" is built in: give yours another name.`

**When:** calling `withValidation` with `formats` holding a built-in name
(`byte`, `date`, `date-time`, `email`, `ipv4`, `ipv6`, `uri`, `uuid`). A
record written in place is refused by the compiler first (its value is typed
`never`).
**Why:** a built-in format means the same everywhere; replacing it would
change every field that names it, in silence.
**Fix:** give yours its own name and use it where you need it:

```ts
const formatSchemas = { 'work-email': z.email().endsWith('@example.com') };
```

### `The format "code" is not a Zod string schema: write z.string() or a string format such as z.email(), narrowed with .regex() or .refine(), never transformed.`

**When:** calling `withValidation` with `formats` whose value is not a string
schema: `z.number()`, a `.transform()` or a codec (a pipe), `.optional()`, or
not a Zod schema at all. A record typed loosely (`as never`, `any`) gets past
the compiler; this check does not.
**Why:** a format checks a string and changes nothing, so the resolver
receives what the client sent; null and absence are the field's type's.
**Fix:** keep the string schema and its checks, and do any conversion in the
resolver:

```ts
const formatSchemas = { code: z.string().regex(/^[0-9]+$/) }; // not .transform(Number)
```

### `The format "code" cannot be run: its definition reads type: 'string' but it has no safeParseAsync, check, refine or catch, so it is not a schema of zod 4's classic API. Pass the schema z.string() or a string format returns, not an object shaped like one.`

**When:** calling `withValidation` (or generating with
`@softistx/graphql-codegen-zod`) with `formats` whose value has a string
schema's definition (`_zod.def.type` is `'string'`) but not the methods of
Zod's classic API: an object built by hand, a test double shaped like a
schema, or a `zod/mini` schema. A record typed loosely (`as never`, `any`)
gets past the compiler; this check does not.
**Why:** every request runs the format through `safeParseAsync`, and reads
its abort and its result through `check`, `refine` and `catch`; without them,
each request would fail with `schema.safeParseAsync is not a function`, a message
that reaches the client. Startup refuses it instead.
**Fix:** pass the schema zod built, not an object shaped like one:

```ts
import { z } from 'zod';

const formatSchemas = { code: z.string().regex(/^[0-9]+$/) }; // not { _zod: { def: { type: 'string' } } }
```

### `The format "slug" rewrites the value (.trim(), .toLowerCase(), .toUpperCase(), .normalize(), .slugify(), .overwrite(), z.url(), z.httpUrl() or z.coerce.string()): refuse what is not canonical with .regex() or .refine() instead, so the server and the client check the value as it was sent.`

**When:** calling `withValidation` (or generating with
`@softistx/graphql-codegen-zod`) with a format whose schema rewrites the value:
`.trim()`, `.toLowerCase()`, `.toUpperCase()`, `.normalize()`, `.slugify()`
or `.overwrite()`; `z.url()`, `z.httpUrl()` or `.url()`, which trim the value
and drop its tabs and newlines (`z.url({ normalize: true })` rewrites it
whole); or `z.coerce.string()`, which turns `12345` into `"12345"`. Each
keeps a string schema, so the type allows it; this check does not.
**Why:** the server checks the value as the client sent it, and the resolver
receives it unchanged, but a generated client chains the other rules on your
schema and would check the rewritten value: with `slug:
z.string().trim().toLowerCase()` and `@constraint(format: "slug", maxLength:
2)`, the server refuses `" AB "` and the client accepts it as `"ab"`.
**Fix:** refuse what is not canonical, and let the client normalise before it
sends:

```ts
const formatSchemas = {
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid slug: lowercase words joined by hyphens'),
  // not z.url(): a URL as sent, no white space to trim
  link: z.string().refine((value) => value.trim() === value && URL.canParse(value), 'Invalid URL'),
  code: z.string(), // not z.coerce.string()
};
```

### `The format "slug" rewrote the value it checked: a format checks the value and never changes it, so the server and the client check the value as it was sent. Refuse what is not canonical with .regex() or .refine() instead of setting payload.value in a .check().`

**When:** a request, not startup: a value reached a format whose schema
returned another value than the one it was handed — a `.check()` callback
that sets `ctx.value`, which no definition shows, so startup could not refuse
it. The operation fails with this error (no `BAD_USER_INPUT`: it is a bug in
the format, not in the input), and the resolver is not called.
**Why:** the resolver must receive what was sent, and a generated client
chaining rules on that schema would check the rewritten value.
**Fix:** refuse the value instead of changing it:

```ts
// not z.string().check((ctx) => { ctx.value = ctx.value.trim(); })
const slug = z.string().refine((value) => value.trim() === value, 'Invalid slug: no surrounding spaces');
```

### `withValidation: this schema is already wrapped with other formats. Call withValidation once, with every format.`

**When:** calling `withValidation` a second time on the same schema with a
record that is not the first call's: another name, another schema object for
a name (even one written the same, `z.string()` twice), formats where the first
call had none, or none where it had some.
**Why:** the first call already wrapped the fields, checked against its own
formats; a second set would be ignored in silence. With the same names, each
the very same schema object (the same record, or a copy of it), a second call
wraps nothing and does not throw.
**Fix:** call it once, last, with every format in one record.

### `@constraint(format: "siret") is one of the application's formats: its source is the code generator's to write, through inputCode's format option.`

**When:** a code generator calls `inputCode` from
`@softistx/graphql-validation/codegen` on a field whose format is one of yours,
without `options.format`.
**Why:** your format exists as a schema, not as source this package can
write: only the generator knows where the generated file imports it from.
**Fix:** pass `format`, returning the source of your schema; the other rules
are chained on it. `@softistx/graphql-codegen-zod` 0.3 does this for you
(`formatSchemas: './formats'`).

```ts
inputCode(type, constraints, where, named, {
	format: (name) => `formatSchemas[${JSON.stringify(name)}]`,
}, formatSchemas);
// formatSchemas["siret"].max(14)
```

### `Invalid @constraint pattern "[a-":`

**When:** calling `withValidation`.
**Why:** `pattern` is compiled with `new RegExp`; the text after the colon is
the runtime's own RegExp message, which differs between engines. V8 (Node)
says `Invalid regular expression: /[a-/: Unterminated character class`.
**Fix:** write a valid pattern. In SDL, escape backslashes: `"\\d+"`.

### `Unknown directive "@constraint".`

**When:** in the IDE (JetBrains GraphQL, VS Code GraphQL), on every `@constraint`
in a `.graphql` file. The server runs fine.
**Why:** the plugin reads your schema files and `constraintTypeDefs` is not one.
**Fix:** add the shipped file to `graphql.config.yml`, or write a copy into the
project and list that instead:

```yaml
schema:
  - src/**/*.graphql
  - node_modules/@softistx/graphql-validation/graphql/constraint.graphqls
```

```sh
bunx nxgt-graphql-validation typedefs --out
```

If the server scans the folder you write it to for its type definitions, the
copy declares the directive for the server too: drop `constraintTypeDefs`, or
keep the copy out of the scan. See the next entry.

### `There can be only one directive named "@constraint".`

**When:** building the schema.
**Why:** `@constraint` is declared twice, usually `constraintTypeDefs` plus a
`constraint.graphqls` copy that the server's type definitions scan picked up.
**Fix:** keep one. Either drop `constraintTypeDefs` and let the scanned copy
declare the directive, or keep `constraintTypeDefs` and exclude the copy from
the scan (it then serves the IDE only).

### `withValidation: this schema declares no @constraint directive. Add constraintTypeDefs to its type definitions.`

**When:** calling `withValidation`.
**Why:** the schema has no `@constraint` directive, so there is nothing to
read. Usually `constraintTypeDefs` was not added, or the schema is code-first and
declares no directive.
**Fix:**

```ts
const typeDefs = [constraintTypeDefs, yourTypeDefs];
```

### `Directive "@constraint" may not be used on FIELD_DEFINITION.`

**When:** building the schema.
**Why:** `@constraint` is allowed on arguments and input fields only.
graphql-constraint-directive also allows output fields; this package refuses
them, since a resolver's result is the job of output scalars.
**Fix:** move it to the argument or input field, or use an output scalar.

### `Unknown argument "uniqueTypeName" on directive "@constraint".`

**When:** building the schema, migrating from graphql-constraint-directive.
**Why:** `uniqueTypeName` is a detail of that package's scalar wrapping and
does not exist here.
**Fix:** remove it.

### `@constraint on Named.name(style:) is not repeated on Person.name(style:), which resolves it (@constraint(maxLength: 5) there, no @constraint here). Write the same @constraint on both.`

**When:** calling `withValidation`, with a `@constraint` on an interface
field's argument.
**Why:** the objects resolve the field, not the interface, so a constraint
the object drops would go unchecked. `Named`, `Person` and `style` are your
interface, object and argument. When the object writes a different constraint
the message reads `... differs on Person.name(style:), which resolves it
(@constraint(maxLength: 5) there, @constraint(maxLength: 5, minLength: 1)
here). Write the same @constraint on both.`
**Fix:**

```graphql
interface Named { name(style: String @constraint(maxLength: 5)): String }
type Person implements Named {
  name(style: String @constraint(maxLength: 5)): String
}
```

### `This schema's @constraint is not constraintTypeDefs': it is allowed on FIELD_DEFINITION; declares uniqueTypeName, which no rule reads. Declare it with constraintTypeDefs.`

**When:** calling `withValidation`, typically after migrating from
graphql-constraint-directive and keeping its SDL.
**Why:** the schema declares its own `@constraint`: extra locations would be
accepted and checked by nothing, extra arguments mean nothing here, and an
argument of another type would reach a rule as the wrong kind of value. The
message lists every difference: `repeatable, and only its first use is read`,
`allowed on <LOCATION>`, `declares <name>, which no rule reads`, or
`declares minLength: String, not Int`.
**Fix:** drop the old directive declaration and use the package's.

```ts
const typeDefs = [constraintTypeDefs, yourTypeDefs]; // no other `directive @constraint`
```

### `The default value of Query.a(name:) breaks its @constraint: Too small: expected string to have >=2 characters`

**When:** calling `withValidation`; for an argument (`Query.a(name:)`) or an
input field (`Page.size`).
**Why:** a request that leaves the value out would be refused for something the
client never sent. The text after the colon is the first Zod message.
The default is checked as graphql coerces it: a single value for a list
(`[String!] = "ab"` is `["ab"]`), an input object filled with its fields' own
defaults.
**Fix:** make the default satisfy the constraint, or relax the constraint.

```graphql
type Query { a(name: String = "xy" @constraint(minLength: 2)): Int }
```

### `The default value of Query.a(s:) cannot be checked at startup: the format "free" checks asynchronously, and a default value is checked synchronously. Drop the default, or move the async check out of the format into validated().`

**When:** calling `withValidation` (or `checkConstraints`), on an argument or
input field with a default value whose format is one of yours with an async
check (`.refine(async …)`, an async `.superRefine()`, any check returning a
promise), from this package's zod or another copy, or whose check throws on
the default value: its error ends a run startup cannot wait for, so it reads
as async too.
**Why:** a default value is checked at startup, synchronously; Zod refuses
to run an async check there. In a request, the arguments are parsed
asynchronously and the check works.
**Fix:** drop the default, or keep the async check out of the format and run
it with [`validated`](guide/errors.md#validated); a check that throws is a
bug to fix in the format.

### `@constraint on @cached(ttl:) checks nothing: a directive's argument reaches no resolver. Remove it.`

**When:** calling `withValidation`, with `@constraint` written on an argument
of a directive definition (`directive @cached(ttl: Int @constraint(min: 1))`).
**Why:** graphql allows it there (it is an ARGUMENT_DEFINITION), but no
resolver receives a directive's argument, so the constraint would check
nothing.
**Fix:** remove it; check the directive's arguments where you read them.

## Silent traps

These raise no error.

### A constrained argument is never refused

**When:** an invalid value reaches the resolver.
**Why:** one of three causes. The schema declares `@constraint` but the constrained
types and fields have no SDL (code-first, or merged pieces): `@constraint` is
read from the SDL, and there is none.
Or `withValidation` was called before a resolver was attached: a resolver set on
a field afterwards replaces the check. Or the schema you serve is not the one
you passed (`withValidation` returns the same schema, so use either).
**Fix:** build from type definitions and call `withValidation` last.

```ts
const schema = makeExecutableSchema({ typeDefs, resolvers });
export default withValidation(schema); // last
```

### `Invalid ISO datetime` for a date-time that looks right

**When:** `format: "date-time"` refuses `2024-03-10t12:00:00z`, `2024-03-10 12:00:00Z` or `2024-03-10T12:00Z`.
**Why:** only the canonical form is accepted: uppercase `T` and `Z`, seconds
present, then `Z` or a numeric offset.
**Fix:** send `2024-03-10T12:00:00Z` or `2024-03-10T12:00:00+02:00`.

## Runtime

### `Invalid arguments for Mutation.signUp. input.email: Invalid email address`

**When:** a request carries an argument that breaks a `@constraint` or a
`validated` schema.
**Why:** the message is `Invalid arguments for <Type>.<field>. <path>: <first
issue>`; `extensions.code` is `BAD_USER_INPUT` and `extensions.issues` lists
every issue. The resolver did not run.
**Fix:** send a valid value, or show each issue beside its field. See
[Errors](guide/errors.md). Common issues:

| Message | Cause |
| --- | --- |
| `Invalid email address` | `format: "email"` |
| `Invalid URL` | `format: "uri"`: not absolute, or a scheme other than `http`, `https`, `ftp` |
| `Invalid ISO datetime` / `Invalid ISO date` | `format: "date-time"` / `"date"` |
| `Too small: expected string to have >=2 characters` | `minLength: 2` |
| `Too big: expected array to have <=2 items` | `maxItems: 2` |
| `Too small: expected number to be >=18` | `min: 18` |
| `Invalid string: must match pattern /.../` | `pattern` |

## Query limits

### `Operation "Name" is 9 levels deep, more than the 8 allowed`

**When:** an operation is validated with `maxDepth({ depth: 8 })`.
**Why:** `extensions` is `{ code: 'QUERY_TOO_DEEP', depth: 9, limit: 8 }`. A
top-level field is depth 1; named fragments are followed, inline fragments add
nothing, `__typename` does not count. `__schema` and `__type` do: the standard
introspection query is 15 levels deep (pass `ignoreIntrospection: true` where
it is trusted). An anonymous operation
reads `Operation is 9 levels deep, ...`.
**Fix:** flatten the query, or raise `depth`. See
[Limiting the depth and cost of a query](guide/query-limits.md).

### `Operation "Name" costs 5002, more than the 1000 allowed`

**When:** an operation is validated with `maxListCost({ budget: 1000, ... })`.
**Why:** `extensions` is `{ code: 'QUERY_TOO_COSTLY', cost: 5002, limit: 1000 }`.
Each field costs 1, times the sizes of the lists enclosing it. A list without a
usable `first` counts for its SDL default, else `defaultFirst`; a variable or
a negative number counts for the largest of that, the declared bound and
`variableSize`, so a query that is cheap with the variable's real value can
still be refused, see [Variables](guide/query-limits.md#variables). A size
argument on a field returning an object (a connection's `first`) sizes its
`edges` and `nodes`, and any non-list field stating a size sizes the lists
declaring none directly under it, see
[Relay connections](guide/query-limits.md#relay-connections).

**Fix:** ask for fewer items with a literal `first`, lower the `@constraint(max)`
of a size argument, declare `@listSize(assumedSize: N)` on a list that is
really short (counted as `N` when the query gives no size argument, see
[`@listSize`](guide/query-limits.md#listsizeassumedsize)), or raise `budget`. A query on an interface or a union is
overestimated (every branch is summed).

### `Operation "Name" selects 4000 fields, more than the 500 allowed`

**When:** an operation is validated with `maxFields({ limit: 500 })`.
**Why:** `extensions` is `{ code: 'QUERY_TOO_WIDE', fields: 4000, limit: 500 }`.
Every field selection counts 1, aliases and `__typename` included, and a named
fragment counts at each spread; every branch of an inline fragment counts and
`@skip`/`@include` are not evaluated, so the figure can be over what runs. An
anonymous operation reads `Operation selects 4000 fields, ...`.
**Fix:** ask for fewer fields (a fragment spread many times is many fields), or
raise `limit`. See [Limiting the depth and cost of a query](guide/query-limits.md).

### `maxFields: limit must be an integer from 1 to 9007199254740990.`

**When:** `maxFields` is called with `0`, a negative, a fractional or a too
large `limit`.
**Fix:** pass an integer in range.

### `maxDepth: depth must be an integer from 1 to 9007199254740990.`

**When:** `maxDepth` is called with `0`, a negative or a fractional `depth`.
**Fix:** pass an integer in range.

### `maxListCost: budget must be an integer from 0 to 9007199254740990.`

**When:** `maxListCost` is called with a negative, fractional or too large
`budget`. A cost never exceeds `Number.MAX_SAFE_INTEGER` (9007199254740991), so a
budget at or over it would refuse nothing.
**Fix:** pass an integer in range.

### `maxListCost: defaultFirst must be an integer from 0 to 9007199254740990.`

**When:** `defaultFirst` is negative, fractional or too large.
**Fix:** pass the size to assume for a list with no usable size argument.

### `maxListCost: variableSize must be an integer from 0 to 9007199254740990.`

**When:** `variableSize` is negative, fractional or too large.
**Why:** it is the size assumed for a variable or unusable size argument, and
a size is an integer from 0 up to a bound a cost cannot overflow.
**Fix:** pass an integer in range, such as the page cap of your resolvers:

```ts
maxListCost({ budget: 10_000, defaultFirst: 50, variableSize: 100 });
```

### A query refused although its `first` is small, or an introspection query refused

**When:** `QUERY_TOO_COSTLY`, `QUERY_TOO_DEEP` or `QUERY_TOO_WIDE` for GraphiQL's schema fetch or
a codegen's introspection query.
**Why:** `__schema` is counted: the standard introspection query is 15 levels
deep, selects 220 fields and costs on the order of 200,000 on a one-field schema.
**Fix:** `ignoreIntrospection: true` on the rule where introspection is
disabled or the client is trusted. A `first: $n` variable counts for its
declared bound (`@constraint(max)` or `exclusiveMax`, when every definition
declares one) and `variableSize` otherwise, never below the SDL default or
`defaultFirst`, not for the value sent.

## The bin

### `typedefs failed: <message>`

**When:** `nxgt-graphql-validation typedefs --out <file>` exits 1, for example
with `typedefs failed: EACCES: permission denied, mkdir 'schema'`, or
`EISDIR` when `<file>` is a folder.
**Why:** the file or its folder could not be written; the rest of the line is
the system's own message.
**Fix:** point `--out` at a file path you can write, or print to stdout and
redirect: `nxgt-graphql-validation typedefs > generated/graphql/constraint.graphqls`.

### `Unknown command "<x>".` or `Unexpected arguments: …`

**When:** the bin exits 2 and prints its usage.
**Why:** the only command is `typedefs`, and its only flag is `--out [<file>]` (and `--help`).
**Fix:** `nxgt-graphql-validation typedefs [--out [<file>]]`; `--help` prints
the usage and exits 0.
