# @softistx/graphql-validation

Validate GraphQL arguments and input fields with `@constraint` directives
written in your schema. Each directive becomes a Zod schema that checks the
arguments before your resolver runs; an invalid input is one `BAD_USER_INPUT`
error that lists every reason with its path, so a form can show each one beside
its field. For schema-first servers on `graphql` 16 and 17 (`graphql-js`,
GraphQL Yoga, Apollo Server).

## Install

```sh
bun add @softistx/graphql-validation graphql zod typescript
```

Peers, all **required**:

| Peer | Range |
| --- | --- |
| `graphql` | `^16.11.0 \|\| ^17.0.0` |
| `zod` | `>=4.6.5 <5` |
| `typescript` | `^6.0.3 \|\| ^7.0.0` |

Your `tsconfig.json` needs:

```jsonc
{
  "compilerOptions": {
    "moduleResolution": "bundler" // or "nodenext" / "node16", from 0.2.1; "node" / "node10" ignore `exports`
  }
}
```

## Usage

### Constrain arguments and input fields

Add `constraintTypeDefs` to your type definitions, write `@constraint(...)`,
build the schema with any schema-first builder (`buildSchema` from `graphql`,
or `makeExecutableSchema` from `@graphql-tools/schema` as below), then call
`withValidation(schema)` **last**, once every resolver is attached.

```ts
import { makeExecutableSchema } from '@graphql-tools/schema';
import { constraintTypeDefs, withValidation } from '@softistx/graphql-validation';

const typeDefs = [
  constraintTypeDefs,
  /* GraphQL */ `
    input SignUp {
      email: String! @constraint(format: "email", maxLength: 254)
      age: Int @constraint(min: 18)
      tags: [String!] @constraint(maxItems: 5, maxLength: 20)
    }
    type Query {
      user(id: ID! @constraint(format: "uuid")): String
    }
    type Mutation {
      signUp(input: SignUp!): Boolean
    }
  `,
];

const resolvers = {
  Mutation: {
    // `input` is already checked: this only runs for a valid one
    signUp: (_: unknown, { input }: { input: { email: string } }) => {
      console.log(input.email);
      return true;
    },
  },
};

export const schema = withValidation(makeExecutableSchema({ typeDefs, resolvers }));
```

`withValidation` wraps, in place, the resolver of each field that has
something to check, and returns the same schema. A subscription field is
checked once, in `subscribe`. Calling it twice wraps nothing twice. A
constraint that cannot apply throws when you call it, not on the first
request. The resolver receives the parsed arguments.

Every argument, its rule and its Zod equivalent, and the formats, are in
[Constraints](docs/guide/constraints.md).

### Your own formats

Name a format of your own in `@constraint(format: "...")`: write each as a Zod
string schema in one module, and hand the record to `withValidation`.

```ts
// formats.ts
import { z } from 'zod';

export const formatSchemas = {
  siret: z.string().regex(/^\d{14}$/, 'Invalid SIRET: write its 14 digits'),
  'work-email': z.email().endsWith('@example.com', 'Use your work address'),
};
```

```ts
import { makeExecutableSchema } from '@graphql-tools/schema';
import { constraintTypeDefs, withValidation } from '@softistx/graphql-validation';
import { formatSchemas } from './formats';

const typeDefs = [
  constraintTypeDefs,
  /* GraphQL */ `
    input Company {
      siret: String! @constraint(format: "siret")
      contact: String @constraint(format: "work-email", maxLength: 64)
    }
    type Mutation { register(input: Company!): Boolean }
  `,
];
const resolvers = { Mutation: { register: () => true } };

export const schema = withValidation(
  makeExecutableSchema({ typeDefs, resolvers }),
  { formats: formatSchemas },
);
```

