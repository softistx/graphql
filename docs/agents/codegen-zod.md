# Codegen for Zod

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
