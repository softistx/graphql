# @nxgt/graphql-codegen-zod

## 0.6.3

### Patch Changes

- Updated dependencies [[`058829b`](https://github.com/softistx/graphql/commit/058829b7fd611ef352bbcee6bf21584dcbae4f06)]:
  - @softistx/graphql-validation@0.12.0

## 0.6.2

### Patch Changes

- [#199](https://github.com/softistx/graphql/pull/199) [`ae96f1f`](https://github.com/softistx/graphql/commit/ae96f1fe5c29baa697a501cc72db72ce3be9239a) Thanks [@SteveGT96](https://github.com/SteveGT96)! - publish publicly on npmjs
- Updated dependencies [[`ae96f1f`](https://github.com/softistx/graphql/commit/ae96f1fe5c29baa697a501cc72db72ce3be9239a)]:
  - @softistx/graphql-validation@0.11.1

## 0.6.1

### Patch Changes

- Updated dependencies [[`c3d77a2`](https://github.com/softistx/graphql/commit/c3d77a2a56226046071a6ab7727d26cebb868e02)]:
  - @softistx/graphql-validation@0.11.0

## 0.6.0

### Minor Changes

- [#174](https://github.com/softistx/graphql/pull/174) [`78685b1`](https://github.com/softistx/graphql/commit/78685b1a8d21b98f7e1e2ceae2468a25182047c7) Thanks [@SteveGT96](https://github.com/SteveGT96)! - A literal `@defer(if: false)` is no longer read as a defer: the fields it wraps stay required in the result schema. `@defer` with no `if`, `if: true` or `if: $var` still makes its fields optional, as before.

## 0.5.0

### Minor Changes

- [#163](https://github.com/softistx/nxgt-graphql/pull/163) [`1949e77`](https://github.com/softistx/nxgt-graphql/commit/1949e77c492d6326285a317fc5f725b65d708707) Thanks [@SteveGT96](https://github.com/SteveGT96)! - Renamed from `@nxgt/graphql-client`, `@nxgt/graphql-scalars`, `@nxgt/graphql-validation`, `@nxgt/graphql-codegen-zod` and `@nxgt/graphql-codegen-msw`. Change the scope in your imports and `package.json`; nothing else changes. The `@nxgt` names are no longer published.

### Patch Changes

- Updated dependencies [[`1949e77`](https://github.com/softistx/nxgt-graphql/commit/1949e77c492d6326285a317fc5f725b65d708707)]:
  - @softistx/graphql-validation@0.10.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`80fc651`](https://github.com/softistx/nxgt-graphql/commit/80fc651b82e8bda0f9a344ffb421c205f8fec0f3)]:
  - @nxgt/graphql-validation@0.9.0

## 0.4.0

### Minor Changes

- [#127](https://github.com/softistx/nxgt-graphql/pull/127) [`76121fe`](https://github.com/softistx/nxgt-graphql/commit/76121fec160c00d3a4a692f14a7971afa5a0bcbd) Thanks [@SteveGT96](https://github.com/SteveGT96)! - Export `variablesSchemaName(config, operationName, operationKind)` from the new `@nxgt/graphql-codegen-zod/naming` subpath: the exact name the plugin writes for an operation's variables schema, from the plugin's own config (with the `NamingConfig` and `OperationKind` types). The plugin names its schemas through it, so a companion plugin has one source of truth. Fixes [#126](https://github.com/softistx/nxgt-graphql/issues/126).

## 0.3.6

### Patch Changes

- Updated dependencies [[`72943cb`](https://github.com/softistx/nxgt-graphql/commit/72943cba630faefa6c7fbace9a8e4c02f9a7b5a9)]:
  - @nxgt/graphql-validation@0.8.0

## 0.3.5

### Patch Changes

- Updated dependencies [[`412dfa4`](https://github.com/softistx/nxgt-graphql/commit/412dfa45a9e0612b6b8bf58c2843a7b69eaf9469), [`f45b07a`](https://github.com/softistx/nxgt-graphql/commit/f45b07a6102465bcc1444826ac6b645f0649f7a3)]:
  - @nxgt/graphql-validation@0.7.0

## 0.3.4

### Patch Changes

- Updated dependencies [[`8172670`](https://github.com/softistx/nxgt-graphql/commit/8172670a96fad501ba506ac2a748a7e69c3106bc), [`12f78d1`](https://github.com/softistx/nxgt-graphql/commit/12f78d128cb3d69efe0577b77aa5646432a9f12a)]:
  - @nxgt/graphql-validation@0.6.0

## 0.3.3

### Patch Changes

- Updated dependencies [[`4f8b990`](https://github.com/softistx/nxgt-graphql/commit/4f8b9906c9f519c37f89ed2d03a90515127a7508)]:
  - @nxgt/graphql-validation@0.5.0

## 0.3.2

### Patch Changes

- [#99](https://github.com/softistx/nxgt-graphql/pull/99) [`f04d08c`](https://github.com/softistx/nxgt-graphql/commit/f04d08c9fc179efd259ab38cfe7dc8c5ca84f254) Thanks [@SteveGT96](https://github.com/SteveGT96)! - A list that also takes a single value now refuses what the server refuses, with zod 4.6.5 as with 4.6.6. Its union only gives the value its shape, a list as sent or a single value wrapped, and parses nothing; the list's own schema, the server's (`z.array(item).max(n)`), comes after it in `.pipe(...)` and parses the items once. Before, the size check sat inside each option: zod 4.6.6 stops an oversized array before its items and aborts that option, so the union reported `invalid_union` ("Invalid input") instead of the list too long, and `@nxgt/graphql-codegen-msw` answered `validation.errors.invalid` instead of `validation.errors.too-many`. A wrong-typed item, or a single value of the wrong type, is now refused at its own path (`[i]`, or `[0]` for a single value) instead of `Invalid input` at the list's path, as the server does. The input and output types are unchanged. Regenerate your files to get it.
- Updated dependencies [[`f04d08c`](https://github.com/softistx/nxgt-graphql/commit/f04d08c9fc179efd259ab38cfe7dc8c5ca84f254)]:
  - @nxgt/graphql-validation@0.4.1

## 0.3.1

### Patch Changes

- Updated dependencies [[`3e30d35`](https://github.com/softistx/nxgt-graphql/commit/3e30d35534c3ff8c74437ec2c8dfc527e3be3f86)]:
  - @nxgt/graphql-validation@0.4.0

## 0.3.0

### Minor Changes

- [#67](https://github.com/softistx/nxgt-graphql/pull/67) [`e1d3030`](https://github.com/softistx/nxgt-graphql/commit/e1d3030c553c1bcc46f98bf061ccdc0cba460178) Thanks [@SteveGT96](https://github.com/SteveGT96)! - Your own formats: `formatSchemas: './formats'` names a module exporting the `formatSchemas` record that `withValidation(schema, { formats })` takes, and `zodFormats: { slug: './slug#slugSchema' }` one format, winning over the record. The plugin loads them and checks them, and every default against them, as `withValidation` does; a module it cannot load fails generation rather than being trusted, and so does a format that rewrites the value (`.trim()`, `z.url()`, `z.coerce.string()`, …). The generated file imports your schema and chains the other rules on it (`formatSchemas.slug.max(40)`), so the client refuses what the server refuses, with the same message; the built-in formats stay inline. Requires `@nxgt/graphql-validation` 0.3.

### Patch Changes

- [#72](https://github.com/softistx/nxgt-graphql/pull/72) [`c4e214e`](https://github.com/softistx/nxgt-graphql/commit/c4e214e980e10041fa987e8af1d5bf13df5dd8ea) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The `typescript` peer now accepts TypeScript 7 as well (`^6.0.3 || ^7.0.0`). The declarations are checked under both; nothing in these packages calls the TypeScript API at runtime.
- Updated dependencies [[`da548c1`](https://github.com/softistx/nxgt-graphql/commit/da548c1bb60e6e02aa8e1db4e1a1b6e749d7f33e), [`c4e214e`](https://github.com/softistx/nxgt-graphql/commit/c4e214e980e10041fa987e8af1d5bf13df5dd8ea)]:
  - @nxgt/graphql-validation@0.3.0

## 0.2.2

### Patch Changes

- [#56](https://github.com/softistx/nxgt-graphql/pull/56) [`a7dc63e`](https://github.com/softistx/nxgt-graphql/commit/a7dc63e267543f540215a846a57baa78575a54a5) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The docs show `scalarSchemas: '@nxgt/zod'` for a client: the same scalar schemas as `@nxgt/graphql-scalars`, without `graphql` in the bundle.

## 0.2.1

### Patch Changes

- [#53](https://github.com/softistx/nxgt-graphql/pull/53) [`bdbdb9a`](https://github.com/softistx/nxgt-graphql/commit/bdbdb9a90eb041915315f962b5021beaaca51131) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The declaration files now import each other with a `.js` extension, so a project with `moduleResolution: "nodenext"` (or `node16`) sees every export: `import { scalarSchemas } from '@nxgt/graphql-scalars'` failed there with TS2305, and so did the file `@nxgt/graphql-codegen-zod` generates.
- Updated dependencies [[`bdbdb9a`](https://github.com/softistx/nxgt-graphql/commit/bdbdb9a90eb041915315f962b5021beaaca51131)]:
  - @nxgt/graphql-validation@0.2.1

## 0.2.0

### Minor Changes

- [#49](https://github.com/softistx/nxgt-graphql/pull/49) [`00ed376`](https://github.com/softistx/nxgt-graphql/commit/00ed376de95d8f6aca8e5d8070c87ac65bd19e57) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The plugin now writes the SDL's object types, interfaces and unions: `zUser` and `User`, typed as what a resolver returns (custom scalars decoded, `__typename` optional, unknown fields dropped), and each interface or union as a `z.union` of its object types. An object type in a cycle has its types written out (`User`, and `UserWire` for the wire value), so a long loop of types does not hit TS2589.
  
  On by default, which can break a config that generated with 0.1.0: a custom scalar used only on output fields now needs a schema (`scalarSchemas` or `zodScalars`), and an object type named like a type the plugin already writes (`QueryFindArgs`, `FilterInput`) now clashes. `objects: false` skips the object types; with `operations: false` too, it gives 0.1.0's output back.

- [#50](https://github.com/softistx/nxgt-graphql/pull/50) [`70d6044`](https://github.com/softistx/nxgt-graphql/commit/70d6044c2499b015fc90a20490a0ce3dfedd3e95) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The plugin now writes each named operation's result and each fragment: `zSearchQuery` and `SearchQuery`, `zUserFieldsFragment` and `UserFieldsFragment`, typed as what the response holds (custom scalars decoded, unknown fields dropped, a fragment spread inlined). A selection on an interface or union is a `z.discriminatedUnion` on `__typename`; a field under `@skip`, `@include` or `@defer` is optional. A deep selection is declared apart, so TypeScript infers an operation of any depth.
  
  On by default, which can break a config that generated with the last release: an abstract type whose possible types select different fields, selected without `__typename` (or with it under different keys), now fails generation, a custom scalar an operation selects now needs a schema (`scalarSchemas` or `zodScalars`), and a `*Query` or `*Fragment` type now clashes with typescript-operations' in one file. `operations: false` stops the results; 0.1.0's output needs `objects: false` and `operations: false` together.

### Patch Changes

- [#47](https://github.com/softistx/nxgt-graphql/pull/47) [`aad922c`](https://github.com/softistx/nxgt-graphql/commit/aad922c54ff091aca15dcfb45fe1693fab044588) Thanks [@SteveGT96](https://github.com/SteveGT96)! - The README's setup shows how to write the SDL files codegen reads (`nxgt-graphql-validation typedefs --out`, `nxgt-graphql-scalars typedefs --out`), the `schema` list that includes them, and how to run codegen.

## 0.1.0

### Minor Changes

- [#37](https://github.com/softistx/nxgt-graphql/pull/37) [`348a687`](https://github.com/softistx/nxgt-graphql/commit/348a687eb8734f9981b959a49ba8917bda2b5fb8) Thanks [@SteveGT96](https://github.com/SteveGT96)! - New package: a graphql-codegen plugin that writes Zod schemas and their types from your SDL. It covers every enum and input type, the arguments of each field, and the variables of each named operation in `documents`. Each schema carries the `@constraint` rules of `@nxgt/graphql-validation`, so a client refuses what the server refuses. A schema `withValidation` would refuse is refused with the same message. Schemas are named `zSignUpInput`, and types keep the typescript plugins' names (`SignUpInput`, `MutationSignUpArgs`, `SignUpMutationVariables`). Arguments and inputs are typed as the resolver receives them, variables as the client sends them, and defaults are optional on the way in and present on the way out. Custom scalars come from a `scalarSchemas` record (`@nxgt/graphql-scalars` from 0.4.0) or from one export each (`zodScalars`). A list takes a single value as `graphql` does, at any depth; an `ID` is a string. An input type in a cycle has its types written out (`Filter`, `FilterInput`). Recursive inputs use Zod getters, and `@oneOf` inputs become a union. graphql 16 and 17.

### Patch Changes

- Updated dependencies [[`bef8114`](https://github.com/softistx/nxgt-graphql/commit/bef8114b0d408559363b4d5ae57f5989eb7265be)]:
  - @nxgt/graphql-validation@0.2.0