A format is `z.string()` or a string format (`z.email()`, …), narrowed as you
like (`.regex()`, `.refine()`) but never transformed nor rewritten (no
`.transform()`, `.trim()`, `.toLowerCase()`, `z.url()`, which trims,
`z.coerce.string()`, …): the resolver receives what the client sent. The one
exception is the built-in `uri`, `z.url()`, which trims surrounding white
space (see [Formats](docs/guide/constraints.md#formats)). The other rules
narrow your format as they narrow a built-in one. Its messages are yours: a
refusal reads as your schema writes it, and its issue carries
`constraint: "format"`. A name is lowercase letters, digits and hyphens; a
built-in name (`email`, …) is a type error and refused at startup, and so is
a schema that rewrites the value (a custom `.check()` that does fails the
request, naming the format). An async check (`.refine(async …)`) works in a
request, and runs once per value. Your format runs through Zod's public API
only (`safeParseAsync`, `check`, `refine`, `catch`), so a Zod 4 release that
changes Zod's internals does not break it. Call `withValidation` once, with every
format: a second call with the same record wraps nothing; with other
formats, or none, it throws. Without `formats`, nothing changes. Details in
[Constraints](docs/guide/constraints.md#your-own-formats).

### Read the error

```json
{
  "errors": [
    {
      "message": "Invalid arguments for Mutation.signUp. input.email: Invalid email address",
      "path": ["signUp"],
      "extensions": {
        "code": "BAD_USER_INPUT",
        "issues": [
          { "path": ["input", "email"], "message": "Invalid email address", "code": "invalid_format", "constraint": "format", "value": "email" },
          { "path": ["input", "age"], "message": "Too small: expected number to be >=18", "code": "too_small", "constraint": "min", "value": 18 }
        ]
      }
    }
  ]
}
```

`issues[].path` is relative to the arguments, and `issues[].constraint` names the
`@constraint` argument that refused, with `issues[].value` the value it was
declared with (`18` for `min: 18`): "at least 18" without parsing `message`.
Mapping issues to form fields is
in [Errors](docs/guide/errors.md).

### Rules a directive cannot say

`validated(schema, resolver)` checks the arguments with a Zod schema you write,
for rules across fields, refinements and async checks. It raises the same error.
A check that needs the request (a uniqueness query, a rule depending on the viewer)
takes a function in place of the schema, `(context, info) => schema`, called on each
call; what it throws reaches the client as it is. See [Errors](docs/guide/errors.md#a-schema-that-reads-the-context).

```ts
import { validated } from '@softistx/graphql-validation';
import { z } from 'zod';

const resolvers = {
  Query: {
    range: validated(
      z
        .object({ from: z.number(), to: z.number() })
        .refine(({ from, to }) => from <= to, {
          message: 'from must not exceed to',
          path: ['to'],
        }),
      (_, { from, to }) => to - from,
    ),
  },
};
```

### Answering invalid input as one error

For an API that answers invalid input as one 400 error with a list of fields,
`invalidInputError` builds that error from your own codes, translated by your
i18n function (each message is the code itself without one). `fieldsError`
does the same for a refusal of your own (a 409 conflict) that names the
fields at fault. Neither changes what `withValidation` raises.

```ts
import { inputPath, invalidInputError, type Translate } from '@softistx/graphql-validation';

// Your catalogue: code and params in, the message in the request's language out.
const t: Translate = (code, params) => i18n.t(code, params);

throw invalidInputError(
  [
    { path: inputPath(['input', 'person', 'firstName']), code: 'validation.errors.too-short', params: { min: 2 } },
    { path: 'person.lastName', code: 'validation.errors.required' },
  ],
  { translate: t },
);
// extensions: { code: 'validation.errors.invalid-input', http: { status: 400 },
//   fields: [{ path: 'person.firstName', code: 'validation.errors.too-short',
//              message: 'At least 2 characters', params: { min: 2 } }, ...] }
```

Fields keep the order given; `params` is written only when it has a key
(never `{}`); `GraphQLError`'s options (`originalError`, `path`, …) are kept,
but an `extensions` among them is replaced. From a Zod parse,
`fieldIssueOf` maps each issue to a field and a code (`too-short`,
`invalid-format`, …):

```ts
import { fieldIssueOf, invalidInputError } from '@softistx/graphql-validation';

const result = PersonInput.safeParse(input);
if (!result.success)
  throw invalidInputError(result.error.issues.map(fieldIssueOf), { translate: t });
```

For an API that uses `withValidation` or `validated` and answers invalid input
this way, `invalidInputOf(error, { translate })` converts their
`BAD_USER_INPUT` refusal (thrown directly, or wrapped by graphql-js with the
field's location) into the same error, and returns any other error as it is
(the same object). Each field carries the value the directive declared in
`params`, under the argument's own key (`{ max }`, `{ exclusiveMin }`, …):

```ts
import { invalidInputOf } from '@softistx/graphql-validation';

// in a graphql-yoga plugin
const plugin = {
  onExecute: () => ({
    onExecuteDone: ({ result, setResult }) => {
      if (!('errors' in result) || !result.errors) return;
      setResult({
        ...result,
        errors: result.errors.map((error) => invalidInputOf(error)),
      });
    },
  }),
};
```

For `signUp(input: { name: String! @constraint(maxLength: 100) })` sent with a
101-character name, the response (without `translate`, so `message` is the
code) is:

```json
{
  "data": null,
  "errors": [{
    "message": "validation.errors.invalid-input",
    "path": ["signUp"],
    "extensions": {
      "code": "validation.errors.invalid-input",
      "http": { "status": 400 },
      "fields": [{
        "path": "name",
        "code": "validation.errors.too-long",
        "message": "validation.errors.too-long",
        "params": { "max": 100 }
      }]
    }
  }]
}
```

The codes, and `fieldsError`, are in
[Answering invalid input as one error](docs/guide/invalid-input.md).

### Limiting the depth and cost of a query

A schema with list cycles (`Folder.items` returns items, `Item.folder` returns
its folder) lets a client nest a query whose cost grows exponentially.
`maxDepth` and `maxListCost` are graphql-js validation rules that refuse such a
query before any resolver runs; `maxFields` bounds the breadth they leave open
(thousands of aliases of a cheap field).

```ts
import { maxDepth, maxFields, maxListCost } from '@softistx/graphql-validation';
import { parse, specifiedRules, validate } from 'graphql';

const rules = [
  maxDepth({ depth: 8 }),
  maxListCost({ budget: 10_000, defaultFirst: 50 }),
  maxFields({ limit: 500 }),
];
const errors = validate(schema, parse(query), [...specifiedRules, ...rules]);
```

```ts
// graphql-yoga
import { maxDepth, maxFields, maxListCost } from '@softistx/graphql-validation';
import { createYoga } from 'graphql-yoga';

const yoga = createYoga({
  schema,
  plugins: [
    {
      onValidate: ({ addValidationRule }) => {
        addValidationRule(maxDepth({ depth: 8 }));
        addValidationRule(maxListCost({ budget: 10_000, defaultFirst: 50 }));
        addValidationRule(maxFields({ limit: 500 }));
      },
    },
  ],
});
```

One `GraphQLError` per operation: `extensions: { code: 'QUERY_TOO_DEEP', depth,
limit }`, `{ code: 'QUERY_TOO_COSTLY', cost, limit }` or `{ code: 'QUERY_TOO_WIDE',
fields, limit }`. `maxFields` counts every field selection in the document, aliases and
`__typename` included, at each spread of a fragment. A list field is sized by
its `first`, `last` or `limit` argument. An argument not given says its SDL
default; with no argument and no default the size is `defaultFirst`. A variable
or an unusable literal (a negative number) counts as the largest of that
default (else `defaultFirst`), the argument's declared `@constraint(max)` or
`exclusiveMax`, and `variableSize` where some definition declares no bound; the
operation's own variable default is ignored. A code-first argument has no SDL
node, so only `variableSize` applies to it. A size is an
Int, a canonical-integer string or an integral Float; the largest of several
size arguments wins. On a Relay connection the `first` on the object field
sizes the `edges` and `nodes` lists directly under it (not lists further down,
nor lists declaring their own size argument):

```graphql
{ items(first: 100) { edges { node { id } } } }
```

Trap: any non-list field stating a size sizes the lists declaring none directly
under it, so an argument that means something else (`limit`, say) and is named in
`sizeArguments` now sizes them: leave it out of `sizeArguments`.
Introspection is counted too; add `ignoreIntrospection: true` where it is
trusted (GraphiQL in development). See
[Limiting the depth and cost of a query](docs/guide/query-limits.md).

## IDE support

An IDE's GraphQL plugin (JetBrains GraphQL, VS Code GraphQL) reads your `.graphql`
files, not `constraintTypeDefs`, so it reports `Unknown directive "@constraint"`.
The package ships the directive as a file; add it to your `graphql.config.yml`:

```yaml
schema:
  - src/**/*.graphql
  - node_modules/@softistx/graphql-validation/graphql/constraint.graphqls
```

If your IDE does not index `node_modules`, or you want the file committed with
your schema, write it into the project (Node or Bun), and list that path instead:

```sh
bunx nxgt-graphql-validation typedefs --out
# or: npx nxgt-graphql-validation typedefs --out
```

`--out` alone writes `generated/graphql/constraint.graphqls`, `--out <file>` writes
`<file>`, and without `--out` the SDL is printed. Regenerate the file after upgrading the package.

The schema must declare `@constraint` once. Pick one source for the server:

- **The generated file is part of your schema.** If the server loads its
  type definitions by scanning `*.graphql(s)` files and the copy sits among
  them, it already declares the directive: do not add `constraintTypeDefs`.
- **`constraintTypeDefs` declares it.** Then the copy is for the IDE only:
  keep it out of the folders the server scans (or exclude it from the glob).

Both give the same schema, and `withValidation` accepts either: it checks that
the directive declared is this package's. Both at once throw
`There can be only one directive named "@constraint".`

## Exports

| Export | Is |
| --- | --- |
| `constraintTypeDefs` | the SDL of `@constraint`, to add to `typeDefs` |
| `withValidation(schema, options?)` | checks every `@constraint` of a schema before its resolvers run; `options.formats` adds your own formats |
| `validated(schema \| shape \| (context, info) => schema, resolver)` | a resolver whose arguments a Zod schema checks |
| `badUserInput(where, zodError)` | builds the error above, for code that validates by hand |
| `invalidInputError(issues, options?)` | one 400 error, `extensions: { code: 'validation.errors.invalid-input', http, fields }`; `options`: `translate` and `GraphQLError`'s own |
| `fieldsError(code, issues, options?)` | a refusal of your own naming fields, `extensions: { code, params?, http?, fields }`; `options` adds `status` and `params` |
| `inputPath(path)` | `['input', 'person', 'firstName']` as `person.firstName`: dotted, the leading `input` argument dropped; a symbol written as `String(key)` |
| `fieldIssueOf(issue)` | a Zod issue as a `FieldIssue`: `inputPath(issue.path)` and a code under `validation.errors.` (`too-short`, `too-long`, `out-of-range`, `too-few`, `too-many`, `invalid-format`, `invalid`), a bound or a multiple as `params` |
| `invalidInputOf(error, { translate? })` | a `@constraint` `BAD_USER_INPUT` refusal (direct, or the `originalError` of another error) as `invalidInputError`: fields `{ path, code, params }`, `params` the declared value under the argument's key (`min`, `max`, `exclusiveMin`, `exclusiveMax`, `multipleOf`, `format`; none for `pattern`), `invalid` for an issue with no `constraint`, `originalError` kept; any other error returned as the same object |
| `FIELD_CODES` | those codes, keyed `tooShort`, `tooLong`, `outOfRange`, `tooFew`, `tooMany`, `invalidFormat`, `invalid` |
| `INVALID_INPUT` | `'validation.errors.invalid-input'` |
| `FieldIssue`, `FieldError`, `IssueParams`, `Translate`, `InvalidInputOptions`, `FieldsErrorOptions` | their types: an issue you write, a `fields` entry, its params, your translator, the options |
| `ValidationIssue`, `ConstraintValue`, `BadUserInputExtensions` | the types of `extensions.issues`, of an issue's `value`, and of `extensions` |
| `maxDepth({ depth, ignoreIntrospection? })` | a graphql-js validation rule refusing an operation nested deeper than `depth` fields, `extensions.code` `QUERY_TOO_DEEP`; introspection counts (the standard query is 15 levels) unless `ignoreIntrospection` |
| `maxListCost({ budget, defaultFirst, sizeArguments?, ignoreIntrospection?, variableSize? })` | a graphql-js validation rule refusing an operation whose list-weighted cost is over `budget`, `extensions.code` `QUERY_TOO_COSTLY`; `sizeArguments` names the arguments sizing a list (default `first`, `last`, `limit`, the largest wins); `ignoreIntrospection` skips `__schema` and `__type`; `variableSize` is the size assumed for any size argument (`first`, `last`, `limit`, custom `sizeArguments`) sent as a variable or an unusable literal; see [Variables](docs/guide/query-limits.md#variables) for how a declared bound and `variableSize` combine; a field with `@listSize(assumedSize: N)` and no size argument given counts as `N`, see [`@listSize`](docs/guide/query-limits.md#listsizeassumedsize) |
| `maxFields({ limit, ignoreIntrospection? })` | a graphql-js validation rule refusing an operation that selects more than `limit` fields (aliases, `__typename` and every fragment spread counted, `@skip`/`@include` not evaluated), `extensions.code` `QUERY_TOO_WIDE`; introspection counts (the standard query selects 220 fields) unless `ignoreIntrospection` |
| `MaxDepthOptions`, `MaxListCostOptions`, `MaxFieldsOptions` | their options |
| `ConstraintArgument` | the type of `issues[].constraint`: `'minLength' \| 'format' \| ...` |
| `ArgsSchema`, `ArgsSchemaFor`, `SchemaOf` | the types `validated` accepts: the schema or shape, and that or the function building it from the context |
| `WithValidationOptions`, `FormatSchemas`, `OwnFormats`, `StringSchema`, `FormatName` | the types of `withValidation`'s options: a record of string schemas, with no built-in format name (`FormatName`) |

`@softistx/graphql-validation/codegen` is for a code generator, such as
[`@softistx/graphql-codegen-zod`](https://www.npmjs.com/package/@softistx/graphql-codegen-zod): it writes the schemas `withValidation` builds as source, and
refuses the schemas `withValidation` refuses. A server does not need it.

| Export | Is |
| --- | --- |
| `checkConstraints(schema, onArgs?, formats?)` | runs every startup check of `withValidation` without wrapping anything (`onArgs(type, field, args, declared)`: `declared(path)` lists the `Constraint`s the field's SDL writes where a Zod issue's `path` points); returns the `@constraint` directive, or `undefined` when the schema declares none. `formats` is the record `withValidation` takes, checked the same way |
| `constraintsOn(directive, node)` | the `Constraint`s written on an argument or input field (`arg.astNode`), `format` first |
| `inputCode(type, constraints, where, named, options?, formats?)` | the schema of that argument or field as source, `z` a free identifier: built-in scalars and lists written in full, nullable types `.nullish()`; every other named type (enum, input object, custom scalar) is what `named(type)` returns. A constraint that cannot apply throws the startup message, naming `where`. `options` (`InputCodeOptions`): `list({ type, code, single })` returns each list's source, given `code` (the array with every rule) and `single` (the list's named type, non-null, without rules), e.g. to take a single value as graphql does: `single`, wrapped, piped into `code`. `format(name)` returns the source of one of your formats, since only the generator knows where your record is imported from: a reference to your schema, which the other rules narrow (`formatSchemas.siret.max(14)`); built-in formats never reach it. `formats`: the record `withValidation` takes, checked the same way, so its names are known; a field using one of them without the `format` option throws `@constraint(format: "<name>") is one of the application's formats: its source is the code generator's to write, through inputCode's format option.` |
| `FormatSchemas` | the type of that record |
| `Constraint` | `{ rule, value }`, one `@constraint` argument. Of `rule`, read `argument` (`'minItems'`, `'format'`, …), `target` (`'list'` for `minItems`/`maxItems`, else what the rule narrows) and `base` (`true` for `format`, which picks the schema the others narrow); the rest is internal |

```ts
import { checkConstraints, constraintsOn, inputCode } from '@softistx/graphql-validation/codegen';

const directive = checkConstraints(schema); // throws what withValidation would
const arg = schema.getMutationType()!.getFields().signUp!.args[0]!;
const source = inputCode(
	arg.type,
	constraintsOn(directive, arg.astNode),
	'Mutation.signUp(input:)', // named in errors, as at startup
	(type) => `z${type.name}`, // enums, input objects, custom scalars
);
// e.g. 'zSignUpInput' — or, for `name: String @constraint(minLength: 2)`,
// 'z.string().min(2).nullish()'
```

Also shipped, outside `exports`:

| File | Is |
| --- | --- |
| `graphql/constraint.graphqls` | the SDL of `@constraint` for IDEs; reference it by path, it is not importable |
| `nxgt-graphql-validation` (bin) | `typedefs [--out [<file>]]` prints or writes that SDL; `--help` |

## Traps

- `@constraint` is read from the SDL. A code-first schema does not declare the
  directive, so `withValidation` throws; one that declares it but whose
  constrained types and fields have no SDL (code-first, or merged pieces) is
  checked for nothing, and no error says so. Use type definitions.
- Call `withValidation` last: a resolver set on a field afterwards replaces
  the check.
- A `@constraint` on an interface field's argument must be repeated on each
  implementing object's field, or `withValidation` throws at startup.
- `@constraint` is refused on an output field:
  `Directive "@constraint" may not be used on FIELD_DEFINITION.`
- `format: "date-time"` takes the canonical RFC 3339 form only (uppercase `T`
  and `Z`, seconds present).

Every startup error and its fix is in [Troubleshooting](docs/troubleshooting.md).

## Documentation

- [Documentation index](docs/README.md)
- Guides: [Constraints](docs/guide/constraints.md), [Errors](docs/guide/errors.md), [Answering invalid input as one error](docs/guide/invalid-input.md), [Limiting the depth and cost of a query](docs/guide/query-limits.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Roadmap](docs/roadmap.md): schemas that read the context, emitting the invalid-input shape directly
