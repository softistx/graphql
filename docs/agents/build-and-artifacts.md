# Build, artifacts and traps

## Traps

- **A rule of a scalar is changed in softistx/nxgt-zod, not here.** The
  schemas are `@nxgt/zod`'s: a fix is a PR there, a publish, then bumping
  the `@nxgt/zod` range in `packages/graphql-scalars/package.json` (and
  `bun install`). A spec here that expects the new behaviour stays red until
  the bump; the scalar's options (name, description, `specifiedByURL`,
  `literals`) and `zodScalar` stay here.

- **Every package is public on npm** (`publishConfig.access: "public"`, plugins#233). No package carries `"private": true`, not
  even before its first release; see the divergences below. What publishes
  is the merge of a "Version packages" pull request on `develop`, and a
  package with no changeset is not in it.
- **The skeleton is nxgt-data's.** The shared root files are byte-for-byte
  copies; fix a drift in nxgt-data first. The `diff` loop is in the
  `nxgt-monorepo:lay-out-a-library-monorepo` skill.
- **A build that exits 0 is not evidence the artifact loads.**
  `bun run verify:artifacts` packs every package, installs the tarballs as a
  consumer does, and runs the stages of `scripts/artifacts/`, stopping at the
  first that fails. nxgt-data's `docs/agents/build-and-artifacts.md` describes each stage; an unbuilt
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
